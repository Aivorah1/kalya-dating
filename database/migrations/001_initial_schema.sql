-- ============================================================
-- KALYA — Migration 001: Initial Schema
-- Privacy-first, adults-only dating platform (India-first)
-- ============================================================

-- Enable extensions
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- ============================================================
-- ENUMS
-- ============================================================

create type user_gender as enum (
  'male', 'female', 'non_binary', 'transgender',
  'other', 'prefer_not_to_say'
);

create type relationship_intent as enum (
  'long_term', 'short_term', 'friendship', 'networking', 'unsure'
);

create type subscription_plan as enum (
  'free', 'elite', 'premium'
);

create type request_status as enum (
  'pending', 'accepted', 'declined', 'withdrawn', 'expired'
);

create type message_status as enum (
  'sent', 'delivered', 'read'
);

create type report_category as enum (
  'spam', 'harassment', 'inappropriate_content',
  'fake_profile', 'underage', 'other'
);

create type moderation_status as enum (
  'open', 'in_progress', 'resolved', 'dismissed'
);

create type media_type as enum (
  'photo', 'video', 'voice_note', 'pdf'
);

create type ai_context as enum (
  'personal', 'conversation_draft', 'conversation_translate', 'companion'
);

-- ============================================================
-- PROFILES (extends Supabase auth.users)
-- ============================================================

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  -- Identity
  display_name text not null check (char_length(display_name) between 2 and 40),
  date_of_birth date not null,
  gender user_gender not null,
  -- Optional
  bio text check (char_length(bio) <= 500),
  avatar_url text,
  language text not null default 'en',
  broad_region text, -- city/region level, never precise
  relationship_intent relationship_intent,
  -- Verification
  is_email_verified boolean not null default false,
  is_age_verified boolean not null default false,
  verification_provider text,
  verification_token text,
  -- Plan & quota
  plan subscription_plan not null default 'free',
  concurrent_chat_slots int not null default 2,
  messages_per_day int not null default 20,
  -- Status
  is_active boolean not null default true,
  is_discoverable boolean not null default true,
  deleted_at timestamptz,
  -- Timestamps
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes for discovery queries
create index idx_profiles_gender on public.profiles(gender) where is_active and is_discoverable and deleted_at is null;
create index idx_profiles_region on public.profiles(broad_region) where is_active and is_discoverable and deleted_at is null;
create index idx_profiles_intent on public.profiles(relationship_intent) where is_active and is_discoverable and deleted_at is null;

-- ============================================================
-- DISCOVERY PREFERENCES
-- ============================================================

create table public.discovery_preferences (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  interested_in user_gender[] not null default '{}',
  min_age int not null default 18 check (min_age >= 18),
  max_age int not null default 99 check (max_age <= 99 and max_age >= min_age),
  languages text[] not null default '{}',
  allowed_regions text[] not null default '{}',
  age_expansion_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id)
);

-- ============================================================
-- CONNECTION REQUESTS
-- ============================================================

create table public.connection_requests (
  id uuid primary key default uuid_generate_v4(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  intro_message text check (char_length(intro_message) <= 200),
  status request_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  responded_at timestamptz,
  unique(sender_id, recipient_id),
  check (sender_id != recipient_id)
);

create index idx_requests_recipient on public.connection_requests(recipient_id) where status = 'pending';
create index idx_requests_sender on public.connection_requests(sender_id);

-- ============================================================
-- CHATS (created only after request acceptance)
-- ============================================================

create table public.chats (
  id uuid primary key default uuid_generate_v4(),
  connection_request_id uuid not null references public.connection_requests(id) on delete cascade,
  user_a_id uuid not null references public.profiles(id) on delete cascade,
  user_b_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_a_id, user_b_id),
  check (user_a_id != user_b_id)
);

create index idx_chats_user_a on public.chats(user_a_id);
create index idx_chats_user_b on public.chats(user_b_id);

-- ============================================================
-- MESSAGES
-- ============================================================

