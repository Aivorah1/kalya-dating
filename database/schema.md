# KALYA — Database Schema Reference

## Entities

| Table | Purpose | Key Constraints |
|-------|---------|-----------------|
| `profiles` | Extends Supabase auth.users with dating profile | 18+ (date_of_birth), RLS owner-only full view |
| `discovery_preferences` | Who a user wants to meet | 1:1 with profiles |
| `connection_requests` | Request-based connection (mutual consent) | unique(sender, recipient), status lifecycle |
| `chats` | Created ONLY after request acceptance | unique(user_a, user_b) |
| `messages` | Chat messages | RLS: participants only |
| `media_attachments` | Photos, videos, voice notes, PDFs | New chat files use validated. Legacy scanned files use clean. |
| `blocks` | User blocks | unique(blocker, blocked) |
| `reports` | Safety reports | moderation workflow |
| `subscriptions` | Billing subscriptions | Razorpay/Apple/Google |
| `billing_transactions` | Payment ledger | INR, micros |
| `quota_usage` | Server-enforced rate limits | per-user, per-period |
| `ai_requests` | AI gateway usage log | gemini/groq, context |
| `moderation_logs` | Audit trail | moderator actions |
| `ai_companion_sessions` | Labeled AI companion (opt-in) | clearly not a real person |
| `ai_companion_messages` | Companion chat history | owner-only |
| `subscription_plans` | Plan definitions & entitlements | source of truth for billing |

## Enums

- `user_gender`: male, female, non_binary, transgender, other, prefer_not_to_say
- `relationship_intent`: long_term, short_term, friendship, networking, unsure
- `subscription_plan`: free, elite, premium
- `request_status`: pending, accepted, declined, withdrawn, expired
- `message_status`: sent, delivered, read
- `report_category`: spam, harassment, inappropriate_content, fake_profile, underage, other
- `moderation_status`: open, in_progress, resolved, dismissed
- `media_type`: photo, video, voice_note, pdf
- `ai_context`: personal, conversation_draft, conversation_translate, companion

## Security Model

- **RLS enabled** on all tables.
- **Profiles**: owner sees full; others see limited public fields only if active + discoverable.
- **Chats/Messages**: only participants can read.
- **Quotas**: enforced server-side via `quota_usage` table.
- **Blocks**: prevent any interaction between blocked users.
- **Reports**: reporter sees own; moderators see assigned cases only (least privilege).

## Key Business Rules (enforced in DB + backend)

1. **Adults 18+** — `date_of_birth` must be ≥ 18 years; `is_age_verified` gate.
2. **Mutual consent** — chat created only when `connection_requests.status = 'accepted'`.
3. **Free quota** — 2 concurrent chats, 20 messages/day (from `subscription_plans`).
4. **No precise location** — `broad_region` only (city/region level).
5. **No undisclosed bots** — discovery never inserts fake profiles.
6. **AI drafts** — require explicit user approval before sending (backend logic).
