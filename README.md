# KALYA — Privacy-first, adults-only dating platform

[Hosted Supabase setup and verification](docs/SUPABASE_SETUP.md)

> India-first launch. Responsive web, Android, iOS.

A dating and communication platform that combines minimal onboarding, curated discovery, request-based chat, multilingual AI assistance, transparent subscriptions, and optional private calls. Built with a privacy-first, consent-first approach.

## Principles (non-negotiable)

- **Adults 18+ only**
- **Mutual acceptance before ordinary chat**
- **No secret AI impersonation**
- **No public precise location**
- **No sale of private chat content for advertising**
- **Reporting, blocking, deletion, and core safety are never paywalled**
- **Subscriptions never override consent**
- **AI drafts require explicit user approval before sending**

## Repository Structure

```
kalya-dating/
├── frontend/    # Next.js 14 responsive web app
├── backend/     # NestJS API
└── database/    # Supabase schema, migrations, seeds
```

All three layers are connected end-to-end. See each folder's README for details.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14 (App Router), TypeScript |
| Backend | NestJS, TypeScript |
| Database | Supabase (PostgreSQL + Auth + Storage) |
| AI | Google Gemini + Groq gateway |
| Payments | Razorpay (INR) |
| Hosting | Vercel (web), Render (API) |

## Quick Start

### Prerequisites

- Node.js 22 or newer
- Supabase project
- Google Gemini API key (`GEMINI_API_KEY`)
- Groq API key (`GROQ_API_KEY`)
- Razorpay account (test keys provided in `.env.example`)

### 1. Database

```bash
cd database
# Run every SQL file in migrations/ in numeric order in Supabase SQL Editor
# Then run seed/001_plans.sql to seed Free/Elite/Premium plans
```

#### Onboarding pilot

Apply `004_profile_setup.sql` before starting the updated API. Existing accounts must complete the new setup and accept the privacy notice and community guidelines. New profiles start hidden. Users can opt in to discovery and change their choice later.

For local testing, point the API at a loopback Supabase instance and set `NODE_ENV=test` or `development`. Confirm the email in Mailpit, then enter the same birth date used during signup. This checks consistency only. Production signup requires an independent age-assurance integration before new members can complete onboarding. Keep local QA records out of hosted databases.

Uploaded photos are converted to square JPEGs and held privately in `pending_profile_photos`. Only preset illustrations are published. Malware scanning, moderation and photo publication remain pending. Use synthetic images for testing.

To check the API locally, enable email confirmation, set the Supabase and Mailpit environment variables (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `MAILPIT_URL`) and run `npm run build`, `npm run test:smoke` and `npm run test:auth:local` in `backend`. The integration test creates temporary accounts and checks setup order, privacy, blocking and session revocation.

#### Discovery and connection requests

Apply `005_discovery_requests.sql` before deploying the API. Public profile lookup and new connections require mutual gender, language, region and age eligibility. Optional preferred ages expand symmetrically within hard limits. The dashboard rotates recently viewed profiles behind unseen profiles. Skips last 24 hours. Discovery removes stale impressions on the next query.

Requests expire after 14 days. Declines and withdrawals start a 24-hour cooldown. Each sender can create ten requests per UTC day. A retry of the same pending request returns its existing ID. Accepting requires a slot on both accounts. Free has two slots, Elite has 50 and Premium has no numeric limit. Closing ends access for both participants and releases the slot after 24 hours.

Run `node --test test/discovery-local.cjs` from `backend` after building, using the same local environment as the onboarding test. It creates and removes synthetic members. It simulates expiry and cooldown by moving only fixture timestamps.

#### Text conversations

Apply `006_text_messaging.sql` and enable Supabase Realtime for `public.messages` if the publication did not exist during migration. Daily quotas reset at midnight UTC. Clients should provide a unique UUID in `clientId` and reuse it for retries of the same send. The API returns HTTP 429 with `quota_exceeded` for daily limits and `rate_limited` for bursts of more than 15 messages in ten seconds.

