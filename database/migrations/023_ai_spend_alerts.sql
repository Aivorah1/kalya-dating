-- Aggregate only. One event per threshold and UTC window, shared across API replicas.
create table kalya.ai_spend_alerts (
  scope text not null check(scope in ('day','month')),
  starts timestamptz not null,
  threshold int not null check(threshold in (70,90,100)),
  amount numeric not null,
  budget bigint not null,
  created_at timestamptz not null default now(),
  primary key(scope,starts,threshold)
);
alter table kalya.ai_spend_alerts enable row level security;
revoke all on kalya.ai_spend_alerts from public,anon,authenticated;
grant select,insert on kalya.ai_spend_alerts to service_role;

create function public.ai_spend_status(day_budget bigint,month_budget bigint)
returns jsonb language plpgsql set search_path='' as $$
declare
  d timestamptz:=date_trunc('day',now(),'UTC');
  m timestamptz:=date_trunc('month',now(),'UTC');
  daily numeric; monthly numeric; w record; level int; inserted boolean;
  result jsonb:='[]';
begin
  if day_budget is null or month_budget is null or least(day_budget,month_budget)<=0 then
    raise exception 'Invalid AI budget';
  end if;
  select coalesce(sum(cost_micro) filter(where created_at>=d),0),coalesce(sum(cost_micro),0)
    into daily,monthly from public.ai_requests
    where created_at>=m and cost_micro is not null;
  for w in select * from (values ('day',d,daily,day_budget),('month',m,monthly,month_budget))
      as periods(scope,starts,amount,budget) loop
    level:=case when w.amount>=w.budget then 100 when w.amount*10>=w.budget::numeric*9 then 90
                when w.amount*10>=w.budget::numeric*7 then 70 else 0 end;
    inserted:=false;
    if level>0 then
      insert into kalya.ai_spend_alerts(scope,starts,threshold,amount,budget)
        select w.scope,w.starts,t,w.amount,w.budget from unnest(array[70,90,100]) t where t<=level
        on conflict do nothing;
      inserted:=found;
    end if;
    result:=result||jsonb_build_array(jsonb_build_object('scope',w.scope,'starts',w.starts,
      'amount',w.amount,'budget',w.budget,'level',level,'fresh',inserted));
  end loop;
  return result;
end $$;
revoke all on function public.ai_spend_status from public,anon,authenticated;
grant execute on function public.ai_spend_status to service_role;
notify pgrst,'reload schema';
