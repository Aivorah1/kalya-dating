alter table public.checkout_orders add column last_checked timestamptz;
create index checkout_check_queue on public.checkout_orders(last_checked nulls first) where state in ('pending','captured');
create function public.maintenance_summary() returns jsonb language sql stable as $$
 select jsonb_build_object(
  'Accounts active',(select count(*) from public.profiles where is_active and deleted_at is null),
  'Delivery retries',(select count(*) from public.delivery_queue where attempts>0),
  'Quota counters above limit',(select count(*) from public.quota_usage where "limit">=0 and used>"limit"),
  'Payment orders pending over one day',(select count(*) from public.checkout_orders where state='pending' and created_at<now()-interval '1 day'),
  'Unscanned portraits',(select count(*) from public.pending_profile_photos where not scanned),
  'Escalations awaiting assignment',(select count(*) from public.reports where status='open' and escalated_at is not null and assigned_to is null)
 )
$$;
revoke all on function public.maintenance_summary from public,anon,authenticated;
grant execute on function public.maintenance_summary to service_role;

create function kalya.cleanup_transient() returns void language plpgsql security definer set search_path='' as $$
begin
 delete from public.upload_tickets where expires<=now();
 delete from kalya.request_windows where started<now()-interval '2 minutes';
 delete from kalya.impressions where seen_at<=now()-interval '24 hours';
 update public.call_sessions set status='missed',ended_at=now(),offer_sdp=null,answer_sdp=null
 where status='ringing' and created_at<now()-interval '45 seconds';
end $$;
revoke all on function kalya.cleanup_transient from public,anon,authenticated,service_role;

create function kalya.check_call_start() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform id from public.profiles where id in(new.caller_id,new.callee_id) order by id for update;
 perform kalya.check_chat(new.caller_id,new.chat_id);
 if new.caller_id=new.callee_id or not exists(select from public.chats where id=new.chat_id and new.callee_id in(user_a_id,user_b_id))
 then raise exception 'Call unavailable'; end if;
 return new;
end $$;
create trigger check_call_start before insert on public.call_sessions for each row execute function kalya.check_call_start();
