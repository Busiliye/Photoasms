# Security review (OWASP Top 10, 2021)

Review of the code at milestone M10, 26 December 2026. It was done by reading the code and running the tests named below. It is **not** a penetration test. Before launch, have an independent tester run a DAST scan and a manual test against staging. HawkScan is configured but needs an API key.

## Summary

| OWASP area | Status | Notes |
|---|---|---|
| A01 Broken access control | Controls in place, tested | See below |
| A02 Cryptographic failures | Controls in place | |
| A03 Injection | Controls in place | |
| A04 Insecure design | Controls in place; one item found and fixed | Forged provider callbacks: **fixed** in M10 |
| A05 Security misconfiguration | Controls in place; one item found and fixed | Production now refuses mocks, default secrets and http |
| A06 Vulnerable components | 3 open advisories, each assessed | See "Dependency audit" |
| A07 Identification and authentication failures | Controls in place, tested | |
| A08 Software and data integrity | Controls in place | |
| A09 Logging and monitoring | Controls in place | Added in M10 |
| A10 Server-side request forgery | Controls in place; residual risk noted | |

## A01 Broken access control

- Every service function takes a `Principal` and scopes queries with `tenant(p)`. The API never accepts an account ID from the client.
- Roles:
  - Customer: owner, manager, agent. Agents see only their own sends (`ownOnly`).
  - Staff: super_admin, support, finance. Admin pages call `requireStaffPage(roles)`.
- Impersonation ("view as customer") is read-only (`requireWrite`), lasts one hour, shows a banner and is audited.
- API keys have scopes (`requireScope`). Another account's resource returns 404, never 403, so IDs cannot be probed.
- **Tests:**
  - `apps/api/test/integration/api.test.ts` "customer A cannot reach customer B data through any API endpoint" (AT10).
  - `e2e/customer.spec.ts` AT10 UI.
  - Role tests in `packages/services/test-int/auth.test.ts`.

## A02 Cryptographic failures

- Passwords: argon2id (19 MiB memory, 2 iterations), via `@node-rs/argon2`.
- API keys, session IDs, OTPs and password-reset tokens are stored only as SHA-256 hashes.
- 2FA secrets, webhook secrets and stored documents are encrypted with AES-256-GCM using `ENCRYPTION_KEY`.
- HTTPS everywhere through Caddy, with HSTS. Session cookie `pa_session` is httpOnly, SameSite=Lax and Secure in production.
- Webhooks are signed with HMAC-SHA256 and a timestamp. Verification is constant-time with a 5-minute tolerance.

## A03 Injection

- All database access goes through Prisma with parameters. Raw SQL uses tagged templates (`$queryRaw`, `$executeRaw`) with bound values. `$executeRawUnsafe` appears only in the test harness (`TRUNCATE`).
- React escapes output. The only `dangerouslySetInnerHTML` is the 2FA QR code, an SVG generated on the server by the `qrcode` library (paths only, no user text).
- CSV exports are protected against formula injection (`toCsv` prefixes `= + - @`).
- Inputs are validated with zod at the API and in server actions. There are size limits on bodies (2 MB API, 12 MB uploads) and on fields.

## A04 Insecure design

- **Money:**
  - Double-entry ledger in integer micro-units, with idempotency keys on every movement.
  - Row lock on the wallet, so concurrent sends cannot overdraw it.
  - Ledger entries are append-only, enforced by a database trigger since M10.
  - The admin health page and `ledgerIsBalanced` detect drift.
- **Abuse:**
  - New-account review of the first campaigns and a daily velocity limit.
  - A blocked-pattern list, seeded with mobile-money scam phrases.
  - Generic sender IDs are blocked. Test credit can only message the owner's own verified number.
- **Found and fixed in M10: forged provider callbacks.** Callback URLs had no authentication. A fake "payment succeeded" callback for an attacker's own pending top-up could have credited their wallet. A fake "failed" delivery report could have triggered refunds.
  - Fix: `CALLBACK_TOKEN`. Every callback URL must carry `?token=`, compared in constant time and stripped before the payload is stored. Production refuses to start without it when real providers are on.
  - The payment amount is also checked against the expected amount.
  - GO_LIVE.md step (d) adds a provider IP allowlist in Caddy.
  - Test: "with CALLBACK_TOKEN set, callbacks without the token are refused and the token is never stored".
- **Residual:** AzamPay callbacks carry no signature of their own, and the adapter does not re-query payment status. Rely on the token and the IP allowlist, and see ROADMAP item "payment status re-check".

