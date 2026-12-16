# Rider Live Tracking

Real-time rider GPS tracking built on the existing Fastify / MongoDB / Socket.IO backend and the shared mobile core. Location history, shift lifecycle, offline-buffer idempotency, stale detection and strict role/ownership scoping are all handled by a single tracking module (`src/modules/tracking/`).

## Data model (`src/infrastructure/database/tracking.models.ts`)

| Collection | Purpose | Key indexes |
|---|---|---|
| `rider_tracking_sessions` | One document per rider shift: `ACTIVE` → `ON_BREAK` ↔ `ACTIVE` → `COMPLETED`; stores last snapshot, break duration, current shipment | `shiftId` unique; `{ riderId, status, startedAt }`; `{ status, lastLocationAt }`; `{ currentShipmentId, status }` |
| `rider_locations` | Individual GPS samples (GeoJSON `Point` `[lng, lat]`), shipment association, `clientSampleId` idempotency key, `expiresAt` for TTL retention | 2dsphere `location`; `{ riderId, timestamp }`; `{ shiftId, timestamp }`; `{ shipmentId, timestamp }`; unique partial `clientSampleId`; TTL `expiresAt` |
| `rider_location_archives` | Archived rows copied before retention cleanup; **no TTL** so archives stay until an operator purges them | Same query indexes as `rider_locations` |
| `address_locations` | Persisted Nominatim search/reverse results with local hierarchy | 2dsphere `location`; `{ latitude, longitude }`; text `formattedAddress` |

The existing `Rider.currentLatitude / currentLongitude / lastLocationUpdate` fields remain the latest-location bridge so legacy consumers (`/parcels/:id/live`, `/pickups/:id/live`, `/riders/heatmap`) keep working. Every accepted sample updates those fields and the rider's Redis cache key `rider:location:<riderId>` (TTL `max(60, staleAfterSeconds × 2)`).

## Lifecycle

REST endpoints are under `/api/v1/rider/tracking` (rider JWT only unless noted):

| Method & path | Description |
|---|---|
| `POST /start` | Start (or return existing) active shift. Body: `{ shiftId?, metadata?, deviceInfo?, initialLocation? }`. `201` when created, `200` when a shift is already active. Sets rider `ONLINE` if `OFFLINE`/`ON_BREAK`. |
| `POST /stop` | End the active shift, optionally recording a final location (`latitude`, `longitude`, `accuracy`, `speed`, `heading`, `shipmentId`, `timestamp`), sets rider `OFFLINE`. Idempotent (`alreadyStopped: true`). |
| `POST /break` | Pause the shift (`ON_BREAK`, rider `ON_BREAK`). Optional `{ reason }`. Location writes return `409 CONFLICT` while on break. |
| `POST /resume` | Resume to `ACTIVE`, accumulate `totalBreakMs`, rider `ONLINE`. |
| `POST /location` | Record a GPS sample for the active shift. Body: `{ latitude, longitude, accuracy?, altitude?, speed?, heading?, timestamp?, shipmentId?, shiftId?, sampleId? }`. |
| `GET /latest` | Latest location + session + staleness. Riders always get their own data; staff with tracking scope must pass `riderId` (optional `shiftId`). |
| `GET /history` | Paginated location history (`riderId?`, `shiftId?`, `shipmentId?`, `from?`, `to?`, `page`, `limit` ≤ 100). Riders are forced to their own rider ID. |
| `GET /sessions` | Paginated shift history (`status?`, `from?`, `to?`, page/limit). |

Admin / dispatcher endpoints are under `/api/v1/admin/tracking`:

| Method & path | Description |
|---|---|
| `GET /active-riders` | Live map data with filters: `hubId`, `riderId`, `shipmentId` (parcel ID or tracking number), `status` (session `ACTIVE`/`ON_BREAK` or rider `ONLINE`/`OFFLINE`/`BUSY`/`ON_DELIVERY`/`ON_BREAK`), `search` (name/phone), `includeWithoutSession`, `page`, `limit` ≤ 200. Returns `data`, `meta`, `summary`, `filters`, `staleAfterSeconds`. |
| `GET /riders/:riderId/history` | Scoped location history for one rider. |
| `GET /riders/:riderId/sessions` | Scoped shift history for one rider. |
| `GET /sessions` | Shift history across riders (supports `riderId?`, `status?`, `from?`, `to?`). |
| `GET /sessions/:id/route` | Session + ordered locations + GeoJSON `LineString` route (up to 5000 points) + stale flag. |

Sample payloads (`POST /rider/tracking/location`):

```json
{
  "latitude": 23.8103,
  "longitude": 90.4125,
  "accuracy": 12,
  "speed": 4.5,
  "heading": 90,
  "timestamp": "2026-01-01T10:00:00.000Z",
  "shipmentId": "parcel-id-or-tracking-number",
  "sampleId": "device-uuid-or-timestamp"
}
```

