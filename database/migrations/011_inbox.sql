alter table public.profiles add column social_alerts boolean not null default true,
  add column push_enabled boolean not null default false;
create table public.notices (
 id uuid primary key default gen_random_uuid(), owner uuid not null references public.profiles on delete cascade,
 kind text not null, created_at timestamptz not null default now(), read_at timestamptz
);
create index notices_by_owner on public.notices(owner,created_at desc);
alter table public.notices enable row level security;
revoke all on public.notices from public,anon,authenticated;
grant select,insert,update,delete on public.notices to service_role;

create function kalya.notice() returns trigger language plpgsql as $$
declare recipient uuid; event text;
begin
 case tg_table_name
 when 'connection_requests' then
   if new.status='accepted' then recipient:=new.sender_id;event:='accepted';
   elsif new.status='pending' then recipient:=new.recipient_id;event:='request'; end if;
 when 'messages' then
   select case when new.sender_id=user_a_id then user_b_id else user_a_id end into recipient from public.chats where id=new.chat_id;
   event:='message';
 when 'reports' then recipient:=new.reporter_id;event:='safety';
 when 'billing_transactions' then recipient:=new.user_id;event:='billing';
 when 'call_sessions' then recipient:=new.callee_id;event:='call';
 end case;
 insert into public.notices(owner,kind) select id,event from public.profiles
   where id=recipient and is_active and (social_alerts or event in ('safety','billing'));
 return new;
end $$;
create trigger request_notice after insert or update of status on public.connection_requests for each row execute function kalya.notice();
create trigger message_notice after insert on public.messages for each row execute function kalya.notice();
create trigger billing_notice after insert on public.billing_transactions for each row execute function kalya.notice();
create trigger safety_notice after update of status on public.reports for each row execute function kalya.notice();
create trigger call_notice after insert on public.call_sessions for each row execute function kalya.notice();
