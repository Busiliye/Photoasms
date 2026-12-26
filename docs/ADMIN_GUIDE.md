# PHOTOASMS admin guide (platform staff)

The admin console is at `/admin`. Every staff member must set up 2FA with an authenticator app at first login. Without it they cannot log in. Every change you make is written to the **Audit log** with your name and the time.

## Roles

| Role | Can do |
|---|---|
| **Super admin** | Everything, including staff, settings, pricing and impersonation |
| **Support** | Customers (view, status), sender IDs, review queue, content rules and opt-outs, tickets, view-as-customer, finance reports (read), system health |
| **Finance** | Payments (approve bank transfers, adjustments, refunds), pricing and routes, finance reports, system health |

The menu shows only what your role allows.

## Daily tasks

### Approve bank transfers (Finance → Payments)

1. Filter **Pending · Bank transfer**.
2. Open the slip and compare the amount and reference with the bank statement.
3. **Approve** credits the wallet and sends the customer a receipt. **Reject** needs a reason, which is sent to the customer.
4. Payments that stay pending are flagged by reconciliation. Check them with the mobile-money provider before you credit by hand.

### Review new accounts' campaigns (Support → Review queue)

- The first 2 campaigns of every account, and any message that matches a "review" content rule, wait here.
- Open the campaign and check the text, the sender ID and the recipients count.
- **Approve** sends it (or schedules it). **Reject** cancels it and releases the held money. Give a reason the customer can understand.
- Look for: requests for PINs or money transfers, fake prizes, "wrong transfer" reversals, impersonation of banks or networks, and political or betting content.

### Sender IDs (Support → Sender IDs)

1. Check the documents: a company letter or the registration certificate, and proof the name belongs to the customer.
2. Register the name with Africa's Talking and each network. This happens outside PHOTOASMS and can take weeks.
3. As each network confirms, **approve it for that network only**. Messages use the name only on approved networks, and the default sender ID elsewhere.
4. Reject names that are generic (INFO, SMS, BANK…) or that imitate another brand.

### Tickets (Support → Tickets)

Answer by email or phone outside the system, then **Close** the ticket.

## Customers (Customers)

- Search by name, phone, email or TIN. The detail page shows the balance, members, recent campaigns and payments.
- **Status:**
  - **Active**
  - **Review:** every campaign goes to review
  - **Suspended:** cannot send or top up, and sees a banner

  Always give a reason, which is audited.
- **Adjustment** (finance): credit or debit the wallet with a reason, for goodwill or to correct an error. It is a ledger entry like any other and is never an edit.
- **Price override:** a special price per network for this customer.
- **View as customer** (support and super admin): opens their account read-only for one hour, with a banner. You cannot send or change anything. Use **Exit** to come back.

## Pricing and routes (Finance → Pricing & routes)

- **Retail rates** are per network and currency, with volume tiers. The tier is chosen by the total segments in one send. Prices exclude VAT.
- **Routes:** which provider serves each network, and the upstream cost per segment. These are used for the margins in Finance.
- **Exchange rate** USD→TZS, used only for platform reports. Wallets are never converted.
- **Network prefixes:** which number ranges belong to which network. Mark each as verified once you have confirmed it.
- Changes apply to new sends at once. Sends already queued keep the price they were previewed at.

## Content and opt-outs (Support → Content & opt-outs)

- **Blocked patterns:** words or regular expressions with the action **block** (refused) or **review** (sent to the review queue).
- **Platform opt-outs:** numbers that must never be messaged by any customer, for example on a legal request.

## Finance (Finance)

Revenue, upstream cost, margin, messages and top-ups per currency for any period, with exports. Invoices are generated on the 1st of each month for the previous month.

## Settings (Super admin → Settings)

These are edited as JSON values. Change one at a time and read the description next to it.

| Setting | What it controls |
|---|---|
| `company` | Name, address, TIN, VRN, email and phone printed on invoices and receipts |
| `vatRateBp` | VAT in basis points (1800 = 18%) |
| `defaultSenderId` | Used where a customer's own sender ID is not approved |
| `refundPolicy` | D3: refund rejected, refund provider faults, refund subscriber faults (default true/true/false) |
| `quietHours` | Promotional messages wait between these EAT times |
| `inboundNumber` | Your short code or long number. When set, messages say "Reply STOP to …" instead of using a link |
| `optOutKeywords` | Replies that opt a number out |
| `reviewFirstCampaigns`, `newAccountDays`, `newAccountDailyLimit` | New-account safeguards |
| `confirmThreshold` | Sends above this cost ask the customer to confirm |
| `testCredit` | Free credit for new accounts (sends to the owner's own number only) |
| `sendRatePerSecond` | Messages per second sent to the provider |
| `dlrExpiryHours`, `sendMaxAttempts` | When a message without a report becomes expired; retry count |
| `dataRetentionDays` | After this, message text and raw callbacks are removed |
| `providerBalanceAlert`, `lowBalanceDefault` | Alert thresholds |

## Staff (Super admin → Staff)

Add staff by email with a role. They set a password through the reset email and set up 2FA. Remove access when someone leaves, and check the list monthly.

## System health

**System health** shows the database, queues and failed jobs, provider health and balance, stuck messages, ledger drift and payments left pending. What to do:

| You see | Do this |
|---|---|
| **Ledger drift** is not "None" | Stop and call your developer. A wallet balance no longer matches its ledger. |
| **Provider unreachable** | Check the Africa's Talking status page and your API key. Sends retry automatically. |
| **Stuck queued messages** | Check the worker is running (`docker compose ps`). The 15-minute sweep re-queues them. |
| Many **failed jobs** | Open the reason. Often it is a provider outage or a customer webhook that is down (those retry on their own). |

## Audit log

Filter by staff member, action, customer or date. Use it to answer "who changed this price?" or "who approved this sender ID?".
