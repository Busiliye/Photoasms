# Security review, 31 Dec 2026

Scope: the code in this repository (web, API, worker, services, providers), its dependencies, the Docker/Caddy setup and `deploy/install.sh`.
Not covered: a live scan of https://photoasms.com (the review sandbox cannot reach it) or the server's SSH settings, which Willy must check himself (steps below).

## Fixed in this change
| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | High (dependency) | Known vulnerabilities in sub-dependencies: unzipper (zip slip), postcss (file read), deepmerge-ts and effect (DoS), uuid, glob. None were reachable from user input in our code paths, but they ship in the image. | Patched versions pinned with `pnpm.overrides`. `pnpm audit --prod`: 0 known vulnerabilities. |
| 2 | High (dev tool) | Vitest 3 / tinypool advisories (dev only, never deployed). | Upgraded to Vitest 4. `pnpm audit` (all deps): 0. |
| 3 | Medium | API rate limits were keyed on the Authorization header, so anyone could bypass them by sending a different made-up key each request. | Rate limits are now per client IP. |
| 4 | Medium | An email added to a profile but never confirmed could be used as a login identifier and blocked its real owner from signing up. | Unconfirmed emails cannot log in or reset, and are released when the real owner signs up. Test added. |
| 5 | Medium | Webhook SSRF guard missed IPv4 written as IPv6 (`::ffff:127.0.0.1`) and some reserved ranges. | Guard extended. Tests added. |
| 6 | Low | First-run admin password stayed in `.env` forever, and the seed refused to start without it. | Seed no longer needs it once an admin exists; `install.sh` clears it on the next update. |
| 7 | Low | `/metrics` token compared with `!==` (timing); `/health` returned internal error text. | Constant-time compare; health errors go to the log only. |
| 8 | Low | Export formula guard missed cells starting with tab or carriage return. | Covered. |

## Checked and fine
- Passwords: argon2id; lockout after 5 failures; OTPs hashed, 5 attempts, 5 per hour per target; IP limits on sign-up, login, reset and OTP.
- Sessions: random 32-byte ids stored hashed; httpOnly, Secure, SameSite cookies; 60-minute idle and 7-day limits; 2FA mandatory for staff.
- Account isolation: every customer query filters by the caller's account; group, contact, campaign, template, API key and webhook ids are checked against the account; staff "view as" is read-only and audited.
- Money: wallet credited only from provider callbacks or staff approval; callback token required; duplicates and amount/currency mismatches ignored; ClickPesa results confirmed via its API; backup payment provider never double-charges.
- Secrets: none in code or git history; generated on the server; `.env` is chmod 600.
- Web headers: CSP, X-Frame-Options DENY, HSTS, nosniff, Referrer-Policy; Next.js server actions check the request origin.
- Uploads: documents encrypted at rest and served only through signed, short-lived links; spreadsheets parsed in memory.
- Server: only ports 80/443 published (Postgres, Redis, API internal); ufw allows SSH, HTTP, HTTPS; daily backups.

## Recommended next (needs Willy, not code)
1. SSH: log in with a key instead of the root password, then turn off password login. Add fail2ban.
2. Copy `/opt/photoasms/backups` off the server regularly (e.g. Contabo backup is on; also download a copy weekly).
3. Before going live: enable the Caddy callback IP allowlist with the IPs AzamPay/NextSMS publish (GO_LIVE.md).
4. Keep the server updated: `apt update && apt upgrade` monthly, and rerun `deploy/install.sh` after each PHOTOASMS update.