Response: `{ accepted, duplicate, paused, session, location, rider, shipmentId, trackingNumber }`. `duplicate: true` is returned for a re-sent `sampleId` (no new row) or when a sample repeats the previous position within the throttle window.

## Authorization policy (`src/modules/tracking/services/tracking-access.ts`)

| Actor | Policy |
|---|---|
| `RIDER` | Only own rider profile: may start/stop/break/resume/publish their own location; may read own latest/history/sessions. Supplying another `riderId` → `403`. |
| `CUSTOMER` | No access to rider/admin tracking endpoints. Socket subscriptions to a parcel/tracking number require ownership (`userId` / `recipientUserId` / matching `recipientPhone`). |
| `MERCHANT` / `MERCHANT_STAFF` | Socket subscription only for parcels belonging to the actor's `merchantId`. |
| `HUB_MANAGER`, `HUB_OPERATOR`, `FRANCHISE_ADMIN`, `BRANCH_MANAGER` | Admin tracking endpoints pinned to `actor.hubId`; querying another hub or rider → `403`; missing/invalid hub scope is denied. |
| `SUPER_ADMIN`, `ADMIN`, `ORGANIZATION_ADMIN`, `OPERATIONS_MANAGER` | Global tracking scope across hubs. |
| Support/finance roles | Not tracking-scope actors for live rider lists/admin tracking endpoints; can still read parcels under existing parcel policy. |

Additional server-side rules:

- Publishing endpoints (`rider:tracking:*`, legacy `rider:location`) always resolve the rider from the JWT user; a rider cannot publish for another rider ID. The legacy `rider:location` event still allows `ADMIN`/`SUPER_ADMIN`/`HUB_MANAGER`/`HUB_OPERATOR` to forward a location for a specific rider (backwards compatibility).
- Explicit `shipmentId` on a location must be assigned to the publishing rider (directly via `deliveryAssignedTo`/`pickupAssignedTo` or an `ASSIGNED`/`IN_TRANSIT` `DeliveryAssignment`), otherwise `403`. Without `shipmentId`, the active session shipment or latest active assignment is used; if the session shipment is delivered/cancelled/returned or no longer assigned to the rider, the next active assignment is linked automatically.
- Public parcel tracking remains privacy-safe; precise live rider positions are only exposed through authorized parcel read endpoints and room-scoped socket events.

## Socket.IO events

The single Socket.IO gateway (`src/core/infrastructure/socket/gateway.ts`) authenticates every connection with the JWT (`handshake.auth.token`, `handshake.query.token` or `Authorization` header).

Rooms joined automatically on connect:

- Admin/operations roles → `tracking:admin:all`
- Hub-scoped roles (with `hubId`) → `tracking:admin:hub:<hubId>`
- Riders → `tracking:rider:<ownRiderId>`

Subscription events (authorized against parcel read policy before joining): `track:parcel` (tracking number) and `track:shipment` (parcel ID or tracking number). Unauthorized subscriptions receive `error` with `code: 'FORBIDDEN'` and are **not** joined to the room. On success the server emits `tracking:subscribed` with `shipmentId` / `trackingNumber`.

Rider events (all support acknowledgements; errors thrown inside handlers are returned via ack `{ success: false, message, code }` and an `error` event):

- `rider:tracking:start` `{ shiftId?, metadata?, deviceInfo?, initialLocation? }`
- `rider:tracking:stop` `{ reason?, latitude?, longitude?, ... }`
- `rider:tracking:break` `{ reason? }`
- `rider:tracking:resume` `{}`
- `rider:tracking:location` `{ latitude, longitude, accuracy?, speed?, heading?, timestamp?, shipmentId?, shiftId?, sampleId? }`
- Legacy `rider:location` `{ riderId?, latitude, longitude, accuracy?, parcelId?|shipmentId? }` — kept for old clients; writes via the same service.

Server-emitted events (room-scoped, never a global broadcast):

- `rider:location:updated` → rider's own room, `tracking:admin:all`, rider's hub tracking room, parcel hub tracking room, shipment room, parcel room.
- `shipment:rider:location` → shipment room and parcel room only (customer live-tracking payload with `trackingNumber`, `shipmentId`, rider info, coordinates, accuracy/speed/heading, timestamp).
- `tracking:status:changed` → same rooms on start/stop/break/resume.
- `rider:tracking:started` / `rider:tracking:stopped` → same rooms on shift start/stop.
- Legacy `rider:location` / `rider.location.updated` → emitted to the parcel room only when the sample is associated with a shipment.

## Retention, archive and stale detection

