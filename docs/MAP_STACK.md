# Self-Hosted OpenStreetMap Stack

Cross Cart Local runs its own OpenStreetMap stack on a **dedicated Map VPS**, separate from the application VPS (Fastify API / MongoDB / Socket.IO). No Google Maps or public OSM tile/routing/geocoding service is used in production.

- **Backend integration:** [`docs/MAPS.md`](./MAPS.md)
- **Rider live tracking:** [`docs/RIDER_TRACKING.md`](./RIDER_TRACKING.md)
- **Map VPS deployment files:** [`docker/map-vps/README.md`](../docker/map-vps/README.md)

## Architecture

```text
 Mobile apps (MapLibre native / Leaflet web fallback)       Admin & ops dashboards
        │  styles + vector tiles (HTTPS)                            │
        ▼                                                           ▼
                         Nginx (TLS, cache, rate limits)  ── https://maps.crosscart.com.bd
                           ├── /styles/, /fonts/, /sprites/, /tiles/  → TileServer GL  (Bangladesh MBTiles)
                           ├── /osrm/                                 → OSRM           (Bangladesh MLD graph)
                           └── /nominatim/                            → Nominatim      (PostgreSQL + PostGIS)

 Application VPS (Fastify API)
   ├── GET  /api/v1/maps/search|geocode|reverse|resolve   → Nominatim proxy (public, rate-limited, Redis-cached)
   ├── POST/GET /api/v1/maps/route, /eta, /optimize       → OSRM proxy (authenticated)
   ├── GET  /api/v1/maps/shipment/:parcelId/route         → road routes for a parcel (parcel read auth)
   └── GET  /api/v1/maps/config                           → public style/tile URL + central tracking policy
```

The backend is the only component that talks to OSRM/Nominatim for routing and geocoding, so upstream URLs and the optional shared service key never reach clients. Clients only receive public style/tile URLs.

## Environment variables

### Application VPS (backend) — see `.env.example`

| Variable | Purpose |
|---|---|
| `MAP_STYLE_URL` | MapLibre style JSON served by TileServer GL (`https://maps.crosscart.com.bd/styles/bangladesh/style.json`) |
| `MAP_STYLE_DARK_URL` | Optional dark style (`.../styles/bangladesh-dark/style.json`); falls back to `MAP_STYLE_URL` |
| `MAP_TILE_URL` | Vector tile template (`https://maps.crosscart.com.bd/tiles/{z}/{x}/{y}.pbf`) |
| `MAP_OSRM_URL` | OSRM base URL (`https://maps.crosscart.com.bd/osrm`); legacy `OSRM_URL` also read |
| `MAP_NOMINATIM_URL` | Nominatim base URL (`https://maps.crosscart.com.bd/nominatim`); legacy `NOMINATIM_URL` also read |
| `MAP_TILE_ATTRIBUTION` | Attribution text returned by `/maps/config` |
| `MAP_REQUEST_TIMEOUT` | Hard timeout per map-service request (ms, default `8000`) |
| `MAP_COUNTRY_CODE` | Nominatim `countrycodes` filter (default `bd`) |
| `MAP_SERVICE_KEY` | Optional shared secret sent as `X-Map-Service-Key`; validated by Nginx if enabled |
| `NOMINATIM_EMAIL` | Optional contact email for Nominatim policy |
| `GEOCODE_CACHE_TTL` | Redis cache TTL for geocoding results (seconds, default `86400`) |
| `RIDER_LOCATION_*` | Central tracking policy served by `/maps/config` (see `docs/RIDER_TRACKING.md`) |

Without env values the code keeps legacy public defaults for backwards compatibility of old deployments; **production must set the self-hosted values above**. `/maps/config` reports `styleUrl: null` when `MAP_STYLE_URL` is empty so mobile builds without `EXPO_PUBLIC_MAP_STYLE_URL` surface a clear "map not configured" state instead of silently falling back.

