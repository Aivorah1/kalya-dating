-- Private queues and service-only entry points. Never expose raw uploads to members.
create table kalya.request_windows (
 fingerprint text primary key, started timestamptz not null, hits int not null
);
create index request_windows_expiry on kalya.request_windows(started);
grant select,insert,update,delete on kalya.request_windows to service_role;
create function public.traffic_allowed(fingerprint text, ceiling int) returns boolean language plpgsql as $$
declare hits_now int;
begin
 delete from kalya.request_windows where started < now()-interval '2 minutes';
 insert into kalya.request_windows as w values(fingerprint,now(),1)
 on conflict on constraint request_windows_pkey do update set
 hits=case when w.started<=now()-interval '1 minute' then 1 else w.hits+1 end,
 started=case when w.started<=now()-interval '1 minute' then now() else w.started end
 returning hits into hits_now;
 return hits_now<=ceiling;
end $$;

-- Stable, bounded keyset for the API. Feed order remains independent of plan.
create function public.discovery_page(actor uuid, after_id uuid, amount int, region_filter text, lang text)
returns jsonb language sql as $$
 with ranked as (
  select *,row_number() over(partition by region order by distance,score desc,id) as pos
  from kalya.pool(actor,null)
  where (region_filter is null or region=region_filter) and (lang is null or (card->'languages') ? lang)
 ), ordered as (
  select *,row_number() over(order by seen nulls first,distance,pos,score desc,id) as n from ranked
 ), page as (
  select * from ordered where after_id is null or n>(select n from ordered where id=after_id)
  order by n limit least(51,amount+1)
 ) select coalesce(jsonb_agg(card order by n),'[]') from page
$$;

create function kalya.end_blocked_calls() returns trigger language plpgsql security definer set search_path='' as $$
begin
 update public.call_sessions set status='ended',ended_at=now(),offer_sdp=null,answer_sdp=null
 where status in ('ringing','accepted','connected') and
 ((caller_id=new.blocker_id and callee_id=new.blocked_id) or (callee_id=new.blocker_id and caller_id=new.blocked_id));
 return new;
end $$;
create trigger end_blocked_calls after insert on public.blocks for each row execute function kalya.end_blocked_calls();
alter table public.reports add column client_key uuid, add unique(reporter_id,client_key);

alter table public.profiles add column ai_sharing boolean not null default true,
 add column personal_history boolean not null default false;
create table public.personal_turns (
 id uuid primary key default gen_random_uuid(), user_id uuid references public.profiles(id) on delete cascade not null,
 question text not null, answer text not null, created_at timestamptz not null default now()
);
alter table public.personal_turns enable row level security;
revoke all on public.personal_turns from public,anon,authenticated;
grant select,insert,delete on public.personal_turns to service_role;
create index personal_turns_user on public.personal_turns(user_id,created_at desc);
create function public.personal_record(actor uuid, question text, answer text) returns void language plpgsql as $$
begin
 perform id from public.profiles where id=actor and personal_history and deleted_at is null for update;
 if not found then return; end if;
 insert into public.personal_turns(user_id,question,answer) values(actor,question,answer);
 delete from public.personal_turns where id in
 (select id from public.personal_turns where user_id=actor order by created_at desc offset 50);
end $$;
create function kalya.clear_history() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not new.personal_history or new.deleted_at is not null then delete from public.personal_turns where user_id=new.id; end if;
 if not new.companion_history or new.deleted_at is not null then delete from public.ai_companion_sessions where user_id=new.id; end if;
 return new;
end $$;
create trigger clear_history after update of personal_history,companion_history,deleted_at on public.profiles
 for each row execute function kalya.clear_history();

alter table public.pending_profile_photos add column revision uuid not null default gen_random_uuid(),
 add column scanned boolean not null default false;
create table kalya.portraits (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 revision uuid unique not null, jpeg text not null
);
create table kalya.review_events (
 staff uuid, item uuid, action text, happened_at timestamptz default now()
);
grant select,insert,update,delete on kalya.portraits to service_role;
grant insert on kalya.review_events to service_role;
create function public.photo_review(staff uuid, item uuid, decision boolean) returns void language plpgsql as $$
declare p public.pending_profile_photos;
begin
 select * into p from public.pending_profile_photos where revision=item and scanned and user_id<>staff for update;
 if not found then raise exception 'Photo unavailable'; end if;
 if decision then
   insert into kalya.portraits values(p.user_id,item,p.jpeg_base64)
   on conflict(owner_id) do update set revision=excluded.revision,jpeg=excluded.jpeg;
   update public.profiles set avatar_url='/portrait/'||item where id=p.user_id and deleted_at is null;
 end if;
 insert into kalya.review_events values(staff,item,case when decision then 'approved' else 'rejected' end,now());
 delete from public.pending_profile_photos where revision=item;
end $$;
create function public.view_portrait(actor uuid,item uuid) returns text language sql as $$
 select p.jpeg from kalya.portraits p join public.profiles u on p.owner_id=u.id
 where p.revision=item and u.avatar_url='/portrait/'||item and u.deleted_at is null and
 (p.owner_id=actor or exists(select from kalya.pool(actor,p.owner_id)) or
 (not kalya.blocked(actor,p.owner_id) and exists(select from kalya.members where id=p.owner_id)
 and exists(select from public.chats where actor in(user_a_id,user_b_id) and p.owner_id in(user_a_id,user_b_id) and closed_at is null)))