Run `node --test --test-concurrency=1 test/supabase-local.cjs test/discovery-local.cjs test/messages-local.cjs` from the built backend with the local Supabase variables. Run `test/message-rollback.sql` with psql on the isolated local test database only. Its temporary constraint forces a failed insert and the transaction rolls back.

### 2. Backend

```bash
cd backend
cp .env.example .env
# Fill in SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, FRONTEND_URL
# Razorpay test keys are pre-filled in .env.example
npm install
npm run start:dev
# API docs: http://localhost:3001/api/docs
```

### 3. Frontend

```bash
cd frontend
cp .env.example .env.local
# Fill in NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
npm install
npm run dev
# App: http://localhost:3000
```

## Local release checks

Apply migrations through 019 in numeric order, followed by the plan seed. Set the local environment described above, install dependencies in both apps and run `npm run test:release:local` in `backend` once after implementation. This runs the builds, migration and access checks, API workflows and frontend route smoke tests. Run the separate browser scenarios with synthetic accounts only.

| Area | Implementation and remaining validation |
|---|---|
| Account safety | Confirmed erasure hides the profile, revokes sessions and queues deletion in the private schema. A retention schedule and purge worker are still required. Only administrators assign moderators. Only the assigned moderator or administrator can inspect selected evidence. |
| Billing | A captured INR payment for a recorded order grants 30 days. There is no automatic renewal. Duplicate captures are idempotent. Reconcile partial refunds separately. Verify checkout and webhook delivery in a Razorpay sandbox before deployment. |
| AI | The draft endpoint accepts selected message IDs with explicit consent. Local tests simulate provider failures. Verify live provider credentials, retention and language quality before enabling AI. |
| Media | Enable Storage and apply migrations 025 and 026 before updating the API and web app. See [Chat storage](docs/CHAT_STORAGE.md). New chat attachments are delivered after server validation on every plan. Photos are re-encoded. Videos, audio and PDFs receive size and signature checks only. Chat uploads do not receive malware scans. Profile photos retain the scanner workflow. |
| Calls | Incoming calls appear while the conversation is open. Same-network WebRTC uses gathered candidates. External relay infrastructure and physical device coverage are pending. |
| Mobile | See `mobile/README.md` for packaging prerequisites. No signed binary is included. |

## Billing (Phase 6)

### Plans

| Plan | Price | Chat slots | Messages/day | Voice calls | Video | AI draft | Personal AI | Priority |
|------|-------|-----------|--------------|-------------|-------|----------|-------------|----------|
| Free | ₹0 | 2 | 30 | 0 | — | — | — | — |
| Elite | ₹299/mo | 50 | 500 | 2/partner/day | Shared quota | ✓ | — | — |
| Premium | ₹799/mo | Unlimited | Unlimited | Unlimited | ✓ | ✓ | ✓ | ✓ |

### Flow

1. User visits `/subscription` → sees plan cards (PUB-03 / BILL-01)
2. Clicks **Upgrade** → backend creates Razorpay order (`POST /billing/checkout`)
3. Razorpay popup opens → user pays
4. On success → frontend calls `POST /billing/confirm-payment` (signature verified)
5. Webhook `POST /billing/webhook/razorpay` also activates the plan (authoritative)
6. `profiles.plan` updated → entitlements enforced server-side

### Safety hardening

- `PAYMENT_BYPASS_ENABLED=false` hard gate in production (no simulated checkout)
- Webhook signature verified with `razorpay.utilities.validateWebhookSignature`
- Safety features (report/block/delete) are **never** gated by plan
- AI draft / personal AI gated to Elite/Premium only

## Calls (Phase 7)

### WebRTC private voice/video calls (CALL-01, US-024/025)

