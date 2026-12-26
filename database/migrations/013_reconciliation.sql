alter table public.checkout_orders add column refunded_paise int not null default 0 check(refunded_paise between 0 and amount);
update public.checkout_orders set refunded_paise=amount where state='refunded';
create function public.reconcile_payment(oid text,pid text,paid int,total_refund int)
returns jsonb language plpgsql as $$
declare o public.checkout_orders; difference int; result jsonb;
begin
 select * into o from public.checkout_orders where id=oid for update;
 if not found or pid is null or paid<>o.amount or total_refund not between 0 and paid
   or (o.payment_id is not null and o.payment_id<>pid) then raise exception 'Payment mismatch'; end if;
 if o.state='refunded' then return jsonb_build_object('state','refunded','replayed',true); end if;
 result:=public.settle_order(oid,pid,paid,false);
 difference:=total_refund-o.refunded_paise;
 if difference>0 then
   insert into public.billing_transactions(user_id,amount_micros,provider,provider_payment_id,type,status,metadata)
   values(o.user_id,difference::bigint*10000,'razorpay',pid,'refund','completed',
     jsonb_build_object('order_id',oid,'plan',o.plan,'cumulative_paise',total_refund));
   update public.checkout_orders set refunded_paise=total_refund,
     state=case when total_refund=paid then 'refunded' else 'captured' end where id=oid;
   if total_refund=paid then
     update public.subscriptions set status='refunded' where user_id=o.user_id and provider_subscription_id=oid;
     if found then update public.profiles set plan='free' where id=o.user_id; end if;
   end if;
   return jsonb_build_object('state',case when total_refund=paid then 'refunded' else 'captured' end,'replayed',false);
 end if;
 return result;
end $$;
revoke all on function public.reconcile_payment from public,anon,authenticated;
grant execute on function public.reconcile_payment to service_role;
create table public.refund_requests(
 order_id text primary key references public.checkout_orders on delete cascade,
 reason text not null check(length(reason) between 3 and 500),
 requested_at timestamptz not null default now(),
 state text not null default 'requested' check(state in ('requested','reviewing','declined','processed'))
);
alter table public.refund_requests enable row level security;
revoke all on public.refund_requests from public,anon,authenticated;
grant select,insert,update on public.refund_requests to service_role;
