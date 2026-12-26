-- Isolated QA only. No real queue items qualify for this 100-year cutoff.
begin;
do $$
declare actor uuid := gen_random_uuid();
begin
 if exists(select from kalya.deletions where requested_at<now()-interval '36500 days') then
   raise exception 'Queue is not isolated';
 end if;
 insert into auth.users(id,raw_user_meta_data,email_confirmed_at)
 values(actor,'{"display_name":"QA Retention","date_of_birth":"1990-01-01"}',now());
 perform public.request_erasure(actor);
 update kalya.deletions set hold=true,requested_at=now()-interval '36501 days' where account_id=actor;
 if kalya.purge_due(36500,1)<>0 then raise exception 'Hold ignored';end if;
 update kalya.deletions set hold=false where account_id=actor;
 if kalya.purge_due(36500,1)<>1 then raise exception 'Purge did not run';end if;
 if exists(select from auth.users where id=actor) then raise exception 'Auth record remains';end if;
end $$;
rollback;
