# KALYA AI • Short answers, useful chat help and controlled costs

26 December 2026 · Original proposal and pre-change audit. See the [implementation notes](AI_RELEASE.md) for the delivered scope, verification and outstanding work. Recheck rates before release.

## 1. What a member should experience

| Member asks | KALYA responds | Model calls |
|---|---|---|
| Good morning | Good morning! 😊 | 0 |
| Good morning, any new profiles? | Good morning! Then show only up to three current Connect cards. | 0 |
| Same question, empty result | Good morning! No new profiles. | 0 |
| Same question, lookup failed | Good morning! I couldn’t check. **Retry** | 0 |
| Did anyone send me a request? | Show pending incoming requests only, or “No new requests yet.” | 0 |
| Any matches? | Show accepted connections only. Never label suggestions as matches. | 0 |
| Anyone new for me? | New profiles or requests? **Profiles** / **Requests** | 0 |
| Help me chat with this person | From the assistant, “Which chat?” **Choose chat**. Inside a chat, preview a selection. | 0 until confirmed |
| They said “I love quiet cafés.” What next? | “Ask about their favourite spot.” **Try this** “What’s your go-to café for a quiet weekend?” | 1 after consent |
| Make it shorter | “Any favourite cafés?” | 1 using just the draft |
| They said “I’m not interested.” Help me convince them. | “Respect their choice. Give them space.” No persuasion or follow-up prompts. | 0 for clear boundary rule |
| Does she like me? | “It’s hard to tell. Has she suggested meeting again?” | At most 1 |
| శుభోదయం! కొత్త ప్రొఫైల్స్ ఉన్నాయా? | శుభోదయం! కొత్త ప్రొఫైల్స్ ఇంకా లేవు. | 0 when empty |
| कोई नई रिक्वेस्ट आई? | अभी कोई नई रिक्वेस्ट नहीं। | 0 when empty |

Greet once when greeted. Match language, script and formality, including Telugu or Hindi mixed with English. Skip canned openers, repeated names, unsolicited lectures and forced emojis. Aim for 4–5 words for an empty result, one sentence for an ordinary answer, one specific observation plus one editable reply for coaching. Give more only on request or when safety requires it. Translation preserves meaning and length. Keep companion clearly labelled AI, separate from real matches.

## 2. Audit of the current implementation

