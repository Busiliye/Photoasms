# PHOTOASMS build progress

Updated: 2026-12-26. Status key: done · partial · todo. "Mock" means it runs end to end on the mock SMS/payment providers; live use needs real credentials.

| Milestone | Status | Notes |
|---|---|---|
| M0 Foundations | done | pnpm monorepo, env validation (`packages/config`), Dockerfile, docker-compose (Postgres, Redis, API, worker, web, Caddy, Mailpit), CI (lint, typecheck, unit, integration, contrast, audit, e2e), brand tokens, i18n, health endpoints on web/API/worker. |
| M1 Accounts and access | done | Phone/email sign-up with OTP, argon2id, lockout, sessions with idle timeout, TOTP 2FA (mandatory for staff), roles owner/manager/agent, staff roles, read-only impersonation, tenant isolation tests. |
| M2 Core engines | done | Phone normalisation and network detection, GSM-7/UCS-2 segment counter, pricing with tiers and overrides, money in micro-units. Unit tests. |
| M3 Ledger and billing | done | Double-entry ledger, holds/captures, test credit, bank transfer approval, PDF receipts and monthly VAT invoices, low-balance alerts. |
| M4 Payments | done (mock) | MockPayment with failure/duplicate/late cases, AzamPay adapter (sandbox, marked VERIFY), idempotent callbacks, reconciliation job. |
| M5 Contacts and sender IDs | done | Groups, CSV/Excel import with report and network split, custom fields, consent, opt-outs; sender ID requests with encrypted documents and per-network decisions. |
| M6 Sending pipeline | done (mock) | Preview = debit, batching, rate limits, retries, DLRs, D3 refunds, expiry, opt-out link and STOP keywords, quiet hours, review queue, content rules, stuck-message sweep. |
| M7 Africa's Talking | done offline | Adapter checked against AT's published status codes (Dec 2026), bulk mode, live/sandbox by env, DLR and inbound parsing, balance check; 4 offline tests with fake HTTP. Not yet run against the real sandbox: needs AT sandbox credentials. Provider balance alert job runs every 30 minutes. |
| M8 Developer API | done | /v1 messages (single, bulk, status, list), balance, prices, sender IDs, contacts, groups; scoped keys; idempotency; signed webhooks with retries; OpenAPI at /v1/docs. |
| M9 Web app, admin, public pages | done | Next.js 15: landing, pricing from DB, sign-up/login/2FA/reset, EN/SW, customer area (dashboard checklist, composer with live counter, campaigns, messages, contacts/import, sender IDs, wallet, reports, developers, settings), admin console (dashboard, customers, payments, finance, sender queue, review, pricing/routes/prefixes/FX, content, tickets, audit, staff, settings), terms/privacy drafts, help, support, opt-out page, sitemap/robots/OG, PWA manifest. |
| M10 Hardening and hand-over | todo | Load test, smoke test, OWASP review, licences, logging/metrics, backups, full docs. |

## Test status (last run 2026-12-26 on this machine)

- Unit + integration (Vitest): 110 of 110 passed.
- Browser (Playwright, system Chrome, phone-sized viewport): 7 of 7 passed: AT19 sign-up → top-up → first SMS, campaign preview, AT11 language switch, AT10 tenant isolation in the UI, AT14 staff 2FA + sender ID approval + audit (AT9), lockout, password reset.
- Lint: clean. Typecheck: clean. Contrast check: all pairs pass. Next.js production build: passes.

## Known gaps

- The admin console is English only (decision B10); all customer-facing pages are bilingual.
- Kiswahili strings need native-speaker review.
- Nothing has been sent over a real network or paid through a real wallet yet.
