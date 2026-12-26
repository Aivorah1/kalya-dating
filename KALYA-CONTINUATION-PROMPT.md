# KALYA — Continuation Prompt for Next AI Session

## 📋 Handoff Package

Give the next AI these three things:

1. **This prompt** (the continuation instructions below)
2. **The PRD PDF** (`PRD.pdf`) — full product specifications, screen IDs, acceptance criteria
3. **GitHub repo** — https://github.com/TejaKonasani/kalya-dating (private, owner: TejaKonasani)

---

## 🎯 Project Overview

**KALYA** — Privacy-first, adults-only dating platform, India-first launch.
Responsive web (Next.js), with Android/iOS planned.

**Core principles (non-negotiable):**
- Adults 18+ only
- Mutual acceptance before ordinary chat
- No secret AI impersonation (AI companion is clearly labeled)
- No public precise location
- No sale of private chat content for advertising
- Reporting, blocking, deletion, core safety are NEVER paywalled
- Subscriptions never override consent
- AI drafts require explicit user approval before sending

**Tech stack:**
| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14 (App Router), TypeScript, Supabase JS client |
| Backend | NestJS, TypeScript, Swagger/OpenAPI |
| Database | Supabase (PostgreSQL + Auth + Storage + Realtime) |
| AI | Google Gemini (`gemini-1.5-flash`) + Groq (`llama-3.1-8b-instant`) gateway |
| Payments | Razorpay (INR) |
| Hosting | Vercel (web), Render (API) |

---

## ✅ What's Already Done (Phases 0–5)

### Phase 0 — Product decisions
PRD finalized, screen IDs defined, acceptance criteria written.

### Phase 1 — Foundation
- **Database:** Supabase schema (`database/migrations/001_initial_schema.sql`) — 12 tables with RLS policies and triggers:
  - `profiles`, `connections`, `connection_requests`, `connection_logs`
  - `chats`, `messages`, `message_attachments`
  - `ai_companion_sessions`, `ai_companion_messages`, `ai_requests`
  - `subscription_plans`, `subscriptions`
- **Backend:** NestJS scaffold (`backend/`) — auth, profiles, discovery, chat, moderation, billing (stub), AI gateway (stub), health, onboarding modules
- **Frontend:** Next.js responsive shell (`frontend/`) — design tokens, theme toggle, AppShell, ErrorBoundary, landing/auth/placeholder pages
- Root `README.md`, `.gitignore`

### Phase 2 — Identity & Onboarding
- **Backend:** Full Supabase Auth integration + Onboarding module (adult gate, profile creation, avatar upload, preferences, account deletion)
- **Frontend:** Signup/login/email-verify/forgot-password pages + multi-step onboarding wizard + ErrorBoundary
- Supabase creds wired into `.env.example` files
- DB verified (12 tables exist)

### Phase 3 — Discovery & Consent
- **Backend:** Discovery matching service (age calc, ±5yr toggle, mutual preferences, region filter, exclude blocked/requested/self), connection request lifecycle (send with daily quota=10, accept/decline/block/report/withdraw, accepted→auto-create chat), block cascades + audit logs
- **Frontend:** Connect dashboard (`/connect`), discovery profile screen (`/discover/[id]`), request confirmation modal, requests inbox (`/requests`)
- **Exit criteria:** US-005 through US-010, US-017 met

### Phase 4 — Messaging & Media
- **Backend:** Enhanced chat service (quota=20/day, read/delete status, attachments join table), media service/controller (presigned upload URLs for photo/video/voice/PDF, attachment record, scan-status workflow), `/chat/quota` endpoint
- **Frontend:** `useConversation.ts` hook (Supabase Realtime `postgres_changes` on `messages`), conversation screen (`/chats/[id]` — live messages, composer, quota display, delete), `AttachmentPicker.tsx` component
- **Exit criteria:** US-011 through US-016 met
- ⚠️ Supabase Realtime must be enabled on the project

