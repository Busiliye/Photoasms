# Requirements trace

Maps the master prompt to code and tests. "Mock" = verified on mock providers only.

## Per-requirement trace (rule 1.7: sections 3–10 and 12)

Every numbered requirement, with its milestone, where it lives and how it is tested. Rows that need your live credentials say so.

| ID | Requirement | Milestone | Files | Test | Status |
|---|---|---|---|---|---|
| 3.1 | Product name in one config value | M0 | `brandName` setting (`services/settings.ts`), used in emails/SMS/UI | `emails.test.ts` (configured brand) | done |
| 3.2 | Logo files used as-is (light, dark, square, icon mark) | M0 | `apps/web/public/brand/`, headers, auth card, favicon, PWA icons | e2e screens | done |
| 3.3 | Colour tokens navy, orange accent-only, CTA #C2410C, status colours | M0 | `apps/web/src/app/globals.css`, `packages/config/src/contrast.ts` | `contrast.test.ts`, `pnpm contrast` | done |
| 3.4 | Inter font (OFL), Lucide icons (ISC), 16px base, 8px radius, 4px grid | M0/M10 | `@fontsource-variable/inter`, `lucide-react` in `AppNav`, `ThemeSwitch`, `ErrorState`; Tailwind spacing | build + screenshots | done |
| 3.5 | Automated contrast test in CI for every token pair (light and dark) | M0 | `scripts/contrast-check.ts`, `.github/workflows/ci.yml` | `contrast.test.ts` | done |
| 3.6 | Original, mobile-first design; phone bottom navigation bar | M9/M10 | `apps/web/src/components/AppNav.tsx` (bottom bar + Radix sheet on phones) | e2e (phone viewport) | done |
| 3.7 | Dark mode | M10 | `apps/web/src/app/globals.css` (device setting or `theme` cookie), `ThemeSwitch.tsx` | contrast pairs for dark; screenshots | done |
| 3.8 | WCAG 2.1 AA: keyboard, visible focus, labelled fields, alt text | M9 | `apps/web/src/components/ui.tsx` (labels), `:focus-visible`, skip link | e2e uses label/role selectors throughout | done |
| 3.9 | Fast on 2G/3G: small pages, lazy loading, loading/empty/error/retry states | M9/M10 | server-rendered pages, `next/image` lazy, pending spinners on every submit button (`SubmitButton`) and nav link (`useLinkStatus`), `error.tsx` with retry in public/app/admin, table empty states. Page-level `loading.tsx` was tried and removed: it blanked pages after a form redirect (caught by the browser tests) | web build | done |
| 3.10 | First SMS in under 3 minutes, tested end to end | M9 | sign-up → top-up → send flow | `e2e/customer.spec.ts` (AT19) | done |
| 3.11 | Branded EN/SW emails: OTP, welcome, reset, top-up receipt, low balance, sender ID decision, campaign finished, invoice ready | M10 | `services/emails.ts`, wired in auth, payments, alerts, senderIds, messaging, documents | `emails.test.ts` (8 kinds × 2 languages) | done |
| 4.1 | Launch Tanzania; later EAC/DRC expansion | M0 | country data in core; ROADMAP multi-country | — | done |
| 4.2 | Store UTC, display Africa/Dar_es_Salaam | M2 | `core/time.ts`, i18n `timeZone` | `misc.test.ts`, AT12/AT15 tests | done |
| 4.3 | English + Kiswahili with a switch on every page; sw marked for review; French-ready | M0/M9/M10 | `apps/web/src/../messages/*.json`, `lib/lt.ts`, `lib/sw-dictionary.ts`, `LocaleSwitch` in public, customer and admin headers; locales list in `i18n/request.ts` | AT11 e2e (customer + admin) | done |
| 4.4 | Networks by admin-editable prefix table, seeded verified=false, admin warning | M2 | `core/phone.ts`, `NetworkPrefix`, `admin/pricing` | `phone.test.ts` | done |
| 4.5 | E.164 normalisation of 07/06/7/255/+255 with spaces/dashes; reasons for invalid | M2 | `core/phone.ts` | `phone.test.ts` | done |
| 4.6 | One wallet currency per account; separate prices; never convert; FX only for reports | M3 | `Wallet`, `pricing.ts`, `reports.platformFinance` | AT2 (`billing.test.ts`) | done |
| 4.7 | Money as BigInt micro-units with currency; display rounding rules | M2 | `core/money.ts` | `money-pricing.test.ts` | done |
| 4.8 | Prepaid per-segment per-network billing; upstream cost stored for margin | M6 | `Message.priceMicros/costMicros` | `messaging.test.ts` | done |
| D1 | Micro-units | M2 | `core/money.ts` | `money-pricing.test.ts` | done |
| D2 | PaymentProvider; MockPayment (push, success, failure, timeout, duplicate, late); AzamPay sandbox; bank transfer approval | M4 | `providers/src/payments/*`, `services/payments.ts` | `billing.test.ts` | done (AzamPay needs your sandbox keys) |
| D3 | Refund policy as a setting | M6 | `refundPolicy` setting, `messaging.ts` | AT6, AT17 | done |
| D4 | Prices exclude VAT; invoices add VAT (18% default, "confirm with your accountant") | M3 | `vatRateBp`, `documents.ts` | AT18 | done |
| D5 | SmsProvider; MockProvider; Africa's Talking sandbox/live by env; routing ready for a second provider | M6/M7 | `providers/src/sms/*`, `Route` table | `africastalking.test.ts`, integration tests | done (live run needs your AT keys) |
| D6 | One VPS, Docker Compose, Caddy HTTPS; how to move DB | M0 | `docker-compose.yml`, `Caddyfile`, `docs/OPERATIONS.md` | not runnable here (no Docker); documented | done (verify with `docker compose up` on the server) |
| D7 | Git repository | M0 | GitHub `Busiliye/Photoasms` | — | done |
| D8 | Shared default sender ID setting | M6 | `defaultSenderId` | AT16 | done |
| D9 | EmailProvider + SMTP + Mailpit | M3 | `providers/src/email/*`, compose `mailpit` | auth tests (log provider) | done |
| 6.1 | TS, Node 22, pnpm monorepo | M0 | root `package.json`, `pnpm-workspace.yaml` | CI | done |
| 6.2 | Next.js App Router + React + Tailwind + Radix primitives | M0/M9 | `apps/web`; Radix Dialog in `AppNav` | web build | done |
| 6.3 | Fastify /v1, callbacks, OpenAPI from schemas | M8 | `apps/api` | `api.test.ts` | done |
| 6.4 | BullMQ workers for all job types | M6 | `apps/worker/src/main.ts`, `services/jobs.ts` | smoke + load test | done |
| 6.5 | PostgreSQL 16 + Prisma + migrations; row-level security backstop | M1/M10 | `packages/db/prisma`; migration `20261226120000_tenant_row_level_security`; `services/rls.ts` used by API read endpoints | `auth.test.ts` (RLS backstop test) | done |
| 6.6 | Redis queues, rate limits, OTP throttling | M1 | `packages/queue`, rate limits in api/web | `auth.test.ts` | done |
| 6.7 | Libraries (libphonenumber-js, Excel/CSV, pdf-lib, next-intl, argon2, otplib, zod) | M0 | exceljs instead of SheetJS (decision B5) | — | done (B5 deviation recorded) |
| 6.8 | Vitest, Playwright, Node load script | M0/M10 | `vitest.config.ts`, `e2e/`, `scripts/load-test.ts` | — | done |
| 6.9 | Compose services postgres, redis, web, api, worker, caddy, mailpit (+backup) | M0 | `docker-compose.yml` | not runnable here | done (verify on the server) |
| 7.1 | Staff roles super_admin, support, finance | M1 | `requireStaff`, admin layout | e2e admin, `auth.test.ts` | done |
| 7.2 | Customer roles owner, manager, agent | M1 | `services/access.ts` | `auth.test.ts` | done |
| 7.3 | Tenant isolation on every query + tests (UI and API) | M1 | `tenant()` filter; RLS backstop | AT10 | done |
| 7.4 | OWASP: argon2id, TOTP, CSRF, zod, rate limits, secure cookies, headers, no stack traces | M1/M10 | `next.config.ts` headers, server actions origin check, `errorMessage()` | `docs/SECURITY_REVIEW.md`, `api.test.ts` | done |
| 7.5 | Audit log for pricing, adjustments, sender IDs, FX, roles, API keys, settings + viewer | M1 | `services/audit.ts`, `admin/audit` | AT9 | done |
| 7.6 | Blocked patterns, first-campaign review queue, new-account velocity limits | M6 | `content.ts`, `reviewFirstCampaigns`, `newAccountDailyLimit` | `messaging.test.ts` | done |
| 7.7 | Reset by OTP or link, email verification, session list + log out all, idle timeout, lockout, staff 2FA mandatory | M1 | `auth.ts`, `app/settings` | AT14, `auth.test.ts` | done |
| 7.8 | Encrypt TOTP secrets, credentials, sender documents at rest | M1/M5 | `services/crypto.ts` | `auth.test.ts` (decrypt) | done |
| 7.9 | Storage adapter: local dev, S3 prod, short-lived signed links | M5 | `providers/src/storage/*` | document tests (local) | done (S3 needs your bucket) |
| 7.10 | PDPA 2022: consent per contact, STOP/SIMAMA + manual opt-out, suppression on every send, opt-out line EN/SW, export/deletion requests, retention setting, privacy notice draft | M5/M6 | `contacts.ts`, `support.ts`, `dataRetentionDays`, `(public)/privacy` | AT7, `messaging.test.ts` | done |
| 8A | Public pages: landing EN/SW, DB pricing page, sign-up, login, terms/privacy drafts | M9 | `(public)/*` | AT11, AT19 | done |
| 8B | Onboarding: OTP sign-up, business profile, currency + terms, own-number test credit, first-SMS checklist | M1/M9 | `(public)/signup`, `onboarding`, `app/page.tsx` | AT1, AT19 | done |
| 8C | Wallet: double-entry ledger, holds/captures, mobile money, bank transfer approval, PDF receipts/invoices, low-balance alerts, history export | M3/M4 | `ledger.ts`, `payments.ts`, `documents.ts`, `alerts.ts`, `app/wallet` | AT1, AT2, AT18 | done |
| 8D | Pricing: per-network rates per currency, tiers, overrides, route cost, cost preview API | M2/M6 | `core/pricing.ts`, `services/pricing.ts` | `money-pricing.test.ts`, AT4 | done |
| 8E | Sender IDs: request with documents, per-network status, approve/reject with reason, notifications, name rules, fallback to default with warning | M5 | `senderIds.ts`, `core/senderId.ts` | AT9, AT16 | done |
| 8F | Contacts: groups, CSV/Excel import with column mapping and progress bar, normalisation, dedupe, network detection, import report, custom fields, consent, opt-out, search, export | M5/M10 | `contacts.ts`, `app/contacts` (progress bar on the import page) | AT3 | done |
| 8G | Compose: quick send + groups, merge fields, live GSM/UCS-2 counter with highlights, cost preview, threshold confirm, EAT schedule, templates (create/edit/delete), test send, message type, quiet hours, max segments, duplicate-send warning | M6/M10 | `app/send/*`, `messaging.ts` | AT4, AT5, AT15, e2e campaign | done |
| 8H | Pipeline: hold → expand → rate-limited send → DLR → capture/release; idempotent; pause/resume/cancel; retries with backoff | M6 | `messaging.ts`, worker | AT6, AT12, AT13 | done |
| 8H2 | Inbound opt-out endpoint, keywords (editable), suppression, confirmation SMS, audit, mock inbound, opt-out link page when no inbound number, uploads, platform list | M6 | `callbacks.ts`, `o/[code]`, `admin/content` | AT7 | done |
| 8I | DLRs: raw storage, status mapping, duplicate-safe, 72h expiry job; payment callbacks raw + idempotent | M6 | `handleDeliveryReport`, `expireStaleMessages` | AT6, AT17, AT1 | done |
| 8J | Reports: campaign detail by network, message log, spend over time, admin revenue/cost/margin TZS/USD/combined, CSV/Excel | M9 | `reports.ts`, `app/reports`, `admin/finance` | `billing.test.ts` | done |
| 8K | Developer API v1 endpoints, keys, errors, pagination, idempotency, rate limits, signed webhooks + log + test button, OpenAPI /v1/docs, developer guide | M8 | `apps/api`, `app/developers`, `docs/DEVELOPER_GUIDE.md` | AT8, `api.test.ts` | done |
| 8L | Admin console: dashboard, customers (suspend, read-only impersonation), payments/reconciliation, sender queue, pricing/routes/prefixes/FX, patterns, review, settings, audit, staff, adjustments/refunds, company details, provider balance alerts, account status | M9 | `app/admin/*` (EN/SW) | AT9, e2e admin | done |
| 8M | Customer settings: profile, team and roles, 2FA, API keys, webhooks, language, notifications | M9 | `app/settings`, `app/developers`, `app/wallet` | e2e | done |
| 8N | PWA manifest and icons, installable | M9 | `app/manifest.ts` | web build | done |
| 8O | Help/FAQ EN/SW, support form → admin ticket with email | M9 | `(public)/help`, `(public)/support`, `admin/tickets` | — | done |
| 8P | SEO: titles, descriptions, OG image, sitemap, robots | M9 | `layout.tsx`, `sitemap.ts`, `robots.ts` | web build | done |
| M0 | Foundations | M0 | `PROGRESS.md` | see rows above | done |
| M1 | Accounts and access | M1 | `PROGRESS.md` | see rows above | done |
| M2 | Core engines | M2 | `PROGRESS.md` | see rows above | done |
| M3 | Ledger and billing | M3 | `PROGRESS.md` | see rows above | done |
| M4 | Payments | M4 | `PROGRESS.md` | see rows above | done |
| M5 | Contacts and sender IDs | M5 | `PROGRESS.md` | see rows above | done |
| M6 | Compose and pipeline | M6 | `PROGRESS.md` | see rows above | done |
| M7 | Africa's Talking adapter | M7 | `PROGRESS.md` | see rows above | done (live run needs your AT keys) |
| M8 | Developer API | M8 | `PROGRESS.md` | see rows above | done |
| M9 | Reports, admin, public pages, PWA | M9 | `PROGRESS.md` | see rows above | done |
| M10 | Hardening and operations (see table below) | M10 | `PROGRESS.md` | see rows above | done |
| 9.S | Seed data: 3 staff, TZS + USD customers with owner and agent, prices, prefixes, contacts, groups, completed campaign; logins printed and in README | M10 | `scripts/seed.ts` | run on a fresh database 26 Dec 2026 | done |
| 12.1 | SmsProvider | M3–M7 | MockProvider, AfricasTalkingProvider | `africastalking.test.ts`, integration | done (real service needs your credentials) |
| 12.2 | PaymentProvider | M3–M7 | MockPayment, AzamPayProvider | `billing.test.ts` | done (real service needs your credentials) |
| 12.3 | EmailProvider | M3–M7 | LogEmailProvider, SmtpEmailProvider | `emails.test.ts`, auth tests | done |
| 12.4 | StorageProvider | M3–M7 | LocalStorageProvider, S3StorageProvider | document tests | done (real service needs your credentials) |
| 12.5 | FiscalReceiptProvider | M3–M7 | MockFiscalReceipt (TRA integration is roadmap item 1) | `fiscal.test.ts` | done (real service needs your credentials) |

Acceptance tests (section 10) follow in their own table.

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
| 11 | Whole UI switches EN/SW | pass | `e2e/customer.spec.ts` (public pages, auth, customer area) and `e2e/admin.spec.ts` (all 13 admin pages, notices and status labels) |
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
| Verification codes (added 2027-01-01) | done (mock) | `services/otp.ts`, `/v1/otp`, `/v1/otp/verify`; `test-int/otp.test.ts` |
| Test API keys (added 2027-01-01) | done | `services/sandbox.ts`; `apps/api/test/integration/api.test.ts` |
| Automatic messages (added 2027-01-01) | done (mock) | `services/automations.ts`, `app/automations`; `test-int/automations.test.ts`, `e2e/services.spec.ts` |
| Ready-made texts (added 2027-01-01) | done | `core/templateLibrary.ts`, `components/TemplatePicker.tsx` |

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
