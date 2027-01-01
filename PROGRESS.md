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
| M10 Hardening and hand-over | done | Smoke test (`pnpm smoke`), 100,000-recipient load test (`pnpm load`), wallet running balances by DB trigger, append-only ledger, callback token, production env guard, structured logs with request ids, error reporting, Prometheus `/metrics`, admin System health page, backup/restore scripts (tested) and nightly backup service, staging/production env examples, licence report, audit, OWASP review, demo seed data, TRA fiscal receipt interface (mock), all hand-over docs. |

## Test status (final check 2026-12-26, from a freshly created, migrated and seeded database)

- Unit + integration (Vitest): 144 of 144 passed (after the 26 Dec gap fixes: email templates, dark-mode contrast pairs, row-level security test).
- Browser (Playwright, phone-sized viewport): 7 of 7 passed (AT11 now also covers all 13 admin pages in Kiswahili).
- Smoke test against running api, worker and web: 10 of 10 passed (API send delivered in about 1.5 s).
- Load test 20,000 recipients (final check): expand 4,416/s, send 3,767/s, DLRs 247/s; 19,974 delivered, 26 failed (mock failure tails); holds settled; web p95 10 ms during the run, 0 errors.
- Load test 100,000 recipients (earlier the same day): expand 2,489/s, send 3,209/s, DLRs 210/s; all checks pass. See docs/LOAD_TEST_RESULTS.md.
- Lint, typecheck, Next.js production build: clean. Contrast check: all pairs pass. Licences: all allowed. Audit: 3 advisories, assessed in docs/SECURITY_REVIEW.md.
- Health: api, worker and web `/health` all OK.

## Gap fixes after re-checking the prompt (26 Dec 2026)

Kiswahili admin console; translated notices and status labels; per-requirement trace (rule 1.7); dark mode; Inter font and Lucide icons; phone bottom navigation; error/retry screens and pending spinners; template list/edit/delete; import progress bar; 8 branded EN/SW emails (welcome, campaign finished and invoice ready are new); PostgreSQL row-level security backstop.

## New services (1 Jan 2027)

Verification codes (OTP) API, free test API keys, birthday messages and repeating reminders, and 26 ready-made texts in English and Kiswahili. Checks on this version: 200 of 200 unit and integration tests, 8 of 8 browser tests, smoke test 10 of 10, lint, typecheck and contrast clean, no known vulnerable dependencies. All on mock SMS. HawkScan was not run (no StackHawk key); the changes had a manual security read-through instead.

## Known gaps

- Kiswahili strings need native-speaker review.
- Nothing has been sent over a real network or paid through a real wallet yet.
- Docker Compose, Caddy and the Dockerfile could not be run here (no Docker in the build machine). Run `docker compose up` once on the server before go-live.
- Africa's Talking and AzamPay adapters are tested offline only; run them against the real sandboxes with your keys (GO_LIVE.md steps c and d).
- TRA fiscal receipts: interface and mock only (decision B13).
