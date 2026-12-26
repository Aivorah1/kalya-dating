-- Text sends, idempotency and daily usage commit in one transaction.
alter table public.messages add column client_id uuid;
create unique index messages_retry on public.messages(sender_id,client_id);
create index messages_burst on public.messages(sender_id,created_at);
alter table public.profiles alter column messages_per_day drop not null,
  alter column messages_per_day set default 30;

create function kalya.plan_defaults() returns trigger language plpgsql as $$
begin
  new.concurrent_chat_slots:=case new.plan when 'free' then 2 when 'elite' then 50 end;
  new.messages_per_day:=case new.plan when 'free' then 30 when 'elite' then 500 end;
  return new;
end $$;
create trigger set_plan_defaults before insert or update of plan on public.profiles
  for each row execute function kalya.plan_defaults();
update public.profiles set plan=plan;
do $$ begin
  if to_regclass('public.subscription_plans') is not null then
    alter table public.subscription_plans alter column messages_per_day drop not null;
    update public.subscription_plans set messages_per_day=case plan when 'free' then 30 when 'elite' then 500 end;
  end if;
  if exists(select from pg_publication where pubname='supabase_realtime' and not puballtables)
     and not exists(select from pg_publication_tables where pubname='supabase_realtime'
       and schemaname='public' and tablename='messages') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

create function kalya.current_plan(actor uuid) returns public.subscription_plan language sql stable as $$
  select case when s.id is not null and (s.status<>'active' or s.current_period_end<=now()
    or s.current_period_start>now() or s.plan<>p.plan) then 'free'::public.subscription_plan else p.plan end
    from public.profiles p left join public.subscriptions s on s.user_id=p.id where p.id=actor
$$;
create or replace function kalya.slots(person uuid) returns int language sql stable as $$
  select greatest(0,(case kalya.current_plan(person) when 'free' then 2 when 'elite' then 50 end) -
    (select count(*)::int from public.chats where person in (user_a_id,user_b_id)
      and (closed_at is null or closed_at>now()-interval '24 hours')))
    where kalya.current_plan(person)<>'premium'
$$;

create function public.message_quota(actor uuid) returns jsonb language sql stable as $$
  with usage as (
    select case kalya.current_plan(actor) when 'free' then 30 when 'elite' then 500 end as cap,
      coalesce((select used from public.quota_usage where user_id=actor and quota_type='messages_daily'
      and period_start=date_trunc('day',now(),'UTC')),0) as used
  )
  select jsonb_build_object('limit',cap,'used',used,'allowed',cap is null or used<cap,
    'messagesRemaining',case when cap is not null then greatest(0,cap-used) end,
    'resetsAt',date_trunc('day',now(),'UTC')+interval '24 hours') from usage
$$;

create function kalya.check_chat(actor uuid,cid uuid) returns void language plpgsql as $$
declare c public.chats;
begin
  select * into c from public.chats where id=cid and actor in (user_a_id,user_b_id) and closed_at is null for share;
  if not found or kalya.blocked(c.user_a_id,c.user_b_id) or
      (select count(*) from kalya.members where id in (c.user_a_id,c.user_b_id))<>2
    then raise exception 'Conversation unavailable' using errcode='42501'; end if;
end $$;

create function public.message_send(actor uuid,cid uuid,body text,nonce uuid) returns jsonb language plpgsql as $$
declare m public.messages; midnight timestamptz:=date_trunc('day',now(),'UTC'); cap int;
begin
  -- Serialize sends across the sender's chats and avoid lock upgrades on simultaneous replies.
  perform id from public.profiles where id=actor for update;
  perform id from public.chats where id=cid and actor in (user_a_id,user_b_id) for update;
  perform kalya.check_chat(actor,cid);
  select * into m from public.messages where sender_id=actor and client_id=nonce;
  if found then
    if m.chat_id<>cid or m.content<>body or m.is_deleted then raise exception 'This retry key was already used'; end if;
    return to_jsonb(m);
  end if;
  if length(trim(body))=0 or length(body)>10000 or nonce is null then raise exception 'Invalid message'; end if;
  cap:=(public.message_quota(actor)->>'limit')::int;
  if (select count(*) from public.messages where sender_id=actor and created_at>now()-interval '10 seconds')>=15
    then raise exception 'rate_limited'; end if;
  insert into public.quota_usage(user_id,quota_type,period_start,period_end,used,"limit")
    values(actor,'messages_daily',midnight,midnight+interval '24 hours',1,coalesce(cap,-1))
    on conflict(user_id,quota_type,period_start) do update set used=quota_usage.used+1,"limit"=excluded."limit"
    where cap is null or quota_usage.used<cap;
  if not found then raise exception 'quota_exceeded'; end if;
  insert into public.messages(chat_id,sender_id,content,client_id) values(cid,actor,body,nonce) returning * into m;
  update public.chats set updated_at=now() where id=cid;
  return to_jsonb(m);
end $$;

create function public.message_page(actor uuid,cid uuid,amount int,older uuid)
returns jsonb language plpgsql as $$
declare result jsonb;
begin
  perform kalya.check_chat(actor,cid);
  select coalesce(jsonb_agg(m order by created_at,id),'[]') into result from (
    select id,chat_id,sender_id,case when is_deleted then '' else content end as content,status,is_deleted,created_at,updated_at from public.messages
    where chat_id=cid and (older is null or (created_at,id)<(
      select created_at,id from public.messages where chat_id=cid and id=older))
    order by created_at desc,id desc limit least(100,greatest(1,amount))
  ) m;
  return result;
end $$;

create function public.message_change(actor uuid,cid uuid,mid uuid,operation text)
returns jsonb language plpgsql as $$
declare m public.messages;
begin
  perform kalya.check_chat(actor,cid);
  if operation='delete' then
    update public.messages set is_deleted=true,content='' where id=mid and chat_id=cid and sender_id=actor returning * into m;
  elsif operation in ('read','delivered') then
    update public.messages set status=case when status='read' then status else operation::public.message_status end
      where id=mid and chat_id=cid and sender_id<>actor and not is_deleted returning * into m;
  end if;
  if m.id is null then raise exception 'Message unavailable' using errcode='42501'; end if;
  return to_jsonb(m);
end $$;
revoke all on function public.message_send,public.message_quota,public.message_page,public.message_change from public,anon,authenticated;
grant execute on function public.message_send,public.message_quota,public.message_page,public.message_change to service_role;
-- Preserve previously soft-deleted data while keeping its contents private.
create policy "Only empty tombstones" on public.messages as restrictive for select to authenticated
  using (not is_deleted or content='');

create function public.effective_plan(actor uuid) returns public.subscription_plan
language sql stable as $$ select kalya.current_plan(actor) $$;
revoke all on function public.effective_plan from public,anon,authenticated;
grant execute on function public.effective_plan to service_role;
notify pgrst,'reload schema';
