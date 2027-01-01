# Decisions

Defaults from the master prompt (section 5). Change any of them here and in the code/settings.

| ID | Decision | Where it lives |
|---|---|---|
| D1 | All money is integer micro-units (BigInt, 1 unit = 1,000,000 micros) with a currency on every amount. TZS and USD are never added together. | `packages/core/src/money.ts` |
| D2 | Payments: `PaymentProvider` interface, full `MockPayment`, one real adapter for AzamPay (sandbox by env). Manual bank transfers need finance approval. | `packages/providers/src/payments` |
| D3 | Refunds: messages rejected before submission or failed because of a provider/route error are refunded; messages accepted by the provider that later fail delivery are not. Platform setting `refund_policy`. | `packages/services/src/settings.ts` |
| D4 | Prices exclude VAT; invoices add VAT from setting `vat_rate_bp` (default 1800 = 18%, confirm with your accountant). | settings |
| D5 | SMS: `SmsProvider` interface, full `MockProvider`, one real adapter for Africa's Talking (sandbox/live by env). Routing table supports more providers. | `packages/providers/src/sms` |
| D6 | Hosting: one Linux VPS, Docker Compose, Caddy for automatic HTTPS. | `docker-compose.yml`, `Caddyfile` |
| D7 | Code lives in this git repository. | — |
| D8 | Default shared sender ID: setting `default_sender_id` = "PHOTOASMS". | settings |
| D9 | Email: `EmailProvider` interface with SMTP adapter and a log adapter; Mailpit in Docker Compose for local testing. | `packages/providers/src/email` |

## Build-time decisions

| ID | Decision | Why |
|---|---|---|
| B1 | Business logic lives in `packages/services`, shared by the web app (server actions/route handlers), the public API and the worker. | One implementation of every rule; the web UI and the API cannot drift apart. |
| B2 | Volume tiers are chosen by the total number of segments in the order (campaign or API batch). | Simple, predictable for customers; can change to monthly volume later. |
| B3 | Local development and CI run PostgreSQL 16 and Redis 7 directly when Docker is unavailable (this build environment has no Docker daemon). Docker files are kept for production. | Section 6 fallback rule. |
| B4 | Tenant isolation is enforced in the service layer: every query is scoped by `accountId` taken from the authenticated session or API key, never from client input. Automated tests prove it. | Section 7. Row-level security as an extra backstop is listed in the roadmap because Prisma connection pooling needs per-transaction settings. |
| B5 | Spreadsheets use `exceljs` (MIT) for .xlsx and `papaparse` (MIT) for CSV. | SheetJS's current releases are only distributed from its own CDN, which this build network cannot reach; exceljs covers read and write. |
| B6 | New accounts' first campaigns (setting `reviewFirstCampaigns`, default 2) go to the staff review queue. The composer's "send a test to my phone" is a single message to the owner's verified number and is not reviewed. | Abuse control for new accounts without blocking a first test SMS. |
| B7 | The web app shows TZS balances without decimals and USD with two decimals; rates show more decimals. | Matches how prices are quoted in Tanzania. |
| B8 | `APP_ENV` overrides `NODE_ENV` for app behaviour, because `next start` always sets `NODE_ENV=production`. Staging servers set `APP_ENV=staging`. | Lets staging keep test-mode API keys and development helpers off production. |
| B9 | One-time secrets (new API keys, webhook signing secrets) are passed to the page in a 60-second httpOnly cookie, never in the URL. | Keeps secrets out of browser history and server logs. |
| B10 | Every page, including the staff admin console, switches between English and Kiswahili. Notices from shared code and status labels are translated in the web app through `apps/web/src/lib/sw-dictionary.ts`; the API keeps English messages. | Spec section 4 (switch on every page) and acceptance test 11. Superseded the earlier English-only console on 26 Dec 2026. |
| B11 | Wallets keep running balances (`availableMicros`, `heldMicros`) updated by an `AFTER INSERT` trigger on `LedgerEntry`. Ledger entries stay the source of truth and are append-only (an `UPDATE` trigger raises an error). `ledgerIsBalanced` and the admin health page compare the totals with the entries. | The load test showed every settlement summing the whole ledger history; the trigger keeps every insert path consistent. |
| B12 | Every provider callback URL carries `?token=<CALLBACK_TOKEN>`, compared in constant time and stripped before storage; production requires it with real providers. A Caddy IP allowlist is the second layer. | Forged payment or DLR callbacks would move money; the adapters have no provider signature to check. |
| B13 | TRA fiscal receipts: only the `FiscalReceiptProvider` interface and a mock exist; wiring into receipts is the first roadmap item. | The real integration depends on the VFD supplier chosen and TRA credentials (COMPLIANCE.md item 10). |
| B14 | `pnpm db:seed` adds demo staff and customers unless `NODE_ENV=production` or `--no-demo`. | A fresh development or staging install is usable at once; production never gets demo data. |
| B15 | Row-level security is a backstop, not the main control: policies apply to the role `photoasms_tenant`, which `withTenant()` switches to for one transaction with `app.account_id` set. The public API's read endpoints run this way. Background jobs and staff tools keep the owner role. | Gives a database-level guarantee for the external API without slowing the sending pipeline; services still filter every query by account. |
| B17 | NextSMS is the main SMS route and Africa's Talking an optional backup (`SMS_BACKUP_PROVIDER`). Only temporary, provider-side refusals move to the backup; refusals about the recipient do not. Each message records the provider that took it. | Willy chose NextSMS on 29 Dec 2026 for its lower published price at starting volumes; a backup keeps sending through an outage or an empty upstream balance. |
| B16 | Loading states are spinners on submit buttons and navigation links, not page-level `loading.tsx` skeletons. | With Next.js 15, a `loading.tsx` boundary left pages blank after a server-action redirect (found by the browser tests). |