### Phase 5 — AI Gateway ✅ COMPLETE THIS SESSION
- **Backend AI service** (`backend/src/ai/ai.service.ts`): Gemini + Groq routing with fallback, plan-gated access, companion session/message logging to `ai_companion_sessions`/`ai_companion_messages`, request logging to `ai_requests`
- **Backend controller** (`backend/src/ai/ai.controller.ts`):
  - `POST /ai/personal` (AI-01 — personal AI assistant)
  - `POST /ai/draft` (AI-02 — conversation draft)
  - `POST /ai/translate` (AI-02 — message translation)
  - `POST /ai/companion` (AI-04 — AI companion chat)
  - `GET /ai/companion/session` (AI-03 — get current session)
  - `DELETE /ai/companion/session` (AI-03 — clear history)
- **Frontend AI assistant** (`frontend/src/app/ai/page.tsx`): chat UI calling `/ai/personal`, link to companion
- **Frontend companion** (`frontend/src/app/ai/companion/page.tsx`): chat UI with session persistence, clear-history via DELETE
- **Conversation draft UI** (`frontend/src/app/chats/[id]/page.tsx`): ✨ AI button in chat composer generates reply draft from recent context, review panel with "Use draft" / "Discard" buttons, explicit consent before sending
- `.env.example` updated with real keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, models `gemini-1.5-flash` / `llama-3.1-8b-instant`)
- **Exit criteria:** AI-01 through AI-04 met

---

## 🔑 Credentials (provided by user)

### AI configuration (use ignored `backend/.env`, keep example values blank)
- **Gemini:** project `365200211761` ("Kalya"), configure in `backend/.env` as `GEMINI_API_KEY`
- **Groq:** configure in `backend/.env` as `GROQ_API_KEY`

### Razorpay (Phase 6 — NEW this session)
```
Test API Key:    [removed - rotate before use]
Test Key Secret:    [removed - rotate before use]
```
- Use **test** keys only. Production keys come later.
- Razorpay webhook endpoint: `POST /api/billing/webhook/razorpay` (already scaffolded)

---

## ⚠️ Known Issues / Manual Steps Still Pending

1. **`.github/workflows/ci.yml`** exists locally but could NOT be pushed to GitHub — the GitHub API skill fails on deeply nested paths (`.github/workflows/`). File is at `/opt/sandbox/workspace/kalya-dating/.github/workflows/ci.yml`. Needs manual push via GitHub web UI or git credentials.

2. **Supabase manual config** (one-time setup in Supabase Dashboard):
   - Enable Email provider in Auth → Providers
   - Set Site URL and add redirect URLs
   - Enable Realtime on the project (for Phase 4 chat live updates)
   - Run `database/seed/001_plans.sql` in SQL Editor to seed subscription plans

3. **Frontend `npm install`** was slow/stuck in sandbox — code is committed, build ready once deps resolve.

4. **Billing service is a stub** — `billing.service.ts` returns placeholder orders; Razorpay API not yet called. Webhook handler returns `{ processed: false }`.

---

## 🚀 Phase 6 — Razorpay Billing (NEXT TASK)

**Goal:** Implement real Razorpay checkout + webhook so subscriptions activate plan entitlements.

**User stories (from PRD):**
- US-018: User sees subscription plans (Free / Elite ₹299/mo / Premium ₹799/mo)
- US-019: User initiates checkout → Razorpay checkout popup
- US-020: Payment success → webhook updates `subscriptions` table → plan activates immediately
- US-021: Plan entitlements enforced (chat slots, messages/day, AI features, voice calls)
- US-022: User can view/manage current subscription
- Safety: `PAYMENT_BYPASS_ENABLED=false` hard gate in production; never paywall safety features

**Backend work needed (`backend/src/billing/`):**
1. Install Razorpay SDK: `npm install razorpay`
2. Update `billing.service.ts`:
   - Add `razorpay` client instance (key + secret from env)
   - Implement real `createCheckoutSession()` → calls `razorpay.orders.create()`
   - Implement real `handleWebhook()` → verify `x-razorpay-signature` with `razorpay.utilities.validateWebhookSignature()`, then update `subscriptions` table and set `profiles.plan`
   - Add `activatePlan(userId, plan)` helper
