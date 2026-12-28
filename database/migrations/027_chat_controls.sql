alter table public.messages add column edited_at timestamptz;
create table public.hidden_messages (
  owner uuid references public.profiles on delete cascade,
  message_id uuid references public.messages on delete cascade,
  chat_id uuid not null references public.chats on delete cascade,
  primary key(owner,message_id)
);
alter table public.hidden_messages enable row level security;
revoke all on public.hidden_messages from public,anon,authenticated;
grant select on public.hidden_messages to authenticated;
grant select,insert,delete on public.hidden_messages to service_role;
create policy "Own hidden messages" on public.hidden_messages for select to authenticated
  using (owner=(select auth.uid()));
create policy "Hide personal deletions" on public.messages as restrictive for select to authenticated
  using (not exists(select from public.hidden_messages h where h.message_id=messages.id and h.owner=(select auth.uid())));

create table kalya.chat_views (
  person uuid references public.profiles on delete cascade,
  room uuid references public.chats on delete cascade,
  view_id uuid,
  seen_at timestamptz not null default now(),
  primary key(person,room)
);
create unique index one_active_view on kalya.chat_views(person) where view_id is not null;
grant select,insert,update,delete on kalya.chat_views to service_role;

create function public.chat_presence(actor uuid,cid uuid,visit uuid,operation text)
returns jsonb language plpgsql as $$
declare peer uuid; active boolean;
begin
  perform kalya.check_chat(actor,cid);
  select case when user_a_id=actor then user_b_id else user_a_id end into peer from public.chats where id=cid;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,11));
  if operation='enter' then
    update kalya.chat_views set view_id=null,
      seen_at=case when seen_at>now()-interval '15 seconds' then now() else seen_at end
      where person=actor and view_id is not null;
    insert into kalya.chat_views(person,room,view_id) values(actor,cid,visit)
      on conflict(person,room) do update set view_id=excluded.view_id,seen_at=now();
  elsif operation in ('pulse','leave') then
    update kalya.chat_views set seen_at=now(),view_id=case when operation='leave' then null else visit end
      where person=actor and room=cid and view_id=visit;
  else raise exception 'Invalid presence action';
  end if;
  active:=found and operation<>'leave';
  return jsonb_build_object('active',active,
    'peer',(select jsonb_build_object('online',view_id is not null and seen_at>now()-interval '15 seconds',
      'lastSeen',seen_at) from kalya.chat_views where person=peer and room=cid));
end $$;

create function public.message_action(actor uuid,cid uuid,mid uuid,operation text,body text)
returns jsonb language plpgsql as $$
declare m public.messages;
begin
  perform kalya.check_chat(actor,cid);
  select * into m from public.messages where chat_id=cid and id=mid for update;
  if not found then raise exception 'Message unavailable'; end if;
  if operation='hide' then
    insert into public.hidden_messages(owner,message_id,chat_id) values(actor,mid,cid) on conflict do nothing;
    return jsonb_build_object('id',mid);
  end if;
  if operation<>'edit' or m.is_deleted or m.sender_id<>actor or
    exists(select from public.media_attachments where message_id=mid) or
    exists(select from public.hidden_messages where owner=actor and message_id=mid)
    then raise exception 'This message cannot be edited'; end if;
  if m.created_at<=now()-interval '15 minutes' then raise exception 'The 15-minute edit window has ended'; end if;
  if nullif(trim(body),'') is null or length(body)>10000 then raise exception 'Invalid message'; end if;
  update public.messages set content=trim(body),edited_at=now() where id=mid returning * into m;
  return to_jsonb(m);
end $$;
revoke all on function public.chat_presence,public.message_action from public,anon,authenticated;
grant execute on function public.chat_presence,public.message_action to service_role;

alter table public.messages add column attachment_kind public.media_type;
update public.messages m set attachment_kind=a.media_type from public.media_attachments a where m.id=a.message_id;
create function kalya.label_attachment() returns trigger language plpgsql as $$
begin
  update public.messages set attachment_kind=new.media_type where id=new.message_id;
  return new;
end $$;
create trigger label_chat_attachment after insert or update of message_id on public.media_attachments
  for each row when (new.message_id is not null) execute function kalya.label_attachment();

create or replace function public.message_page(actor uuid,cid uuid,amount int,older uuid)
returns jsonb language plpgsql as $$
declare result jsonb;
begin
  perform kalya.check_chat(actor,cid);
  select coalesce(jsonb_agg(m order by created_at,id),'[]') into result from (
    select id,chat_id,sender_id,case when is_deleted then '' else content end as content,status,is_deleted,created_at,updated_at,edited_at,attachment_kind from public.messages
    where chat_id=cid and not exists(select from public.hidden_messages h where h.owner=actor and h.message_id=messages.id) and (older is null or (created_at,id)<(
      select created_at,id from public.messages where chat_id=cid and id=older))
    order by created_at desc,id desc limit least(100,greatest(1,amount))
  ) m;
  return result;
