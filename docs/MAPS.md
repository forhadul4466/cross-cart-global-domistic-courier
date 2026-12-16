# Maps & GPS Integration

Cross Cart Local uses a **self-hosted OpenStreetMap stack** on a dedicated Map VPS (TileServer GL + OSRM + Nominatim behind Nginx/TLS). No Google Maps and no public OSM tile/router/geocoder dependency in production.

- Stack, Map VPS deployment and environment variables: [`docs/MAP_STACK.md`](./MAP_STACK.md)
- Live rider tracking (sessions, history, sockets, retention): [`docs/RIDER_TRACKING.md`](./RIDER_TRACKING.md)
- Map VPS Docker runbook: [`docker/map-vps/README.md`](../docker/map-vps/README.md)

## Components

### 1. Map rendering

- **Native mobile apps:** `@maplibre/maplibre-react-native` inside `LiveMap` (`packages/mobile-core/src/components/LiveMap.native.tsx`), style from `EXPO_PUBLIC_MAP_STYLE_URL` / `EXPO_PUBLIC_MAP_STYLE_DARK_URL` (runtime fallback: `GET /api/v1/maps/config`). Markers, user location, road route geometry, tap-to-select, attribution and a clear unavailable state when no style is configured.
- **Web builds:** `LiveMap.web.tsx` renders a self-contained Leaflet iframe using the configured self-hosted tile URL (`EXPO_PUBLIC_MAP_TILE_URL`, fallback `/maps/config`) and backend route geometry. Never embeds public OSM tiles by default.
- **Legacy dashboards:** `GET /api/v1/maps/config` still returns `tileUrl`, `attribution`, `osrmUrl`, `nominatimUrl` for older clients, plus `styleUrl`, `styleDarkUrl`, `endpoints` and `tracking` policy. Secrets are never included.

### 2. Geocoding / Bangladesh address autocomplete (Nominatim proxy)

Self-hosted Nominatim is called only by the backend. Clients call:

```http
GET /api/v1/maps/search?q=Banani%20Dhaka&limit=5
GET /api/v1/maps/geocode?q=Banani%20Dhaka          (legacy, also accepts query=)
GET /api/v1/maps/reverse?lat=23.7935&lng=90.4043
GET /api/v1/maps/resolve?lat=23.7935&lng=90.4043
```

- `search` accepts `q` (or `query`), `limit` (1–20), optional `lat`/`lng` bias, `viewbox`, `bounded`. Upstream requests set `format=jsonv2`, `addressdetails=1`, `countrycodes=<MAP_COUNTRY_CODE>` (default `bd`), `accept-language=en,bn`.
- Search results include flat `lat`/`lng`/`latitude`/`longitude`, `displayName`, `formattedAddress`, `division`, `district`, `upazila`, `postalCode`, `country`, `road`, `addressComponents`, `placeId`, `osmType`, `osmId`.
- `reverse` returns the same hierarchy plus `address`/`formattedAddress`. `resolve` additionally maps division/zone and postal code from local address collections.
- Results are cached in Redis (`GEOCODE_CACHE_TTL`, default 24h) when available; top results are persisted in `address_locations`.
- All responses are rate-limited (120 requests/min/IP) and validated; invalid input returns `422 VALIDATION_ERROR`.
- Errors: upstream HTTP error → `502 MAP_UPSTREAM_ERROR`; timeout (`MAP_REQUEST_TIMEOUT`, default 8000 ms) → `504 MAP_TIMEOUT`; network failure → `503 MAP_SERVICE_UNAVAILABLE`; invalid JSON → `502 MAP_INVALID_RESPONSE`.

### 3. Road routing / ETA / optimization (OSRM proxy)

All route endpoints require a valid JWT (mobile/web users) and call self-hosted OSRM:

```http
POST /api/v1/maps/route
{ "waypoints": [{ "latitude": 23.8103, "longitude": 90.4125 }, { "latitude": 23.7806, "longitude": 90.4074 }],
  "overview": "full", "alternatives": true, "steps": true }

GET /api/v1/maps/route?origin=23.8103,90.4125&destination=23.7806,90.4074&alternatives=true
POST /api/v1/maps/eta { "origin": {...}, "destination": {...} }
POST /api/v1/maps/optimize { "riderLatitude": 23.81, "riderLongitude": 90.41, "stops": [{ "id": "p1", "latitude": ..., "longitude": ... }] }
GET /api/v1/maps/shipment/:parcelId/route
```

