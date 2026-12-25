#!/bin/sh
# Restores a backup made by ops/backup.sh into the database in TARGET_DATABASE_URL.
# Usage: TARGET_DATABASE_URL=... ops/restore.sh backups/photoasms-db-YYYYMMDDTHHMMSSZ.dump
# The target should be an empty database (create one, restore, check it, then point the apps at it).
# Use --force to restore over a database that already has tables (they are dropped first).
set -eu
FILE="${1:?usage: restore.sh <file.dump> [--force]}"
: "${TARGET_DATABASE_URL:?set TARGET_DATABASE_URL}"
if [ "${2:-}" != "--force" ]; then
  TABLES="$(psql "$TARGET_DATABASE_URL" -tAc "SELECT count(*) FROM pg_tables WHERE schemaname='public'")"
  if [ "$TABLES" != "0" ]; then echo "target has $TABLES tables; use an empty database or pass --force" >&2; exit 1; fi
  pg_restore --no-owner --no-privileges --exit-on-error --dbname="$TARGET_DATABASE_URL" "$FILE"
else
  pg_restore --clean --if-exists --no-owner --no-privileges --exit-on-error --dbname="$TARGET_DATABASE_URL" "$FILE"
fi
# Sanity checks after the restore.
psql "$TARGET_DATABASE_URL" -tAc "SELECT 'migrations=' || count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL"
psql "$TARGET_DATABASE_URL" -tAc "SELECT 'accounts=' || count(*) FROM \"Account\""
psql "$TARGET_DATABASE_URL" -tAc "SELECT 'messages=' || count(*) FROM \"Message\""
psql "$TARGET_DATABASE_URL" -tAc "SELECT 'unbalanced_ledger_transactions=' || count(*) FROM (SELECT 1 FROM \"LedgerEntry\" GROUP BY \"transactionId\", currency HAVING SUM(\"amountMicros\") <> 0) t"
echo "restore ok"
