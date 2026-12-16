#!/usr/bin/env bash
# Build the OSRM MLD road routing graph from the Bangladesh PBF extract.
# Output files live in data/osrm/bangladesh-latest.osrm* and are mounted
# read-only into the osrm service.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
PBF="${ROOT_DIR}/data/sources/bangladesh-latest.osm.pbf"
OSRM_DIR="${ROOT_DIR}/data/osrm"
OSRM_IMAGE="${OSRM_IMAGE:-ghcr.io/project-osrm/osrm-backend:v6.0.0}"

if [ ! -f "${PBF}" ]; then
  echo "[prepare-osrm] Missing ${PBF}. Run scripts/download-osm.sh first." >&2
  exit 1
fi
if ! command -v docker >/dev/null 2>&1; then
  echo "[prepare-osrm] docker is required" >&2
  exit 1
fi

mkdir -p "${OSRM_DIR}"
echo "[prepare-osrm] Copying PBF into OSRM data directory"
cp -f "${PBF}" "${OSRM_DIR}/bangladesh-latest.osm.pbf"

echo "[prepare-osrm] Extracting road network..."
docker run --rm -v "${OSRM_DIR}:/data" "${OSRM_IMAGE}" \
  osrm-extract -p /opt/car.lua /data/bangladesh-latest.osm.pbf

echo "[prepare-osrm] Partitioning graph (MLD)..."
docker run --rm -v "${OSRM_DIR}:/data" "${OSRM_IMAGE}" \
  osrm-partition /data/bangladesh-latest.osrm

echo "[prepare-osrm] Customizing graph..."
docker run --rm -v "${OSRM_DIR}:/data" "${OSRM_IMAGE}" \
  osrm-customize /data/bangladesh-latest.osrm

# The raw PBF is not needed by osrm-routed; keep the sources copy only.
rm -f "${OSRM_DIR}/bangladesh-latest.osm.pbf"

echo "[prepare-osrm] OSRM MLD graph is ready:"
ls -lh "${OSRM_DIR}"
