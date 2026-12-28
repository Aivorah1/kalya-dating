-- Preserve existing sharing until a member changes their pending-request preferences.
alter table public.profiles add column request_fields text[] not null
  default array['photo','age','region','bio','intent','languages','interests']
  check (request_fields <@ array['photo','age','region','bio','intent','languages','interests']
    and cardinality(request_fields)<=7);

-- The discovery pool excludes pending pairs. Share only public profile fields with the two participants.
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
      'broad_region',case when p.is_discoverable and 'region'=any(pref.request_fields) then p.broad_region end,
      'is_age_verified',p.is_discoverable and 'age'=any(pref.request_fields) and p.is_age_verified,
      'limited',cardinality(pref.request_fields)<7,
      'available',p.is_discoverable,
      'avatar_url',case when p.is_discoverable and 'photo'=any(pref.request_fields) then p.avatar_url end,
      'age',case when p.is_discoverable and 'age'=any(pref.request_fields) and p.show_age then p.years end,
      'bio',case when p.is_discoverable and 'bio'=any(pref.request_fields) then p.bio end,
      'relationship_intent',case when p.is_discoverable and 'intent'=any(pref.request_fields) then p.relationship_intent end,
      'languages',case when p.is_discoverable and 'languages'=any(pref.request_fields) then array[p.language] else array[]::text[] end,
      'interests',case when p.is_discoverable and 'interests'=any(pref.request_fields) then p.interests else array[]::text[] end) as partner
    from public.connection_requests r join kalya.members p
      on p.id=case when r.sender_id=actor then r.recipient_id else r.sender_id end
    join public.profiles pref on pref.id=p.id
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

create or replace function public.view_portrait(actor uuid,item uuid) returns text language sql as $$
  select p.jpeg from kalya.portraits p join public.profiles u on p.owner_id=u.id
  where p.revision=item and u.avatar_url='/portrait/'||item and u.deleted_at is null and (
    p.owner_id=actor or exists(select from kalya.pool(actor,p.owner_id)) or (
      not kalya.blocked(actor,p.owner_id) and exists(select from kalya.members where id=p.owner_id)
      and (exists(select from public.chats where actor in(user_a_id,user_b_id)
        and p.owner_id in(user_a_id,user_b_id) and closed_at is null)
      or (u.is_discoverable and 'photo'=any(u.request_fields) and exists(select from kalya.members where id=actor)
        and exists(select from public.connection_requests r
          where r.status='pending' and r.created_at>now()-interval '14 days'
          and ((r.sender_id=actor and r.recipient_id=p.owner_id)
            or (r.sender_id=p.owner_id and r.recipient_id=actor)))))
    )
  )
$$;
notify pgrst,'reload schema';