### Mobile apps (`EXPO_PUBLIC_*`, public values only)

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_MAP_STYLE_URL` | Light MapLibre style URL (TileServer GL) |
| `EXPO_PUBLIC_MAP_STYLE_DARK_URL` | Dark MapLibre style URL |
| `EXPO_PUBLIC_MAP_TILE_URL` | Tile template used by the web fallback map |
| `EXPO_PUBLIC_MAP_API_URL` | Optional dedicated map API base (normally the main API base + `/maps`; empty = derive from main API) |
| `EXPO_PUBLIC_MAP_ATTRIBUTION` | Attribution shown on maps |
| `EXPO_PUBLIC_RIDER_LOCATION_INTERVAL` | Desired GPS sampling interval in ms (default `15000`) |
| `EXPO_PUBLIC_RIDER_LOCATION_DISTANCE` | Minimum movement before sending a sample (metres, default `10`) |
| `EXPO_PUBLIC_LOCATION_STALE_SECONDS` | Age after which a marker is shown as stale (default `120`) |
| `EXPO_PUBLIC_LOCATION_MAX_ACCURACY` | Drop samples worse than this accuracy (metres, default `150`) |

Never place secrets (database passwords, `MAP_SERVICE_KEY`, API keys) in `EXPO_PUBLIC_*` variables or frontend bundles.

## Backend API summary

Full request/response details are in `docs/MAPS.md`.

| Method & path | Auth | Upstream |
|---|---|---|
| `GET /api/v1/maps/search?q=&limit=&lat=&lng=&viewbox=&bounded=` | Public (120/min/IP) | Nominatim `/search` |
| `GET /api/v1/maps/geocode?q=` (also accepts `query=`) | Public | Nominatim `/search` |
| `GET /api/v1/maps/reverse?lat=&lng=` | Public | Nominatim `/reverse` |
| `GET /api/v1/maps/resolve?lat=&lng=` | Public | Nominatim `/reverse` + local division/zone lookup |
| `GET /api/v1/maps/config` | Public | Local config (no secrets) |
| `GET /api/v1/maps/service-points/nearby?lat=&lng=&radiusKm=` | Public | Local DB |
| `GET /api/v1/maps/route?origin=lat,lng&destination=lat,lng` (or `waypoints=lat,lng;...`) | JWT | OSRM `/route` |
| `POST /api/v1/maps/route` `{ waypoints, overview, alternatives, steps, annotations }` | JWT | OSRM `/route` |
| `POST /api/v1/maps/eta` `{ origin, destination }` | JWT | OSRM `/route` |
| `POST /api/v1/maps/optimize` `{ riderLatitude, riderLongitude, stops }` | JWT | OSRM `/table` + `/route` |
| `GET /api/v1/maps/shipment/:parcelId/route` | JWT + parcel read access | OSRM `/route` (pickup→delivery, rider→pickup, rider→delivery) |
| `POST /api/v1/maps/rider/:riderId/location` | — | **410 Gone** (retired legacy endpoint) |

Key behaviours:

- **No straight-line delivery distance.** Routing always calls OSRM. If OSRM has no route the API returns `422 ROUTE_NOT_FOUND`; if OSRM errors/times out the API returns `502 MAP_UPSTREAM_ERROR` / `504 MAP_TIMEOUT` / `503 MAP_SERVICE_UNAVAILABLE`. Haversine is only used for the nearby service-point radius filter.
- **Road routes include alternatives, geometry and step-by-step directions** mapped from OSRM `legs[].steps[].maneuver`.
- **Redis caching** (when Redis is ready) for forward/reverse geocoding; cache failures are non-fatal.
- **Address cache:** successful searches/reverse lookups upsert into the `address_locations` MongoDB collection with a 2dsphere index.
- **Input validation** uses Zod schemas (`src/modules/maps/validators/maps.validator.ts`) and returns `422 VALIDATION_ERROR` with field errors.

## Map VPS deployment

See [`docker/map-vps/README.md`](../docker/map-vps/README.md) for the complete runbook:

1. Provision the Map VPS (Ubuntu + Docker Compose, DNS `maps.crosscart.com.bd`, ports 80/443, restrict `/osrm/` and `/nominatim/` to the Application VPS egress IP).
2. `./scripts/download-osm.sh` — verified Bangladesh PBF download.
3. `./scripts/prepare-osrm.sh` — OSRM MLD graph.
4. `./scripts/init-ssl.sh` — Let's Encrypt certificate.
5. `./scripts/prepare-nominatim.sh` — Nominatim import (PostgreSQL/PostGIS).
6. `./scripts/prepare-tiles.sh` — Planetiler OpenMapTiles-compatible MBTiles (or supply prebuilt Bangladesh MBTiles).
7. `./scripts/start-map-vps.sh` then `./scripts/healthcheck.sh`.
8. `./scripts/update-osm-data.sh` on a schedule (quarterly/monthly cron; optional `--reimport-nominatim`).
9. `./scripts/backup-map-vps.sh` + off-server copy.

Containers: `nginx`, `tileserver` (TileServer GL, styles `bangladesh` / `bangladesh-dark`, data `bangladesh`), `osrm`, `nominatim`, optional `postgres-nominatim` profile. All data lives under persistent `data/` mounts; Nginx caches tiles/styles on disk. Health checks are defined per service, plus `/healthz` and the `healthcheck.sh` probe script.

## Verification status

- Backend integration tests mock Nominatim/OSRM HTTP responses and verify request shape, parsing, error mapping, parcel authorization and "no straight-line fallback": `tests/unit/maps/routing.service.test.ts`, `tests/integration/maps-api.test.ts`.
- Web fallback map (`LiveMap.web.tsx`, Leaflet iframe) uses the configured self-hosted tile URL and backend route geometry; native MapLibre map (`LiveMap.native.tsx`) uses the configured style URL + backend route geometry.
- **Not verified in this workspace:** the live Map VPS deployment (no host, DNS, TLS or OSM/PBF data available here). The Docker files/scripts are delivered but endpoints `https://maps.crosscart.com.bd/...` must be provisioned and verified with `healthcheck.sh` after deployment.
