-- Only the authenticated backend can record a no-charge checkout.
-- checkout_orders.amount holds list price for demo orders. The ledger records zero.
create function public.complete_test_checkout(actor uuid,tier public.subscription_plan,expected public.subscription_plan,billing jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 previous public.subscriptions;
 current_tier public.subscription_plan;
 oid text:='demo_'||gen_random_uuid()::text;
 pid text:='demo_'||gen_random_uuid()::text;
 price integer;
 expires timestamptz;
begin
 if tier is null or tier not in ('elite','premium') or expected is null or expected not in ('free','elite')
   or jsonb_typeof(billing) is distinct from 'object' or not (billing ?& array['name','email','address','city','state','pin','country'])
   then raise exception 'Invalid checkout'; end if;
 perform 1 from public.profiles where id=actor and is_active and deleted_at is null for update;
 if not found then raise exception 'Missing member'; end if;
 select * into previous from public.subscriptions where user_id=actor for update;
 current_tier:=public.effective_plan(actor);
 if previous.current_period_end>clock_timestamp() and previous.status in ('active','member_paused') then
   if previous.provider is distinct from 'demo' or previous.status='member_paused'
      then raise exception 'Existing membership'; end if;
   current_tier:=previous.plan;
   if current_tier=tier then
     return jsonb_build_object('plan',tier,'order',previous.provider_subscription_id,'replayed',true);
   end if;
 end if;
 if current_tier is distinct from expected or (current_tier='elite' and (tier<>'premium' or previous.provider is distinct from 'demo'))
   then raise exception 'Refresh plan'; end if;
 if exists(select 1 from public.checkout_orders where user_id=actor and state='pending'
   and created_at>now()-interval '1 day') then raise exception 'Pending checkout'; end if;
 price:=case when tier='premium' then 79900 else 29900 end;
 expires:=now()+interval '30 days';
 insert into public.checkout_orders(id,user_id,plan,amount,payment_id,state) values(oid,actor,tier,price,pid,'captured');
 insert into public.subscriptions(user_id,plan,provider,provider_subscription_id,status,current_period_start,current_period_end)
   values(actor,tier,'demo',oid,'active',now(),expires)
   on conflict(user_id) do update set plan=excluded.plan,provider='demo',provider_subscription_id=oid,
     current_period_start=now(),current_period_end=expires,status='active',cancelled_at=null;
 update public.profiles set plan=tier where id=actor;
 insert into public.billing_transactions(user_id,provider,provider_payment_id,type,status,amount_micros,metadata)
   values(actor,'demo',pid,'charge','completed',0,jsonb_build_object('simulated',true,'plan',tier,'order_id',oid,
     'list_price_paise',price,'billing',billing,'valid_until',expires,'invoice_number','TEST-'||substr(pid,6)));
 return jsonb_build_object('plan',tier,'order',oid,'expires',expires,'replayed',false);
end $$;
revoke all on function public.complete_test_checkout from public,anon,authenticated;
grant execute on function public.complete_test_checkout to service_role;

create function kalya.close_refund_request() returns trigger language plpgsql set search_path='' as $$
begin
 update public.refund_requests set state='processed' where order_id=new.id;
 return new;
end $$;
create trigger close_refund_request after update of state on public.checkout_orders
 for each row when (new.state='refunded') execute function kalya.close_refund_request();
update public.refund_requests r set state='processed' from public.checkout_orders o
 where o.id=r.order_id and o.state='refunded';
notify pgrst,'reload schema';