3. Update `billing.controller.ts` if needed (webhook should NOT require JWT auth — it's a public endpoint verified by signature)
4. Add env vars to `.env.example`: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PAYMENT_BYPASS_ENABLED`

**Frontend work needed (`frontend/`):**
1. New subscription/upgrade screen (`/subscription` or `/pricing`) showing the 3 plans with features
2. Razorpay checkout integration (load Razorpay SDK script, open checkout on "Upgrade" click, handle `onSuccess`/`onError` callbacks)
3. After success, call backend to confirm activation (or rely on webhook)
4. Show current plan badge in profile/nav
5. Gate AI features (`/ai/personal`, draft) by entitlement — show "Upgrade to Premium" if not entitled

**Database:**
- `subscription_plans` seed already exists (`database/seed/001_plans.sql`) — verify it has free/elite/premium rows
- `subscriptions` table schema exists — ensure columns support: `user_id`, `plan`, `razorpay_order_id`, `razorpay_payment_id`, `razorpay_signature`, `status`, `current_period_start`, `current_period_end`, `created_at`, `updated_at`

**Acceptance criteria for Phase 6:**
- [ ] Test payment flow works end-to-end (checkout → success → plan active)
- [ ] Webhook signature verification implemented and tested
- [ ] Plan entitlements enforced on chat quota, AI features, voice calls
- [ ] Free features (safety/reporting/blocking) never gated
- [ ] `PAYMENT_BYPASS_ENABLED` hard gate works in staging
- [ ] Backend builds with no errors (`npm run build` passes)
- [ ] Frontend builds with no errors (`npm run build` passes)

---

## 📁 Repository Structure (current)

```
kalya-dating/
├── backend/
│   ├── src/
│   │   ├── ai/              # Phase 5: Gemini+Groq gateway ✅
│   │   ├── auth/            # Phase 2: Supabase Auth + JWT ✅
│   │   ├── billing/         # Phase 6: STUB — needs Razorpay impl
│   │   ├── chat/            # Phase 4: chat + media + connections ✅
│   │   ├── common/          # design tokens, logger
│   │   ├── config/          # app config
│   │   ├── discovery/       # Phase 3: matching ✅
│   │   ├── health/          # health check
│   │   ├── moderation/      # report/block ✅
│   │   ├── onboarding/      # Phase 2 ✅
│   │   ├── profiles/        # Phase 2 ✅
│   │   ├── app.module.ts
│   │   └── main.ts
│   ├── .env.example         # has real AI keys + placeholder Razorpay
│   ├── package.json
│   └── tsconfig.json
├── database/
│   ├── migrations/001_initial_schema.sql   # 12 tables + RLS ✅
│   ├── seed/001_plans.sql                  # subscription plans ✅
│   ├── schema.md
│   └── README.md
├── frontend/
│   ├── src/
│   │   ├── app/
│   │   │   ├── ai/         # Phase 5: assistant + companion ✅
│   │   │   ├── auth/       # Phase 2 ✅
│   │   │   ├── chats/      # Phase 4 ✅ (+ draft UI Phase 5)
│   │   │   ├── connect/    # Phase 3 ✅
│   │   │   ├── discover/   # Phase 3 ✅
│   │   │   ├── onboarding/ # Phase 2 ✅
│   │   │   ├── login/ signup/ forgot-password/ verify/
│   │   │   ├── profile/
│   │   │   ├── layout.tsx, page.tsx, globals.css
│   │   ├── components/     # AttachmentPicker, AppShell, ErrorBoundary, ThemeProvider
│   │   ├── hooks/          # useConversation, useMatches, useRequests
│   │   └── lib/            # supabase client, design-tokens
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── .gitignore
└── README.md
```

---

## 🧭 Standing Rule (from POKEE.md)

> Every repo needs `frontend/`, `backend/`, `database/` fully connected end-to-end with no errors.

This means after Phase 6:
- Backend builds cleanly (`npm run build`)
- Frontend builds cleanly (`npm run build`)
- Database schema matches what backend queries
- All three layers wired together (env vars, Supabase client, API routes)

---

## 📌 How to Proceed

1. Read this prompt + PRD.pdf
2. Clone/open the GitHub repo (or work from local workspace if provided)
3. Verify current state matches this summary
4. Implement Phase 6 (Razorpay billing) per the spec above
5. Test end-to-end with Razorpay test keys
6. Commit and push to `main`
7. Update README to mark Phase 6 complete

**Next phase after 6:** Phase 7 — Calls & native (WebRTC private calls, Android/iOS wrappers)
