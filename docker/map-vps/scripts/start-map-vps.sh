#!/usr/bin/env bash
# Start the dedicated Map VPS stack after data preparation and TLS setup.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

if [ ! -f .env ]; then
  echo "[start-map-vps] Missing .env. Copy .env.example to .env and set NOMINATIM_PASSWORD." >&2
  exit 1
fi
set -a
# shellcheck disable=SC1091
source .env
set +a
: "${MAP_DOMAIN:=maps.crosscart.com.bd}"

mkdir -p data/sources data/osrm data/nominatim data/tileserver data/certbot/conf data/certbot/www data/nginx-cache

if [ ! -f data/tileserver/bangladesh.mbtiles ]; then
  echo "[start-map-vps] Warning: data/tileserver/bangladesh.mbtiles not found. Run scripts/prepare-tiles.sh first." >&2
fi
if [ ! -f data/osrm/bangladesh-latest.osrm.mldgr ]; then
  echo "[start-map-vps] Warning: OSRM MLD graph not found. Run scripts/prepare-osrm.sh first." >&2
fi
if [ ! -d "data/certbot/conf/live/${MAP_DOMAIN}" ]; then
  echo "[start-map-vps] TLS certificate missing for ${MAP_DOMAIN}. Run scripts/init-ssl.sh first (Docker will fail to start Nginx without it)." >&2
  exit 1
fi

docker compose pull
docker compose up -d --remove-orphans
docker compose ps
echo "[start-map-vps] Stack started. Run scripts/healthcheck.sh to verify all services."
