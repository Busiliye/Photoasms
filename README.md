# PHOTOASMS

PHOTOASMS is a bulk SMS platform for Tanzania. Businesses sign up with a +255 number, top up a TZS or USD wallet by mobile money or bank transfer, and send personalised SMS campaigns or API messages to any Tanzanian network. They can see delivery per message and network, and download receipts and monthly invoices. Platform staff run it from an admin console: pricing per network, sender ID approval, a review queue for new accounts, finance, support tickets and an audit log.

> **Status:** built and tested on **mock** SMS and payment providers. Going live needs your Africa's Talking and AzamPay accounts, an approved sender ID, a domain and a server, and the legal checks in [COMPLIANCE.md](COMPLIANCE.md). Follow [GO_LIVE.md](GO_LIVE.md).

## Architecture

```mermaid
flowchart LR
  subgraph Users
    C[Customers<br/>phone browser / PWA]
    S[Platform staff]
    D[Developers<br/>REST API]
  end
  subgraph Server["One VPS (Docker Compose)"]
    CAD[Caddy<br/>HTTPS, headers]
    WEB[Web app<br/>Next.js 15]
    API[API<br/>Fastify /v1 + callbacks]
    WRK[Worker<br/>BullMQ jobs]
    PG[(PostgreSQL 16<br/>ledger, messages)]
    RD[(Redis 7<br/>queues, rate limits)]
    BK[Backup<br/>daily pg_dump]
  end
  AT[Africa's Talking<br/>SMS]
  AZ[AzamPay<br/>mobile money]
  SMTP[SMTP email]

  C & S --> CAD --> WEB
  D --> CAD --> API
  WEB --> PG & RD
  API --> PG & RD
  WRK --> PG & RD
  WRK -- send --> AT
  AT -- DLR / inbound callbacks --> API
  WEB -- top-up push --> AZ
  AZ -- payment callback --> API
  WRK --> SMTP
  BK --> PG
```

