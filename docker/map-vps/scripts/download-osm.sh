#!/usr/bin/env bash
# Download the latest Bangladesh OpenStreetMap extract (Geofabrik) into the
# persistent sources directory. Safe to re-run for periodic data updates.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
SOURCES_DIR="${ROOT_DIR}/data/sources"
PBF_URL="${MAP_PBF_URL:-https://download.geofabrik.de/asia/bangladesh-latest.osm.pbf}"
OUTPUT="${SOURCES_DIR}/bangladesh-latest.osm.pbf"

mkdir -p "${SOURCES_DIR}"
TMP_OUTPUT="${OUTPUT}.download"
rm -f "${TMP_OUTPUT}"

echo "[download-osm] Fetching ${PBF_URL}"
if command -v curl >/dev/null 2>&1; then
  curl -fL --retry 3 --retry-delay 5 --connect-timeout 30 -o "${TMP_OUTPUT}" "${PBF_URL}"
else
  wget -O "${TMP_OUTPUT}" "${PBF_URL}"
fi

# Geofabrik publishes a matching .md5 next to each PBF.
if command -v curl >/dev/null 2>&1 && command -v md5sum >/dev/null 2>&1; then
  if curl -fsSL --connect-timeout 15 -o "${TMP_OUTPUT}.md5" "${PBF_URL}.md5"; then
    EXPECTED="$(awk '{print $1}' "${TMP_OUTPUT}.md5" | tr -d '\r')"
    ACTUAL="$(md5sum "${TMP_OUTPUT}" | awk '{print $1}')"
    if [ -n "${EXPECTED}" ] && [ "${EXPECTED}" != "${ACTUAL}" ]; then
      echo "[download-osm] MD5 mismatch (expected ${EXPECTED}, got ${ACTUAL})" >&2
      rm -f "${TMP_OUTPUT}" "${TMP_OUTPUT}.md5"
      exit 1
    fi
    echo "[download-osm] MD5 verified (${ACTUAL})"
  else
    echo "[download-osm] Checksum file unavailable; skipping verification" >&2
  fi
fi

mv -f "${TMP_OUTPUT}" "${OUTPUT}"
ls -lh "${OUTPUT}"
echo "[download-osm] Done. Next: scripts/prepare-osrm.sh, scripts/prepare-nominatim.sh and scripts/prepare-tiles.sh"
