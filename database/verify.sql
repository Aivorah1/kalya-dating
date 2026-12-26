-- Read-only checks, run in the SQL Editor as project owner.
do $verify$
begin
  if has_function_privilege('authenticated','public.complete_test_checkout(uuid,public.subscription_plan,public.subscription_plan,jsonb)','execute') or
     has_function_privilege('anon','public.complete_test_checkout(uuid,public.subscription_plan,public.subscription_plan,jsonb)','execute') then
    raise exception 'Only the backend may complete a test checkout'; end if;
  if public.kalya_ready() is not true then
    raise exception 'KALYA access, Auth trigger or Realtime check failed';
  end if;
  if exists(select from public.profiles where verification_provider='local_dob' and is_age_verified and deleted_at is null)
    then raise exception 'Local DOB approvals are not valid for a hosted release'; end if;
  if (select count(*) from public.subscription_plans
       where (plan='free' and concurrent_chat_slots=2 and messages_per_day=30)
          or (plan='elite' and concurrent_chat_slots=50 and messages_per_day=500)
          or (plan='premium' and concurrent_chat_slots is null and messages_per_day is null))<>3
    then raise exception 'Plan reference data missing or inconsistent'; end if;
  if has_function_privilege('service_role','kalya.purge_due(integer,integer)','execute') or
     has_function_privilege('service_role','kalya.cleanup_transient()','execute') then
    raise exception 'Scheduled jobs must be restricted to the database owner'; end if;
end $verify$;
select 'KALYA database checks passed' as result;
