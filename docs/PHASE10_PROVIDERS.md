# Phase 10 provider setup

See [calls, push and upload deployment](CALLS_PUSH_SCANNING.md) for Metered credentials, the bundled private scanner and the combined worker command.

The API and browser run without paid provider credentials. Background workers are opt-in and use separate private files. The app uses Supabase PostgreSQL for quarantined files. A public bucket is unnecessary.

## Prepare the settings

Start with sandbox accounts and synthetic data. Store secrets in a deployment secret manager or the ignored files below. Never send them through chat, commit them, or put server keys in browser settings. Rotate any credentials previously present in Git before use.

| Feature | Where to configure | Owner input and acceptance check |
|---|---|---|
| AI | backend/.env | Select Gemini and/or Groq. Supply GEMINI_API_KEY and GEMINI_MODEL or GROQ_API_KEY and GROQ_MODEL. Set AI_DAILY_REQUESTS to the approved positive limit. Verify output with a fluent Telugu reviewer. Test fallback only when both providers are approved for the submitted data. |
| Payments | backend/.env | Use a Razorpay test key ID, key secret and separate webhook secret. Keep PAYMENT_BYPASS_ENABLED=false. Register the HTTPS API path /billing/webhook for payment.captured, order.paid and refund.processed. Check the order, entitlement and receipt after capture, duplicate delivery, partial and full refunds. |
| Payment reconciliation | backend/.env.reconcile | Supply RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET for the same account and environment as checkout. Verify a missed webhook is reconciled once. Refund execution stays with the provider. |
| Calls | backend/.env | Supply METERED_DOMAIN and METERED_SECRET_KEY or a self-hosted TURN_URL and TURN_SHARED_SECRET. Test a voice and a video call between two devices on different networks. Confirm the call works when relay is required. |
| Media | backend/.env.scan | Use SCANNER_SOCKET=/run/kalya/scan.sock with the bundled scanner, or clear it and provide SCANNER_URL and SCANNER_TOKEN for an approved HTTPS scanner and sanitizer. See [the gateway contract](RELEASE_CONFIGURATION.md). Verify clean, rejected and unavailable results. Failed scans leave files private. Portraits also require staff approval. |
| Browser notifications | backend/.env.push | Set VAPID_CONTACT to a monitored mailto address or HTTPS contact URL. Keep a stable VAPID key pair. Run npm --prefix backend run push:keys only on a fresh installation with no push file. It refuses overwrites. Test opt-in, generic lock-screen content, unsubscribe and expired subscriptions. |
| Web build | frontend/.env.local for local use or root .env for Compose | Provide NEXT_PUBLIC_SUPPORT_EMAIL. After push delivery is configured, copy only the public VAPID value to NEXT_PUBLIC_VAPID_PUBLIC_KEY. Rebuild web after changes. |

Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in each selected worker's private file. Use a dedicated server key per worker on the same project and restrict who can access the worker runtime. Keep each file limited to its template's fields. The API and web configuration stays separate. Templates are named backend/.env.<job>.example.

## Check and schedule

From the repository root, run the following checks before enabling jobs. The first command reads the local web file. The second checks the Compose web configuration and returns a failing exit code for any missing integration. Omit --strict if some providers are intentionally disabled. These checks make no network calls.

```powershell
npm.cmd --prefix backend run providers:check -- --local
npm.cmd --prefix backend run providers:check -- --strict
```

With a configured Compose deployment, select only approved jobs. Example for the scanner alone:

```powershell
docker compose -f compose.yaml -f compose.workers.yaml --profile scan config --quiet
docker compose -f compose.yaml -f compose.workers.yaml --profile scan up -d --build scan
docker compose -f compose.yaml -f compose.workers.yaml --profile scan logs --tail 20 scan
docker compose -f compose.yaml -f compose.workers.yaml --profile scan stop scan
```

Use push or reconcile in place of scan for those jobs. The final command pauses the worker. Leave the API and database running. Run one replica per queue. The scheduler waits after each completed batch and backs off on failures. Default delays are 30 seconds for scanning, 15 seconds for push and 15 minutes for reconciliation. Delays double after failures up to five increases or one hour. Successful batches reset the delay. Alert on repeated failures or missing completion logs. Investigate stalled scan items before retrying. The scheduler does not perform account erasure or change Supabase cron jobs.

## Test boundaries

The isolated Supabase tests use synthetic members, a fake payment ledger and simulated provider responses. They cover consent, AI fallback, safety refusals, missing providers, upload quarantine, push content, signed webhook processing, refunds, reconciliation and relay credential generation. The separate scheduler tests check serialization, retries, secret-free logging and configuration mismatches. Run npm --prefix backend run test:providers for the offline tests. Do not point local fixtures at hosted data.

Live mail delivery, payment settlement, AI quality, scanner accuracy, push delivery and carrier-network calling require separate acceptance tests. Keep production enrollment and sales closed until the owner approves them.
