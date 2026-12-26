# KALYA — Unresolved Issues Register

**Last updated:** 2026-12-18  
**Status:** Live tracking document — review before each release.

This register captures open decisions, risks, and blockers that must be resolved before KALYA launches. Items marked **BLOCKER** prevent release.

## Blockers

| ID | Item | Owner | Status | Notes |
|----|------|-------|--------|-------|
| B-01 | Age assurance vendor selection | Product / Counsel | Open | Need privacy-preserving 18+ verification vendor (India DPDP compliant) |
| B-02 | Trademark / domain / app-store clearance | Founder | Open | Verify "KALYA" trademark availability in India |
| B-03 | Legal review of Privacy Policy & ToS | Counsel | Open | Drafts in `docs/` — not yet approved |
| B-04 | Razorpay production keys + webhook secret | Engineering | Open | Test keys wired; live keys pending merchant onboarding |
| B-05 | Supabase production project + backups | Engineering | Open | Configure automated backups + restore drill |

## Open decisions (need sign-off)

| ID | Decision | Default proposal | Required sign-off |
|----|----------|------------------|-------------------|
| D-01 | Product identity | KALYA; light/dark themes selected | Trademark/domain/app-store clearance |
| D-02 | Age assurance | 18+ with privacy-preserving vendor token | Counsel and trust/safety owner |
| D-03 | Chat confidentiality | Server-readable, encrypted-at-rest for opt-in AI | Security/privacy owner |
| D-04 | Free chat slots | 2 concurrent, 24h cooldown | Product owner |
| D-05 | Elite call quota | 2 connected calls/partner/day | Product owner |
| D-06 | Quota reset | Account timezone with anti-abuse change limit | Product owner |
| D-07 | AI budgets | Per-user request caps; graceful outage | Engineering and finance |
| D-08 | Native billing | Store-compliant billing (Apple/Google) | Legal/platform review |
| D-09 | Free infrastructure | Prototype only; no free production promise | Engineering/finance |
| D-10 | International expansion | Geo-gated until local review | Legal owner |

## Technical debt / known limitations

| ID | Item | Impact | Plan |
|----|------|--------|------|
| T-01 | TURN server not configured | Call quality on restrictive NATs | Provision TURN before launch |
| T-02 | Rate limiter is in-memory | Not distributed across API instances | Migrate to Redis-backed limiter |
| T-03 | AdminGuard checks role claim only | Needs Supabase role enforcement | Add DB role check + moderator table |
| T-04 | Frontend npm install slow in sandbox | Dev onboarding friction | Document install workaround |
| T-05 | Media malware scanning is stub | Upload safety gap | Integrate ClamAV or third-party scanner |
| T-06 | No push notifications yet | Re-engagement gap | Add FCM/APNs in native phase |
| T-07 | No email templates for reports/verifications | Manual comms | Build transactional email templates |

## Risks

| ID | Risk | Likelihood | Impact | Mitigation |
|----|------|-----------|--------|------------|
| R-01 | Free-tier infra can't handle production traffic | Medium | High | Load test before launch; have scaling plan |
| R-02 | Abuse/spam on launch | High | High | Rate limiting, moderation console, manual review queue |
| R-03 | Minor accessing platform | Medium | Critical | Age assurance vendor + reporting |
| R-04 | Payment webhook failures | Low | High | Reconciliation job + manual activation fallback |
| R-05 | AI cost overrun | Medium | Medium | Per-user request caps; graceful degradation |

## Compliance checklist

- [ ] India DPDP Act compliance review
- [ ] CERT-In directions (log retention, incident reporting)
- [ ] EU GDPR review (if serving EU users)
- [ ] Apple App Store Review Guidelines (dating apps, payments)
- [ ] Google Play Developer Policies (dating, payments)
- [ ] Data processing agreements with vendors (Supabase, Razorpay, AI providers)

---
*Update this register after every release. Remove resolved items and add new ones.*
