-- ============================================================
-- KALYA — Migration 002: Calls & Signaling
-- WebRTC private calls (voice/video) with plan-gated entitlements
-- ============================================================

-- ============================================================
-- ENUMS
-- ============================================================

create type call_type as enum (
  'voice', 'video'
);

create type call_status as enum (
  'ringing', 'accepted', 'connected', 'ended', 'missed', 'declined', 'busy'
);

-- ============================================================
-- CALL SESSIONS
-- One row per call attempt. Signaling via Supabase Realtime.
-- ============================================================

create table public.call_sessions (
  id uuid primary key default uuid_generate_v4(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  caller_id uuid not null references public.profiles(id) on delete cascade,
  callee_id uuid not null references public.profiles(id) on delete cascade,
  call_type call_type not null default 'voice',
  status call_status not null default 'ringing',
  -- WebRTC signaling (SDP offers/answers, ICE candidates exchanged via Realtime)
  offer_sdp text,
  answer_sdp text,
  -- Session metadata
  started_at timestamptz,
  ended_at timestamptz,
  duration_seconds int,
  ended_by uuid references public.profiles(id) on delete set null,
  -- Realtime channel name for signaling
  signaling_channel text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (caller_id != callee_id)
);

create index idx_call_sessions_chat on public.call_sessions(chat_id, created_at);
create index idx_call_sessions_participants on public.call_sessions(caller_id, callee_id, created_at);
create index idx_call_sessions_status on public.call_sessions(status) where status in ('ringing', 'accepted', 'connected');

-- ============================================================
-- CALL SIGNALING MESSAGES
-- Transient signaling data relayed via Realtime (also logged here for audit)
-- ============================================================

create table public.call_signaling (
  id uuid primary key default uuid_generate_v4(),
  session_id uuid not null references public.call_sessions(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null, -- 'offer', 'answer', 'ice', 'hangup', 'mute', 'video_toggle'
  payload jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create index idx_call_signaling_session on public.call_signaling(session_id, created_at);

-- ============================================================
-- CALL QUOTA TRACKING (per partner per day)
-- Elite: 2 connected calls/partner/day; Premium: unlimited
-- ============================================================

create table public.call_quota_usage (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  partner_id uuid not null references public.profiles(id) on delete cascade,
  quota_type text not null default 'calls_daily',
  period_start timestamptz not null,
  period_end timestamptz not null,
  used int not null default 0,
  "limit" int not null,
  unique(user_id, partner_id, period_start)
);

create index idx_call_quota_user_partner on public.call_quota_usage(user_id, partner_id, period_start);

-- ============================================================
-- ROW LEVEL SECURITY
-- ============================================================

alter table public.call_sessions enable row level security;

create policy "Participants can view own call sessions"
  on public.call_sessions for select
  using (auth.uid() = caller_id or auth.uid() = callee_id);

create policy "Users can create outgoing call sessions"
  on public.call_sessions for insert
  with check (auth.uid() = caller_id);

create policy "Participants can update own call sessions"
  on public.call_sessions for update
  using (auth.uid() = caller_id or auth.uid() = callee_id);

alter table public.call_signaling enable row level security;

create policy "Participants can view own call signaling"
  on public.call_signaling for select
  using (
    exists (
      select 1 from public.call_sessions s
      where s.id = call_signaling.session_id
      and (s.caller_id = auth.uid() or s.callee_id = auth.uid())
    )
  );

create policy "Users can insert call signaling for own sessions"
  on public.call_signaling for insert
  with check (auth.uid() = sender_id);

alter table public.call_quota_usage enable row level security;

create policy "Owner can view own call quota"
  on public.call_quota_usage for select
  using (auth.uid() = user_id);

create policy "System can manage call quota"
  on public.call_quota_usage for all
  using (auth.uid() = user_id);

-- ============================================================
-- UPDATED_AT TRIGGER
-- ============================================================

create trigger trg_call_sessions_updated_at before update on public.call_sessions
  for each row execute function public.set_updated_at();