end $$;

create or replace function public.message_change(actor uuid,cid uuid,mid uuid,operation text)
returns jsonb language plpgsql as $$
declare m public.messages;
begin
  perform kalya.check_chat(actor,cid);
  if exists(select from public.hidden_messages where owner=actor and message_id=mid) then raise exception 'Message unavailable'; end if;
  if operation='delete' then
    update public.messages set is_deleted=true,content='' where id=mid and chat_id=cid and sender_id=actor returning * into m;
  elsif operation in ('read','delivered') then
    update public.messages set status=case when status='read' then status else operation::public.message_status end
      where id=mid and chat_id=cid and sender_id<>actor and not is_deleted returning * into m;
  end if;
  if m.id is null then raise exception 'Message unavailable' using errcode='42501'; end if;
  return to_jsonb(m);
end $$;

create or replace function public.read_upload(actor uuid,mid uuid) returns jsonb language plpgsql as $$
declare a public.media_attachments;
begin
  select * into a from public.media_attachments where message_id=mid and not is_deleted and scan_status in ('clean','validated');
  if not found or exists(select from public.hidden_messages where owner=actor and message_id=mid) or not exists(select from public.messages where id=mid and not is_deleted) then raise exception 'Unavailable'; end if;
  perform kalya.check_chat(actor,a.chat_id);
  if a.storage_path='files/'||a.id then
    return jsonb_build_object('mime',a.mime_type,'path',a.storage_path);
  end if;
  return (select jsonb_build_object('mime',a.mime_type,'payload',payload) from kalya.uploads where id=a.id);
end $$;

create or replace function public.connection_inbox(actor uuid) returns jsonb language plpgsql as $$
declare result jsonb;
begin
  update public.connection_requests set status='expired', responded_at=now()
    where actor in (sender_id,recipient_id) and status='pending' and created_at<=now()-interval '14 days';
  update public.messages m set status='delivered' from public.chats c
    where c.id=m.chat_id and actor in (c.user_a_id,c.user_b_id) and c.closed_at is null
    and m.sender_id<>actor and m.status='sent' and not m.is_deleted and not kalya.blocked(actor,m.sender_id)
    and not exists(select from public.hidden_messages where owner=actor and message_id=m.id);
  with pending as (
    select r.*,jsonb_build_object('id',p.id,'display_name',p.display_name,
      'broad_region',p.broad_region,'is_age_verified',p.is_age_verified) as partner
    from public.connection_requests r join kalya.members p
      on p.id=case when r.sender_id=actor then r.recipient_id else r.sender_id end
    where actor in (sender_id,recipient_id) and r.status='pending' and not kalya.blocked(actor,p.id)
  )
  select jsonb_build_object(
    'slots',kalya.slots(actor),
    'incoming',coalesce((select jsonb_agg((to_jsonb(r)-'partner')||jsonb_build_object('sender',partner)
      order by created_at desc) from pending r where recipient_id=actor),'[]'),
    'outgoing',coalesce((select jsonb_agg((to_jsonb(r)-'partner')||jsonb_build_object('recipient',partner)
      order by created_at desc) from pending r where sender_id=actor),'[]'),
    'chats',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'created_at',c.created_at,'updated_at',c.updated_at,
      'other',jsonb_build_object('id',p.id,'display_name',p.display_name,'avatar_url',p.avatar_url),
      'latest',case when last_msg.id is null then null else jsonb_build_object(
        'text',case when last_msg.is_deleted then 'Message deleted' else left(last_msg.content,160) end,
        'mine',last_msg.sender_id=actor,'at',last_msg.created_at,'deleted',last_msg.is_deleted) end,
      'unread',(select count(*) from public.messages m where m.chat_id=c.id and m.sender_id<>actor
        and not m.is_deleted and m.status<>'read' and not exists(select from public.hidden_messages h where h.owner=actor and h.message_id=m.id)))
      order by coalesce(last_msg.created_at,c.created_at) desc,c.id)
      from public.chats c join kalya.members p on p.id=case when c.user_a_id=actor then c.user_b_id else c.user_a_id end
      left join lateral (select m.id,m.sender_id,m.created_at,m.content,m.is_deleted from public.messages m
        where m.chat_id=c.id and not exists(select from public.hidden_messages h where h.owner=actor and h.message_id=m.id)
        order by m.created_at desc,m.id desc limit 1) last_msg on true
      where actor in (c.user_a_id,c.user_b_id) and c.closed_at is null and not kalya.blocked(actor,p.id)),'[]')
  ) into result;
  return result;
end $$;

do $$ begin
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.hidden_messages;
  end if;
end $$;
notify pgrst,'reload schema';
