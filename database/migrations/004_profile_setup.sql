-- A display name from auth metadata alone does not complete onboarding.
alter table public.profiles
  add column profile_saved_at timestamptz,
  add column avatar_decided_at timestamptz,
  add column community_accepted_at timestamptz,
  add column privacy_accepted_at timestamptz,
  add column show_age boolean not null default true,
  alter column is_discoverable set default false;

alter table public.discovery_preferences add column saved_at timestamptz;

-- Quarantine only normalized images. Originals and their metadata are discarded.
-- Public clients cannot read pending photos. Publication requires a separate
-- scanning and moderation decision.
create table public.pending_profile_photos (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  jpeg_base64 text not null check (length(jpeg_base64) <= 1500000),
  submitted_at timestamptz not null default now()
);
alter table public.pending_profile_photos enable row level security;
revoke all on public.pending_profile_photos from public, anon, authenticated;
grant select, insert, update, delete on public.pending_profile_photos to service_role;

create or replace function public.eligible_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    join auth.sessions s on s.user_id = p.id
    join auth.users u on u.id = p.id
    where p.id = auth.uid() and s.id = (auth.jwt()->>'session_id')::uuid
      and p.is_active and p.is_age_verified and p.deleted_at is null
      and p.privacy_accepted_at is not null and p.community_accepted_at is not null
      and u.email_confirmed_at is not null
  );
$$;
