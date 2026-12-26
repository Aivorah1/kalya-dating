# KALYA — Deployment Playbook

**Last updated:** 2026-12-18  
**Status:** Draft for engineering review.

## Architecture

- **Web:** Next.js 14 on Vercel
- **API:** NestJS on Render
- **Database/Auth/Storage:** Supabase (PostgreSQL + Auth + Storage + Realtime)
- **AI:** Google Gemini + Groq (backend gateway)
- **Payments:** Razorpay (web billing)

## Environments

| Env | Supabase | Razorpay | Frontend | API |
|-----|----------|----------|----------|-----|
| Development | local/dev project | test keys | localhost:3000 | localhost:3001 |
| Staging | staging project | test keys | staging.kalya.app | staging API |
| Production | prod project | prod keys | kalya.app | prod API |

**Secret separation is mandatory.** Never share secrets across environments.

## Prerequisites

- Supabase project per environment (enable Email provider, Realtime, set Site URL + redirect URLs)
- Razorpay account (test + live keys)
- Gemini API key, Groq API key
- Vercel + Render accounts
- Domain + TLS certificate

## First-time setup

### 1. Database
```bash
cd database
# Run migrations/001_initial_schema.sql and 002_calls_signaling.sql in Supabase SQL Editor
# Run seed/001_plans.sql
```

### 2. Backend (Render)
```bash
cd backend
cp .env.example .env
# Fill: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY, AI keys, Razorpay keys
# Set PAYMENT_BYPASS_ENABLED=false in staging/prod
npm install
npm run build
npm run start:prod
```
- Render build command: `cd backend && npm install && npm run build`
- Render start command: `npm run start:prod`
- Add env vars in Render dashboard (match `.env.example`)

### 3. Frontend (Vercel)
```bash
cd frontend
cp .env.example .env.local
# Fill: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_API_URL
npm install
npm run build
```
- Vercel build: `cd frontend && npm install && npm run build`
- Add env vars in Vercel dashboard

## Environment variables checklist

### Backend
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `GEMINI_API_KEY`, `GROQ_API_KEY`
- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `PAYMENT_BYPASS_ENABLED` (=false in staging/prod)
- `FRONTEND_URL` (for email redirects)
- `LOG_LEVEL`

### Frontend
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_API_URL`

## Razorpay webhook

1. In Razorpay dashboard, set webhook URL: `https://<api-domain>/api/billing/webhook/razorpay`
2. Select events: `payment.captured`, `order.paid`, `subscription.cancelled`, `order.canceled`
3. Copy the webhook secret into `RAZORPAY_WEBHOOK_SECRET`

## Supabase manual config (one-time)

- [ ] Enable Email provider in Auth → Providers
- [ ] Set Site URL and add redirect URLs
- [ ] Enable Realtime on the project
- [ ] Run `database/seed/001_plans.sql`

## CI/CD

- GitHub Actions workflow (`.github/workflows/ci.yml`) runs on push:
  - Backend: `npm install && npm run build`
  - Frontend: `npm install && npm run build`
- Auto-deploy to Render/Vercel on merge to `main`

## Rollback

- **Render:** Revert to previous deployment version in dashboard
- **Vercel:** Promote previous deployment to production
- **Database:** Migrations are additive; rollback requires manual SQL (keep backups)

## Monitoring

- `/health/ready` for readiness probes
- Structured logs with `request_id` (Winston)
- Metrics: auth errors, AI quota failures, payment webhook retries, safety queue age, storage cost
- Alerts on error budget, suspicious request rates, failed backups, payment mismatches

## Release checklist

- [ ] All migrations applied to target environment
- [ ] Env vars set (no secrets in code)
- [ ] `PAYMENT_BYPASS_ENABLED=false` in staging/prod
- [ ] Razorpay webhook configured + secret set
- [ ] Supabase Realtime enabled
- [ ] Health checks passing
- [ ] Privacy policy + ToS reviewed by legal
- [ ] Moderation console accessible to moderators
- [ ] Backup/restore drill completed
- [ ] Rollback rehearsed

---
*Update this playbook with actual domains, owners, and vendor details before launch.*
