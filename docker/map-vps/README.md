# Cross Cart Local — Dedicated OpenStreetMap Map VPS

This folder contains a complete, self-hosted OpenStreetMap stack for Cross Cart Local that runs on a **separate Map VPS** from the existing Fastify API / MongoDB / Socket.IO application server.

```text
                HTTPS (443)
Mobile / Ops  ──────────────►  Nginx  ──/styles/, /fonts/, /tiles/──►  TileServer GL  ──►  Bangladesh MBTiles
Backend API   ──────────────►   │      ──/osrm/─────────────────────►  OSRM MLD graph
(LB / VPS)                         └────/nominatim/─────────────────►  Nominatim (PostgreSQL + PostGIS)
```

No public OSM tile server is used in production.

## 1. What runs where

| Service | Image | Purpose | Persistent path |
|---|---|---|---|
| `nginx` | `nginx:1.27-alpine` | HTTPS reverse proxy, tile cache, rate limiting | `data/certbot`, `data/nginx-cache` |
| `tileserver` | `maptiler/tileserver-gl` | Serves OpenMapTiles vector tiles and MapLibre styles from Bangladesh MBTiles | `data/tileserver/bangladesh.mbtiles` |
| `osrm` | `ghcr.io/project-osrm/osrm-backend` | Road routing (`/route/v1/driving`, `/table`) | `data/osrm/bangladesh-latest.osrm*` |
| `nominatim` | `mediagis/nominatim:4.4` | Geocoding / reverse geocoding (runs its own PostgreSQL + PostGIS database) | `data/nominatim`, `data/nominatim-flatnode` |
| `postgres-nominatim` | `postgis/postgis:16-3.4` | Optional external PostgreSQL/PostGIS for custom Nominatim deployments (`--profile external-db`) | `data/nominatim-pg` |

The Application VPS **must** be configured with these values (never commit real secrets):

```env
MAP_STYLE_URL=https://maps.crosscart.com.bd/styles/bangladesh/style.json
MAP_STYLE_DARK_URL=https://maps.crosscart.com.bd/styles/bangladesh-dark/style.json
MAP_TILE_URL=https://maps.crosscart.com.bd/tiles/{z}/{x}/{y}.pbf
MAP_OSRM_URL=https://maps.crosscart.com.bd/osrm
MAP_NOMINATIM_URL=https://maps.crosscart.com.bd/nominatim
MAP_REQUEST_TIMEOUT=8000
MAP_SERVICE_KEY=
```

Mobile apps use `EXPO_PUBLIC_MAP_STYLE_URL` / `EXPO_PUBLIC_MAP_TILE_URL` / `EXPO_PUBLIC_MAP_API_URL` (see `docs/MAP_STACK.md` in the main repo). They only receive the public style/tile URLs, never database credentials or backend secrets.

## 2. Map VPS prerequisites

- Ubuntu 22.04/24.04 (or similar) with Docker Engine + Compose plugin
- Minimum recommended: **4 vCPU, 8 GB RAM, 80 GB SSD** (16 GB RAM is better for Planetiler + Nominatim running together)
- DNS `A` record for `maps.crosscart.com.bd` pointing to the Map VPS public IP
- Ports **80** and **443** open in the firewall; do **not** expose OSRM/Nominatim/TileServer ports directly
- Allow only the Application VPS egress IP to `/osrm/` and `/nominatim/` (cloud firewall / Nginx allow/deny)
- Swap (4 GB) recommended on smaller instances during Nominatim import

## 3. First-time deployment

```bash
cd docker/map-vps
cp .env.example .env
# edit .env: NOMINATIM_PASSWORD, MAP_DOMAIN, etc.
chmod +x scripts/*.sh

# 1) Download Bangladesh OSM PBF (verified MD5)
./scripts/download-osm.sh

# 2) Build OSRM MLD graph (fast, a few minutes)
./scripts/prepare-osrm.sh

# 3) Obtain TLS certificate (DNS must already point to this VPS; port 80 free)
./scripts/init-ssl.sh

# 4) Import Nominatim (long-running; keep terminal/logs available)
./scripts/prepare-nominatim.sh

# 5) Generate OpenMapTiles-compatible MBTiles with Planetiler
#    (alternative: copy a prebuilt OpenMapTiles Bangladesh MBTiles to data/tileserver/bangladesh.mbtiles)
./scripts/prepare-tiles.sh

# 6) Start the stack and verify every endpoint
./scripts/start-map-vps.sh
./scripts/healthcheck.sh
```

