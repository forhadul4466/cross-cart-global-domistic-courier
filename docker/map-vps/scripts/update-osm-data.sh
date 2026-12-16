#!/usr/bin/env bash
# Periodic Bangladesh OSM data update workflow.
# Usage:
#   scripts/update-osm-data.sh                 # download + rebuild OSRM + MBTiles, restart those services
#   scripts/update-osm-data.sh --reimport-nominatim  # also wipe & re-import Nominatim (hours, extended outage)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"
REIMPORT_NOMINATIM=false
if [ "${1:-}" = "--reimport-nominatim" ]; then
  REIMPORT_NOMINATIM=true
fi

echo "[update-osm] 1/4 Downloading latest Bangladesh PBF..."
"${SCRIPT_DIR}/download-osm.sh"

echo "[update-osm] 2/4 Rebuilding OSRM graph..."
docker compose stop osrm || true
"${SCRIPT_DIR}/prepare-osrm.sh"

echo "[update-osm] 3/4 Rebuilding vector tiles..."
docker compose stop tileserver || true
"${SCRIPT_DIR}/prepare-tiles.sh"

echo "[update-osm] 4/4 Restarting services..."
docker compose up -d osrm tileserver
if [ "${REIMPORT_NOMINATIM}" = "true" ]; then
  echo "[update-osm] Re-importing Nominatim (this will take a long time)..."
  docker compose stop nginx nominatim || true
  # Preserve the flatnode cache only; remove the PostgreSQL data directory.
  docker run --rm -v "${ROOT_DIR}/data/nominatim:/target" alpine:3.20 sh -c 'rm -rf /target/* /target/.[!.]* 2>/dev/null || true'
  "${SCRIPT_DIR}/prepare-nominatim.sh"
  docker compose up -d nginx
else
  echo "[update-osm] Nominatim left running (it updates via REPLICATION_URL when enabled)."
fi

"${SCRIPT_DIR}/healthcheck.sh"
echo "[update-osm] Done."