- `RIDER_LOCATION_RETENTION_DAYS` (default 30) controls how long raw samples live. Each sample gets `expiresAt = timestamp + retentionDays` (plus a 1-day grace when archival is enabled) and the TTL index removes rows.
- With `RIDER_LOCATION_ARCHIVE_ENABLED=true` (default), an hourly sweep (`archiveAndCleanupExpiredLocations`) copies rows older than the retention window into `rider_location_archives` and then deletes them from `rider_locations`. The archive collection has no TTL. When archival is disabled the sweep only deletes expired rows.
- Staleness: a location is stale when `now - timestamp > RIDER_LOCATION_STALE_AFTER_SECONDS` (default 120s). `/latest` and `/active-riders` return `stale` and `ageSeconds`; `active-riders` also returns `staleAfterSeconds` and `lastGpsAt`/`updatedAt` for UI badges.
- Active-riders without a tracking session are only included when the rider is online and their latest legacy location is recent (≤ `max(30 min, staleAfterSeconds × 10)`).
- Mobile clients buffer samples offline and resend with the same `sampleId`; the server returns `duplicate: true` without duplicating rows and handles unique-index races (`E11000`).

## Central policy (`GET /api/v1/maps/config`)

```json
{
  "tracking": {
    "updateIntervalMs": 15000,
    "distanceThresholdM": 10,
    "staleAfterSeconds": 120,
    "maxAccuracyMeters": 150
  }
}
```

Backend env: `RIDER_LOCATION_UPDATE_INTERVAL`, `RIDER_LOCATION_DISTANCE_THRESHOLD`, `RIDER_LOCATION_RETENTION_DAYS`, `RIDER_LOCATION_ARCHIVE_ENABLED`, `RIDER_LOCATION_STALE_AFTER_SECONDS`, `RIDER_LOCATION_MIN_WRITE_INTERVAL_MS`, `RIDER_LOCATION_MAX_ACCURACY_METERS`. Mobile builds can override sampling with `EXPO_PUBLIC_RIDER_LOCATION_INTERVAL` / `EXPO_PUBLIC_RIDER_LOCATION_DISTANCE`.

## Horizontal scaling (multi-replica Socket.IO)

Set `SOCKET_REDIS_ADAPTER=true` to attach `@socket.io/redis-adapter` to the existing Socket.IO server using `REDIS_URL` / `REDIS_HOST`/`REDIS_PORT`/`REDIS_PASSWORD`. If Redis is unavailable at startup the server logs a warning and continues with the in-memory adapter. `SOCKET_REDIS_ADAPTER` is off by default.

## Mobile integration

The shared mobile core (`packages/mobile-core`) implements:

- API client: `trackingApi.start/stop/breakShift/resume/location/latest/history/sessions/activeRiders/riderHistory/riderSessions/sessionRoute` and `mapsApi`.
- Socket subscriptions: `subscribeShipmentTracking(shipmentId, onLocation, onStatus)` (emits `track:shipment` on every reconnect, listens for `shipment:rider:location` + `tracking:status:changed`).
- Background GPS task (`packages/mobile-core/src/tracking/backgroundTask.ts`): module-scope `TaskManager.defineTask` using `expo-location` background updates, AsyncStorage offline buffer, duplicate suppression (`sampleId`), token hydration, flush on reconnect, and Expo Network awareness.
- Rider UI (`RiderTrackingScreen`): shift start/stop/break/resume, permission + foreground-service status, current coordinates/accuracy/speed, active shipment road route and stale indicator.
- Customer live map: live marker updates from `subscribeShipmentTracking`, road route from `mapsApi.route`, last-update/stale indicator.
- Admin/operations `FleetMapView`: `trackingApi.activeRiders` with hub/shipment/status filters, rider selection and session route replay.

Native background location and MapLibre rendering require a development/production build of the rider app (Expo config plugin and permissions are configured in `apps/rider/app.json`). They cannot be verified with web builds alone.

## Tests

- `tests/unit/tracking/tracking-access.test.ts` — role/ownership/hub policy matrix.
- `tests/integration/rider-tracking.test.ts` — HTTP lifecycle (start/idempotent start, location + shipment association + duplicate `sampleId`, break conflict, resume, history/latest, admin active-riders filters/stale/summary, hub scoping, session route, stop/idempotency, post-stop rejection, archive cleanup).
- `tests/integration/socket-tracking.test.ts` — JWT rejection, room-scoped customer delivery, rejection of unauthorized customer subscription, rider-only publishing, legacy spoof rejection, stop over socket.
- `tests/unit/maps/routing.service.test.ts` + `tests/integration/maps-api.test.ts` — OSRM/Nominatim proxy behaviour and no straight-line fallback.

## Operational notes

- In-memory tests do not exercise a real Redis instance or live Map VPS; optional Redis adapter and external upstream behaviour should be validated in staging.
- The mobile background GPS task needs a physical Android/iOS device or emulator with location simulation to validate OS-level background execution, notification behaviour and battery impact.
