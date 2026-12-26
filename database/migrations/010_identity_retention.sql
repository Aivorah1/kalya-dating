create table public.age_reviews (
 user_id uuid primary key references public.profiles on delete cascade,
 status text not null default 'pending' check(status in ('pending','approved','declined','appealed')),
 requested_at timestamptz not null default now(), decided_at timestamptz, reviewer uuid,
 reference text
);
alter table public.age_reviews enable row level security;
revoke all on public.age_reviews from public,anon,authenticated;
grant select,insert,update on public.age_reviews to service_role;

create function public.review_adult(person uuid,staff uuid,approved boolean,ref text) returns void language plpgsql as $$
begin
 if person=staff or ref is null or length(trim(ref)) not between 4 and 100 or approved is null
   then raise exception 'Review reference required'; end if;
 perform id from public.profiles where id=person and is_active and deleted_at is null
   and date_of_birth<=current_date-interval '18 years' and is_email_verified for update;
 if not found then raise exception 'Profile ineligible'; end if;
 update public.age_reviews set reviewer=staff, reference=ref,decided_at=now(),
   status=case when approved then 'approved' else 'declined' end where user_id=person and status in ('pending','appealed');
 if not found then raise exception 'Review unavailable'; end if;
 update public.profiles set is_age_verified=approved,verification_provider='manual_review' where id=person;
 insert into public.moderation_logs(moderator_id,action,target_type,target_id,details)
 values(staff,'adult_review','user',person,jsonb_build_object('approved',approved));
end $$;
revoke all on function public.review_adult from public,anon,authenticated;
grant execute on function public.review_adult to service_role;

alter table kalya.deletions add column hold boolean not null default false;
create table kalya.retained_records (
 ref uuid primary key default gen_random_uuid(), expires_at timestamptz not null,
 financial jsonb, safety jsonb
);
-- Invoked only by a trusted scheduled operator with approved retention windows.
create function kalya.purge_due(wait_days int,retain_days int) returns int
language plpgsql security definer set search_path='' as $$
declare item record; removed int:=0;
begin
 if wait_days is null or retain_days is null or least(wait_days,retain_days)<0 then raise exception 'Policy required'; end if;
 delete from kalya.retained_records where expires_at<=now();
 for item in select d.account_id as uid from kalya.deletions d join public.profiles p on p.id=d.account_id
   where not d.hold and d.state='queued' and not p.is_active and p.deleted_at is not null
     and d.requested_at<=now()-make_interval(days=>wait_days)
   order by d.requested_at limit 50 for update of d,p skip locked
 loop
   if retain_days>0 then
     insert into kalya.retained_records(expires_at,financial,safety)
     values(now()+make_interval(days=>retain_days),
       (select jsonb_agg(jsonb_build_object('payment',provider_payment_id,'amount',amount_micros,'type',type,'date',created_at))
         from public.billing_transactions where user_id=item.uid),
       (select jsonb_agg(jsonb_build_object('case',id,'category',category,'status',status,'date',created_at))
         from public.reports where reported_user_id=item.uid));
   end if;
   delete from auth.users where id=item.uid;
   delete from kalya.deletions where account_id=item.uid;
   removed:=removed+1;
 end loop;
 return removed;
end $$;
revoke all on function kalya.purge_due from public,anon,authenticated,service_role;
