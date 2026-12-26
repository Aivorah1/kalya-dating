-- Supabase Auth uses a restricted search path when running signup triggers.
alter function public.handle_new_user() set search_path = pg_catalog, public, extensions;

-- Browser mutations go through authenticated API handlers. Keep realtime reads
-- scoped to eligible participants, including after sign-out or suspension.
revoke all on public.profiles, public.discovery_preferences, public.connection_requests,
  public.chats, public.messages, public.media_attachments, public.blocks, public.reports,
  public.subscriptions, public.billing_transactions, public.quota_usage, public.ai_requests,
  public.moderation_logs, public.ai_companion_sessions, public.ai_companion_messages,
  public.call_sessions, public.call_signaling, public.call_quota_usage
  from public, anon, authenticated;

grant select on public.chats, public.messages, public.call_sessions, public.call_signaling to authenticated;
grant select (id, display_name, avatar_url) on public.profiles to authenticated;

create function public.eligible_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join auth.sessions s on s.user_id = p.id
    join auth.users u on u.id = p.id
    where p.id = auth.uid() and s.id = (auth.jwt()->>'session_id')::uuid
      and p.is_active and p.is_age_verified and p.deleted_at is null
      and u.email_confirmed_at is not null
  );
$$;
revoke all on function public.eligible_session() from public;
grant execute on function public.eligible_session() to authenticated;

drop policy "Public fields visible to authenticated users" on public.profiles;
create policy "Only chat partners can read display fields" on public.profiles
  for select to authenticated using (
    is_active and deleted_at is null and exists (
      select 1 from public.chats c where
      (c.user_a_id = auth.uid() and c.user_b_id = profiles.id)
      or (c.user_b_id = auth.uid() and c.user_a_id = profiles.id)
    )
  );

create policy "Eligible profile reads" on public.profiles as restrictive
  for select to authenticated using ((select public.eligible_session()));
create policy "Eligible chat reads" on public.chats as restrictive
  for select to authenticated using ((select public.eligible_session()));
create policy "Eligible message reads" on public.messages as restrictive
  for select to authenticated using ((select public.eligible_session()));
create policy "Eligible call reads" on public.call_sessions as restrictive
  for select to authenticated using ((select public.eligible_session()));
create policy "Eligible signaling reads" on public.call_signaling as restrictive
  for select to authenticated using ((select public.eligible_session()));

-- Mirror provider confirmation for onboarding and accounts registered before migration.
create function public.sync_email_verified() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set is_email_verified = new.email_confirmed_at is not null where id = new.id;
  return new;
end;
$$;
create trigger sync_email_verified after insert or update of email_confirmed_at on auth.users
  for each row execute function public.sync_email_verified();
update public.profiles p set is_email_verified = u.email_confirmed_at is not null
  from auth.users u where p.id = u.id;
