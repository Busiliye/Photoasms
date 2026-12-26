# Requirements trace

Maps the master prompt to code and tests. "Mock" = verified on mock providers only.

## Acceptance tests (section 10)

| # | Requirement (short) | Status | Evidence |
|---|---|---|---|
| 1 | Sign-up +255, OTP, TZS, mock top-up, duplicate callback no double credit | pass | `e2e/customer.spec.ts` (AT19+AT1); `packages/services/test-int/billing.test.ts` (duplicate callback) |
| 2 | USD customer via bank transfer approval; currencies never mix | pass | `billing.test.ts` |
| 3 | 1,000-row Excel import with mixed formats, invalid, duplicates, report + network split | pass | `messaging.test.ts` / import tests |
| 4 | Kiswahili personalised campaign: preview = final debit, network split | pass | `messaging.test.ts`; `e2e/customer.spec.ts` (campaign) |
| 5 | Emoji = UCS-2; long messages segment correctly | pass | `packages/core/test/segments.test.ts`, `messaging.test.ts`, e2e counter check |
| 6 | DLRs update statuses; D3 refunds | pass | `messaging.test.ts` |
| 7 | STOP/SIMAMA and opt-out link suppress; link added when no inbound number | pass | `messaging.test.ts` |
| 8 | API single/bulk, status, signed webhooks with retries | pass | `apps/api/test/integration/api.test.ts`, `messaging.test.ts` |
| 9 | Admin approves sender for one network, changes rate and FX; audited | pass | `e2e/admin.spec.ts`, `billing.test.ts` |
| 10 | Customer A cannot reach B's data (UI and API) | pass | `api.test.ts` (all endpoints), `e2e/customer.spec.ts` (UI) |
| 11 | Whole UI switches EN/SW | pass (customer-facing) | `e2e/customer.spec.ts` checks public pages, auth, dashboard, wallet, contacts, settings, composer, sender IDs and reports in Kiswahili. Admin console is English by decision B10. |
| 12 | Scheduled campaigns at EAT time; pause/cancel release holds | pass | `messaging.test.ts` |
| 13 | 100,000-recipient campaign queues without blocking | pass (mock) | `scripts/load-test.ts` (`pnpm load`); results in `docs/LOAD_TEST_RESULTS.md`. The web request only previews and holds (about 3 s for 100,000); expansion, sending and DLRs run in the worker. Regression test for the >32k parameter-limit bug in `messaging.test.ts`. |
| 14 | Password reset; staff need 2FA; lockout | pass | `auth.test.ts`, `e2e/admin.spec.ts` |
| 15 | Quiet hours for promotional, transactional immediate | pass | `messaging.test.ts` |
| 16 | Vodacom-only sender used for Vodacom, default for others | pass | `messaging.test.ts` |
| 17 | No DLR → expired after window, D3 refund | pass | `messaging.test.ts` |
| 18 | Invoices: company details, sequential numbers, VAT | pass | `billing.test.ts` |
| 19 | New visitor signs up, tops up, sends first SMS < 3 minutes | pass | `e2e/customer.spec.ts` (about 8 seconds locally) |

## Features (section 8)

| Area | Status | Where |
|---|---|---|
| A Public pages | done | `apps/web/src/app/(public)` |
| B Onboarding | done | `(public)/signup`, `onboarding`, `app/page.tsx` checklist |
| C Wallet and billing | done | `services/ledger.ts`, `payments.ts`, `documents.ts`, `app/wallet` |
| D Pricing engine | done | `core/pricing.ts`, `services/pricing.ts`, `admin/pricing` |
| E Sender IDs | done | `services/senderIds.ts`, `app/sender-ids`, `admin/senders` |
| F Contacts | done | `services/contacts.ts`, `app/contacts` (import progress page refreshes; no animated bar) |
| G Compose and send | done | `app/send/Composer.tsx`, `services/messaging.ts` |
| H Sending pipeline | done (mock) | `services/messaging.ts`, `apps/worker` |
| H2 Inbound opt-out | done (mock) | `/callbacks/sms/:provider/inbound`, `o/[code]` |
| I Delivery reports | done | `handleDeliveryReport`, `expireStaleMessages` |
| J Reports | done | `services/reports.ts`, `app/reports`, `admin/finance` |
| K Developer API | done | `apps/api`; `docs/DEVELOPER_GUIDE.md` with cURL, Python, PHP and JavaScript examples and webhook verification |
| L Admin console | done | `apps/web/src/app/admin` |
| M Customer settings | done | `app/settings`, `app/developers`, `app/wallet` (notifications) |
| N PWA | done | `app/manifest.ts`, icons in `public/` |
| O Help and support | done | `(public)/help`, `(public)/support`, `admin/tickets` |
| P SEO | done | metadata, `sitemap.ts`, `robots.ts`, `public/og.png` |

