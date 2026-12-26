-- Keep application access independent of hosted default grants.
-- The reference table is optional on older installs. Seed values separately.
create table if not exists public.subscription_plans (
  plan subscription_plan primary key,
  display_name text not null,
  description text,
  monthly_price_micros bigint not null,
  concurrent_chat_slots int,
  messages_per_day int,
  voice_calls_per_partner_per_day int,
  video_calls boolean not null default false,
  ai_conversation_draft boolean not null default false,
  ai_personal boolean not null default false,
  discovery_priority boolean not null default false,
  is_active boolean not null default true
);

alter table public.media_attachments enable row level security;
alter table public.subscription_plans enable row level security;
revoke all on public.subscription_plans, public.media_attachments from public,anon,authenticated;
grant select on public.subscription_plans to service_role;
grant select,insert,update,delete on
  public.profiles, public.discovery_preferences, public.connection_requests,
  public.chats, public.messages, public.media_attachments,
  public.blocks, public.reports, public.subscriptions,
  public.billing_transactions, public.quota_usage, public.ai_requests,
  public.moderation_logs, public.ai_companion_sessions, public.ai_companion_messages,
  public.call_sessions, public.call_signaling, public.call_quota_usage to service_role;

revoke execute on function public.handle_new_user(),public.sync_email_verified(),public.set_updated_at()
  from public,anon,authenticated;
revoke execute on function public.eligible_session() from public,anon;
grant execute on function public.eligible_session() to authenticated;
revoke all on schema kalya from public,anon,authenticated;
grant usage on schema kalya to service_role;
grant execute on function kalya.blocked,kalya.distance,kalya.pool,kalya.slots,kalya.current_plan,kalya.check_chat to service_role;

-- This RPC returns a boolean only. It does not read member content.
create function public.kalya_ready() returns boolean
language plpgsql stable security definer set search_path='' as $$
declare
  relation text;
  target regclass;
  routine text;
  action regproc;
  reader text;
  readable boolean;
begin
  if not exists(select from pg_catalog.pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='messages') then return false; end if;
  if (select count(*) from pg_catalog.pg_trigger where tgrelid='auth.users'::regclass
      and tgname in ('on_auth_user_created','sync_email_verified') and tgenabled in ('O','A'))<>2 then return false; end if;
  if has_schema_privilege('anon','kalya','usage') or has_schema_privilege('authenticated','kalya','usage')
     or not has_schema_privilege('service_role','kalya','usage') then return false; end if;
  foreach relation in array array[
    'profiles','discovery_preferences','connection_requests','chats','messages',
    'media_attachments','blocks','reports','subscriptions','billing_transactions',
    'quota_usage','ai_requests','moderation_logs','ai_companion_sessions','ai_companion_messages',
    'call_sessions','call_signaling','call_quota_usage','pending_profile_photos','checkout_orders',
    'age_reviews','notices','refund_requests','appeals','web_devices',
    'delivery_queue','personal_turns','upload_tickets','suspension_reviews','subscription_plans'
  ] loop
    target:=to_regclass('public.'||relation);
    if target is null or not exists(select from pg_catalog.pg_class where oid=target and relrowsecurity)
      or not has_table_privilege('service_role',target,'select') then return false; end if;
    foreach reader in array array['anon','authenticated'] loop
      if has_any_column_privilege(reader,target,'insert,update,references')
        or has_table_privilege(reader,target,'delete,truncate,trigger') then return false; end if;
      readable:=reader='authenticated' and relation in ('chats','messages','call_sessions','call_signaling');
      if relation='profiles' and reader='authenticated' then
        if exists(select from pg_catalog.pg_attribute where attrelid=target and attnum>0 and not attisdropped
          and has_column_privilege(reader,target,attnum,'select')<>(attname in ('id','display_name','avatar_url')))
          then return false; end if;
      elsif has_any_column_privilege(reader,target,'select')<>readable then return false;
      end if;
    end loop;
  end loop;
  foreach routine in array array[
    'ai_allowance','begin_upload','close_conversation','commit_upload','connect_call',
    'connection_inbox','decide_suspension','discovery_cards','discovery_page','effective_plan',
    'escalate_report','hold_upload','maintenance_summary','message_change','message_page',
    'message_quota','message_send','operations_summary','pending_scan','personal_record',
    'photo_review','read_upload','reconcile_payment','release_upload','request_decide',
    'request_erasure','request_send','restore_expired','review_adult','safety_action',
    'scan_result','settle_order','traffic_allowed','view_portrait','kalya_ready'
  ] loop
    action:=to_regproc('public.'||routine);
    if action is null or has_function_privilege('anon',action,'execute')
      or has_function_privilege('authenticated',action,'execute')
      or not has_function_privilege('service_role',action,'execute') then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function public.kalya_ready() from public,anon,authenticated;
grant execute on function public.kalya_ready() to service_role;
notify pgrst,'reload schema';