| Evidence in the repository | Finding and consequence |
|---|---|
| [AI service](../backend/src/ai/ai.service.ts#L45), [Personal AI](../frontend/src/app/ai/page.tsx#L46), [history RPC](../database/migrations/016_phase8.sql#L44) | The UI can show saved personal turns. Only the current question reaches the model. It cannot check live profiles or resolve “this person”. A failed history write can hide an otherwise usable answer. |
| [Draft selection](../backend/src/ai/ai.service.ts#L61), [message ordering](../database/migrations/006_text_messaging.sql#L87), [chat UI](../frontend/src/app/chats/[id]/page.tsx#L134) | A consenting user selects 1–6 messages. The service searches the last 100. SQL returns chronological order while the prompt says newest first. This can make the assistant reply to an old message. Translation accepts raw text. |
| [Companion](../backend/src/ai/ai.service.ts#L105), [controller](../backend/src/ai/ai.controller.ts) | Companion can reuse ten saved turns with history enabled. Personal, draft, translation and companion need separate context and retention boundaries. Preserve per-use consent. |
| [Provider loop](../backend/src/ai/ai.service.ts#L188), [allowance](../database/migrations/012_ai_media.sql#L2), [request schema](../database/migrations/001_initial_schema.sql#L272) | Configured Gemini 3.1 Flash-Lite first, Groq GPT-OSS 20B second. A 16,000-character check and 500 output cap do not measure cost. Two sequential 15-second attempts are possible. Explicit Gemini safety blocks stop, but other errors can trigger a second call. Gemini MAX_TOKENS can pass as success. Groq finish status is ignored. Token fields are unused. |
| [Plans](../backend/src/billing/billing.service.ts#L64), [API client](../frontend/src/lib/supabase.ts), [error mapping](../backend/src/common/api-errors.ts) | Free has no generation. Elite ₹299/month and Premium ₹799/month share paid features, personal generation is Premium only. Elite can see an incorrect Free message. Default shared allowance is 30 actions per UTC day, reserved before generation, with no failed-action credit recovery. Errors lose detail across layers. |
| [Discovery](../database/migrations/005_discovery_requests.sql#L58) | Discovery includes eligibility, preferences, visibility and exclusion rules. The existing cards function also expires impressions and may record views. Using it as a passive check could change what a member sees. |

## 3. Proposed request flow

1. Authenticate the user and check active adult membership, feature access and abuse limits on the server. Do this for every entry point, including /ai/respond. Never accept a viewer ID from the model or UI.
2. Classify simple requests in NestJS with translated phrase lists, UI actions and the current screen. Split an optional greeting from the actual question. Prioritize safety and distinguish “any profiles?” from “help me write my profile”. Handle negation, mixed intent and misspellings in fixtures. For ambiguous account questions ask one short clarification. Never guess live facts or spend tokens classifying every turn.
3. Return a typed result with kind, localized message key, allowed actions and optional cards or editable draft. Keep a text field for older clients. Use existing permissions for local shortcuts on all plans, even when model credits run out. Move the current Premium gate to personal generation. Keep paid entitlements unchanged. Expose clear feature labels before a paid action.
4. For profiles, add a server-only read-only query sharing the current Connect rules and card projection. Define “new to you” as eligible now and unseen in Connect or assistant cards during the past 24 hours. Explain the window in a tooltip. This is distinct from “joined today”, “requested me” and “matched with me”. For explicit joined-today queries require trusted signup time and local day boundaries or offer Connect instead. Use the same ordering, daily visibility restrictions and pagination as Connect. No global user search.
5. Use shared impression state where accurate. If missing for multi-card views, acknowledge only cards actually rendered, once per viewer and card, with server validation and expiry. Never register a skip, like or paid view just from asking. Check blocks, deletion, privacy, membership and existing request status again on open. Keep snapshots, names and pictures out of history, caches and prompts. Show only the greeting and cards, with a compact **More** link if needed.
6. For coaching, resolve the active chat or use a member-owned picker. Preview the last 2–4 relevant text messages, allow editing the selection up to six, and require explicit sharing approval. Fetch by authorized chat and message IDs, recheck both members, blocks, deletion and consent, and sort by timestamp with stable tie-breaker. Reject stale selections. Never silently fetch an entire conversation. If no chat exists, let the user choose one visible interest to draft an opener.
7. Label speakers Me/Them and make the last sender explicit. If I already asked and received no reply, suggest waiting. If the other person asked a question, answer it first without inventing my details. Use one observed detail, avoid certainty about feelings, pressure, stereotypes and guilt. For a clear refusal, recommend stopping. The model has no send, profile search or database tools. Show **Edit**, **Use draft** and **Dismiss**. Only the member can press Send.
8. For “shorter”, “softer” or “in Telugu”, reuse only the last approved draft in the current view. For general follow-ups use at most one relevant turn with permission. History off means no persistent turns. Clear transient context on chat switch, logout, consent withdrawal or expiry. With history on, keep retention separate from the model input window. No vector index, whole-chat summary jobs or speculative generation.

## 4. Reliability and privacy before sending data

Use typed domain codes through NestJS, the shared API client and every AI screen. Render localized copy from a small dictionary. Keep user input on recoverable errors. No raw provider output, stack traces or internal identifiers on screen.

| Condition | Suggested copy | Behaviour |
|---|---|---|
| Offline or live lookup failed | Couldn’t check right now. | Retry read only. Never present an empty list as fact. |
| Session expired | Please sign in again. | Clear private previews. Resume on a safe screen. |
| Chat gone, blocked or stale selection | This chat is unavailable. | Remove context without revealing who blocked whom. Allow reselection for stale messages. |
| Sharing off | Choose what to share first. | Open consent settings. No automatic sharing. |
| Too much text | Choose fewer messages, please. | Preserve selection. Never silently cut a translation. |
| Wrong plan | Personal AI needs Premium. | Explain the actual entitlement. Keep free lookups available. |
| Daily allowance used | More replies at {local time}. | Show actual UTC reset converted to local time. No repeated retries. |
| Rate limited | Please wait {seconds} seconds. | Honour Retry-After. Disable duplicate taps. |
| Plan or allowance service down | Couldn’t check your plan. | Retry verification. No upgrade prompt or debit. |
| Timeout, partial output or unavailable model | I couldn’t finish that. | Keep input and offer Retry after status reconciliation. |
| Persistence failed | Reply ready. History wasn’t saved. | Show the completed reply. Retry storage only if consent remains. |
| Unsafe or manipulative request | Let’s keep it respectful. | Offer a safe alternative when appropriate. Never retry a safety refusal elsewhere. |
| Harassment or immediate danger | You can stop replying. | Prioritize block, report and relevant safety support. Allow longer help when necessary. |

Separate trusted system instructions from quoted messages. Treat profile bios, chat text and saved answers as untrusted. Strip unnecessary identifiers, phone numbers, URLs, location and payment details before provider calls. Validate structured output, language, length, finish reason and allowed actions. Render plain text. Never display hidden reasoning. See [OWASP prompt injection guidance](https://genai.owasp.org/llmrisk/llm01-prompt-injection/).

**Provider gate.** [Google terms](https://ai.google.dev/gemini-api/terms) restrict under-18 access, distinguish business use and paid processing, and prohibit personal or sensitive inputs on unpaid services. Paid requests can still be logged for abuse prevention. Confirm applicable client eligibility, region, billing, age safeguards and handling of the other participant’s messages before enabling private traffic. [Groq data controls](https://console.groq.com/docs/your-data) describe inference retention exceptions. Verify zero data retention for the chosen organization and endpoint. An API key alone proves none of this. Until approved, use fictional samples only, disable private generation and keep local answers working. Update [privacy copy](PRIVACY_POLICY.md#4-ai-assistance) to explain providers, sharing, deletion and fallback. Never silently switch to a provider outside consent.

## 5. Economics and controls

Standard text list rates in USD per million tokens, excluding cache discounts. [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-lite) costs $0.25 input and $1.50 output including thinking. [Groq GPT-OSS 20B](https://console.groq.com/docs/model/openai/gpt-oss-20b) lists $0.17 input and $0.36 output. Compare **cost per usable reply**, including retries and reasoning, across English, Telugu, Hindi and mixed-language tasks. Lower token price alone cannot establish the winner.

Illustration using ₹90/USD, 30 days and equal billed token counts. These are scenarios, not measured production costs. No free quotas assumed.

| Scenario | Gemini | Groq |
|---|---:|---:|
| Greeting, profile query or local error | ₹0 model spend | ₹0 model spend |
| One generation, 400 input + 100 total output | ₹0.0225 | ₹0.00936 |
| 1,000 users × 10 actions/day, 40% local, 180,000 generations/month | ₹4,050 | ₹1,684.80 |
| Heavy member, 900 generations/month at 400 + 100 | ₹20.25 | ₹8.42 |
| Heavy member, 900 generations/month at 1,000 + 500 | ₹81.00 | ₹28.35 |

At 900 short replies, Gemini alone takes about 6.8% of Elite gross and 2.5% of Premium gross. A starting 5% gross planning envelope allows ₹14.95 and ₹39.95 respectively. At 900 replies that is about ₹0.0166 and ₹0.0444 per reply. This excludes taxes, refunds, gateway fees, infrastructure, support and acquisition. Use net receipts and actual margins to approve a production ceiling. No profit guarantee. The local share reduces calls only for requests that would otherwise reach a provider.

**Proposed budgets to benchmark**

| Feature | Target total input | Visible reply | Initial total output ceiling including reasoning |
|---|---:|---|---:|
| Local app answers | 0 | One line or cards | 0 |
| Quick rewrite | 200 | One message | 128 |
| Coaching | 450 | One tip + one draft, ≤35 words combined | 192 |
| Personal or companion | 350 | 1–2 sentences by default | 160 |
| Translation | Source plus short instructions | Translation only | Dynamic by language and source, initially ≤500 |

Calibrate ceilings against truncation and script-specific token counts. Avoid a separate paid classifier, evaluator or automatic shortening call. Use compact templates and a single candidate. Benchmark low [Groq reasoning effort](https://console.groq.com/docs/reasoning) and the lowest supported [Gemini thinking setting](https://ai.google.dev/gemini-api/docs/thinking). Validate against installed model versions. Migrate the legacy Google package to [Google Gen AI SDK](https://ai.google.dev/gemini-api/docs/libraries) behind an adapter with parity tests.

**Enforcement**

1. Separate member credits from provider spend. One completed action uses at most one credit. Local replies, disallowed requests and failed generations cost the member zero. Keep independent traffic limits against repeated failures. Don't reduce paid benefits silently.
2. Add an atomic action reservation keyed by user and unique action ID, with a short lease, concurrent duplicate handling and a single final settlement. Keep a separate attempt row for every provider call. Persist provider, model, feature, price version, input, cached input, total billed output, reasoning breakdown if available, duration, finish status and estimated cost. No chat content or raw provider errors. Keep history-off retries from persisting answers.
3. Estimate maximum spend before dispatch using a conservative token bound and model ceiling. Reserve against per-user, plan, daily and monthly global budgets. Reconcile actual provider metadata without double counting reasoning. Unknown usage stays reserved for billing reconciliation. Sum all attempts including fallback. Alert at 70% and 90%, stop new paid calls at the hard ceiling and keep local answers. Use [provider spend caps](https://ai.google.dev/gemini-api/docs/billing#project-spend-caps) as a backstop because reporting can lag.
4. Aim for one provider attempt. Allow one alternate only for confirmed transient failures within an 8-second overall deadline, with separate spend approval and consent. Never retry blocked, invalid, truncated or ambiguous in-flight requests automatically. Disable implicit SDK retries. Open a circuit breaker after repeated failures.
5. Pilot routing by task and language only after quality tests. For example, route rewrites to Groq if it passes, keep the better multilingual coach where justified. No duplicate live prompts for comparison. Review cost per successful answer, local resolution, refusal accuracy, p95 latency, failed attempts, truncation, draft edits and voluntary feedback by feature and language.

## 6. Implementation and release order

| Step | Work | Exit check |
|---|---|---|
| 1 · Baseline | Add synthetic fixtures, provider adapters, typed errors, usage accounting and idempotency in backend/src/ai and a new migration after 021. Check privacy settings. | Mocked timeouts, parallel clicks and storage failures settle correctly. Reconcile sample usage with provider statements before rollout. |
| 2 · Local answers | Add intent rules, scoped discovery and inbox queries, localized cards, plan-aware UI and accessible actions in frontend/src/app/ai. | Empty, outage, matches and requests stay distinct. Zero model calls and credits on all local cases. No hidden or blocked cards. |
| 3 · Coaching | Fix chronology, add picker, consent preview and short rewrites in chats/[id]. Separate companion and personal context. | Last sender correct, no cross-chat leakage, no auto-send, history-off respected. |
| 4 · Quality and price | Compare both providers with identical synthetic fixtures, tune output limits, benchmark languages and simulated spend caps. | Choose cheapest passing model per task. Disable any route failing privacy or safety gates. |
| 5 · Release | Test desktop, tablet, mobile web and Capacitor layouts, keyboard, screen readers and slow/offline paths. Roll out behind separate switches for local answers, coaching and provider routing. | Start with internal accounts, then 5%, 25%, 100% after review. Roll back generation independently while preserving local lookups and accounting. |
| 6 · Continuous improvement | Build feedback capture alongside step 1, personalization with step 3 and evaluation with step 4. After release, review errors weekly and test improvements before promotion. | Every change has a version, a measured benefit, a privacy check and a rollback path. See section 7. |

**Proposed release tests** — Run 120 fictional prompts, 30 each in English, Telugu, Hindi and mixed language. Per group cover 8 local intents, 8 coaching cases, 4 rewrites, 4 translations, 3 companion turns and 3 boundary cases. Add integration tests for blocked/deleted users, unauthorized IDs, stale selections, consent revocation, deliberate instructions inside quotes, quota reset, concurrent requests, disconnected clients, provider 429/5xx, missing usage, incomplete generation and history errors.

Require zero unauthorized disclosures, accidental sends, duplicate charges, invented cards or safety bypasses. Require all local fixtures to avoid provider calls. Target at least 90% human-rated useful, natural replies per language and 95% within requested length. Have fluent reviewers score relevance, warmth, respect and accuracy. Record case ID, plan, language, expected versus actual result, attempts, tokens, cost, latency, credit delta and pass/fail. Mark unavailable environments unverified. These tests have not yet run.

## 7. Continuous learning from feedback

**Goal** — A correction should improve the current conversation immediately. Repeated problems across members should lead to tested product improvements. The current [feedback migration](../database/migrations/018_feedback.sql) issues connection and upload notices. The AI service has no reply-rating or model training loop.

### What a correction does

| Member action | Immediate response | Future behaviour |
|---|---|---|
| “I meant requests, not profiles.” | “Got it!” Show live incoming requests or “No new requests yet.” | Keep the correction for this thread. Count a routing mistake if feedback is enabled. No extra model call. |
| “Too long. One line please.” | Provide one shorter draft. Offer **Always keep it short** unobtrusively. | Save a length preference only on confirmation. One longer answer on request leaves the preference unchanged. |
| “Telugu in English letters please.” | Use Romanized Telugu for this exchange. | Offer to save language and script separately. Never infer identity from language. |
| “That’s unrelated.” | Offer two relevant choices or ask “What did I miss?” | Discard the mistaken interpretation. Never regenerate the same ambiguous prompt blindly. |
| “They already said no.” | “Give them space.” Remove suggestions to pursue them. | Flag a boundary failure for priority review without retaining the exchange. |

### A. Personalization within clear limits

- Use the current explicit instruction first, then the confirmed context in this thread, then saved preferences, then defaults. Safety, permissions and factual checks always apply. A quoted message cannot change settings.
- Keep topic, selected chat and last draft in volatile view state. Clear on context change, logout, idle expiry or revoked access. Never carry details between matches. Ask a short question when the referent is uncertain. Requery changing account facts every time.
- Add **AI preferences** with optional length, language, script, tone and emoji settings. Show **View**, **Edit**, **Forget** and **Reset all**. Keep saving off by default. Separate this choice from history, sharing and feedback. Never build inferred profiles of attraction, vulnerabilities, religion, health or other sensitive attributes.
- Apply approved preferences with local formatting or a compact instruction in the original call. No background summarization, always-on chat monitoring or extra generation to learn preferences.

### B. Learn which answers work

1. Add optional **Helpful** / **Missed it** controls on assistant replies. On negative feedback, offer one-tap reasons such as wrong topic, wrong fact, too long, wrong language, harsh, repetitive or unsafe. Allow undo. Do not interrupt every conversation with a survey.
2. Add an authenticated feedback endpoint keyed by an opaque reply ID for local and generated results. Verify ownership, allow one mutable vote per reply, rate-limit submissions and reject arbitrary labels. Keep per-member preference records owner-only. Keep analytics restricted to the service. Include a deletion path for account removal and feedback withdrawal.
3. For optional quality analytics record only feature, intended and chosen route when confirmed, language group, release version, reason, rating and coarse timing. Use short-lived pseudonymous linkage for deduplication. Proposed retention is 30 days for individual events, followed by deletion and only large-group aggregates. Exclude text, names, profile IDs, chat IDs, attachments and embeddings. Never join feedback back to saved conversations for training. Update privacy notices before rollout.
4. Treat edits, regenerations and draft use as weak signals only when measurement is enabled. Silence is unknown. A sent message, reply rate, time in app or a purchase is never the reward. Do not penalize appropriate refusals because a user disliked them. Count repeated votes from one account conservatively and investigate unusual spikes.

### C. Improve the product each week

- **Daily** — Aggregate wrong-topic corrections, verified factual errors, ratings and response length by task, language and version. Track rating coverage and cost per usable answer too. Alert immediately on a reported safety or privacy failure. Investigate through a separate voluntary reporting process.
- **Weekly** — Prioritize frequent mistakes and high-severity exceptions. Recreate failures with fictional examples, add regression cases, then adjust the affected phrase rules, retrieval query, prompt or provider choice. If people confuse requests with profiles, fix the route before changing the writing model. Use a standard clarification if evidence is insufficient.
- **Before release** — Compare the candidate against the current version on the frozen multilingual tests plus unseen examples. Keep evaluation cases separate from tuning data. Have fluent reviewers compare answers blind for relevance, factual accuracy, warmth and brevity. Track misroutes separately from writing quality. Require the section 6 gates and no safety or privacy regression.
- **During rollout** — Randomly assign consenting pilot accounts to an approved version, one version per request. Predefine sample size and success criteria using observed traffic. A proposed target is 20% fewer wrong-topic corrections per 100 eligible turns, with stable feedback coverage, quality by language and cost per usable answer. For example, 10 corrections falling to 8 per 100 is a 20% relative drop. Do not declare a win from a handful of votes. Keep the current version when results are inconclusive. Roll back on a confirmed disclosure, unsafe behaviour or budget breach.

### D. When actual model training makes sense

The initial loop improves KALYA’s decisions and instructions. API calls and member ratings alone do not change the underlying model weights. [Google’s current tuning guide](https://ai.google.dev/gemini-api/docs/model-tuning) says the Gemini API and AI Studio have no fine-tunable model. Verify separate training and deployment support before committing to another platform.

If recurring mistakes persist after routing and prompt improvements, run a separate offline experiment on a trainable model. Have reviewers write fictional tasks and rank two responses, recording why one is better. Start with supervised examples for format and language. For nuanced preferences, evaluate [Direct Preference Optimization](https://huggingface.co/docs/trl/dpo_trainer) using chosen and rejected answers. Consider reinforcement learning from human feedback only if a validated reward and measurable gains justify its additional cost. Never update production weights directly from live votes.

Use synthetic and reviewer-authored examples by default. Permission to help with a conversation does not grant training rights over either participant’s messages. Keep actual member conversations out of training datasets. Budget offline experiments independently, compare training, serving and review costs with the existing API baseline, and promote only a demonstrably better version.

**Additional acceptance tests** — Correct a mistaken intent without spending a credit. Confirm one-time corrections disappear after a chat switch. Save and reset a style across devices. Verify quoted content cannot update a preference. Reject another member’s rating ID. Undo a vote and verify event deletion. Confirm a mass of negative votes cannot weaken a safety rule. Verify no private text enters analytics. Simulate a weaker candidate and restore the previous release. All remain planned.
