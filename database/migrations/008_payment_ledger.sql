create table public.checkout_orders (
  id text primary key, user_id uuid not null references public.profiles on delete cascade,
  plan public.subscription_plan not null, amount integer not null check(amount>0),
  payment_id text unique, state text not null default 'pending', created_at timestamptz default now()
);
alter table public.checkout_orders enable row level security;
revoke all on public.checkout_orders from public,anon,authenticated;
grant select,insert,update on public.checkout_orders to service_role;

create function public.settle_order(oid text,pid text,paid integer,refund boolean)
returns jsonb language plpgsql as $$
declare o public.checkout_orders; until_at timestamptz;
begin
  select * into o from public.checkout_orders where id=oid for update;
  if not found or o.amount<>paid or pid is null or (o.payment_id is not null and o.payment_id<>pid)
    then raise exception 'Payment does not match this order'; end if;
  if o.state='refunded' or (o.state='captured' and not refund) then
    return jsonb_build_object('state',o.state,'replayed',true);
  end if;
  perform id from public.profiles where id=o.user_id for update;
  if refund then
    update public.subscriptions set status='refunded' where user_id=o.user_id and provider_subscription_id=oid;
    if found then update public.profiles set plan='free' where id=o.user_id; end if;
    o.state:='refunded';
  else
    until_at:=now()+interval '30 days';
    insert into public.subscriptions(user_id,plan,provider,provider_subscription_id,status,current_period_start,current_period_end)
      values(o.user_id,o.plan,'razorpay',oid,'active',now(),until_at)
      on conflict(user_id) do update set plan=excluded.plan,provider='razorpay',provider_subscription_id=oid,
        current_period_start=now(),current_period_end=until_at,status='active',cancelled_at=null;
    update public.profiles set plan=o.plan where id=o.user_id;
    o.state:='captured';
  end if;
  update public.checkout_orders set payment_id=pid,state=o.state where id=oid;
  insert into public.billing_transactions(user_id,amount_micros,provider,provider_payment_id,type,status,metadata)
    values(o.user_id,paid::bigint*10000,'razorpay',pid,case when refund then 'refund' else 'charge' end,
      'completed',jsonb_build_object('order_id',oid,'plan',o.plan));
  return jsonb_build_object('state',o.state,'replayed',false);
end $$;
revoke all on function public.settle_order from public,anon,authenticated;
grant execute on function public.settle_order to service_role;
