# KALYA — Backend API

NestJS API for the KALYA dating platform. Modular architecture with Supabase as the data layer.

## Structure

```
backend/
├── src/
│   ├── config/            # App configuration & env schema
│   ├── common/
│   │   ├── logger/        # Winston structured logging
│   │   └── design-tokens/ # Shared brand tokens
│   ├── auth/              # JWT auth, Supabase integration
│   ├── profiles/          # User profiles
│   ├── discovery/         # Matching & preferences
│   ├── chat/              # Connection requests + messaging
│   ├── moderation/        # Reports, blocks, audit log
│   ├── billing/           # Subscriptions, Razorpay (Phase 6)
│   ├── ai/                # AI gateway (Phase 5)
│   ├── health/            # Health checks
│   ├── app.module.ts
│   └── main.ts
├── .env.example
├── package.json
├── tsconfig.json
└── nest-cli.json
```

## Tech Stack

- **Framework:** NestJS (TypeScript)
- **Database:** Supabase (PostgreSQL + Auth + Storage)
- **Auth:** JWT + Supabase Auth
- **Validation:** class-validator + class-transformer
- **Logging:** Winston
- **API Docs:** Swagger (enabled in non-production)
- **Deployment:** Render

## Setup

1. Copy `.env.example` → `.env` and fill in values.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run migrations in Supabase (see `../database/`).
4. Start dev server:
   ```bash
   npm run start:dev
   ```
5. API docs available at `http://localhost:3001/api/docs`.

## Environment Variables

See `.env.example`. Key variables:

| Variable | Purpose |
|----------|---------|
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Admin key (server only) |
| `FRONTEND_URL` | Web origin for confirmation and recovery redirects |
| `GEMINI_API_KEY` | Google Gemini (Phase 5) |
| `GROQ_API_KEY` | Groq fallback (Phase 5) |
| `RAZORPAY_KEY_ID` | Razorpay public key (Phase 6) |
| `RAZORPAY_KEY_SECRET` | Razorpay secret (Phase 6) |
| `PAYMENT_BYPASS_ENABLED` | **HARD GATE**: must be `false` in production |

## Session checks

Enable Supabase email confirmations. Allow the frontend origin with paths `/auth/verify` and `/auth/reset` in the provider redirect settings. Run migrations in numeric order. The API verifies the Supabase bearer token and looks up current profile eligibility. The default access level requires an active, verified adult. Account routes also allow onboarding before the adult gate. Only trusted administrators should set the `admin` or `moderator` role in Supabase `app_metadata`.

Run `npm run build` and `npm run test:smoke` first. For integration tests, start a dedicated local Supabase stack with email confirmation and Mailpit enabled. Apply all migrations and the seed. Export the three Supabase variables above, `FRONTEND_URL` and `MAILPIT_URL` in the shell. Run `npm run test:auth:local`. The test requires loopback URLs, creates a temporary account, and exercises verification, refresh, role restrictions, suspension, revocation and password recovery.

## API endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | — | Health check |
| GET | `/health/ready` | — | Readiness probe |
| POST | `/auth/login` | — | User login |
| POST | `/auth/refresh` | — | Refresh token |
| POST | `/auth/logout` | ✅ | Logout |
| GET | `/profiles/me` | ✅ | Get own profile |
| PUT | `/profiles/me` | ✅ | Update profile |
| DELETE | `/profiles/me` | ✅ | Delete account |
| GET | `/profiles/:id/public` | ✅ | Public profile |
| GET | `/discovery/preferences` | ✅ | Get preferences |
| PUT | `/discovery/preferences` | ✅ | Update preferences |
| GET | `/discovery/matches` | ✅ | Get recommendations |
| POST | `/chat/requests` | ✅ | Send connection request |
| PUT | `/chat/requests/:id/respond` | ✅ | Accept/decline |
| GET | `/chat/conversations` | ✅ | List chats |
| GET | `/chat/conversations/:id` | ✅ | Get messages |
| POST | `/chat/conversations/:id/messages` | ✅ | Send message |
| POST | `/moderation/report` | ✅ | Report user |
| POST | `/moderation/block` | ✅ | Block user |
| GET | `/billing/entitlements` | ✅ | Plan entitlements |
| POST | `/billing/checkout` | ✅ | Create checkout |

## Phases

- **Phase 1 (now):** Foundation, auth scaffold, profiles, discovery, chat CRUD, moderation scaffold, billing/AI stubs.
- **Phase 2:** Full auth flow, email verification, adult gate.
- **Phase 3:** Matching eligibility, request lifecycle.
- **Phase 4:** Realtime messaging (WebSocket), media uploads.
- **Phase 5:** AI gateway (Gemini/Groq).
- **Phase 6:** Razorpay billing integration.
- **Phase 7:** WebRTC calls, native packaging.
