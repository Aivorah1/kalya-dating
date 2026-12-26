alter table public.reports add column severity integer generated always as (
 case category when 'underage' then 3 when 'harassment' then 2 when 'inappropriate_content' then 2 else 1 end
) stored;
create table public.appeals (
 id uuid primary key default gen_random_uuid(),report_id uuid unique references public.reports on delete cascade,
 member uuid not null references public.profiles on delete cascade,
 statement text not null check(length(statement) between 3 and 1500),
 state text not null default 'submitted',decided_by uuid,created_at timestamptz default now()
);
alter table public.appeals enable row level security;
revoke all on public.appeals from public,anon,authenticated;
grant select,insert,update on public.appeals to service_role;

create function public.safety_action(actor uuid,case_id uuid,decision text,statement text) returns void language plpgsql as $$
declare item public.reports;
begin
 select * into item from public.reports where id=case_id for update;
 if not found then raise exception 'No case'; end if;
 if decision='appeal' and item.reporter_id=actor and item.status in ('dismissed','resolved') then
   insert into public.appeals(report_id,member,statement) values(case_id,actor,statement);
 elsif decision in ('reopen','uphold') and actor<>item.reporter_id and actor<>item.reported_user_id then
   update public.appeals set state=decision,decided_by=actor where report_id=case_id and state='submitted';
   if not found then raise exception 'Appeal unavailable'; end if;
   if decision='reopen' then
     update public.reports set assigned_to=null,status='open',resolved_at=null,resolution_notes=null where id=case_id;
   else
     insert into public.notices(owner,kind) values(item.reporter_id,'safety');
   end if;
 else raise exception 'Action unavailable';
 end if;
 insert into public.moderation_logs(moderator_id,action,target_type,target_id) values(actor,decision,'report',case_id);
end $$;
create function public.operations_summary() returns jsonb language sql stable as $$
 with replies as (
   select chat_id,sender_id from public.messages where created_at>now()-interval '7 days' and not is_deleted
   group by chat_id,sender_id
 ), mutual as (select chat_id from replies group by chat_id having count(*)=2)
 select jsonb_build_object(
   'Weekly members in mutual conversations',(select count(distinct sender_id) from replies join mutual using(chat_id)),
   'Urgent unclosed reports',(select count(*) from public.reports where severity=3 and status in ('open','in_progress')),
   'Open over 24 hours',(select count(*) from public.reports where status in ('open','in_progress') and created_at<now()-interval '24 hours'),
   'Pending scans',(select count(*) from public.media_attachments where scan_status='pending'),
   'AI failures today',(select count(*) from public.ai_requests where created_at>=date_trunc('day',now(),'UTC') and status='error'),
   'Pending payment orders',(select count(*) from public.checkout_orders where state='pending'))
$$;
revoke all on function public.safety_action,public.operations_summary from public,anon,authenticated;
grant execute on function public.safety_action,public.operations_summary to service_role;
create function kalya.close_refund() returns trigger language plpgsql as $$
begin
 if new.refunded_paise>old.refunded_paise then update public.refund_requests set state='processed' where order_id=new.id; end if;
 return new;
end $$;
create trigger refund_processed after update of refunded_paise on public.checkout_orders for each row execute function kalya.close_refund();