## M10 hardening and operations (section 9)

| Requirement | Status | Where / evidence |
|---|---|---|
| OWASP security review | done (code review, not a pen test) | `docs/SECURITY_REVIEW.md`; forged-callback fix with test in `api.test.ts`; production guard tests in `packages/config/test/env.test.ts` |
| Dependency vulnerability audit | done | `pnpm audit --prod`: 9 → 3 advisories, the 3 assessed as unreachable in `docs/SECURITY_REVIEW.md`; overrides in `pnpm-workspace.yaml` |
| 100,000-message load test, throughput recorded | done (mock) | `docs/LOAD_TEST_RESULTS.md` |
| Seed data (3 staff roles, TZS + USD demo customers with owner and agent, contacts, groups, completed demo campaign, logins printed) | done | `scripts/seed.ts`; logins in README |
| Structured JSON logging with request IDs | done | `packages/config/src/log.ts`; API `x-request-id`; worker logger |
| Error tracking hook (env) | done | `reportError` + `ERROR_TRACKING_DSN` |
| Metrics endpoint + admin health page | done | API `GET /metrics` (`services/ops.ts`); `admin/health` |
| Daily backup with tested restore | done | `ops/backup.sh`, `ops/restore.sh`, `backup` service in docker-compose; restore tested 26 Dec 2026 (docs/OPERATIONS.md) |
| Separate dev, staging, production configs | done | `.env.example`, `deploy/staging.env.example`, `deploy/production.env.example`; production guard |
| Messages partitioning / archiving plan with retention | done (plan + nightly retention job) | `docs/OPERATIONS.md`; `retention.apply` job |

## Final deliverables (section 11)

| Deliverable | Status | File |
|---|---|---|
| README with Mermaid diagram, setup, demo logins, tests, adding providers | done | `README.md` |
| GO_LIVE checklist (a)–(j) | done | `GO_LIVE.md` |
| COMPLIANCE (not legal advice) incl. TRA fiscal receipts | done | `COMPLIANCE.md`; FiscalReceipt interface + mock in `packages/providers` |
| Requirements trace | done | this file |
| User guide EN + SW, admin guide | done | `docs/USER_GUIDE.md`, `docs/ADMIN_GUIDE.md` |
| DECISIONS, CHANGELOG, LICENSES, OpenAPI | done | `docs/DECISIONS.md`, `CHANGELOG.md`, `LICENSES.md` (`pnpm licenses`), `/v1/docs` |
| Smoke test `pnpm smoke` | done | `scripts/smoke.ts` |
| ROADMAP with future phases | done | `docs/ROADMAP.md` |

## Adapter interfaces (section 12)

| Interface | Implementations | Tests |
|---|---|---|
| SmsProvider (send, getStatus, parseDeliveryReport, parseInbound, getBalance) | MockProvider, AfricasTalkingProvider | `packages/providers/test/africastalking.test.ts`, integration tests |
| PaymentProvider (initiatePush, handleCallback, checkStatus, refund) | MockPayment, AzamPayProvider | `billing.test.ts` |
| EmailProvider | LogEmailProvider, SmtpEmailProvider | auth tests (log) |
| StorageProvider (put, getSignedUrl, delete) | LocalStorageProvider, S3StorageProvider | document tests (local) |
| FiscalReceiptProvider | MockFiscalReceipt | `packages/providers/test/fiscal.test.ts` |

## Constraints (sections 1–2)

| Constraint | Status |
|---|---|
| No secrets in code or git; `.env.example` documents every variable | done (`.env` gitignored; production refuses defaults) |
| Tests never skipped or deleted to pass | done (no `.skip`/`.only` in the repo) |
| No competitor code, UI, wording, logos or colours; permissive licences only | done (`LICENSES.md`, original brand) |
