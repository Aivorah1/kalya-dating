-- A suspension appeal is separate from the reporter's appeal of a case outcome.
create table public.suspension_appeals (
  id uuid primary key default gen_random_uuid(),
  target uuid not null references public.profiles(id) on delete cascade,
  imposed_by uuid not null, proposed_by uuid, reason text,
  statement text check (char_length(statement) between 10 and 1000),
  submitted_at timestamptz, decided_by uuid, restored boolean,
  closed_at timestamptz
);
alter table public.suspension_appeals enable row level security;
revoke all on public.suspension_appeals from public,anon,authenticated;
grant select,insert,update on public.suspension_appeals to service_role;
create unique index one_current_suspension on public.suspension_appeals(target) where closed_at is null;

create function kalya.track_suspension() returns trigger language plpgsql security definer set search_path='' as $$
declare proposal public.suspension_reviews;
begin
 if tg_table_name='profiles' then
   update public.suspension_appeals set closed_at=now() where target=new.id and closed_at is null;
   return new;
 end if;
 if new.action='suspension_decision' then
   if new.details->>'approved' is distinct from 'true' then return new; end if;
   select * into strict proposal from public.suspension_reviews where id=(new.details->>'proposal')::uuid and target=new.target_id;
 end if;
 perform 1 from public.profiles where id=new.target_id and not is_active and deleted_at is null for update;
 if found then
   update public.suspension_appeals set closed_at=now() where target=new.target_id and closed_at is null;
   insert into public.suspension_appeals(target,imposed_by,proposed_by,reason)
   values(new.target_id,new.moderator_id,proposal.proposed_by,coalesce(proposal.reason,new.details->>'reason'));
 end if;
 return new;
end $$;
revoke all on function kalya.track_suspension() from public,anon,authenticated;
create trigger suspension_logged after insert on public.moderation_logs
 for each row when (new.action in ('suspend_user','suspension_decision')) execute function kalya.track_suspension();
create trigger suspension_changed after update of is_active,suspended_until,deleted_at on public.profiles
 for each row when (new.is_active or new.deleted_at is not null or old.suspended_until is distinct from new.suspended_until)
 execute function kalya.track_suspension();

create function public.review_suspension_appeal(item uuid, staff uuid, restore boolean) returns void language plpgsql set search_path='' as $$
declare person uuid;
begin
 select p.id into strict person from public.profiles p join public.suspension_appeals a on a.target=p.id
 where a.id=item and not p.is_active and p.deleted_at is null and (p.suspended_until is null or p.suspended_until>now()) for update of p;
 update public.suspension_appeals set decided_by=staff,restored=restore,closed_at=now()
 where id=item and closed_at is null and submitted_at is not null and restore is not null
 and staff<>target and staff<>imposed_by and staff is distinct from proposed_by;
 if not found then raise exception 'Independent review required'; end if;
 if restore then update public.profiles set is_active=true,suspended_until=null where id=person; end if;
 insert into public.moderation_logs(moderator_id,action,target_type,target_id,details)
 values(staff,'suspension_appeal','user',person,jsonb_build_object('restored',restore,'appeal',item));
end $$;
revoke all on function public.review_suspension_appeal from public,anon,authenticated;
grant execute on function public.review_suspension_appeal to service_role;
notify pgrst,'reload schema';
