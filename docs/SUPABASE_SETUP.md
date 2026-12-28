# KALYA hosted Supabase setup

Phase 9 prepares one dedicated hosted project per environment. No hosted database, credentials, customer records, email delivery or production deployment were used in the local rehearsal.

## 1. Choose the target

Create a project in an organization you control in the [Supabase dashboard](https://supabase.com/dashboard). Suggested name is kalya-production. For the India-first launch consider [Mumbai, ap-south-1](https://supabase.com/docs/guides/platform/regions). Confirm residency, billing and recovery goals. Store the database password in your password manager. The app and SQL Editor installation do not need this password. Limit dashboard access and enable MFA for project administrators.

Use a separate project for staging. Never copy local Auth users or local DOB approvals into the hosted project. Keep public registration paused until the database and email checks are ready. Confirm which web origin, API origin, sending domain and monitored support address to use.

## 2. Install the database

Use a fresh, empty Supabase project. Check the project reference in the dashboard before each operation. Keep the Data API enabled with public available and kalya excluded from exposed schemas. Leave the Supabase-managed Auth system and supabase_realtime publication intact. The installer adds only public.messages to that publication for chat updates. Calls use authenticated polling.

From the repository root, run the following offline command with Node 22.

```powershell
node database/build-install.cjs
```

Open database/out/install.sql and run the complete file once in the intended project's SQL Editor as owner. This generated file contains no credentials. The transaction refuses existing public tables, KALYA schemas or Auth users. It includes migrations 001–029, reference plans and verification. Expect the database checks to pass. If an error occurs, stop and review it before retrying. Never reset an existing project to get past this check.

For an existing project take a recoverable backup, check the installed version and review schema differences first. For a confirmed version 018 database apply only database/migrations/019_hosted_access.sql, then database/seed/001_plans.sql if reference rows are missing, followed by database/verify.sql. The seed preserves existing plan rows. Confirm any existing prices independently. The generated installer uses the SQL Editor and does not register Supabase CLI migration history. Record the applied revision and bundle SHA256 in the release log.

For an existing database at 024, apply database/migrations/025_chat_delivery.sql and then database/migrations/026_private_chat_storage.sql. At 025 continue with 026. Apply 027_chat_controls.sql after 026 for inbox previews, message controls and per-conversation presence. Then apply 028_request_profiles.sql for pending request profiles and approved portraits. Apply 029_request_privacy.sql before starting the updated API to enable field visibility choices for both sides of pending requests. Enable Supabase Storage first and verify the private kalya-chat bucket exists before switching the API and web client together. New chat attachments are validated and delivered immediately. Existing pending attachments remain private until the legacy scanner processes them. Profile photo review is unchanged.

Run database/verify.sql again at any time. It checks Auth triggers, RLS, role grants, private schema access, message publication, plan limits, absence of active local DOB approvals and restricted maintenance functions. See [Data API permissions](https://supabase.com/docs/guides/database/hardening-data-api).

New chat attachments use the private kalya-chat bucket. Existing database files remain readable. See [Chat storage](CHAT_STORAGE.md) for runtime requirements and tests. No public Storage bucket is required. Plan for database size, backup growth and private media retention before enabling real traffic. Profile photos still require the scanner for release.

## 3. Configure Auth

Enable the email and password provider, require email confirmation and disable anonymous sign-in. Keep unsupported providers off. Use at least the app minimum of eight characters. Set appropriate email rate limits. For a controlled test, enable signup only once permitted to receive registrations. The signup trigger requires KALYA metadata, so use the application signup form for the initial accounts.

Set Site URL to the exact HTTPS web origin. Add these [redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls) using your real domain in place of the example.

- https://app.example.com/auth/verify
- https://app.example.com/auth/reset

Use no wildcard, localhost, preview or unrelated domains on production. FRONTEND_URL is the same origin with no trailing slash. Rebuild the web app when a public environment variable changes.

## 4. Configure email delivery

Verify your sender domain with your email provider. Publish the provider's DNS records for SPF and DKIM and review DMARC. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) directly in Supabase Auth. Enter the sender address, display name, SMTP host, port, username and SMTP password there. Disable email link tracking for Auth mail. The default Supabase sender restricts recipients to team members.

In [Auth email templates](https://supabase.com/docs/guides/auth/auth-email-templates), use database/hosted-email/confirm.html for signup confirmation and recover.html for password recovery. Suggested subjects are “Confirm your KALYA email” and “Reset your KALYA password”. Preserve the ConfirmationURL variable.

## 5. Supply application settings privately

Use [Project Settings and API Keys](https://supabase.com/docs/guides/getting-started/api-keys). Prefer the publishable and secret keys. The application keeps its existing environment variable names. Do not send secret keys, database passwords, SMTP passwords, recovery URLs or access tokens in chat or commit them. Keep provider and database administrator credentials outside app settings.

| Dashboard or owner value | API runtime | Web build |
|---|---|---|
| Standard https://PROJECT_REF.supabase.co URL | SUPABASE_URL | NEXT_PUBLIC_SUPABASE_URL |
| Publishable key | SUPABASE_ANON_KEY | NEXT_PUBLIC_SUPABASE_ANON_KEY |
| Server secret key | SUPABASE_SERVICE_ROLE_KEY | Never |
| Web origin | FRONTEND_URL | — |
| Public API origin | — | NEXT_PUBLIC_API_URL |
| Support mailbox | — | NEXT_PUBLIC_SUPPORT_EMAIL |

Use backend/.env.production.example as the API template and .env.production.example as the web template. For Compose, populate backend/.env and the root .env respectively. For managed hosting, use the two services' separate secret and build settings. No hosted values were written locally. Do not overwrite existing files. Use the standard Supabase hostname for this version's validator. Set NODE_ENV=production and PAYMENT_BYPASS_ENABLED=false. Keep AGE_REVIEW_ENABLED=false until the approved review process and staff are ready.

For a private workstation with these two files, run from the repository root. Use Node 22.12 or later on the Node 22 line.

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix backend run build
npm.cmd --prefix backend run supabase:check -- .env ../.env
npm.cmd --prefix backend run supabase:check -- .env ../.env --online
```

The offline check validates formats, URLs and public/server separation. The optional online check uses the configured project to read Auth settings and invoke the protected database readiness RPC. It does not create accounts or modify data. It cannot verify the allowed redirect list, SMTP inbox delivery, legal approval or staff readiness. With managed secrets, run checks in a trusted environment where these files can be mounted temporarily. Avoid exporting keys to shared or public logs.

### Local verification against hosted Kalya

For a controlled local test, use the ignored backend/.env with NODE_ENV=development, HOST=127.0.0.1, PORT=3001, FRONTEND_URL=http://localhost:3000 and PAYMENT_BYPASS_ENABLED=false. Use frontend/.env.local with NEXT_PUBLIC_API_URL=http://localhost:3001. Both services need the same hosted URL and publishable key. Keep the secret key only in the backend. Allow only the two exact local callback paths /auth/verify and /auth/reset for this test. Restore HTTPS settings and remove localhost redirects before launching.

With both services listening on loopback, run `npm --prefix backend run supabase:check:local` from the repository root. It checks the local configuration, hosted email settings, API readiness, guest rejection, headers and web routes in that order. It sends no email and does not exercise password changes or signed-in browser sessions. Keep the production check separate.

## 6. Prepare operational access and recovery

- Approve an independent age verification process and identify the first administrator and a separate trusted reviewer. Provision staff only via a trusted administrator using server-controlled app_metadata.role. Record the approved initial eligibility review under owner supervision. The first administrator must be independently age verified and complete onboarding. A role alone cannot open the dashboard. Never use the local DOB method, a self-review or a fabricated verification reference. Keep the pilot closed until this is settled.
- Enable AGE_REVIEW_ENABLED only after the process is approved. Enable DUAL_APPROVAL only when two eligible admins are available. Use separate named accounts.
- Confirm [backup retention and recovery options](https://supabase.com/docs/guides/platform/backups) for your plan. Decide acceptable data loss and recovery time. Rehearse restoration to an isolated target before launch. The local pg_dump drill validated the application schema with synthetic Auth prerequisites only. It does not validate hosted backups or managed infrastructure.
- If using pg_cron, review database/maintenance.sql. The optional transient schedule removes expired tickets and stale windows and closes unanswered calls. The deletion job permanently removes account data. Leave it disabled until both retention periods and legal holds have owner approval. See PHASE8_SETUP.md for details. No schedules are installed by the bootstrap.
- Configure API readiness monitoring at /health/ready and liveness at /health/live. Verify TLS, restricted administrative access, proxy client addresses, alert ownership, capacity, email failures and delivery queues.

### First administrator, owner-supervised procedure

1. Obtain approval for the named administrator, the independent reviewer and the age-assurance process. Use an isolated staging project first. Do not approve anyone based on a self-reported date.
2. During controlled signup, both people register through KALYA and confirm their mail. Verify the two different account UUIDs and email addresses in Auth. The administrator requests an age review with AGE_REVIEW_ENABLED=true. Both profiles must exist before recording the decision.
3. The first reviewer cannot use a dashboard that is still locked. After a real check, the database owner can record the independently approved outcome in SQL Editor using the existing review procedure. Replace all three placeholders with verified values. The reference must be a non-sensitive tracking ID. No identity document belongs in SQL. This operation records a manual approval and audit entry. Do not execute without the independent decision.

```sql
select public.review_adult(
  person => '<administrator UUID>'::uuid,
  staff => '<independent reviewer UUID>'::uuid,
  approved => true,
  ref => '<approved reference>'
);
```

4. Have the administrator complete onboarding, with discovery visibility off. The project owner can then grant only the approved account its staff role using the [server-side Auth admin API](https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid). Use a trusted backend client, verify the returned user ID and check for errors. Preserve other metadata. Do not add role fields to the signup form or to editable user metadata.

```js
const {data, error} = await admin.auth.admin.updateUserById(verifiedAdminId, {
  app_metadata: {role: 'admin'}
});
if (error || data.user?.id !== verifiedAdminId || data.user.app_metadata.role !== 'admin') {
  throw new Error('Staff assignment was not confirmed');
}
```

5. Sign out and back in. Confirm the approved administrator can open Operations and a normal test member cannot. Record this authorization in the owner's access register. Future reviews go through the assigned administrative process.

### Routine maintenance

In the hosted SQL Editor, check the current project and run the following as the database owner after approving routine cleanup. Each minute the job removes expired upload tickets, request windows older than two minutes and impressions at least 24 hours old. It marks ringing calls older than 45 seconds as missed and clears their offer and answer.

```sql
create extension if not exists pg_cron;
select cron.schedule('kalya-transient','* * * * *','select kalya.cleanup_transient()');
```

After the next minute boundary, check for a successful run. This query only reports the job and its latest run.

```sql
select j.jobname, j.active, j.schedule, r.status, r.end_time
from cron.job j left join lateral (
  select status, end_time from cron.job_run_details
  where jobid=j.jobid order by runid desc limit 1
) r on true where j.jobname='kalya-transient';
```

To pause routine cleanup, run `select cron.unschedule('kalya-transient');`. This stops future runs. Account erasure is separate and requires approved retention windows.

### Manual age review

With a trained reviewer available, enable AGE_REVIEW_ENABLED on the API and restart it. The applicant requests a check in Onboarding. An independent administrator uses Operations → Age reviews to match the applicant to a completed external check and record the outcome with a non-sensitive reference. Never enter identity documents in the reference. A declined applicant may appeal. Use **Check again** to refresh the decision and resume setup. Until approved, the applicant cannot continue to profile setup or discovery.

The isolated Supabase test uses a synthetic reviewer and local Mailpit. It exercises the request, decline, appeal, approval, profile, avatar, preferences and consent steps. Keep its environment separate from the hosted project. Local date-of-birth checks require a loopback Supabase URL, a test or development API and manual review disabled.

## 7. Acceptance gates before launch

| Check | Expected result |
|---|---|
| Database verification | Pass on the intended project, no copied local accounts |
| Online check | Auth settings and protected RPC pass |
| Web and API | Correct origins, API readiness HTTP 200, clean browser network log |
| Email | A controlled recipient can verify, reset the password and log in. Expired or reused links fail safely |
| Eligibility | Unapproved users cannot discover or message. Independent approval unlocks onboarding |
| Privacy | Test two consenting accounts and a third unauthorized account in staging. Verify chat delivery, revocation, blocks and private media access |
| Recovery | Document a successful isolated restore and rollback decision |
| Launch | Review outstanding policy, moderation, scanner and provider dependencies before opening registration |

Do not point the local regression fixtures or database/test-install.cjs at a hosted database. The latter is restricted to the existing local KALYA QA Docker container and creates and removes two disposable databases.
