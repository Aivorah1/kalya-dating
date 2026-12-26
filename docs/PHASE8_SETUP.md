# Phase 8 local handover

Apply 016_phase8.sql, 017_maintenance.sql and 018_feedback.sql in order after migration 015. These have been applied to the isolated local KALYA QA database only. Back up any hosted database and test restore before deploying. Update API, workers and web client together.

## Operational switches

- DUAL_APPROVAL=true queues suspension requests for a second administrator. The proposer and target cannot approve. Default remains the existing single-admin workflow. Configure two authorized staff accounts before activation.
- Set NEXT_PUBLIC_SUPPORT_EMAIL at build time to the approved monitored mailbox. Missing values hide this link.
- Run node workers/scan.cjs in backend with the configured HTTPS scanner. A pending profile photo is normalized, scanned, and then reviewed by a different administrator under Operations. Changing the avatar invalidates the previous revision. Do not manually mark content clean.
- Schedule node workers/reconcile.cjs in backend using the existing server-only Razorpay and Supabase credentials. It checks up to 40 orders per run, oldest checks first. Monitor exit codes. Reconcile actual provider records before enabling sales. Tests used local fixtures. No renewal or grace policy was assumed.
- database/maintenance.sql is an optional owner-operated pg_cron installation script. Without psql variables it schedules only expired staging data, impression cleanup, expired traffic windows and unanswered calls. Supplying BOTH wait_days and retain_days also enables the destructive erasure schedule. Leave those unset until policy approval. No jobs were enabled during Phase 8.
- API rate counters use shared PostgreSQL storage. Configure a trusted proxy boundary and verify client addresses before launch. Current per-minute defaults are in backend/src/common/guards/rate-limit.guard.ts. Independent safety routes remain usable at quota.
- The UI uses the browser Supabase session and foreground WebRTC. Complete native storage, device-specific permissions, background calling and mobile push validation before native release.

## Evidence

The Phase 8 tests use synthetic members on a disposable local instance. Run npm run build in backend, then node --test --test-concurrency=1 test/phase8-local.cjs test/release-local.cjs with the local fixture environment. The reconciliation test expects an isolated order ledger. The full test:release:local script includes phase8-local.cjs for the final cycle.

The checklist uses the saved 157-row requirements extraction. Rows 133–157 provide section references only. Verify those and any intervening revisions against the original PDF. The counts describe overlapping requirements, never a percentage of production readiness.
