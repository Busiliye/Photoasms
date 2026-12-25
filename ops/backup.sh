#!/bin/sh
# Daily PostgreSQL backup (custom format, compressed) plus the uploaded-files folder.
# Usage: DATABASE_URL=... BACKUP_DIR=/backups [STORAGE_DIR=/app/storage] [BACKUP_KEEP_DAYS=14] ops/backup.sh
# Copy the backup folder off the server (another VPS, S3-compatible storage): a backup on the same disk
# does not survive a lost server. See GO_LIVE.md step (g).
set -eu
: "${DATABASE_URL:?set DATABASE_URL}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP="${BACKUP_KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"
DB_FILE="$BACKUP_DIR/photoasms-db-$STAMP.dump"
pg_dump --format=custom --compress=6 --no-owner --no-privileges --file="$DB_FILE.partial" "$DATABASE_URL"
mv "$DB_FILE.partial" "$DB_FILE"
# Quick integrity check: the archive's table of contents must be readable.
pg_restore --list "$DB_FILE" > /dev/null
if [ -n "${STORAGE_DIR:-}" ] && [ -d "$STORAGE_DIR" ]; then
  tar -czf "$BACKUP_DIR/photoasms-files-$STAMP.tar.gz" -C "$STORAGE_DIR" .
fi
find "$BACKUP_DIR" -name 'photoasms-*' -type f -mtime +"$KEEP" -delete
echo "backup ok: $DB_FILE ($(du -h "$DB_FILE" | cut -f1))"
