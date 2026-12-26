-- Local QA only. Run inside a single transaction, no lasting test records.
begin;
set local role service_role;
do $$
declare
  member_id uuid; token uuid:=gen_random_uuid(); today timestamptz:=date_trunc('day',now(),'UTC');
  tally jsonb; day_base bigint; month_base bigint; step int;
begin
  if not (select relrowsecurity from pg_class where oid='kalya.ai_spend_alerts'::regclass)
    then raise exception 'Alert table RLS missing'; end if;
  if has_function_privilege('authenticated','public.ai_spend_status'::regproc,'execute')
    or has_function_privilege('anon','public.ai_spend_status'::regproc,'execute')
    then raise exception 'Access leaked'; end if;
  select id into strict member_id from kalya.members limit 1;
  tally:=public.ai_spend_status(9999999999,9999999999);
  day_base:=(tally->0->>'amount')::bigint;
  month_base:=(tally->1->>'amount')::bigint;
  if greatest(day_base,month_base)>6800000 then raise exception 'Use a clean test database'; end if;
  insert into public.ai_requests(user_id,context,provider,action_id,cost_micro,status)
    values(member_id,'personal','fixture',token,0,'pending');
  foreach step in array array[69,70,89,90,99,100] loop
    update public.ai_requests set cost_micro=step*100000-day_base where action_id=token;
    tally:=public.ai_spend_status(10000000,50000000);
    if (tally->0->>'level')::int<>(case when step=100 then 100 when step>=90 then 90 when step>=70 then 70 else 0 end)
      or (tally->0->>'fresh')::boolean<>(step in (70,90,100))
      or (tally->1->>'level')::int<>0 then raise exception 'Unexpected alert %',tally; end if;
    if (public.ai_spend_status(10000000,50000000)->0->>'fresh')::boolean then raise exception 'Duplicate'; end if;
  end loop;
  update public.ai_requests set cost_micro=9000000-month_base where action_id=token;
  tally:=public.ai_spend_status(50000000,10000000);
  if (tally->1->>'level')::int<>90 or not (tally->1->>'fresh')::boolean then raise exception 'Monthly alert missing'; end if;
  raise notice 'PASS: service access, daily thresholds, monthly separation, deduplication';
end $$;
rollback;