create table public.messages (
  id uuid primary key default uuid_generate_v4(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(content) <= 10000),
  status message_status not null default 'sent',
  is_deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_messages_chat on public.messages(chat_id, created_at);
create index idx_messages_sender on public.messages(sender_id);

-- ============================================================
-- MEDIA ATTACHMENTS
-- ============================================================

create table public.media_attachments (
  id uuid primary key default uuid_generate_v4(),
  message_id uuid references public.messages(id) on delete cascade,
  chat_id uuid not null references public.chats(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  media_type media_type not null,
  storage_path text not null,
  file_size_bytes int not null,
  mime_type text not null,
  scan_status text not null default 'pending', -- pending, clean, flagged, rejected
  is_deleted boolean not null default false,
  created_at timestamptz not null default now()
);

create index idx_media_chat on public.media_attachments(chat_id);

-- ============================================================
-- BLOCKS & REPORTS
-- ============================================================

create table public.blocks (
  id uuid primary key default uuid_generate_v4(),
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  reason text check (char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  unique(blocker_id, blocked_id),
  check (blocker_id != blocked_id)
);

create table public.reports (
  id uuid primary key default uuid_generate_v4(),
  reporter_id uuid references public.profiles(id) on delete set null,
  reported_user_id uuid not null references public.profiles(id) on delete cascade,
  related_chat_id uuid references public.chats(id) on delete set null,
  related_message_id uuid references public.messages(id) on delete set null,
  category report_category not null,
  details text check (char_length(details) <= 2000),
  status moderation_status not null default 'open',
  assigned_to uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  resolution_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_reports_status on public.reports(status) where status in ('open', 'in_progress');

-- ============================================================
-- SUBSCRIPTIONS & BILLING
-- ============================================================

create table public.subscriptions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  plan subscription_plan not null,
  status text not null default 'active', -- active, cancelled, expired, past_due
  provider text not null, -- razorpay, apple, google
  provider_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id)
);

create table public.billing_transactions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  amount_micros bigint not null, -- smallest currency unit (paise for INR)
  currency text not null default 'INR',
  provider text not null,
  provider_payment_id text,
  type text not null, -- charge, refund
  status text not null, -- pending, completed, failed
  metadata jsonb default '{}',
  created_at timestamptz not null default now()
);

create index idx_billing_user on public.billing_transactions(user_id, created_at);

-- ============================================================
-- QUOTA TRACKING (server-enforced)
-- ============================================================

create table public.quota_usage (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  quota_type text not null, -- 'messages_daily', 'requests_daily', 'calls_daily'
  period_start timestamptz not null,
  period_end timestamptz not null,
  used int not null default 0,
  "limit" int not null,
  unique(user_id, quota_type, period_start)
);

create index idx_quota_user_period on public.quota_usage(user_id, period_start, period_end);

-- ============================================================
-- AI USAGE & CONTEXT
-- ============================================================

create table public.ai_requests (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  context ai_context not null,
  chat_id uuid references public.chats(id) on delete set null,
  provider text not null, -- gemini, groq
  request_tokens int,
  response_tokens int,
  status text not null, -- success, error, rate_limited
  error_message text,
  created_at timestamptz not null default now()
);

create index idx_ai_user on public.ai_requests(user_id, created_at);

-- ============================================================
-- MODERATION LOG
-- ============================================================

create table public.moderation_logs (
  id uuid primary key default uuid_generate_v4(),
  moderator_id uuid references public.profiles(id) on delete set null,
  action text not null,
  target_type text not null, -- user, message, chat, report
  target_id uuid not null,
  details jsonb,
  created_at timestamptz not null default now()
);

create index idx_mod_logs_target on public.moderation_logs(target_type, target_id);

-- ============================================================
-- AI COMPANION SESSIONS (clearly labeled, opt-in)
-- ============================================================

create table public.ai_companion_sessions (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null,
  session_metadata jsonb default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ai_companion_messages (
  id uuid primary key default uuid_generate_v4(),
  session_id uuid not null references public.ai_companion_sessions(id) on delete cascade,
  role text not null, -- user, assistant
  content text not null,
  created_at timestamptz not null default now()
);

create index idx_companion_session on public.ai_companion_messages(session_id, created_at);

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================

-- Profiles: users see own full profile; others see limited public fields
alter table public.profiles enable row level security;

create policy "Users can view own full profile"
  on public.profiles for select
  using (auth.uid() = id);

create policy "Public fields visible to authenticated users"
  on public.profiles for select
  using (
    auth.uid() is not null
    and is_active
    and is_discoverable
    and deleted_at is null
  );

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- Discovery preferences: only owner
alter table public.discovery_preferences enable row level security;
create policy "Owner can manage preferences"
  on public.discovery_preferences for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Connection requests: participants only
alter table public.connection_requests enable row level security;
create policy "Participants can view requests"
  on public.connection_requests for select
  using (auth.uid() = sender_id or auth.uid() = recipient_id);
create policy "Users can create outgoing requests"
  on public.connection_requests for insert
  with check (auth.uid() = sender_id);
create policy "Recipient can respond to requests"
  on public.connection_requests for update
  using (auth.uid() = recipient_id);

-- Chats: participants only
alter table public.chats enable row level security;
create policy "Participants can view chat"
  on public.chats for select
  using (auth.uid() = user_a_id or auth.uid() = user_b_id);

-- Messages: participants only
alter table public.messages enable row level security;
create policy "Participants can view messages"
  on public.messages for select
  using (
    exists (
      select 1 from public.chats c
      where c.id = messages.chat_id
      and (c.user_a_id = auth.uid() or c.user_b_id = auth.uid())
    )
  );
create policy "Participants can send messages"
  on public.messages for insert
  with check (
    exists (
      select 1 from public.chats c
      where c.id = messages.chat_id
      and (c.user_a_id = auth.uid() or c.user_b_id = auth.uid())
    )
  );

-- Blocks: only blocker sees
alter table public.blocks enable row level security;
create policy "Blocker can view own blocks"
  on public.blocks for select
  using (auth.uid() = blocker_id);
create policy "Users can create blocks"
  on public.blocks for insert
  with check (auth.uid() = blocker_id);

-- Reports: reporter sees own; moderators see assigned
alter table public.reports enable row level security;
create policy "Reporter can view own reports"
  on public.reports for select
  using (auth.uid() = reporter_id);
create policy "Users can create reports"
  on public.reports for insert
  with check (auth.uid() = reporter_id or reporter_id is null);
create policy "Assigned moderator can manage reports"
  on public.reports for all
  using (auth.uid() = assigned_to);

-- Subscriptions: owner only
alter table public.subscriptions enable row level security;
create policy "Owner can view own subscription"
  on public.subscriptions for select
  using (auth.uid() = user_id);
create policy "System can manage subscriptions"
  on public.subscriptions for all
  using (auth.uid() = user_id); -- service role bypasses RLS

-- Billing transactions: owner only
alter table public.billing_transactions enable row level security;
create policy "Owner can view own transactions"
  on public.billing_transactions for select
  using (auth.uid() = user_id);

-- Quota usage: owner only
alter table public.quota_usage enable row level security;
create policy "Owner can view own quota"
  on public.quota_usage for select
  using (auth.uid() = user_id);
create policy "System can manage quota"
  on public.quota_usage for all
  using (auth.uid() = user_id);

-- AI requests: owner only
alter table public.ai_requests enable row level security;
create policy "Owner can view own AI requests"
  on public.ai_requests for select
  using (auth.uid() = user_id);

-- Moderation logs: moderators only (enforced in backend)
alter table public.moderation_logs enable row level security;
create policy "Authenticated users can view moderation logs"
  on public.moderation_logs for select
  using (auth.uid() is not null);

-- AI companion: owner only
alter table public.ai_companion_sessions enable row level security;
create policy "Owner can manage companion sessions"
  on public.ai_companion_sessions for all
  using (auth.uid() = user_id);

alter table public.ai_companion_messages enable row level security;
create policy "Owner can view companion messages"
  on public.ai_companion_messages for select
  using (
    exists (
      select 1 from public.ai_companion_sessions s
      where s.id = ai_companion_messages.session_id
      and s.user_id = auth.uid()
    )
  );

-- ============================================================
-- UPDATED_AT TRIGGERS
-- ============================================================

create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create trigger trg_discovery_preferences_updated_at before update on public.discovery_preferences
  for each row execute function public.set_updated_at();

create trigger trg_connection_requests_updated_at before update on public.connection_requests
  for each row execute function public.set_updated_at();

create trigger trg_chats_updated_at before update on public.chats
  for each row execute function public.set_updated_at();

create trigger trg_messages_updated_at before update on public.messages
  for each row execute function public.set_updated_at();

create trigger trg_reports_updated_at before update on public.reports
  for each row execute function public.set_updated_at();

create trigger trg_subscriptions_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();

-- ============================================================
-- AUTH TRIGGER: Auto-create profile on signup
-- ============================================================

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, display_name, date_of_birth, gender)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', 'New User'),
    (new.raw_user_meta_data->>'date_of_birth')::date,
    coalesce((new.raw_user_meta_data->>'gender')::user_gender, 'prefer_not_to_say')
  );

  insert into public.discovery_preferences (user_id)
  values (new.id);

  return new;
end;
$$ language plpgsql security definer;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
