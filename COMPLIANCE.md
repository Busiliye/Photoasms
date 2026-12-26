# Compliance checklist: Tanzania

> **NOT LEGAL OR TAX ADVICE.** This is a list of questions to take to a Tanzanian advocate, a tax consultant and the regulators. The notes are from public sources read in December 2026, and some come from vendor guides, not the regulator. Rules change, so confirm every item before launch and note the date and who confirmed it.

How to use it: work down the list. For each item, write the answer, the source (a person, a letter or a gazette notice) and the date in the "Confirmed" column. Items marked **Blocker** must be resolved before you take paying customers.

| # | Item | Why it matters | What PHOTOASMS already does | Confirmed (answer, source, date) |
|---|---|---|---|---|
| 1 | **TCRA licence type for your business model** (**Blocker**) | Reselling SMS to businesses may need a licence under the Electronic and Postal Communications Act. This could be a content or application services licence, or something else depending on whether you own the network connections or buy from an aggregator such as Africa's Talking. TCRA publishes guidelines for individual licences. | Nothing in the code depends on the licence type. | |
| 2 | **Sender ID registration with TCRA and each network** (**Blocker**) | Alphanumeric sender IDs must be registered before use. Vendor guides report 3–4 weeks and signed letters of authorisation. Some networks (reported: Halotel, TTCL) may replace unregistered IDs with a generic one. | Customers request sender IDs with documents. Staff approve **per network**. The approved ID is used only on networks where it is approved; other networks use the default sender ID (acceptance test 16). Generic words (INFO, BANK, MPESA and others) are blocked. | |
| 3 | **Per-network content templates and restricted content** | Some networks require pre-approved templates for certain traffic, such as OTPs or banks. Vendor guides list gambling, adult content, unlicensed financial services, unauthorised political messages and crypto promotion as restricted. | A blocked-pattern list (Admin → Content) can block or send to review. Seeded with common Swahili and English scam phrases. The first 2 campaigns of every new account are reviewed by staff. | |
| 4 | **Personal Data Protection Commission (PDPC) registration** (**Blocker**) | The Personal Data Protection Act 2022 requires anyone who collects or processes personal data in Tanzania to register with the Commission. Certificates last 5 years, and renewal is due 3 months before expiry. PHOTOASMS is a data controller for its customers' data and a processor for their contacts. | Privacy notice (draft), consent source and purpose recorded on imported contacts, data export and account deletion requests, a retention setting (default 365 days) and an audit log. | |
| 5 | **Data residency and cross-border transfer** | The Act allows transfer abroad only where the destination has adequate protection and the transfer is necessary. The Commission can restrict transfers. If your VPS, backups or email provider is outside Tanzania, check whether you need approval or contract clauses. | One self-hosted server (D6). You choose where it and its backups live. | |
| 6 | **Promotional time windows** | No statutory window was found in public sources. Vendor guides recommend 08:00–20:00 EAT. Ask TCRA and the networks whether a rule exists. | Quiet hours (default 20:00–08:00 EAT) hold promotional campaigns until morning. Transactional messages are not held (acceptance test 15). | |
| 7 | **Opt-out obligations** | Check whether a specific keyword, wording or response time is required, and for which kinds of messages. | STOP, SIMAMA, ACHA and UNSUBSCRIBE replies are honoured (with an inbound number). An opt-out link is added to every promotional message when there is no inbound number. Opted-out numbers are never messaged again by that account (acceptance test 7). | |
| 8 | **Consent for marketing messages** | Check what proof of consent you must keep, and for how long. | Contacts carry consent source, purpose and time. Customers accept terms that require consent. | |
| 9 | **VAT registration and rate** | Standard VAT is 18%. Check when you must register and charge VAT, how USD sales are treated, and whether prepaid wallet top-ups are taxed at top-up or at use. | VAT rate is a setting (default 18%). Invoices show TIN, VRN and the VAT line. Receipts and invoices are numbered in sequence (acceptance test 18). | |
| 10 | **TRA electronic fiscal receipts (EFD/VFD and EFDMS)** (**Blocker** if required) | Regulations amended by GN 352J (30 June 2025) extend fiscal-device rules to "any billing system". Receipts from billing software must be integrated with TRA's EFDMS and carry an approved signature or code. A VAT-registered online seller like PHOTOASMS is very likely in scope. | A `FiscalReceiptProvider` interface and a mock are in `packages/providers` (see below). Not yet wired into receipts. The real integration (a TRA-approved VFD supplier or a direct EFDMS integration) is in ROADMAP.md. | |
| 11 | **Income tax and digital services rules** | Check corporate income tax, withholding tax on payments to foreign providers (Africa's Talking, the VPS, email), and any digital services tax that applies. | Finance reports separate revenue, upstream cost and margin per currency. | |
| 12 | **Business registration and BRELA** | You need a registered company or business name for the sender ID and provider contracts. | Company details are a setting printed on invoices. | |
| 13 | **Mobile money merchant and anti-fraud rules** | AzamPay's merchant terms and Bank of Tanzania rules for collections. | Callbacks are stored raw, deduplicated and amount-checked, and a callback token is required. Payments that stay pending are reconciled and flagged for finance review. | |
| 14 | **Terms of service, privacy policy and acceptable-use policy** | The drafts in the app are placeholders written for this project. | Draft terms, privacy policy and FAQ in English and Kiswahili, marked for legal review. | |
| 15 | **Kiswahili translations** | Legal and customer text must read naturally. | Every customer page is in Kiswahili, marked for review by a native speaker. | |

## TRA fiscal receipt adapter (designed, mock only)

`packages/providers/src/types.ts` defines:

```ts
interface FiscalReceiptProvider {
  readonly code: string;
  issue(req: FiscalReceiptRequest): Promise<FiscalReceiptResult>; // returns fiscalNumber / verificationUrl
}
```

`MockFiscalReceipt` implements it, with tests in `packages/providers/test/fiscal.test.ts`. If your tax adviser confirms receipts are required:

1. Choose a TRA-approved VFD supplier, or integrate EFDMS directly.
2. Write an adapter for that integration.
3. Call it when a receipt or invoice is issued (`packages/services/src/documents.ts`).
4. Print the fiscal number and verification QR on the PDF.

This work is listed in [docs/ROADMAP.md](docs/ROADMAP.md).

## Public sources read (December 2026)

- TCRA telecommunications resources and licence guidelines: tcra.go.tz
- Vendor guide to Tanzanian SMS rules (sender IDs, short codes, recommended hours and opt-outs): sent.dm/resources/tanzania-sms-guide. This is not an official source.
- Fiscal device amendments (GN 352J of 2025), summarised at lookuptax.com. Confirm with TRA (tra.go.tz).
- Personal Data Protection Act 2022 summary: Clyde & Co, February 2023. That article predates the Act coming into force, so confirm the current regulations with the PDPC.
