#!/usr/bin/env bash
# Verify every Map VPS endpoint through the local Nginx reverse proxy.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  source .env
  set +a
fi
DOMAIN="${MAP_DOMAIN:-maps.crosscart.com.bd}"
BASE="https://${DOMAIN}"
CURL=(curl -fsS --max-time 15 --resolve "${DOMAIN}:443:127.0.0.1")

fail=0
check() {
  local name="$1"; shift
  if "$@" >/tmp/map-health.out 2>/dev/null; then
    echo "OK   ${name}"
  else
    echo "FAIL ${name}" >&2
    cat /tmp/map-health.out >&2 || true
    fail=1
  fi
}

check "nginx /healthz" "${CURL[@]}" "${BASE}/healthz"
check "tileserver style light" "${CURL[@]}" "${BASE}/styles/bangladesh/style.json"
check "tileserver style dark" "${CURL[@]}" "${BASE}/styles/bangladesh-dark/style.json"
check "osrm road route" "${CURL[@]}" "${BASE}/osrm/route/v1/driving/90.4125,23.8103;90.4470,23.7808?overview=false&geometries=geojson"
check "nominatim search" "${CURL[@]}" "${BASE}/nominatim/search?q=Dhaka&format=jsonv2&limit=1&countrycodes=bd"
check "nominatim reverse" "${CURL[@]}" "${BASE}/nominatim/reverse?lat=23.8103&lon=90.4125&format=jsonv2"
# Sample vector tile: Dhaka at zoom 10 (x=723, y=408 roughly; server may legitimately 204 beyond data bounds)
check "tileserver vector tile" "${CURL[@]}" -H "Accept: application/x-protobuf" "${BASE}/tiles/10/723/408.pbf"

if [ "${fail}" -ne 0 ]; then
  echo "One or more map services failed healthcheck." >&2
  exit 1
fi
echo "All Map VPS checks passed."