- **Signaling:** Supabase Realtime (`call_signaling` table + postgres_changes channels)
- **Media:** native WebRTC (`RTCPeerConnection`, local candidates, relay setup pending)
- **Consent:** calls allowed only between users with an accepted chat
- **Quota:** per-partner daily call limits enforced server-side

### Plan entitlements

| Plan | Voice calls/partner/day | Video calls |
|------|------------------------|-------------|
| Free | 0 | 0 |
| Elite | 2 combined | Shared |
| Premium | Unlimited | Unlimited |

### Flow

1. User taps 📞/📹 in the chat header (gated by plan)
2. Backend `POST /calls/start` creates a `call_sessions` row, returns signaling channel
3. Caller creates WebRTC offer → `PUT /calls/{id}/offer`
4. Callee answers → `PUT /calls/{id}/answer`, sends SDP answer → `PUT /calls/{id}/answer-sdp`
5. ICE candidates exchanged via `POST /calls/{id}/ice` + Realtime
6. On connect, call quota is incremented; on end, duration is recorded

### Database

New tables (migration `002_calls_signaling.sql`):
- `call_sessions` — one row per call attempt (status, SDP, duration, signaling channel)
- `call_signaling` — transient signaling messages (audit trail)
- `call_quota_usage` — per-partner daily call counters

### Native (Android/iOS)

See the Capacitor configuration in `mobile/`. Signing and device validation are pending.

## Release Readiness (Phase 8)

### Security hardening

- **Security headers** — OWASP-recommended headers on all responses (X-Frame-Options, X-Content-Type-Options, HSTS, Permissions-Policy, no-cache)
- **Rate limiting** — `RateLimitGuard` (IP/user-keyed, in-memory; migrate to Redis for distributed deployments) applied to moderation write endpoints
- **Admin guard** — `AdminGuard` restricts moderation endpoints to users with `moderator`/`admin` role or whitelisted email
- **Audit logging** — all moderation actions written to `moderation_logs` table
- **Request tracing** — `X-Request-Id` header on every response for log correlation
- **Structured logging** — Winston JSON logs with context

### Health & observability

- `GET /health` — full status (DB latency, Supabase, AI/payment provider config, metrics)
- `GET /health/ready` — readiness probe (dependencies)
- `GET /health/live` — liveness probe
- Metrics surfaced: open reports, active calls

### Moderation console

- **Web UI:** `/moderation` — open reports list, stats dashboard, report evidence viewer
- **Actions:** resolve/dismiss reports, suspend/unsuspend users (with duration), audit log
- **API:** `/moderation/reports`, `/moderation/reports/:id`, `/moderation/reports/stats`, `/moderation/users/:id/suspend|unsuspend`, `/moderation/logs`
- All moderator endpoints are admin-gated + rate-limited

### Release documentation (`docs/`)

- `PRIVACY_POLICY.md` — draft privacy policy (legal review required)
- `INCIDENT_RUNBOOK.md` — SEV levels, incident playbooks, comms templates
- `DEPLOYMENT_PLAYBOOK.md` — env setup, CI/CD, rollback, monitoring, release checklist
- `UNRESOLVED_ISSUES.md` — blockers, open decisions, tech debt, risks, compliance checklist

## Environment Variables

Each layer has its own `.env.example`. Key secrets:

- **Database:** Supabase URL + keys
- **Backend:** Supabase service role key, JWT secret, AI keys, Razorpay keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`)
- **Frontend:** Supabase anon key (public only)

Never commit real values. Use managed secret storage in production.

## Security & Privacy

- Row Level Security (RLS) on all database tables
- JWT auth with short-lived access tokens
- Server-enforced quotas and consent checks
- No precise location stored
- Audit trail for moderation actions (`moderation_logs`)
- `PAYMENT_BYPASS_ENABLED=false` hard gate in production
- OWASP security headers on all API responses
- Rate limiting on sensitive endpoints
- Admin-gated moderation console
- Request tracing via `X-Request-Id`
- Structured JSON logging (Winston)

## License

UNLICENSED — proprietary.