$$;
create function kalya.remove_portrait() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from kalya.portraits where owner_id=new.id and (new.deleted_at is not null or new.avatar_url is distinct from '/portrait/'||revision);
 return new;
end $$;
create trigger remove_portrait after update of avatar_url,deleted_at on public.profiles for each row execute function kalya.remove_portrait();

create table public.upload_tickets (
 id uuid primary key default gen_random_uuid(), actor uuid references public.profiles(id) on delete cascade not null,
 cid uuid references public.chats(id) on delete cascade not null, mime text not null, bytes int not null,
 expires timestamptz not null default now()+interval '10 minutes', checksum text, payload text, result uuid
);
alter table public.upload_tickets enable row level security;
revoke all on public.upload_tickets from public,anon,authenticated;
grant select,insert,update,delete on public.upload_tickets to service_role;
create index tickets_expiry on public.upload_tickets(expires);
create function public.begin_upload(person uuid, room uuid, format text, size_bytes int) returns uuid language plpgsql as $$
declare ticket uuid; cap int;
begin
 delete from public.upload_tickets where expires<now();
 perform id from public.profiles where id=person for update;
 perform kalya.check_chat(person,room);
 cap:=case kalya.current_plan(person) when 'free' then 10 when 'elite' then 20 else 1000 end;
 if (select count(*) from public.upload_tickets where actor=person and result is null)>=3 or
 (select count(*) from public.media_attachments where sender_id=person and scan_status in ('clean','pending')
 and (cap=10 or created_at>=date_trunc('day',now(),'UTC')))>=cap then raise exception 'Attachment limit reached'; end if;
 insert into public.upload_tickets(actor,cid,mime,bytes) values(person,room,format,size_bytes) returning id into ticket;
 return ticket;
end $$;
create function public.commit_upload(person uuid,ticket uuid,digest text,kind public.media_type,format text,normalized text)
returns uuid language plpgsql as $$
declare t public.upload_tickets; aid uuid;
begin
 select * into t from public.upload_tickets where actor=person and id=ticket and checksum=digest and expires>now() for update;
 if not found then raise exception 'Upload unavailable'; end if;
 if t.result is not null then return t.result; end if;
 aid:=public.hold_upload(person,t.cid,kind,format,octet_length(decode(normalized,'base64')),normalized);
 update public.upload_tickets set result=aid,payload=null where id=ticket;
 return aid;
end $$;
revoke all on function public.begin_upload,public.commit_upload,public.traffic_allowed,public.discovery_page,
 public.personal_record,public.photo_review,public.view_portrait from public,anon,authenticated;
grant execute on function public.begin_upload,public.commit_upload,public.traffic_allowed,public.discovery_page,
 public.personal_record,public.photo_review,public.view_portrait to service_role;

alter table public.discovery_preferences add column intent public.relationship_intent;
create or replace function kalya.distance(d public.discovery_preferences, p kalya.members)
returns integer language sql stable as $$
  select case when p.years between d.min_age and d.max_age and p.gender=any(d.interested_in)
    and (d.intent is null or p.relationship_intent=d.intent)
    and (cardinality(d.languages)=0 or p.language=any(d.languages))
    and (cardinality(d.allowed_regions)=0 or exists(
      select from unnest(d.allowed_regions) r where lower(trim(r))=lower(trim(p.broad_region))))
    and (d.age_expansion_enabled or d.preferred_min is null or p.years between d.preferred_min and d.preferred_max)
    then greatest(0,d.preferred_min-p.years,p.years-d.preferred_max) end
$$;


alter table public.reports add column escalated_at timestamptz;
create function public.escalate_report(staff uuid,item uuid,reason text) returns void language plpgsql as $$
begin
 update public.reports set escalated_at=now(),assigned_to=null,status='open'
 where id=item and assigned_to=staff and status in ('open','in_progress');
 if not found then raise exception 'Assignment required'; end if;
 insert into public.moderation_logs(moderator_id,action,target_type,target_id,details)
 values(staff,'escalate','report',item,jsonb_build_object('reason',reason));
end $$;
create table public.suspension_reviews(
 id uuid primary key default gen_random_uuid(), target uuid not null references public.profiles on delete cascade,
 proposed_by uuid not null references public.profiles on delete cascade, reason text not null,
 hours int, requested_at timestamptz default now(), decided_at timestamptz, approved boolean, decided_by uuid
);
alter table public.suspension_reviews enable row level security;
revoke all on public.suspension_reviews from public,anon,authenticated;
grant insert,select,update on public.suspension_reviews to service_role;
create unique index suspension_pending on public.suspension_reviews(target) where decided_at is null;
create function public.decide_suspension(staff uuid,item uuid,decision boolean) returns void language plpgsql as $$
declare proposal public.suspension_reviews;
begin
 update public.suspension_reviews set decided_at=now(),approved=decision,decided_by=staff
 where id=item and decided_at is null and staff not in(target,proposed_by) returning * into proposal;
 if not found then raise exception 'Independent decision required'; end if;
 if decision then
   update public.profiles set is_active=false,suspended_until=now()+make_interval(hours=>proposal.hours)
   where id=proposal.target and deleted_at is null;
 end if;
 insert into public.moderation_logs(moderator_id,action,target_type,target_id,details)
 values(staff,'suspension_decision','user',proposal.target,jsonb_build_object('approved',decision,'proposal',item));
end $$;
revoke all on function public.escalate_report,public.decide_suspension from public,anon,authenticated;
grant execute on function public.escalate_report,public.decide_suspension to service_role;
