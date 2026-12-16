#!/usr/bin/env bash
# Build compatible OpenMapTiles-schema MBTiles for TileServer GL from the
# Bangladesh PBF using Planetiler (Docker). You may alternatively place a
# compatible prebuilt vector MBTiles file at data/tileserver/bangladesh.mbtiles.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
PBF="${ROOT_DIR}/data/sources/bangladesh-latest.osm.pbf"
TILES_DIR="${ROOT_DIR}/data/tileserver"
OUTPUT="${TILES_DIR}/bangladesh.mbtiles"
PLANETILER_IMAGE="${PLANETILER_IMAGE:-ghcr.io/onthegomap/planetiler:latest}"
PLANETILER_MEMORY="${PLANETILER_MEMORY:-4g}"

if [ ! -f "${PBF}" ]; then
  echo "[prepare-tiles] Missing ${PBF}. Run scripts/download-osm.sh first." >&2
  exit 1
fi
if ! command -v docker >/dev/null 2>&1; then
  echo "[prepare-tiles] docker is required" >&2
  exit 1
fi

mkdir -p "${TILES_DIR}"
echo "[prepare-tiles] Building OpenMapTiles MBTiles with Planetiler (${PLANETILER_IMAGE})..."
echo "[prepare-tiles] This is CPU/RAM intensive (recommended >= 4 GB RAM, 4+ vCPU, ~5 GB free disk)."

docker run --rm \
  -e JAVA_TOOL_OPTIONS="-Xmx${PLANETILER_MEMORY}" \
  -v "${ROOT_DIR}/data:/data" \
  "${PLANETILER_IMAGE}" \
  --osm-path=/data/sources/bangladesh-latest.osm.pbf \
  --output=/data/tileserver/bangladesh.mbtiles \
  --force

if [ ! -s "${OUTPUT}" ]; then
  echo "[prepare-tiles] Planetiler did not produce ${OUTPUT}" >&2
  exit 1
fi

ls -lh "${OUTPUT}"
echo "[prepare-tiles] MBTiles ready. The style files in tileserver/styles expect the 'openmaptiles' schema."
echo "[prepare-tiles] If Planetiler cannot be used, copy a compatible OpenMapTiles Bangladesh MBTiles to ${OUTPUT}."
