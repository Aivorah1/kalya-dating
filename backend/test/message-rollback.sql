-- Run only on a local test database. No rows or constraints survive the test.
begin;
alter table public.messages add constraint simulate_storage_failure
  check (content <> 'qa_force_rollback_4829') not valid;

do $$
declare a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); r uuid; c uuid;
  nonce uuid:=gen_random_uuid();
begin
  insert into auth.users(id,raw_user_meta_data,email_confirmed_at) values
    (a,'{"display_name":"QA First","date_of_birth":"1990-01-01"}',now()),
    (b,'{"display_name":"QA Second","date_of_birth":"1990-01-01"}',now());
  update public.profiles set is_age_verified=true,is_email_verified=true,
    privacy_accepted_at=now(),community_accepted_at=now() where id in (a,b);
  insert into public.connection_requests(sender_id,recipient_id,status) values(a,b,'accepted') returning id into r;
  insert into public.chats(user_a_id,user_b_id,connection_request_id) values(a,b,r) returning id into c;
  begin
    perform public.message_send(a,c,'qa_force_rollback_4829',nonce);
    raise exception 'Expected failed insert';
  exception when check_violation then null;
  end;
  if (public.message_quota(a)->>'used')::int<>0 or exists(select from public.messages where chat_id=c)
    then raise exception 'Failure was charged or stored'; end if;
  perform public.message_send(a,c,'Retry',nonce);
  perform public.message_send(a,c,'Retry',nonce);
  if (public.message_quota(a)->>'used')::int<>1 or (select count(*) from public.messages where chat_id=c)<>1
    then raise exception 'Retry did not commit exactly once'; end if;
end $$;
rollback;
