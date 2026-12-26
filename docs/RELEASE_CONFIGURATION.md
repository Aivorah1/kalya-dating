# Release configuration

For a new Supabase project follow [the hosted installation guide](SUPABASE_SETUP.md). For a version 009 database apply SQL migrations 010–019 in order following 001–009. Back up the database first. Exercise a restore on an isolated project before a public release. No host deployment or destructive jobs run automatically.

## Web and API

See [Phase 10 provider setup](PHASE10_PROVIDERS.md) for the offline configuration check, isolated worker files and opt-in schedules.

Use Node 22, private HTTPS Supabase credentials and a transactional email domain. Supply public build values from compose.yaml in the root .env. Keep server secrets exclusively in backend/.env or managed secrets. Set NODE_ENV=production, PORT=3001, FRONTEND_URL to the approved HTTPS origin and PAYMENT_BYPASS_ENABLED=false. Configure redirects for /auth/verify and /auth/reset. Run docker compose up --build behind an HTTPS reverse proxy. Monitor /health/live, application errors and the operations queue. Roll back app images first if the deployment fails. Restore a snapshot only after review.

## Required owner decisions

- Approve and version the pilot policy text before opening registration. Leave AGE_REVIEW_ENABLED=false for the standard registration flow. Supabase must allow the frontend /auth/verify redirect. After confirmation members log in and the API checks their recorded birth date automatically. This is self-declaration, not independent age verification. Enable it only for trained administrators with an independent age-assurance process. Bootstrap staff in a trusted Supabase environment with server-controlled app metadata and verified eligibility. Never grant roles through public signup.
- Retention scheduling is disabled by default. Approve wait and restricted-record retention days. Review holds in kalya.deletions before running kalya.purge_due(wait_days,retain_days) via a restricted database scheduler. Each call permanently deletes up to 50 queued accounts and cascaded content. No automatic purge of external vendor copies is included.
- Configure verified Razorpay capture and full or partial refund events. The app grants 30 days without renewal. Review refund requests in Operations and execute approved refunds only through the provider.
- AI_DAILY_REQUESTS defaults to 30 AI requests per paid member per UTC day. A configured request consumes one allowance even if it fails. Automatic fallback uses the same allowance and can incur a second provider charge. With no configured provider, no allowance is used. Configure trusted Gemini and Groq credentials and cost alerts. AI chat history is opt-in.
- TURN_URL and TURN_SHARED_SECRET enable one-hour relay credentials. In their absence local candidates only are used. Validate carrier networks and physical devices before launch.
- Run node workers/scan.cjs periodically in an isolated backend worker. SCANNER_URL must be an approved HTTPS malware and sanitization gateway. Supply SCANNER_TOKEN via secrets. Gateway accepts a binary POST with X-Asset-ID and returns JSON with id and status rejected or id, status clean, sanitized true, matching mime and sanitized base64. Missing or invalid results leave files private. Review stuck jobs. Profile photos use the same scanner followed by administrator review. See [Phase 8 setup](PHASE8_SETUP.md) for worker, scheduling and approval settings.
- For opt-in Web Push, configure NEXT_PUBLIC_VAPID_PUBLIC_KEY on web, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_CONTACT on the worker. Schedule node workers/push.cjs with server credentials. Monitor failed attempts and infrastructure capacity. Native APNs and FCM registration remain separate.
- See mobile/README.md for generating both platforms. Run node permissions.cjs after regeneration. Use only an approved HTTPS app host. No signing credentials, build outputs or production secrets belong in Git.
