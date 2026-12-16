#!/usr/bin/env bash
# Start Nominatim (PostgreSQL/PostGIS) for the first import of Bangladesh OSM
# data. The mediagis/nominatim image performs the PBF import automatically on
# first boot when the persistent volume is empty. Subsequent starts are fast.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
PBF="${ROOT_DIR}/data/sources/bangladesh-latest.osm.pbf"

if [ ! -f "${PBF}" ]; then
  echo "[prepare-nominatim] Missing ${PBF}. Run scripts/download-osm.sh first." >&2
  exit 1
fi
if [ ! -f "${ROOT_DIR}/.env" ]; then
  echo "[prepare-nominatim] Missing .env. Copy .env.example to .env and set NOMINATIM_PASSWORD first." >&2
  exit 1
fi

mkdir -p "${ROOT_DIR}/data/nominatim" "${ROOT_DIR}/data/nominatim-flatnode"
cd "${ROOT_DIR}"

echo "[prepare-nominatim] Starting Nominatim (first import can take 30-90+ minutes for Bangladesh)..."
docker compose up -d nominatim

CID="$(docker compose ps -q nominatim)"
if [ -z "${CID}" ]; then
  echo "[prepare-nominatim] Could not find Nominatim container" >&2
  exit 1
fi

echo "[prepare-nominatim] Waiting for healthcheck (Ctrl+C is safe; import continues in background)..."
for i in $(seq 1 180); do
  STATUS="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "${CID}" 2>/dev/null || echo starting)"
  if [ "${STATUS}" = "healthy" ]; then
    echo "[prepare-nominatim] Nominatim is healthy."
    echo "[prepare-nominatim] Verify: curl -s 'http://127.0.0.1:8080/status?format=json' (inside compose network) or through Nginx after TLS setup."
    exit 0
  fi
  if [ "${STATUS}" = "unhealthy" ] || [ "${STATUS}" = "exited" ]; then
    echo "[prepare-nominatim] Container is ${STATUS}. Recent logs:" >&2
    docker compose logs --tail=80 nominatim >&2 || true
    exit 1
  fi
  sleep 10
done

echo "[prepare-nominatim] Still importing after 30 minutes. Check logs: docker compose logs -f nominatim" >&2
exit 0
