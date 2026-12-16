#!/usr/bin/env bash
# Obtain Let's Encrypt certificates for MAP_DOMAIN using the standalone
# HTTP-01 challenge (run before starting Nginx; port 80 must be free and DNS
# for the domain must point to this Map VPS). Renew via cron/systemd timer.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

if [ ! -f .env ]; then
  echo "[init-ssl] Missing .env. Copy .env.example to .env and edit MAP_DOMAIN / MAP_EMAIL." >&2
  exit 1
fi
set -a
# shellcheck disable=SC1091
source .env
set +a

: "${MAP_DOMAIN:=maps.crosscart.com.bd}"
: "${MAP_EMAIL:=ops@crosscart.com.bd}"

mkdir -p "data/certbot/conf" "data/certbot/www"
# Keep Nginx server_name / certificate path aligned with MAP_DOMAIN.
if [ "${MAP_DOMAIN}" != "maps.crosscart.com.bd" ]; then
  sed -i.bak "s/maps\\.crosscart\\.com\\.bd/${MAP_DOMAIN}/g" nginx/conf.d/map.conf
fi

if [ -d "data/certbot/conf/live/${MAP_DOMAIN}" ]; then
  echo "[init-ssl] Existing certificate found for ${MAP_DOMAIN}"
else
  echo "[init-ssl] Requesting certificate for ${MAP_DOMAIN} (email: ${MAP_EMAIL})"
  docker run --rm -p 80:80 \
    -v "${ROOT_DIR}/data/certbot/conf:/etc/letsencrypt" \
    -v "${ROOT_DIR}/data/certbot/www:/var/www/certbot" \
    certbot/certbot certonly --standalone \
      --non-interactive --agree-tos --no-eff-email \
      -d "${MAP_DOMAIN}" --email "${MAP_EMAIL}"
fi

echo "[init-ssl] Auto-renewal command (install in root crontab):"
echo "  0 3 * * * docker run --rm -v ${ROOT_DIR}/data/certbot/conf:/etc/letsencrypt -v ${ROOT_DIR}/data/certbot/www:/var/www/certbot certbot/certbot renew --quiet && docker compose -f ${ROOT_DIR}/docker-compose.yml exec nginx nginx -s reload"
