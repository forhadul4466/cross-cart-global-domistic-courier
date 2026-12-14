# Location / address API and client review

Review date: 2026-12-04

Scope:

- Backend: `src/modules/address`, address models and validators.
- Web: all `frontend/apps`, shared `@crosscart/api-client` and `@crosscart/ui` address components.
- Mobile: all `apps/*`, shared `@crosscart/mobile-core` address field and API wrappers.

## 1. Endpoint inventory

### Public address routes

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/address/hierarchy` | Divisions → districts → upazilas only. Cached in Redis for 1 hour. |
| GET | `/api/v1/address/search` | Legacy ranked search, max 25 results, 120/min. |
| GET | `/api/v1/address/suggest` | Canonical autocomplete, max 25 results, hierarchy filters, optional geocoding. |
| GET | `/api/v1/address/divisions` | Paginated, default 20, max 100. |
| GET | `/api/v1/address/divisions/:id` | Division + active districts. |
| GET | `/api/v1/address/districts` | Paginated, optional `divisionId`. |
| GET | `/api/v1/address/upazilas` | Paginated, optional `districtId`. |
| GET | `/api/v1/address/thanas` | Paginated, optional `upazilaId`. |
| GET | `/api/v1/address/areas` | Paginated, in-memory hierarchy filter, optional area/district/thana/postal/availability filters. |
| GET | `/api/v1/address/areas/:id` | Full resolved area + post office + zone. |
| GET | `/api/v1/address/postal-codes` | Paginated, optional district/thana/area/search. |
| GET | `/api/v1/address/postal-codes/:code` | Postal code + resolved area/thana/district/division. |
| GET | `/api/v1/address/zones` | Paginated zones. |
| GET | `/api/v1/address/service-points` | Paginated physical service points. |
| GET | `/api/v1/address/service-points/nearby` | Haversine scan of up to 500 points. |
| GET | `/api/v1/address/holidays` | Paginated holidays by type/date. |
| POST | `/api/v1/address/resolve-zone` | Resolve a hierarchy/postal selection to a zone. |

### Authenticated address routes

| Method | Path | Roles | Notes |
|---|---|---|---|
| GET | `/api/v1/address/admin/all` | ADMIN / SUPER_ADMIN / SUPPORT | Full hierarchy in one response; no pagination. |
| POST | `/api/v1/address/resolve` | Booking + staff roles | Typed address → verified delivery area. |
| POST | `/api/v1/address/resolve-bulk` | Booking + staff roles | Max 50 addresses per request. |
| POST/PATCH/DELETE | `/divisions`, `/districts`, `/upazilas`, `/thanas`, `/areas`, `/postal-codes` | ADMIN / SUPER_ADMIN | Soft delete cascades to descendants. |
| POST/PATCH | `/zones`, `/service-points`, `/holidays`, `/working-hours` | ADMIN / SUPER_ADMIN | No delete endpoints. |

## 2. Client usage

### Web

| Client | Usage |
|---|---|
| `@crosscart/api-client` | `locationsApi` wraps all address endpoints. |
| `@crosscart/ui` `SmartAddressInput` | Uses `/address/suggest` for rate calculators and service-point filters. |
| `@crosscart/ui` `RecipientAddressInput` | Uses `/address/suggest`, `/address/resolve` and `/address/areas?search=...&limit=30` for manual area search. |
| Admin panel `/locations` | Uses `/address/admin/all`, CRUD endpoints, full dataset table. |
| Support panel `/locations` | Uses `/address/admin/all`, CRUD endpoints. Route is admin-only. |
| Customer portal | Addresses, send, rates, parcel detail, profile. |
| Merchant portal | Register, stores, address book, parcel create, returns, settings, bulk import. |
| Operations/rider/hub/support panels | Address fields in pickups, riders, lockers, hubs. |
| Tracking/marketing | `SmartAddressInput` + public service points. |

### Mobile

| App | Usage |
|---|---|
| Customer | Address book, profile, parcel booking via `AddressField`. |
| Merchant | Stores, address book, profile, parcel booking via `AddressField`. |
| Admin | Hubs, lockers, merchants, riders via `AddressField`. |
| Rider | Profile address via `AddressField`. |
| Other apps | No direct address form usage. |

All mobile address forms use `/address/suggest` and `/address/resolve`; they do not
call the paginated hierarchy list endpoints.

## 3. Issues found and fixed in this review

### P0 — admin location table stopped at 20 rows

- Public list endpoints are capped at 20 by default and 100 maximum.
- The admin page called six list endpoints and only received the first page.
- Fixed with `GET /address/admin/all` (admin/support only), one response
  containing every division/district/upazila/thana/area/postal code.
- Admin/support location pages now load the full dataset, show tab counts,
  search and page-size options up to 5000.

### P1 — postal code source inconsistency

- Address resolution built its valid-postal set from `Area.postalCodes` only.
- Postal codes created in the separate `postal_codes` collection were treated
  as invalid if the area document did not repeat the code.
- Fixed: the area index now merges `Area.postalCodes` with active
  `PostalCode` rows by `areaId`, and the postal validation set includes both.

### P1 — stale caches after admin writes

- Division create, postal-code create/update and zone create/update did not
  invalidate the in-process area/zone cache.
- Several update paths cleared Redis but not the process-local index.
- Fixed: all address writes now clear the Redis hierarchy and the in-process
  area/zone/postal caches.

### P1 — inactive service points on the public directory

- `/address/service-points` returned inactive points when no `isActive` filter
  was supplied.
- Fixed: active is now the default; an explicit `isActive=false` still returns
  deactivated rows for admin use.
- Added filters for `upazilaId`, `thanaId`, `postalCode`, `acceptsPickup`,
  `acceptsDelivery` and `acceptsReturn`.

### P2 — nearby service-point input validation

- `lat`, `lng`, `radiusKm` and `limit` were parsed without bounds.
- Fixed: coordinates are validated, radius is clamped to 0.5–100 km and limit
  to 1–100.

### P1 — trailing-slash 404s

- Fastify returned 404 for `/api/v1/address/upazilas/` while `/upazilas`
  worked. Mobile/web clients often append a slash.
- Fixed globally with `ignoreTrailingSlash` and `ignoreDuplicateSlashes`.
  Added an integration test for `/address/upazilas/`.

### P1 — address write validation returned 500

- Address admin CRUD routes have no Fastify body schema; a missing required
  field produced a Mongoose `ValidationError` and a generic 500.
- Fixed in the global error handler: Mongoose validation now returns **422**
  with field-level errors, and duplicate unique keys return **409**.

### P2 — inactive zones/holidays/working hours

- `GET /zones`, `/holidays`, `/working-hours` returned inactive rows by default.
- Fixed to default to active; an explicit `isActive=false` still includes them.
- Added soft-delete endpoints:
  - `DELETE /address/zones/:id`
  - `DELETE /address/service-points/:id`
  - `DELETE /address/holidays/:id`
  - `DELETE /address/working-hours/:id`

### P2 — web/mobile list wrappers stopped at page 1

- `locationsApi.getDistricts/getUpazilas/getThanas/getPostalCodes` and the
  mobile equivalents returned only the first 20/100 rows.
- Fixed with a `paginatedAll` helper that walks every page. The admin page
  still uses the single-call `/address/admin/all` endpoint.

## 4. Remaining recommendations

### P1

1. **Support panel table performance** — the support Locations page now loads
   every row but still renders a raw table without search/pagination. Reuse the
   admin `DataTable` pattern before datasets reach 10k rows.
2. **Address form schemas** — the global error handler now returns 422/409 for
   Mongoose errors, but explicit Zod/JSON body schemas would still improve
   validation messages and reject unknown fields before the database.

### P2

3. **Nearby service points** — replace the 500-row in-memory Haversine scan with
   a MongoDB `2dsphere` index and `$near` query.
4. **Search cost** — `/address/search` loads full thana/upazila/district/division
   collections on every request. Reuse the cached area index or add short-TTL
   caches for the hierarchy lookups.
5. **Hierarchy endpoint naming** — `/address/hierarchy` only returns three
   levels. Either extend it to thanas/areas/postal codes or document that it is
   a summary tree.
6. **Rate limit** — public `POST /address/resolve-zone` has no dedicated rate
   limit, unlike search/suggest.
7. **Compression** — the full admin hierarchy response can be several MB on a
   large dataset; enable gzip/brotli at the reverse proxy or Fastify layer.

## 5. Verification

- Backend typecheck + build: pass.
- Address unit tests: 41 pass.
- Admin full-hierarchy integration test: 4 pass (150 postal codes returned;
  public list remains paginated; trailing slash accepted).
- Admin panel build: pass.
- Support panel build: pass.
- All address clients use the canonical `/address/suggest` and `/address/resolve`
  APIs; no direct client calls to the capped list endpoints remain in production
  pages.