Route response (primary route at top level plus `alternatives`):

```json
{
  "code": "Ok",
  "distance": 8400,
  "duration": 960,
  "geometry": { "type": "LineString", "coordinates": [[90.4125, 23.8103], [90.42, 23.82]] },
  "legs": [{ "distance": 8400, "duration": 960, "steps": [{ "instruction": "Turn right onto Mirpur Road", "distance": 300, "duration": 40, "name": "..." }] }],
  "alternatives": [{ "distance": 9100, "duration": 1020, "geometry": { "...": "..." }, "legs": [] }]
}
```

- **No straight-line fallback:** if OSRM returns no route the API fails with `422 ROUTE_NOT_FOUND`; upstream errors map to `502`/`503`/`504`. Haversine is only used for the nearby service-point radius filter.
- `overview` is `full` | `simplified` | `false`; geometry is always GeoJSON (`geometries=geojson`).
- `/eta` returns road `distance`, `duration`, `distanceText`, `durationText`, `arrivalTime`.
- `/optimize` uses the OSRM `/table` distance matrix (nearest-neighbour ordering from the rider) then fetches the road route for the optimized order. Response: `{ waypoints, route, stopOrder, totalDistance, totalDuration }`.
- `/shipment/:parcelId/route` uses the existing parcel read policy (customer owns parcel, assigned rider, owning merchant, authorized staff). It returns `{ parcelId, trackingNumber, status, pickup, dropoff, rider, riderLocationUpdatedAt, route, primaryRoute, riderToPickup, riderToDelivery, routingProvider: "OSRM", attribution }`. Pickup/delivery/ rider legs are `null` when the corresponding coordinates are unavailable; failures for rider legs are tolerated so the main route still returns.
- `POST /api/v1/maps/rider/:riderId/location` is **retired** and returns `410 ENDPOINT_RETIRED`; use the rider tracking endpoints or socket events.

### 4. Service points on map

```http
GET /api/v1/maps/service-points/nearby?lat=23.8103&lng=90.4125&radiusKm=10
```

Returns active `ServicePoint` rows sorted by straight-line distance with `distanceKm` for display only.

### 5. Live GPS tracking

Riders publish GPS through `/api/v1/rider/tracking/*` or Socket.IO (`rider:tracking:*`); customers receive room-scoped `shipment:rider:location` events; admins/ops use `/api/v1/admin/tracking/active-riders` and socket tracking rooms. See [`docs/RIDER_TRACKING.md`](./RIDER_TRACKING.md) for lifecycle, authorization matrix, socket events, offline buffering/idempotency, retention/archive and stale detection.

## Zone-based coverage

Bangladesh pricing zones are determined from the local address hierarchy (postal code → district → division, default Nationwide). This is unchanged by the map stack; rates live in pricing configuration, not in this document.

## Configuration

See `docs/MAP_STACK.md` and `.env.example` for all `MAP_*`, `RIDER_LOCATION_*` and `SOCKET_REDIS_ADAPTER` variables. Mobile apps read `EXPO_PUBLIC_MAP_STYLE_URL`, `EXPO_PUBLIC_MAP_STYLE_DARK_URL`, `EXPO_PUBLIC_MAP_TILE_URL`, `EXPO_PUBLIC_MAP_API_URL`, `EXPO_PUBLIC_MAP_ATTRIBUTION`, `EXPO_PUBLIC_RIDER_LOCATION_INTERVAL`, `EXPO_PUBLIC_RIDER_LOCATION_DISTANCE`, `EXPO_PUBLIC_LOCATION_STALE_SECONDS`, `EXPO_PUBLIC_LOCATION_MAX_ACCURACY`.

## Testing & current verification status

- Automated tests mock Nominatim/OSRM fetch responses: `tests/unit/maps/routing.service.test.ts`, `tests/integration/maps-api.test.ts`, `tests/unit/tracking/tracking-access.test.ts`, `tests/integration/rider-tracking.test.ts`, `tests/integration/socket-tracking.test.ts`.
- The live Map VPS (`https://maps.crosscart.com.bd`) is not provisioned from this workspace; deploy `docker/map-vps/` first and run `./scripts/healthcheck.sh` before switching mobile production env values.
