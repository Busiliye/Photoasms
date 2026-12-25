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
| 13 | 100,000-recipient campaign queues without blocking | todo | M10 load script |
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
| K Developer API | done | `apps/api`; developer guide examples: Developers page has cURL; Python/PHP/JS guide due in M10 docs |
| L Admin console | done | `apps/web/src/app/admin` |
| M Customer settings | done | `app/settings`, `app/developers`, `app/wallet` (notifications) |
| N PWA | done | `app/manifest.ts`, icons in `public/` |
| O Help and support | done | `(public)/help`, `(public)/support`, `admin/tickets` |
| P SEO | done | metadata, `sitemap.ts`, `robots.ts`, `public/og.png` |
