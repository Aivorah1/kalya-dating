# KALYA — Incident Runbook

**Last updated:** 2026-12-18  
**Status:** Draft for operations review.

## Purpose

This runbook guides the on-call responder through common KALYA incidents. Follow the steps, document actions in the incident log, and escalate when needed.

## Severity levels

| Level | Description | Response time |
|-------|-------------|---------------|
| SEV-1 | Service down, data breach, widespread outage | Immediate |
| SEV-2 | Major feature broken (chat, calls, billing) | < 1 hour |
| SEV-3 | Minor bug, degraded performance | < 24 hours |
| SEV-4 | Cosmetic, non-blocking | Backlog |

## On-call rotation

- Primary: [assign owner]
- Secondary: [assign owner]
- Escalation: [CTO / founder]

---

## Incident: Service outage (SEV-1)

1. **Detect** — Check `/health/live` and `/health/ready` on the backend.
2. **Acknowledge** — Post in #incidents Slack channel; declare SEV-1.
3. **Assess** — Check Render/Vercel status pages; review recent deploys.
4. **Mitigate** — Roll back last deploy if outage correlates; restart services.
5. **Communicate** — Post status update every 15 min.
6. **Resolve** — Confirm `/health/ready` returns `ok`; notify users.
7. **Postmortem** — Within 48h: root cause, timeline, action items.

## Incident: Data breach / suspected leak (SEV-1)

1. **Contain** — Rotate affected credentials (Supabase keys, AI keys, Razorpay keys).
2. **Assess** — Determine scope: which data, which users, which time window.
3. **Legal** — Notify legal counsel; assess DPDP/GDPR notification requirements.
4. **Notify** — If required, notify affected users and regulators within statutory window.
5. **Remediate** — Patch the vulnerability; add monitoring.
6. **Document** — Full incident report; update runbook.

## Incident: Payment failures (SEV-2)

1. **Check** — Razorpay dashboard for failed transactions; review `/billing/webhook/razorpay` logs.
2. **Verify** — Confirm webhook signature verification is working; check `PAYMENT_BYPASS_ENABLED=false`.
3. **Reconcile** — Compare `billing_transactions` with Razorpay settlement reports.
4. **Notify** — Inform affected users; offer manual plan activation if needed.
5. **Fix** — Correct webhook secret / key configuration; redeploy.

## Incident: Abuse / spam surge (SEV-2)

1. **Detect** — Spike in reports, connection requests, or AI requests.
2. **Throttle** — Enable rate limiting (`ratelimit.max`); consider temporary discovery pause.
3. **Moderate** — Review open reports in moderation console; suspend repeat offenders.
4. **Block** — Add offending IPs/user agents to blocklist.
5. **Monitor** — Watch for recurrence; adjust thresholds.

## Incident: Call quality degradation (SEV-2)

1. **Check** — Active calls count via `/health`; review TURN/STUN configuration.
2. **Diagnose** — NAT traversal issues? Add TURN server credentials.
3. **Mitigate** — Temporarily limit concurrent calls per user.
4. **Fix** — Provision TURN; update env; redeploy.

## Incident: AI provider outage (SEV-3)

1. **Detect** — AI requests returning errors; fallback to secondary provider.
2. **Verify** — Check Gemini + Groq status; confirm both keys valid.
3. **Graceful degradation** — Show "AI temporarily unavailable" UX; do not block core chat.
4. **Monitor** — Watch for recovery; alert if both providers down > 30 min.

## Communication templates

**Status page update:**  
> "We're aware of [issue] affecting [feature]. Our team is investigating. We'll update within 15 minutes."

**User notification (breach):**  
> "We recently discovered [incident]. Your [data] may have been affected. Here's what we're doing and what you can do: [steps]."

---
*Review and update this runbook quarterly and after every SEV-1.*
