# AI release notes

Hosted Kalya on the main production branch has migrations 022 and 023. Both transactions returned ready=true. Follow-up API checks confirmed the AI schema and both spending windows. Groq Inference APIs ZDR was enabled and verified after reload in Personal / Default Project. Global ZDR remains off. No frontend or backend deployment was performed.

## Existing installation

1. Do not rerun [022](../database/migrations/022_ai_learning.sql) or [023](../database/migrations/023_ai_spend_alerts.sql) on hosted Kalya. Other installations at 021 should apply each once in order. The fresh project bundle is for empty installations only. Verify service-role access and deny direct client access to the new tables and RPCs.
2. Confirm data terms, retention, region, adult access safeguards and consent for the selected provider. Use fictional data until this review is complete. Set AI_PROVIDER and AI_APPROVED_PROVIDER on the server to the same reviewed value, either groq or gemini. Keep credentials server-side. An empty approval value pauses generation. Local lookups continue. No automatic second provider call.
3. Verify pricing for the allowlisted models and update the versioned rates in generation.ts and the migration accounting version together if prices change. Use a separate environment and keys for QA. Rotate previously shared credentials before a public release.
4. AI_DAILY_REQUESTS defaults to 30 completed generations per UTC day. Individual monthly defaults in micro-USD are 165000 for Elite and 440000 for Premium. Shared defaults are 5000000 per day and 100000000 per month. These illustrative values must be reviewed against real margins. A request reserves a conservative estimate. The accounting row settles with measured token use. Missing usage retains the reservation. Reconcile with invoices, including refunds, deleted accounts and missing usage. Provider-level caps are still necessary.
5. Rebuild backend and frontend with the correct environment. Ensure demo URLs are absent in hosted browser bundles. In the backend directory run npm run test:smoke. With local Supabase configured, run npm run test:ai:local. Explicit live tests ai-provider-local.cjs and ai-browser.cjs consume small amounts of provider quota. The browser fixture requires an isolated local build on 3510 and 3511 and Playwright Core.

## Weekly quality review

Run [ai-review.sql](../backend/scripts/ai-review.sql) as a trusted operator. Topic, factual and tone percentages describe raters, not all users. The report suppresses groups with fewer than ten reviewers. Safety reports require separate attention even at low volume. Ratings are optional, mutable and removed by the running API cleanup timer after 30 days. Prompt text is excluded from votes and cost records. Separate history settings still govern saved conversations.

Review a frequent problem using invented examples, add a failing test, update the rule or instruction, and check against the previous version in each language. Bump the feedback version in AiService.ticket on a new experiment. Treat a rising number of wrong-topic ratings as a signal for review. Never infer agreement from silence. No live conversations are used for training. A reviewer must approve each release.

## Rollback and pending operations

Clear AI_APPROVED_PROVIDER and restart to pause external calls. For a complete rollback, restore the previous matched web and API builds. Keep the additive schema and accounting data. The QA test project is isolated from hosted data.

Provider privacy approval, invoiced cost reconciliation, independent feature flags, a controlled rollout, fluent review and ongoing weekly operations are still release tasks. No production traffic experiment, fine-tuning, DPO or reinforcement training was performed.

## Spending alerts

The API polls the server-only spending function at startup and every minute. Opening or refreshing Operations checks immediately. The daily and monthly totals share the limits used during reservation. Thresholds of 70%, 90% and 100% appear on the administrator dashboard. At the defaults, these are $3.50, $4.50 and $5 daily and $70, $90 and $100 monthly. Reset boundaries use UTC. A reservation may be denied before the limit if it would exceed the remaining amount.

Each threshold is recorded once per window in kalya.ai_spend_alerts. The first observer logs the highest crossed level as ai_budget_threshold. The panel shows current usage, which can fall as reservations settle. Missing monitoring data produces an unavailable warning. No email, SMS or webhook recipient is configured. For external delivery, route structured log events through the deployment monitor. These are application estimates from retained request records. They may differ from invoiced spend, especially after account deletion or missing usage metadata.
