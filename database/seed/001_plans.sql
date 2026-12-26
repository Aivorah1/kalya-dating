-- Illustrative INR reference data. Checkout uses the API's plan configuration.
-- Review amounts before enabling payments. Existing rows are preserved.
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

insert into public.subscription_plans (
  plan, display_name, description, monthly_price_micros,
  concurrent_chat_slots, messages_per_day,
  voice_calls_per_partner_per_day, video_calls,
  ai_conversation_draft, ai_personal, discovery_priority
) values
  ('free', 'Free', 'Get started with KALYA', 0, 2, 30, 0, false, false, false, false),
  ('elite', 'Elite', 'For serious connections', 299000000, 50, 500, 2, true, true, false, false),
  ('premium', 'Premium', 'The full KALYA experience', 799000000, null, null, null, true, true, true, false)
on conflict (plan) do nothing;
