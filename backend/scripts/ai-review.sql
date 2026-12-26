-- Run in a trusted database console. Aggregates only. No text or user-level output.
-- Each member has equal weight within a feature and language in a seven-day window.
with votes as (
 select version,feature,language,user_id,
   case when created_at>=now()-interval '7 days' then 'current' else 'previous' end as period,
   avg((reason='helpful')::int) helpful,
   avg((reason='topic')::int) wrong_topic,
   avg((reason='long')::int) too_long,
   avg((reason='tone')::int) harsh,
   avg((reason='fact')::int) wrong_fact,
   avg((reason='language')::int) wrong_language,
   avg((reason='repeat')::int) repetitive,
   bool_or(reason='unsafe') safety_review
 from public.ai_ratings where created_at>=now()-interval '14 days'
 group by 1,2,3,4,5
)
select version,feature,language,period,count(*) reviewers,
 round(100*avg(helpful),1) helpful_pct,round(100*avg(wrong_topic),1) topic_pct,
 round(100*avg(too_long),1) long_pct,round(100*avg(harsh),1) harsh_pct,
 round(100*avg(wrong_fact),1) wrong_fact_pct,round(100*avg(wrong_language),1) language_pct,
 round(100*avg(repetitive),1) repeat_pct,bool_or(safety_review) review_safety
from votes group by 1,2,3,4 having count(*)>=10 order by 1,2,3,4;

select exists(select 1 from public.ai_ratings where reason='unsafe' and created_at>=now()-interval '7 days') as review_safety;
select model,context,count(*) attempts,count(*) filter(where status='success') completed,
 sum(cost_micro)/1000000.0 reserved_or_billed_usd,
 round(sum(cost_micro)/nullif(count(*) filter(where status='success'),0),1) micro_usd_per_completion,
 count(*) filter(where response_tokens is null) unknown_usage,
 percentile_disc(0.95) within group(order by duration_ms) p95_ms
from public.ai_requests where action_id is not null and created_at>=now()-interval '7 days'
group by model,context;