## A05 Security misconfiguration

- **Web:**
  - CSP with `default-src 'self'` and `frame-ancestors 'none'`.
  - X-Frame-Options DENY, nosniff, Referrer-Policy and Permissions-Policy.
  - Next.js server actions check Origin (CSRF).
- **API:** Helmet headers, CORS off, Swagger UI only for the public API, `Server` header removed by Caddy.
- **Production guard** (`packages/config/src/env.ts`, tests in `packages/config/test/env.test.ts`): the apps refuse to start with a default `SESSION_SECRET` or `ENCRYPTION_KEY`, mock SMS or payment providers (unless `ALLOW_MOCK_PROVIDERS=true`), an `http://` APP_URL, or no `CALLBACK_TOKEN`.
- `/metrics` returns 404 in production unless a `METRICS_TOKEN` is set and sent. The worker's health port is not published by Docker Compose.
- Development one-time codes are returned only outside production.
- **Residual:** CSP allows `'unsafe-inline'` scripts, which Next.js needs for its inline bootstrap. Moving to nonces is on the roadmap.

## A06 Vulnerable and outdated components

`pnpm audit --prod` on 26 Dec 2026 found 9 advisories. Fixed:

- PostCSS in Next.js (4 advisories): overridden to ^8.5.35.
- `effect` in the Prisma CLI: overridden to ^3.22.1.
- zod 3 (memory exhaustion on oversized collections): `@photoasms/config` and `@photoasms/services` moved to zod 4.6.

Remaining, each assessed:

| Package | Path | Advisory | Why it is acceptable for now |
|---|---|---|---|
| unzipper ≤0.12.4 | exceljs → unzipper | Zip Slip arbitrary file write when **extracting to disk** | PHOTOASMS reads Excel uploads with `workbook.xlsx.load(buffer)`, which uses JSZip in memory. The unzipper extract path is never called. Replace exceljs or override when a compatible release exists. |
| uuid <11.1.1 | exceljs → uuid | Missing bounds check in v3/v5/v6 when a buffer is passed | exceljs calls only `v4()` without a buffer. |
| deepmerge-ts <8 | @prisma/client → prisma → @prisma/config | Stack exhaustion on recursive objects | Only in the Prisma CLI's config loader (migrations), never with user input. Fixed when Prisma updates. |

Re-run `pnpm audit --prod` monthly and before each release. `pnpm licenses` checks licences (LICENSES.md).

## A07 Identification and authentication failures

- Lockout after 5 failed logins for 15 minutes. IP rate limits on login and sign-up, plus a limit per identifier.
- OTPs expire after 10 minutes and allow limited attempts.
- **Staff must use TOTP 2FA.** They cannot log in without it (AT14, `e2e/admin.spec.ts`).
- Password reset tokens last 1 hour, work once and revoke all sessions. Changing a password revokes other sessions. Customers can "log out everywhere".
- Sessions last 7 days, are stored server-side as hashes and can be revoked.

## A08 Software and data integrity failures

- Provider callbacks are stored raw before processing, deduplicated by a unique key and processed idempotently.
- Customer webhooks are signed. Webhook URLs must be https in production.
- CI runs lint, type checks, unit, integration and e2e tests. The lockfile is committed (`pnpm-lock.yaml`).

## A09 Security logging and monitoring failures

- Audit log for every staff action and every sensitive customer action: sender IDs, pricing, settings, roles, impersonation, adjustments, API keys and webhooks.
- JSON logs with request IDs. Secrets and authorization headers are redacted. An error-tracking hook (`ERROR_TRACKING_DSN`) is called on 5xx errors, final job failures and unhandled rejections.
- The admin System health page and `/metrics` show failed jobs, stuck messages, provider health, ledger drift and payments left pending.

## A10 Server-side request forgery

- Customer webhook URLs:
  - Must be `https`.
  - Must not resolve to private, loopback or link-local addresses. This is checked when the URL is saved and again before each delivery.
  - Redirects are not followed (`redirect: manual`), and there is a 10-second timeout.
- **Residual:** DNS rebinding between the check and the connection is possible in theory. Pinning the resolved IP for the request is on the roadmap.

## Before launch

1. Run HawkScan or OWASP ZAP against staging and fix the findings.
2. Have an independent tester try the access-control and payment flows.
3. Confirm the provider callback IPs and enable the Caddy allowlist.
4. Rotate all secrets that were ever in a development `.env`.
