#!/bin/sh
# Daily MongoDB backup loop for the Cross Cart Compose stack.
# Mounted at /usr/local/bin/backup-loop.sh by the `backup` service.
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
INTERVAL_SECONDS="${BACKUP_INTERVAL_SECONDS:-86400}"
MONGO_URI="${MONGO_URI:?MONGO_URI is required}"

mkdir -p "$BACKUP_DIR"

echo "[backup] starting loop: dir=$BACKUP_DIR retention=${RETENTION_DAYS}d interval=${INTERVAL_SECONDS}s"

while true; do
  stamp="$(date -u +%Y%m%dT%H%M%SZ)"
  target="$BACKUP_DIR/crosscart-$stamp.gz"
  tmp="$target.partial"

  echo "[backup] $(date -u +%FT%TZ) dumping to $target"
  if mongodump --uri="$MONGO_URI" --archive="$tmp" --gzip; then
    mv "$tmp" "$target"
    echo "[backup] completed $target ($(du -h "$target" | cut -f1))"
  else
    rm -f "$tmp"
    echo "[backup] FAILED; will retry at the next interval" >&2
  fi

  # Retain only the newest N days of successful archives.
  find "$BACKUP_DIR" -type f -name 'crosscart-*.gz' -mtime "+$RETENTION_DAYS" -print -delete || true

  sleep "$INTERVAL_SECONDS"
done