> **Important:** downloading a PBF does not create tiles, routing data or a geocoding database. Steps 2, 4 and 5 above are mandatory preparation stages.

### TileServer GL notes

- `tileserver/config.json` defines two styles (`bangladesh`, `bangladesh-dark`) and one data source (`bangladesh` → `data/tileserver/bangladesh.mbtiles`).
- The style files expect the **OpenMapTiles vector schema** (`water`, `transportation`, `building`, `boundary`, `place`, `poi`, `landcover`, etc.). Planetiler generates this schema by default.
- If place/road labels are missing, mount or copy a Noto Sans font PBF directory into `/data/fonts` and set `options.paths.fonts` in `tileserver/config.json` (or adjust `glyphs` in the style JSON).
- Vector tiles are cached at Nginx (`/var/cache/nginx/tiles`, persisted in `data/nginx-cache`).

## 4. HTTPS and renewal

`scripts/init-ssl.sh` uses Certbot standalone to obtain `data/certbot/conf/live/<domain>/fullchain.pem`. Renew with cron/systemd:

```cron
0 3 * * * docker run --rm -v /opt/crosscart-map/data/certbot/conf:/etc/letsencrypt -v /opt/crosscart-map/data/certbot/www:/var/www/certbot certbot/certbot renew --quiet && cd /opt/crosscart-map && docker compose exec nginx nginx -s reload
```

After the first certificate, Nginx reloads automatically on renewal. Replace `/opt/crosscart-map` with the actual checkout path.

## 5. Periodic OSM updates

Run quarterly (or monthly) during a maintenance window:

```bash
./scripts/update-osm-data.sh                      # PBF + OSRM + MBTiles; Nominatim stays up (replication runs via REPLICATION_URL)
./scripts/update-osm-data.sh --reimport-nominatim # full Nominatim re-import (hours, extended outage)
```

Schedule with cron:

```cron
0 2 1 */3 * /opt/crosscart-map/scripts/update-osm-data.sh >> /var/log/crosscart-osm-update.log 2>&1
```

Always run `./scripts/healthcheck.sh` after an update.

## 6. Monitoring

- Container health: `docker compose ps`
- Nginx JSON access logs: `docker compose logs -f nginx`
- Full endpoint probe: `./scripts/healthcheck.sh`
- Host monitoring: alert on `/healthz` failures, container restarts, disk > 80%, and Nominatim/OSRM p95 latency.
- `GET https://maps.crosscart.com.bd/healthz` → `ok` (Nginx liveness); service-level probes are performed by `healthcheck.sh` or an external uptime monitor.

## 7. Backups

```bash
./scripts/backup-map-vps.sh
```

Creates a timestamped compressed archive in `backups/` with configs/styles, a Nominatim PostgreSQL dump and the prebuilt tiles/OSRM graph. Retention defaults to 14 days (`MAP_BACKUP_RETENTION_DAYS`). Copy backups off-server (S3 / Backblaze B2 / another region) on a schedule.

## 8. Service-to-service security

- All backend-to-Map-VPS calls use HTTPS through Nginx.
- Nginx only exposes port 80/443; OSRM/Nominatim/TileServer are on the private Compose network.
- Restrict `/osrm/` and `/nominatim/` to the Application VPS egress IP at the cloud firewall and/or Nginx.
- Optional shared key: set `MAP_SERVICE_KEY` on the backend (sent as `X-Map-Service-Key`) and uncomment the Nginx key check snippet at the bottom of `nginx/conf.d/map.conf` with the same value.
- Never put `NOMINATIM_PASSWORD`, `MAP_SERVICE_KEY`, database credentials or admin tokens in `EXPO_PUBLIC_*` or frontend bundles.
- Run `docker compose pull` on a schedule and pin image tags in `.env` after validating upgrades.