## B18. ClickPesa for mobile-money top-ups (2026-12-31)
Willy already has a verified ClickPesa merchant account, while AzamPay's sandbox checkout did not respond. PHOTOASMS now supports `PAYMENT_PROVIDER=clickpesa`. ClickPesa webhooks are not trusted on their own: the adapter reads the order reference and asks ClickPesa's status API for the real result and amount before crediting. AzamPay stays available as an option.

## B19. AzamPay main, ClickPesa backup (2026-12-31)
Willy's choice. The server could not reach ClickPesa's API (blocked on their side), while AzamPay is reachable. `PAYMENT_BACKUP_PROVIDER` adds a backup that is used only when the main provider certainly never got the request: a connection failure before sending, or a failed login. A timeout, an HTTP error or a refusal is not retried with the backup, because a PIN prompt may already be on the customer's phone and a second one could charge them twice. The provider that took each payment is stored on the payment, and its callbacks (`/callbacks/payments/<code>`), status checks and refunds go to that provider.

## B20. Verification codes (2027-01-01)
Only a keyed hash of each code is stored. The SMS text is saved masked; the real text is kept encrypted only until the provider takes the message. Attempts are counted before the code is compared, so parallel guesses cannot pass the limit. Codes are billed as normal SMS and checking is free. Opted-out numbers do not get codes, because an opt-out covers every message from that account.

## B21. Test keys refused by default (2027-01-01)
A test key is refused by the shared tenant check, so a new feature is closed to test keys until someone adds a simulated version on purpose. Simulated messages live in their own table and never touch the wallet, contacts or a provider.

## B22. Automatic messages run as normal campaigns (2027-01-01)
Each due time creates one run, and each run at most one campaign (unique link in the database), so a restart cannot send twice. Price, balance, opt-out, quiet-hour and review rules are the campaign rules. A run found more than 6 hours late is skipped, because a late birthday wish is worse than none. Customers approve the cost when saving, so large automatic sends do not ask again.
