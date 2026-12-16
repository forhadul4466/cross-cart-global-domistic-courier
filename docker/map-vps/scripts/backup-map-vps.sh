#!/usr/bin/env bash
# Backup Map VPS persistent data/configuration.
# Includes configs, styles, OSRM graph, MBTiles and a Nominatim/PostgreSQL dump.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKUP_DIR="${MAP_BACKUP_DIR:-${ROOT_DIR}/backups}"
RETENTION_DAYS="${MAP_BACKUP_RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT="${BACKUP_DIR}/map-vps-${STAMP}.tar.gz"

umask 077
mkdir -p "${BACKUP_DIR}" "${ROOT_DIR}/data/backups-tmp"
TMP_DIR="${ROOT_DIR}/data/backups-tmp/${STAMP}"
mkdir -p "${TMP_DIR}"

echo "[backup-map-vps] Backing up configuration and styles..."
tar -C "${ROOT_DIR}" -czf "${TMP_DIR}/config.tar.gz" \
  --exclude='./data' --exclude='./backups' \
  docker-compose.yml .env nginx tileserver scripts 2>/dev/null || \
tar -C "${ROOT_DIR}" -czf "${TMP_DIR}/config.tar.gz" \
  docker-compose.yml nginx tileserver scripts

echo "[backup-map-vps] Dumping Nominatim PostgreSQL database..."
if CID="$(docker compose ps -q nominatim 2>/dev/null)" && [ -n "${CID}" ]; then
  docker compose exec -T nominatim pg_dumpall -U nominatim > "${TMP_DIR}/nominatim.sql" 2>/dev/null || \
    echo "[backup-map-vps] pg_dumpall failed (container may still be importing); skipping SQL dump" >&2
fi

echo "[backup-map-vps] Backing up tiles and OSRM graph (large)..."
tar -C "${ROOT_DIR}" -czf "${TMP_DIR}/map-data.tar.gz" data/tileserver data/osrm 2>/dev/null || true

tar -C "${TMP_DIR}" -czf "${OUT}" .
rm -rf "${TMP_DIR}"
chmod 600 "${OUT}"
ls -lh "${OUT}"

# Retention cleanup
find "${BACKUP_DIR}" -maxdepth 1 -type f -name 'map-vps-*.tar.gz' -mtime "+${RETENTION_DAYS}" -delete
echo "[backup-map-vps] Backup complete. Keep a copy off-server (S3/Backblaze/etc.)."
