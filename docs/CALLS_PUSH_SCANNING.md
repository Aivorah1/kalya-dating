# KALYA calls, alerts and upload processing

Implementation handoff. No builds, tests, service launches or deployment were performed for this change.

## Deployment

Deploy the frontend and API together because relay requests now include the call session ID. The web build needs the public VAPID key at build time. Set production origins in the web and API environment first. Use the same Supabase project for the API and the workers, including the web device and quarantine migrations. Transfer private settings through your hosting secret manager. Ignored local files do not travel with Git.

The following command is for the deployment operator when ready. It starts the API and web app along with push and scanning, and processes existing queued work.

```sh
docker compose -f compose.yaml -f compose.workers.yaml --profile push --profile scan up -d --build
```

With a separate web host, use the same two Compose files and profiles and select the services `push scan` instead of starting a second web server. The supplied overlay depends on its API service. Use one replica per queue. The scanner and scan worker must share a Linux Docker volume on the same host. Serverless web hosting alone cannot run this stack.

## TURN

- Set METERED_DOMAIN and METERED_SECRET_KEY in the backend runtime. Only the domain and secret are used by this REST API. METERED_APP_ID is optional.
- The backend issues four-hour credentials per call participant. It obtains the relay list from Metered and returns only TURN URLs and temporary credentials after verifying session membership and chat access. The client requests relay-only media when TURN is configured. An unavailable configured relay fails the call rather than exposing peers through an automatic direct connection.
- An optional separately configured TURN_URL and TURN_SHARED_SECRET pair permits a self-hosted relay fallback. Never substitute a Metered API key for the shared secret.
- Metered usage counts toward the account allowance. Monitor relay bandwidth and avoid paid upgrades if a zero-cost account is required. There is no automatic renewal for a single call beyond the credential lifetime.
- [Create credentials](https://www.metered.ca/docs/turn-rest-api/post-create-credential/) and [retrieve ICE servers](https://www.metered.ca/docs/turn-rest-api/get-credential/). Keep outbound request query strings out of proxy and monitoring logs.

## Web Push

- The public key is NEXT_PUBLIC_VAPID_PUBLIC_KEY in the root Compose environment and frontend/.env.local. Only the push worker gets VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY, VAPID_CONTACT and its Supabase service role settings in backend/.env.push.
- Serve /alerts.js on the same HTTPS origin. Members opt in on Notifications. The browser registers via /profiles/device and the existing database trigger queues notices. The worker sends generic text, retries transient failures and removes expired subscriptions. This is browser Web Push. Native APNs and Firebase integrations are separate.
- Changing the public key requires a new web build and members enabling alerts again. Keep the private key out of the browser and image layers.

## Uploads

- Set SCANNER_SOCKET=/run/kalya/scan.sock in backend/.env.scan along with SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. The scanner itself has no database credentials. The private socket replaces an external API key for this deployment.
- The antivirus container requires access to download and update signatures. Its database persists in the signatures volume. Allocate memory for ClamAV in addition to the API and workers. No scanner port is published. Wait for the signature database to load. While unavailable, jobs remain private and the worker backs off.
- The worker dequeues pending attachments and profile photos. The sanitizer scans both the input and regenerated output with ClamAV. The worker checks the matching asset, MIME, size and format before releasing an attachment. Profile photos still require moderation.
- JPEG photos are re-encoded. PDFs are rasterized, capped at 40 pages and rebuilt without forms, scripts or selectable text. Encrypted documents are rejected. Audio and video are transcoded using FFmpeg. Conversions that exceed their time or output budget can be rejected. No malware scanner guarantees that every malicious file is detected.
- An external gateway is still supported. Clear SCANNER_SOCKET and configure SCANNER_URL and SCANNER_TOKEN with the HTTPS contract in RELEASE_CONFIGURATION.md. For an external-only deployment omit the bundled sanitizer, antivirus dependency and socket mount.
- Plan monitoring for scan backlog, signature freshness, worker failures, push delivery errors and TURN quota. No end-to-end acceptance checks have been performed on these changes.
