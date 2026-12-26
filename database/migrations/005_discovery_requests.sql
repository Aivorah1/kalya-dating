-- Backend-only matchmaking and consent operations. Keep private attributes in SQL.
create schema if not exists kalya;
revoke all on schema kalya from public, anon, authenticated;
grant usage on schema kalya to service_role;
alter table public.profiles add column interests text[] not null default '{}';
alter table public.discovery_preferences
  add column preferred_min int,
  add column preferred_max int,
  add constraint inside_bounds check (
    (preferred_min is null and preferred_max is null) or
    (preferred_min is not null and preferred_max is not null and
     min_age <= preferred_min and preferred_min <= preferred_max and preferred_max <= max_age));
alter table public.chats add column closed_at timestamptz;
alter table public.connection_requests drop constraint connection_requests_sender_id_recipient_id_key;
-- Resolve any pre-existing crossing requests without creating a chat.
with ranked as (
  select id, row_number() over (partition by least(sender_id,recipient_id),
    greatest(sender_id,recipient_id) order by created_at,id) as pos
  from public.connection_requests where status='pending'
)
update public.connection_requests set status='withdrawn', responded_at=now()
where id in (select id from ranked where pos>1);
create unique index one_pending_pair on public.connection_requests
  (least(sender_id,recipient_id),greatest(sender_id,recipient_id)) where status='pending';

create table kalya.impressions (
  viewer uuid references public.profiles on delete cascade,
  candidate uuid references public.profiles on delete cascade,
  seen_at timestamptz default now() not null,
  skipped boolean default false not null,
  primary key(viewer,candidate)
);
grant select,insert,update,delete on kalya.impressions to service_role;
create index impressions_ttl on kalya.impressions(seen_at);

create function kalya.blocked(a uuid,b uuid) returns boolean language sql stable as $$
  select exists(select from public.blocks where
    (blocker_id=a and blocked_id=b) or (blocker_id=b and blocked_id=a))
$$;
create view kalya.members as
  select p.*,extract(year from age(current_date,p.date_of_birth))::int as years
  from public.profiles p where p.is_active and p.deleted_at is null
    and p.is_email_verified and p.is_age_verified and p.community_accepted_at is not null
    and p.privacy_accepted_at is not null and p.date_of_birth <= current_date - interval '18 years';
grant select on kalya.members to service_role;

-- Return distance in one-year steps from the preferred range, or NULL for a hard exclusion.
create function kalya.distance(d public.discovery_preferences, p kalya.members)
returns integer language sql stable as $$
  select case when p.years between d.min_age and d.max_age and p.gender=any(d.interested_in)
    and (cardinality(d.languages)=0 or p.language=any(d.languages))
    and (cardinality(d.allowed_regions)=0 or exists(
      select from unnest(d.allowed_regions) r where lower(trim(r))=lower(trim(p.broad_region))))
    and (d.age_expansion_enabled or d.preferred_min is null or p.years between d.preferred_min and d.preferred_max)
    then greatest(0,d.preferred_min-p.years,p.years-d.preferred_max) end
$$;

create function kalya.pool(viewer uuid, target uuid default null)
returns table(id uuid, card jsonb, distance int, score int, region text, seen timestamptz)
language sql stable as $$
  select b.id, jsonb_build_object('id',b.id,'display_name',b.display_name,
    'age',case when b.show_age then b.years end,'broad_region',b.broad_region,
    'relationship_intent',b.relationship_intent,'avatar_url',b.avatar_url,
    'languages',array[b.language],'is_age_verified',b.is_age_verified,
    'bio',b.bio,'interests',b.interests),
    kalya.distance(x,b),
    (a.language=b.language)::int + coalesce((a.relationship_intent=b.relationship_intent)::int,0)
      + (a.interests && b.interests)::int + (b.updated_at>now()-interval '7 days')::int,
    b.broad_region, i.seen_at
  from kalya.members a join public.discovery_preferences x on x.user_id=a.id
    join kalya.members b on b.id<>a.id and (target is null or b.id=target)
    join public.discovery_preferences y on y.user_id=b.id
    left join kalya.impressions i on i.viewer=a.id and i.candidate=b.id and i.seen_at>now()-interval '24 hours'
  where a.id=$1 and a.is_discoverable and b.is_discoverable and not coalesce(i.skipped,false)
    and kalya.distance(x,b) is not null and kalya.distance(y,a) is not null
    and not kalya.blocked(a.id,b.id)
    and not exists(select from public.chats where a.id in (user_a_id,user_b_id) and b.id in (user_a_id,user_b_id))
    and not exists(select from public.connection_requests r where
      a.id in (r.sender_id,r.recipient_id) and b.id in (r.sender_id,r.recipient_id)
      and (r.status='accepted' or (r.status='pending' and r.created_at>now()-interval '14 days')
        or (r.status in ('declined','withdrawn') and r.responded_at>now()-interval '24 hours')))
