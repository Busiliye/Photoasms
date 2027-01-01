# Roadmap

Not built yet. The current design leaves room for each item, and the notes say where it plugs in.

## Before or soon after launch

| Item | Why | Where it plugs in |
|---|---|---|
| **TRA fiscal receipts (EFD/VFD via EFDMS)** | Likely required for VAT-registered billing systems since GN 352J (2025). See COMPLIANCE.md item 10. | `FiscalReceiptProvider` interface and mock exist in `packages/providers`. Add a real adapter for an approved VFD supplier or EFDMS, call it from `documents.ts` when receipts and invoices are issued, and print the fiscal number and QR. |
| **Run the NextSMS, Africa's Talking and AzamPay adapters against the real services** | All three were written from public docs and tested offline only. NextSMS: start with `NEXTSMS_TEST_MODE=true`, then one live SMS to your own phone. | `packages/providers/src/sms/nextsms.ts`, `sms/africastalking.ts`, `payments/azampay.ts`; staging config. |
| **Payment status re-check before crediting** | Defence in depth against forged callbacks, on top of `CALLBACK_TOKEN` and the IP allowlist. | `PaymentProvider.checkStatus` for AzamPay, once its status API is confirmed. |
| **CSP nonces instead of `'unsafe-inline'`** | Stronger XSS protection. | `apps/web/next.config.ts` plus Next.js middleware. |
| **Pin resolved IP for webhook delivery** | Closes the DNS-rebinding gap in the SSRF check. | `packages/services/src/webhooks.ts`. |
| **Messages table partitioning** | Needed at tens of millions of rows. | Plan in docs/OPERATIONS.md. |
| **Replace exceljs or its unzipper dependency** | Clears the remaining audit advisories. | `packages/services/src/sheets.ts`. |

## Future phases (from the build brief)

1. **Two-way SMS inbox and keywords.** Inbound messages are already stored and STOP keywords handled. Next: an inbox view, keyword auto-replies, and forwarding to webhooks (the `message.inbound` event exists).
2. **Multi-provider routing and failover.** Routes already have a provider and a priority per network. Next: pick by priority and health, and fail over on provider errors.
3. **Card payments.** Add a `PaymentProvider` adapter for a card processor.
4. **A/B tests.** Split a campaign into variants and compare delivery and replies.
5. **Short links with click tracking.** The opt-out link service (`/o/<code>`) is the starting point.
6. **More automations.** Birthday messages and repeating group reminders were built on 2027-01-01 (`packages/services/src/automations.ts`). Next: reminders from a date saved on each contact (appointment, fee due date) and drip sequences.
7. **Integrations.** Google Sheets, WooCommerce and Shopify, through the public API and webhooks.
8. **Reseller and white-label.** Sub-accounts with their own pricing and branding.
9. **SMPP** for high-volume customers and upstreams.
10. **WhatsApp and USSD** channels.
11. **Multi-country wallets.** Kenya and Uganda networks, prefixes and currencies.
12. **AI message assistant.** Suggests and translates campaign text (Kiswahili and English), and checks it against content rules before review.
