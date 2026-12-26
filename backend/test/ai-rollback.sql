-- Isolated QA only. Exercise leases and rating cleanup without keeping any changes.
begin;
do $$
declare actor_id uuid; a uuid:=gen_random_uuid(); token uuid:=gen_random_uuid(); before_usage int; today timestamptz:=date_trunc('day',now(),'UTC');
begin
  select id into strict actor_id from kalya.members where plan='premium' limit 1;
  if has_function_privilege('authenticated','public.ai_begin'::regproc,'EXECUTE') or
     has_function_privilege('anon','public.ai_selection'::regproc,'EXECUTE') or
     has_table_privilege('authenticated','public.ai_ratings','SELECT') then raise exception 'access leak'; end if;
  select coalesce(sum(used),0) into before_usage from public.quota_usage
    where user_id=actor_id and period_start=today and quota_type='ai_daily';
  if public.ai_begin(actor_id,a,'personal','groq','fixture',before_usage+1,100,9999999,9999999,9999999)<>'ok'
    then raise exception 'reservation'; end if;
  if public.ai_begin(actor_id,gen_random_uuid(),'personal','groq','fixture',before_usage+1,100,9999999,9999999,9999999)<>'limit'
    then raise exception 'daily cap'; end if;
  insert into public.ai_ratings values(actor_id,token,'personal','en','test','long',now()-interval '31 days');
  update public.ai_requests set created_at=now()-interval '3 minutes' where user_id=actor_id and action_id=a;
  perform public.ai_cleanup();
  if exists(select from public.ai_ratings where reply=token) then raise exception 'retention'; end if;
  if not exists(select from public.ai_requests where action_id=a and status='error' and cost_micro=100)
     then raise exception 'uncertain spend'; end if;
  if public.ai_finish(actor_id,a,'ok',1,2,0,1,1) then raise exception 'late settlement'; end if;
  if now()-today>interval '3 minutes' and not exists(select from public.quota_usage where user_id=actor_id and
    period_start=today and quota_type='ai_daily' and used=before_usage) then raise exception 'refund'; end if;
end $$;
rollback;