$$;

create function public.discovery_cards(viewer uuid, target uuid, amount int, skip_card boolean)
returns jsonb language plpgsql as $$
declare results jsonb;
begin
  delete from kalya.impressions where seen_at<=now()-interval '24 hours';
  with candidates as (
    select *,row_number() over(partition by region order by distance,score desc,id) as position
    from kalya.pool(viewer,target)
  ), chosen as (
    select * from candidates order by seen nulls first,distance,position,score desc,id
    limit least(50,greatest(1,amount))
  )
  select coalesce(jsonb_agg(card order by seen nulls first,distance,position,score desc,id),'[]') into results from chosen;
  if target is not null or amount=1 then
    insert into kalya.impressions(viewer,candidate,skipped)
      select viewer,(item->>'id')::uuid,skip_card from jsonb_array_elements(results) item
      on conflict on constraint impressions_pkey do update
        set seen_at=now(),skipped=kalya.impressions.skipped or excluded.skipped;
  end if;
  return results;
end $$;

create function kalya.slots(person uuid) returns int language sql stable as $$
  select (case plan when 'free' then 2 when 'elite' then 50 else null end) -
    (select count(*)::int from public.chats where person in (user_a_id,user_b_id)
      and (closed_at is null or closed_at>now()-interval '24 hours'))
    from public.profiles where id=person
$$;

create function public.request_send(actor uuid, target uuid, intro text) returns jsonb language plpgsql as $$
declare r public.connection_requests; midnight timestamptz:=date_trunc('day',now(),'UTC');
begin
  perform id from public.profiles where id in (actor,target) order by id for update;
  if actor=target or kalya.blocked(actor,target) then raise exception 'Profile unavailable'; end if;
  update public.connection_requests set status='expired',responded_at=now()
    where actor in (sender_id,recipient_id) and target in (sender_id,recipient_id)
      and status='pending' and created_at<=now()-interval '14 days';
  select * into r from public.connection_requests where sender_id=actor and recipient_id=target and status='pending';
  if found then return to_jsonb(r); end if;
  if not exists(select from kalya.pool(actor,target)) then raise exception 'Profile unavailable or request already active'; end if;
  insert into public.quota_usage(user_id,quota_type,period_start,period_end,used,"limit")
    values(actor,'requests_daily',midnight,midnight+interval '24 hours',1,10)
    on conflict(user_id,quota_type,period_start) do update set used=quota_usage.used+1
    where quota_usage.used<10;
  if not found then raise exception 'Daily request limit reached. Try again after midnight UTC.'; end if;
  insert into public.connection_requests(sender_id,recipient_id,intro_message)
    values(actor,target,intro) returning * into r;
  return to_jsonb(r);
end $$;

