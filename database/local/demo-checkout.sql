-- Local QA only. Intentionally excluded from hosted migrations and install bundle.
begin;
create or replace function public.demo_checkout(actor uuid,tier public.subscription_plan,price integer,expected public.subscription_plan)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  oid text:='demo_'||gen_random_uuid()::text;
  pid text:='demo_'||gen_random_uuid()::text;
  current_tier public.subscription_plan;
begin
  if tier is null or tier not in ('elite','premium') or price is null or price<=0 then
    raise exception 'Invalid demo plan';
  end if;
  perform 1 from public.profiles where id=actor for update;
  if not found then raise exception 'Member unavailable'; end if;
  current_tier:=public.effective_plan(actor);
  if current_tier=tier then return jsonb_build_object('plan',tier,'replayed',true); end if;
  if current_tier is distinct from expected then raise exception 'Refresh current plan'; end if;
  insert into public.checkout_orders(id,user_id,plan,amount) values(oid,actor,tier,price);
  perform public.settle_order(oid,pid,price,false);
  update public.subscriptions set provider='demo' where user_id=actor and provider_subscription_id=oid;
  update public.billing_transactions set provider='demo',amount_micros=0,
    metadata=metadata||jsonb_build_object('simulated',true,'list_price_paise',price)
    where user_id=actor and provider_payment_id=pid;
  return jsonb_build_object('plan',tier,'order',oid,'payment',pid,'replayed',false);
end $$;
revoke all on function public.demo_checkout from public,anon,authenticated;
grant execute on function public.demo_checkout to service_role;
notify pgrst,'reload schema';
commit;
