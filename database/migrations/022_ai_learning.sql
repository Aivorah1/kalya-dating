-- Service-only. No prompts, generated text or profile snapshots in accounting/ratings.
create table public.ai_styles (
 user_id uuid primary key references public.profiles on delete cascade,
 style jsonb not null
);
create table public.ai_ratings (
 user_id uuid references public.profiles on delete cascade,
 reply uuid not null, feature text not null, language text not null,
 version text not null, reason text not null, created_at timestamptz default now() not null,
 primary key(user_id,reply)
);
alter table public.ai_styles enable row level security;
alter table public.ai_ratings enable row level security;
revoke all on public.ai_styles, public.ai_ratings from public,anon,authenticated;
grant select,insert,update,delete on public.ai_styles,public.ai_ratings to service_role;
create index ai_ratings_age on public.ai_ratings(created_at);
alter table public.ai_requests add column action_id uuid, add column model text,
 add column cost_micro bigint, add column reasoning_tokens int, add column duration_ms int,
 add column rate_version text;
create unique index ai_action on public.ai_requests(user_id,action_id);
create index ai_spend on public.ai_requests(created_at) where cost_micro is not null;

create function public.ai_profiles(actor uuid) returns jsonb language sql stable as $$
 with candidates as (
   select *,row_number() over(partition by region order by distance,score desc,id) pos
   from kalya.pool(actor,null) where seen is null
 ), top_cards as (
   select * from candidates order by distance,pos,score desc,id limit 3
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',card->>'display_name',
 'region',card->>'broad_region') order by distance,pos,score desc,id),'[]') from top_cards
$$;
create function public.ai_viewed(actor uuid, ids uuid[]) returns void language sql as $$
 insert into kalya.impressions(viewer,candidate,skipped)
 select actor,(card->>'id')::uuid,false from jsonb_array_elements(public.ai_profiles(actor)) card
 where (card->>'id')::uuid=any(ids)
 on conflict(viewer,candidate) do update set seen_at=now(),skipped=false
 where kalya.impressions.seen_at<=now()-interval '24 hours'
$$;
create function public.ai_selection(actor uuid,cid uuid,ids uuid[]) returns jsonb language plpgsql as $$
begin
 perform kalya.check_chat(actor,cid);
 return (select jsonb_agg(jsonb_build_object('sender_id',sender_id,'content',content) order by created_at,id)
 from public.messages where chat_id=cid and id=any(ids) and not is_deleted and length(trim(content))>0);
end $$;

-- Serialize short reservations, never network calls. Unknown charges remain at their upper bound.
create function public.ai_begin(actor uuid,action uuid,feature text,engine text,model_name text,
 cap int,estimate bigint,member_budget bigint,day_budget bigint,month_budget bigint)
returns text language plpgsql as $$
declare d timestamptz:=date_trunc('day',now(),'UTC'); m timestamptz:=date_trunc('month',now(),'UTC');
begin
 perform pg_advisory_xact_lock(92200022);
 if not exists(select 1 from kalya.members where id=actor) then return 'access'; end if;
 if exists(select 1 from public.ai_requests where user_id=actor and action_id=action) then return 'duplicate'; end if;
 if exists(select 1 from public.ai_requests where created_at>=m and cost_micro is not null
   having coalesce(sum(cost_micro),0)+estimate>month_budget or
     coalesce(sum(cost_micro) filter(where created_at>=d),0)+estimate>day_budget or
     coalesce(sum(cost_micro) filter(where user_id=actor),0)+estimate>member_budget)
 then return 'budget'; end if;
 if not public.ai_allowance(actor,cap) then return 'limit'; end if;
 insert into public.ai_requests(user_id,action_id,context,provider,model,status,cost_micro,rate_version)
 values(actor,action,feature::public.ai_context,engine,model_name,'pending',estimate,'2026-12-v1');
 return 'ok';
end $$;
create function public.ai_finish(actor uuid,action uuid,outcome text,inp int,outp int,thinking int,cost bigint,elapsed int)
returns boolean language plpgsql as $$
declare started timestamptz;
begin
 update public.ai_requests set status=case when outcome='ok' then 'success' else 'error' end,
 error_message=nullif(outcome,'ok'),request_tokens=inp,response_tokens=outp,reasoning_tokens=thinking,
 cost_micro=coalesce(cost,cost_micro),duration_ms=elapsed
 where user_id=actor and action_id=action and status='pending' returning created_at into started;
 if not found then return false; end if;
 if outcome<>'ok' then
   update public.quota_usage set used=greatest(0,used-1)
    where user_id=actor and quota_type='ai_daily' and period_start=date_trunc('day',started,'UTC');
 end if;
 return true;
end $$;
create function public.ai_cleanup() returns void language plpgsql as $$
declare r record;
begin
 delete from public.ai_ratings where created_at<now()-interval '30 days';
 for r in select user_id,action_id from public.ai_requests where status='pending'
   and action_id is not null and created_at<now()-interval '2 minutes' loop
   perform public.ai_finish(r.user_id,r.action_id,'expired',null,null,null,null,null);
 end loop;
end $$;
revoke all on function public.ai_profiles,public.ai_viewed,public.ai_selection,public.ai_begin,public.ai_finish,public.ai_cleanup from public,anon,authenticated;
grant execute on function public.ai_profiles,public.ai_viewed,public.ai_selection,public.ai_begin,public.ai_finish,public.ai_cleanup to service_role;
notify pgrst,'reload schema';