| Part | Folder | What it does |
|---|---|---|
| Web app | `apps/web` | Public site, sign-up and login, customer area (`/app`), admin console (`/admin`). English and Kiswahili. |
| API | `apps/api` | Developer REST API `/v1` (OpenAPI docs at `/v1/docs`), provider callbacks, signed file links, `/health`, `/metrics`. |
| Worker | `apps/worker` | Campaign expansion, sending, retries, delivery-report expiry, webhooks, payment reconciliation, invoices, alerts, retention. |
| Core rules | `packages/core` | Phone numbers and networks, SMS segments (GSM-7/UCS-2), money in micro-units, pricing tiers, ledger entries. |
| Services | `packages/services` | All business logic, shared by web, API and worker. |
| Providers | `packages/providers` | Adapters: SMS (mock, Africa's Talking), payments (mock, AzamPay), email, storage, fiscal receipts (mock). |
| Database | `packages/db` | Prisma schema and migrations. |
| Queue | `packages/queue` | BullMQ queues. |

Money is stored as integers in micro-units (1 TZS = 1,000,000 micros), and every movement goes through a double-entry ledger. TZS and USD wallets are separate and are never mixed. A send places a hold for the previewed cost, and each message is captured or released when its delivery report arrives (refund policy D3). This is why the cost preview always equals the final debit.

## Run it locally

You need Node 22+, pnpm 10 and Docker (for PostgreSQL and Redis).

```bash
cp .env.example .env
docker compose up -d postgres redis
pnpm install
pnpm db:migrate && pnpm db:seed
pnpm dev:api & pnpm dev:worker & pnpm dev:web
```

Open http://localhost:3000. The API is at http://localhost:4000, with docs at http://localhost:4000/v1/docs.

The whole stack in Docker (web, api, worker, Caddy, backups) runs with `docker compose up -d --build`. The `migrate` service applies migrations and seeds on start.

### Demo logins (change before production)

`pnpm db:seed` creates these outside production. The seed prints them at the end.

| Who | Login | Password |
|---|---|---|
| Super admin | admin@photoasms.local | ChangeMe2027 (sets up 2FA at first login) |
| Support staff | support@photoasms.local | ChangeMe2027 (2FA at first login) |
| Finance staff | finance@photoasms.local | ChangeMe2027 (2FA at first login) |
| TZS customer owner (Duka la Demo) | +255754000123 | Demo1234 |
| TZS customer agent | +255754000124 | Demo1234 |
| USD customer owner (Demo Safaris Ltd) | +255754000223 | Demo1234 |
| USD customer agent | +255754000224 | Demo1234 |

Each demo customer has contacts in a group and one completed campaign with delivery reports. In development the sign-up and login one-time codes are shown on screen, because no real SMS is sent.

### Mock behaviour (for testing)

- **SMS** (last 4 digits of the number): 9999 is rejected at submission (refunded), 9998 hits a temporary error and is retried, 9997 never gets a delivery report (it expires after 72 hours), 0000 fails at the handset (not refunded under D3), 0001 fails on the route (refunded). Every other number is delivered.
- **Mobile money** (last 4 digits of the payer number): 1111 declines, 2222 never calls back (reconciliation flags it), 3333 succeeds with a duplicate callback (credited once), 4444 succeeds with a late callback. Every other number succeeds after about 2 seconds.

## Tests

```bash
pnpm test            # unit + integration (needs PostgreSQL; uses the photoasms_test database)
pnpm e2e             # Playwright browser tests (web, api and worker running)
pnpm smoke           # sign-up → top-up → send → DLR → report, plus live API/worker checks
pnpm load            # 100,000-recipient campaign on mocks; appends to docs/LOAD_TEST_RESULTS.md
pnpm lint && pnpm typecheck
pnpm licenses        # licence check, writes LICENSES.md
pnpm contrast        # brand colour contrast check (WCAG AA)
```

The 19 acceptance tests from the build brief are mapped to test files in [docs/REQUIREMENTS_TRACE.md](docs/REQUIREMENTS_TRACE.md).

## Add an SMS provider

1. Create `packages/providers/src/sms/<name>.ts` with a class that implements `SmsProvider` from `packages/providers/src/types.ts`:
   - `send(batch)` returns one result per message: accepted with the provider's message ID, or refused with `temporary` (retry or not) and `providerError` (decides the refund under D3).
   - `getStatus(id)` returns a status, or `null` if the provider only reports by callback.
   - `parseDeliveryReport(raw)` and `parseInbound(raw)` turn the provider's callback body into status updates and inbound messages.
   - `getBalance()` returns your upstream balance, or `null`.
2. Export it from `packages/providers/src/index.ts`.
3. Add its env variables to `packages/config/src/env.ts` and `.env.example`, and a branch in `providersFromEnv` in `packages/services/src/factory.ts`.
4. Add offline tests with a fake `fetch`, like `packages/providers/test/africastalking.test.ts`.
5. In Admin → Pricing & routes, add the provider's cost per network.

Callbacks arrive at `/callbacks/sms/<code>/dlr` and `/callbacks/sms/<code>/inbound` with no new routes needed. Nothing in the core sending logic changes.

## Add a payment provider

Implement `PaymentProvider` (`initiatePush`, `handleCallback`, `checkStatus`, optional `refund`) in `packages/providers/src/payments/`. Then export it, add its env variables, and add a branch in `providersFromEnv`. Callbacks arrive at `/callbacks/payments/<code>`. They are stored raw, deduplicated, and checked against the expected amount before any credit.

## Operations

- Health: web `/api/health`, API `/health`, worker `:4100` (Docker health checks use them). The admin console has **System health** with queue depth, failed jobs, provider status and ledger drift.
- Metrics: `GET /metrics` on the API (Prometheus format). In production it needs `Authorization: Bearer <METRICS_TOKEN>`.
- Logs: JSON lines with a request ID (`x-request-id` is returned on every API response). Set `ERROR_TRACKING_DSN` to receive error reports.
- Backups: the `backup` service runs `ops/backup.sh` daily at 02:00 EAT into `./backups`. Restore with `ops/restore.sh`. See [docs/OPERATIONS.md](docs/OPERATIONS.md).
- Configs: `.env.example` (development), `deploy/staging.env.example`, `deploy/production.env.example`. Production refuses to start with default secrets, mock providers, plain http or no `CALLBACK_TOKEN`.

## Documents

[GO_LIVE.md](GO_LIVE.md) · [COMPLIANCE.md](COMPLIANCE.md) · [CHANGELOG.md](CHANGELOG.md) · [LICENSES.md](LICENSES.md) · [User guide](docs/USER_GUIDE.md) · [Admin guide](docs/ADMIN_GUIDE.md) · [Developer guide](docs/DEVELOPER_GUIDE.md) · [Operations](docs/OPERATIONS.md) · [Security review](docs/SECURITY_REVIEW.md) · [Decisions](docs/DECISIONS.md) · [Roadmap](docs/ROADMAP.md) · [Requirements trace](docs/REQUIREMENTS_TRACE.md) · [Load test results](docs/LOAD_TEST_RESULTS.md)

## Originality

This code, its text and its design were written for PHOTOASMS. They are not copied from any other SMS platform. Dependencies are permissively licensed (see LICENSES.md).
