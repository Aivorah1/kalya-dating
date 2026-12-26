alter table public.profiles add column suspended_until timestamptz;
create table kalya.deletions (
  account_id uuid primary key, requested_at timestamptz not null default now(),
  state text not null default 'queued'
);
create function public.request_erasure(actor uuid) returns void language plpgsql security definer set search_path='' as $$
begin
  update public.profiles set is_discoverable=false,is_active=false,deleted_at=now() where id=actor;
  insert into kalya.deletions(account_id) values(actor) on conflict do nothing;
  delete from auth.sessions where user_id=actor;
end $$;
revoke all on function public.request_erasure from public,anon,authenticated;
grant execute on function public.request_erasure to service_role;

create function public.restore_expired(actor uuid) returns boolean language plpgsql as $$
begin
  update public.profiles set is_active=true,suspended_until=null where id=actor
    and deleted_at is null and suspended_until<=now() and not is_active;
  return found;
end $$;
revoke all on function public.restore_expired from public,anon,authenticated;
grant execute on function public.restore_expired to service_role;
