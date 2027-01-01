# Changelog

All notable changes. Dates are in East Africa Time.


## 2027-01-01 (new services)
- Verification codes (OTP) in the API: `POST /v1/otp` creates and sends a code, `POST /v1/otp/verify` checks it. Codes are never stored readable, work once, allow 5 attempts, and are cancelled and refunded if still waiting when they expire.
- Free test API keys (`pa_test_`): simulated sending with no SMS and no charge. They cannot reach live contacts, wallet or messages.
- Automatic messages: birthday greetings and daily, weekly or monthly reminders to groups, with pause, resume, history and a failure email to the owner.
- Birthdays on contacts (day and month only): add, import, export, API.
- 26 original ready-made texts in English and Kiswahili for schools, shops, churches, SACCOs, clinics and greetings. The composer warns about unfilled `[BLANKS]`.
- New migration `20270101090000_otp_sandbox_automations` (only adds tables and columns).

## 2026-12-31
- Security review (docs/SECURITY_REVIEW_2026-12-31.md): patched vulnerable dependencies (0 known left), API rate limits per IP, unconfirmed emails can no longer log in or block sign-ups, stronger webhook address checks, first-run admin password removed from .env after setup, constant-time metrics token, safer exports. 3 new tests.
- Backup payment provider (`PAYMENT_BACKUP_PROVIDER`): AzamPay main, ClickPesa backup. The backup is tried only when the main provider certainly never received the request (connection or login failure), so a customer is never charged twice. Each payment records the provider that took it; callbacks, status checks and refunds go to that provider. `connect-azampay.sh` makes saved ClickPesa keys the backup; `connect-clickpesa.sh backup` adds ClickPesa as backup. 7 new tests.
- ClickPesa as a mobile-money provider (`PAYMENT_PROVIDER=clickpesa`): USSD push, status checks, and webhooks confirmed by asking ClickPesa for the real status and amount. Helper: `deploy/connect-clickpesa.sh`. Written from ClickPesa's public API reference and tested offline (6 tests); not yet run against the live service.
- AzamPay calls now time out (sandbox checkout did not answer for 2 minutes in Willy's test).
- Docker: all app containers now share one storage folder (/app/storage). Before, each app resolved ./storage inside its own folder, so the worker could not read uploaded contact files and imports stayed "processing".
- A contact import whose file cannot be read now shows as failed.
- Send SMS: ticking a group after a first "Check cost" now counts it. React reset the form after each check, so the ticked group was not sent.

## 2026-12-30 (first real Docker run)
- Fixed the Docker image: it copied a file that does not exist, and the non-root runtime user could not run pnpm.
- Settings: empty values, and values that are only a comment (as Docker Compose reads `KEY=   # note`), count as not set.
- Test servers (production mode with mock SMS and log email) show one-time codes on screen and a "Test server" bar on every page.
- `www.` redirects to the main domain.
- `deploy/install.sh`: one-step test-server install (Docker, firewall, secrets made on the server, no demo accounts). Verified here: the full stack builds and runs behind Caddy with HTTPS, all services healthy, sign-up, admin 2FA login.

## 2026-12-29 (NextSMS)
- NextSMS connector (send, delivery callbacks with verify token, report pull, balance, test mode). Very large NextSMS message ids are kept exact.
- Optional backup SMS route (`SMS_BACKUP_PROVIDER`): messages the main provider cannot take because of its own temporary fault go through the backup in the same job; delivery reports are matched to the provider that took each message.
- Before a silent message expires, its provider is asked once for the report (NextSMS never resends callbacks).
- Tests: 154 unit and integration (144 before, plus 10 new).

## 2026-12-26 (gap fixes)
- Whole admin console in Kiswahili; notices and status labels switch language.
- Dark mode (device setting or toggle), Inter font, Lucide icons, bottom navigation bar on phones.
- Error and retry screens; spinners on submit buttons and navigation links.
- Templates can be listed, edited and deleted; contact import shows a progress bar.
- Branded English/Kiswahili HTML emails for OTP, welcome, password reset, top-up receipt, low balance, sender ID decision, campaign finished and invoice ready.
- PostgreSQL row-level security backstop for the public API's read endpoints.
- Requirements trace now lists every numbered requirement.
- Tests: 144 unit and integration, 7 browser, 10 smoke.
## 0.1.0 — 26 December 2026 (first complete build, on mocks)

### Added
- **Core:** Tanzanian phone parsing and network detection (Vodacom, Airtel, Yas, Halotel, TTCL; prefix table editable and marked unverified), GSM-7/UCS-2 segment counting, money in integer micro-units, tiered pricing, double-entry ledger rules.
- **Accounts:** sign-up by phone or email with OTP, business onboarding with a TZS or USD wallet, teams (owner, manager, agent), 2FA (required for staff), lockout, password reset, sessions you can revoke.
- **Wallet:** mobile-money top-ups (MockPayment; AzamPay adapter), bank transfers approved by finance, receipts and monthly invoices (PDF, sequential numbers, VAT setting), holds and per-message capture/release under refund policy D3, low-balance alerts.
- **Contacts:** Excel/CSV import with mapping and an import report, groups, consent records, opt-outs (STOP/SIMAMA replies and opt-out links).
- **Sending:** personalised campaigns with an exact cost preview, test sends, scheduling in EAT, quiet hours for promotional messages, pause/resume/cancel, sender IDs approved per network with a default fallback, new-account review and velocity limits, blocked-pattern content rules, retries with backoff, delivery reports and expiry.
- **Developer API** `/v1` with scoped API keys, idempotency keys, bulk sends, contacts and groups, OpenAPI docs at `/v1/docs`, HMAC-signed webhooks with retries and a delivery log.
- **Web app** (Next.js): public site, customer area and admin console; English and Kiswahili for every customer page; installable PWA.
- **Admin console:** customers, payments, finance, sender IDs, review queue, pricing and routes, content rules, tickets, audit log, staff, settings, system health.
- **Operations:** Docker Compose stack with Caddy HTTPS, daily backups with a tested restore script, JSON logs with request IDs, error-tracking hook, Prometheus `/metrics`, staging and production config templates.
- **Tests:** 83 unit, 41 integration and 7 Playwright tests; `pnpm smoke`; `pnpm load` (100,000 recipients); licence check.
- **Docs:** README, GO_LIVE, COMPLIANCE, user guide (EN/SW), admin guide, developer guide, operations, security review, roadmap, decisions, requirements trace.
- TRA fiscal receipt adapter interface with a mock (not yet wired; see ROADMAP).
- `payment.succeeded` webhook event.

### Fixed during hardening
- Campaigns above about 32,000 recipients failed (PostgreSQL parameter limit in the suppression check).
- Wallet balances were summed from all ledger entries on every hold and settlement; now kept as running totals by a database trigger, with ledger entries made append-only.
- Message submission updated rows one by one; now one statement per batch.
- Provider callbacks could be forged; `CALLBACK_TOKEN` is now required in production, and the token is never stored.
- Production refuses mock providers, default secrets and plain http.
- Dependency advisories: PostCSS and effect overridden; zod 4 everywhere.
