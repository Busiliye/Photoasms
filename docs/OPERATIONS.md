# Operations guide

Day-to-day running of a PHOTOASMS server. For the first deployment, follow [GO_LIVE.md](../GO_LIVE.md).

## Environments

| Environment | Config file | Providers | Notes |
|---|---|---|---|
| Development | `.env.example` → `.env` | Mocks | Demo data seeded. One-time codes shown on screen. `/metrics` open. |
| Staging | `deploy/staging.env.example` | Africa's Talking **sandbox**, AzamPay **sandbox** | Own database, Redis and domain. `APP_ENV=staging`. Debug logs. |
| Production | `deploy/production.env.example` | Live keys | Refuses to start with default secrets, mocks, `http://` or no `CALLBACK_TOKEN`. No demo data. |

`APP_ENV` overrides `NODE_ENV` for app behaviour, because `next start` always sets `NODE_ENV=production`.

## Start, stop, update

```bash
cd /opt/photoasms
docker compose up -d --build        # start or update (migrations run automatically in the migrate service)
docker compose ps                   # all services should be "healthy"
docker compose logs -f api worker   # JSON logs
docker compose restart worker       # after changing .env
```

To update:

1. `git pull`
2. Take a backup (see below).
3. `docker compose up -d --build`

Migrations only add things or are backward compatible. Read `CHANGELOG.md` first.

Without Docker, run each app with `pnpm --filter @photoasms/<api|worker|web> start` after `pnpm install`, `pnpm build`, `pnpm db:migrate`. Put a reverse proxy with HTTPS in front.

## Health and monitoring

- **Admin → System health:**
  - database latency
  - queue counts (waiting, delayed, running, failed)
  - the 20 most recent failed jobs
  - provider health and balance
  - messages stuck in the queue for more than 15 minutes
  - wallets whose running balance differs from the ledger (must be 0)
  - payments pending for more than 30 minutes
- Endpoints:
  - `GET /api/health` (web)
  - `GET /health` (API)
  - `http://localhost:4100` (worker, inside the server)
  - `http://localhost:4100/details` (worker queue counts)
- `GET /metrics` on the API (Prometheus text) with `Authorization: Bearer $METRICS_TOKEN`. Useful alerts:
  - `photoasms_ledger_wallets_with_drift > 0` (page someone)
  - `photoasms_messages_stuck_queued > 0` for 15 minutes
  - `photoasms_provider_healthy == 0`
  - `photoasms_queue_jobs{state="failed"}` rising
  - `photoasms_payments_pending_over_30min > 0`
- Errors go to `ERROR_TRACKING_DSN` when set (5xx responses, jobs that failed every retry, unhandled rejections).
- Each API response has `x-request-id`. Search the logs for it: `docker compose logs api | grep <id>`.

## Background jobs (worker)

| Job | When | What |
|---|---|---|
| `campaigns.scheduled` | every 30 s | Starts scheduled campaigns and those waiting for quiet hours to end |
| `campaign.expand` / `message.send` | on demand | Creates messages and sends them, spread to `sendRatePerSecond` |
| `messages.expire` | every 15 min | No delivery report after `dlrExpiryHours` (72) → expired. Re-queues stuck messages |
| `payments.reconcile` | every 5 min | Pending mobile-money payments: checks status, flags timeouts for finance |
| `alerts.check` | every 30 min | Provider balance, emails staff when low |
| `reports.monthlyInvoices` | daily 01:05 EAT (idempotent) | Invoice for the previous month on the 1st |
| `retention.apply` | daily 02:30 EAT | Applies the data-retention setting (below) |

Failed jobs are kept for 7 days and retried 3 times with backoff. Message sends have their own retry count (`sendMaxAttempts`, default 5).

## Backups

The `backup` service runs `ops/backup.sh` every day at 02:00 EAT. It writes:

- `backups/photoasms-db-<time>.dump` (PostgreSQL custom format, compressed, with its table of contents checked)
- `backups/photoasms-files-<time>.tar.gz` (uploaded documents and generated PDFs)

It keeps `BACKUP_KEEP_DAYS` (14) days and logs to `backups/backup.log`.

**Copy the backups off the server every day.** For example `rclone copy backups remote:photoasms-backups`, or `rsync` to another machine. Also keep a copy of `.env` (above all `ENCRYPTION_KEY`) in a password manager. Without it, encrypted fields in a restored database cannot be read.

Manual backup: `docker compose exec backup sh /ops/backup.sh`

### Restore a backup

1. Create an empty database:
   ```bash
   docker compose exec postgres createdb -U photoasms photoasms_restore
   ```
2. Restore into it:
   ```bash
   docker compose run --rm -e TARGET_DATABASE_URL=postgres://photoasms:$POSTGRES_PASSWORD@postgres:5432/photoasms_restore backup sh /ops/restore.sh /backups/photoasms-db-<time>.dump
   ```
   The script prints sanity checks: migrations, accounts, messages and unbalanced ledger transactions (must be 0).
3. To switch to the restored database:
   - Stop `web api worker`.
   - Rename the databases (`ALTER DATABASE photoasms RENAME TO photoasms_old; ALTER DATABASE photoasms_restore RENAME TO photoasms;`).
   - Start the services again.
   - Restore the files with `tar -xzf backups/photoasms-files-<time>.tar.gz -C <storage volume>`.
4. Restoring over a database that has tables needs `--force`, which drops them first.

This was tested on 26 Dec 2026: a backup of the test database was restored into an empty database, the ledger triggers came back, the sanity checks passed, and a restore over a non-empty database was refused without `--force`.

## Data retention and message archiving

**Today:**

- The `dataRetentionDays` setting (Admin → Settings, default 365) is applied every night by `retention.apply`.
- Message bodies older than the setting are replaced with `[expired by retention policy]`. Raw provider callbacks and inbound messages older than that are deleted.
- Message metadata (number, network, status, price) stays for billing, invoices and disputes. Confirm the retention period with your adviser (COMPLIANCE.md item 4).

**Size:** in the load test, 108,000 messages with their events took about 120 MB. At 1 million messages a month, expect roughly 1–1.5 GB a month before retention.

**Archiving plan:** do this when the `Message` table passes about 20 million rows, or queries on Reports slow down.

1. Convert `Message` and `MessageEvent` to **monthly range partitions** on `createdAt`. PostgreSQL native partitioning:
   - Create the partitioned table.
   - Attach existing data month by month.
   - Make the unique keys include `createdAt`.
   - Swap the tables in a maintenance window.

   This is a manual migration because Prisma does not manage partitions. Write it as a raw SQL migration and test it on a restored copy first.
2. A monthly job:
   - creates next month's partition in advance;
   - **detaches** partitions older than `dataRetentionDays` plus the billing period;
   - exports each detached partition with `pg_dump -t` to off-server storage;
   - drops it.

   Detaching and dropping a partition is instant and does not bloat the table.
3. Invoices and ledger entries are **not** archived. They are small, and tax rules may require keeping them for years (ask your accountant: often 5+ years in Tanzania).
4. Reports older than the retention window then come from monthly summary rows (`campaign` totals and invoices), not from raw messages.

## Routine checks

| Every day | Every week | Every month |
|---|---|---|
| System health page: drift = None, no stuck messages | Failed jobs reviewed | Test a restore |
| Provider balance OK | Pending bank transfers approved | `pnpm audit --prod`, update dependencies |
| Backups copied off-server | Review queue and tickets cleared | Rotate `METRICS_TOKEN` if shared; review staff list |