create function public.request_decide(actor uuid, rid uuid, decision text, reason text) returns jsonb language plpgsql as $$
declare r public.connection_requests; c public.chats; a uuid; b uuid;
begin
  select least(sender_id,recipient_id),greatest(sender_id,recipient_id) into a,b
    from public.connection_requests where id=rid and actor=case when decision='withdraw' then sender_id else recipient_id end;
  if not found then raise exception 'Request unavailable' using errcode='42501'; end if;
  perform id from public.profiles where id in (a,b) order by id for update;
  select * into r from public.connection_requests where id=rid for update;
  if decision='accept' and r.status='accepted' and not kalya.blocked(a,b) then
    select * into c from public.chats where connection_request_id=rid and closed_at is null;
    if found then return to_jsonb(r)||jsonb_build_object('chat',c); end if;
  end if;
  if r.status<>'pending' then raise exception 'Request already handled or withdrawn'; end if;
  if r.created_at<=now()-interval '14 days' then raise exception 'Request expired'; end if;
  case decision
    when 'accept' then
      if kalya.blocked(a,b) or (select count(*) from kalya.members where id in (a,b) and is_discoverable)<>2
        then raise exception 'Profile unavailable'; end if;
      if kalya.slots(a)<=0 or kalya.slots(b)<=0 then raise exception 'No available chat slots. Close a chat and wait 24 hours, or check your plan.'; end if;
      insert into public.chats(connection_request_id,user_a_id,user_b_id) values(rid,a,b) returning * into c;
      r.status:='accepted';
    when 'block' then
      insert into public.blocks(blocker_id,blocked_id) values(actor,r.sender_id) on conflict do nothing;
      r.status:='declined';
    when 'report' then
      insert into public.reports(reporter_id,reported_user_id,category,details) values(actor,r.sender_id,'other',reason);
      r.status:='declined';
    when 'decline' then r.status:='declined';
    when 'withdraw' then r.status:='withdrawn';
    else raise exception 'Invalid request action';
  end case;
  update public.connection_requests set status=r.status,responded_at=now() where id=rid returning * into r;
  return to_jsonb(r)||jsonb_build_object('chat',c);
end $$;

create function public.connection_inbox(actor uuid) returns jsonb language plpgsql as $$
declare result jsonb;
begin
  update public.connection_requests set status='expired', responded_at=now()
    where actor in (sender_id,recipient_id) and status='pending' and created_at<=now()-interval '14 days';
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
      'unread',(select count(*) from public.messages m where m.chat_id=c.id and m.sender_id<>actor
        and not m.is_deleted and m.status<>'read')) order by c.updated_at desc)
      from public.chats c join kalya.members p on p.id=case when c.user_a_id=actor then c.user_b_id else c.user_a_id end
      where actor in (c.user_a_id,c.user_b_id) and c.closed_at is null and not kalya.blocked(actor,p.id)),'[]')
  ) into result;
  return result;
end $$;

create function public.close_conversation(actor uuid,cid uuid) returns boolean language plpgsql as $$
begin
  update public.chats set closed_at=now() where id=cid and actor in (user_a_id,user_b_id) and closed_at is null;
  return found;
end $$;

revoke all on function public.discovery_cards,public.request_send,public.request_decide,
  public.connection_inbox,public.close_conversation from public,anon,authenticated;
grant execute on function public.discovery_cards,public.request_send,public.request_decide,
  public.connection_inbox,public.close_conversation to service_role;

-- This restriction also applies to message and profile reads that join chats.
create function public.active_partner(partner uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from kalya.members where id=partner)
    and not kalya.blocked(auth.uid(),partner)
    and exists(select from public.chats c where c.closed_at is null
      and auth.uid() in (c.user_a_id,c.user_b_id) and partner in (c.user_a_id,c.user_b_id)
      and auth.uid()<>partner)
$$;
revoke all on function public.active_partner from public,anon;
grant execute on function public.active_partner to authenticated;
create policy "Active conversations only" on public.chats as restrictive for select to authenticated
  using (closed_at is null and public.active_partner(case when user_a_id=auth.uid() then user_b_id else user_a_id end));

-- NULL represents an uncapped plan.
alter table public.profiles alter column concurrent_chat_slots drop not null;
update public.profiles set concurrent_chat_slots=case plan when 'free' then 2 when 'elite' then 50 end;
do $$ begin
  if to_regclass('public.subscription_plans') is not null then
    alter table public.subscription_plans alter column concurrent_chat_slots drop not null;
    update public.subscription_plans set concurrent_chat_slots=case plan when 'free' then 2 when 'elite' then 50 end;
  end if;
end $$;
