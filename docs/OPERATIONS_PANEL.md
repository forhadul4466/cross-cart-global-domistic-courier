# Operations Panel

The operations panel (`frontend/apps/operations-panel`, deployed at
`operations.crosscart.com.bd`) is the day-to-day hub / dispatch workspace: scan
parcels, manage pickups, assign deliveries, move stock between hubs with
manifests, and process returns.

## Roles

Access is limited to operations staff:

| Role | Panel access |
| --- | --- |
| `SUPER_ADMIN`, `ADMIN` | Full panel; can pick any hub, force statuses, cancel queued parcels |
| `HUB_MANAGER` | Pinned to their own hub; can approve/process returns, create/dispatch manifests |
| `HUB_OPERATOR` | Pinned to their own hub; can scan, assign, create/dispatch manifests, but cannot approve/process returns |

Every route is wrapped in `AuthGuard` + `RoleGuard`; the API re-checks the same
roles, so hiding a button is never the only protection.

## Pages

| Page | Route | What it does |
| --- | --- | --- |
| Dashboard | `/dashboard` | KPI cards + operational snapshot from `GET /reports/kpi` (hub-scoped for hub roles) |
| All Parcels | `/parcels` | Searchable/paginated parcel list; row opens Parcel Detail |
| Parcel Detail | `/parcels/:id` | Parcel info, tracking timeline/journey, status & priority update, label print, cancel |
| Scan Parcels | `/scan` | Barcode/QR or tracking lookup, inbound / sort / outbound scans, recent hub scans |
| Pickup Requests | `/pickups` | Assign a rider, complete or cancel a pickup |
| Schedule Pickup | `/pickups/schedule` | Create a pickup request for a merchant |
| Active Deliveries | `/deliveries` | Live rider map plus out-for-delivery parcels; assign a rider |
| Delivery Queue | `/deliveries/queue` | Parcels waiting at the hub (`ARRIVED_HUB` / `SORTED`); promote priority, admin cancel |
| Create Manifest | `/manifests` | Select parcels at the source hub, choose destination, create a transfer manifest |
| Manifest History | `/manifests/history` | View manifests and dispatch / receive / verify them |
| Return Requests | `/returns` | Review pending returns; approve or reject (admin / hub manager) |
| Return Processing | `/returns/processing` | Process approved returns: restock, refund or dispose |
| Attendance | `/attendance` | Staff check-in / check-out with optional GPS, monthly rate, worked hours and history |
| Security | `/security` | Enable / disable TOTP two-factor authentication |

## Scan workflow

The Scan page resolves a tracking number through public tracking and then loads
the full staff parcel record.

| Action | Endpoint | Result |
| --- | --- | --- |
| Scan Inbound | `POST /hubs/:id/scan/inbound` | Parcel becomes `ARRIVED_HUB` / `ARRIVED_DESTINATION_HUB`, `currentHubId` set |
| Mark Sorted | `POST /hubs/:id/parcels/sort` | `ARRIVED_HUB` / `ARRIVED_DESTINATION_HUB` → `SORTED` |
| Scan Outbound | `POST /hubs/:id/scan/outbound` | `DISPATCHED`, `currentHubId` cleared; destination hub stored |
| Manual update | `PUT /parcels/:id/status` | Admin: any status. Hub staff: workflow transitions only |

The server skips parcels that are not at the selected hub or are in an invalid
state; the UI surfaces the skip reason instead of showing a false success.

Each scan action requires a **scan photo**. The browser compresses the image and
sends it with the browser GPS coordinates. The API stores the photo, latitude
and longitude on the parcel's `ScanHistory` row, so admins can review every scan
point (photo + map link) from **Admin → Parcel Detail → Scan History**. The
separate hub panel (`hub.crosscart.com.bd`) uses the same evidence fields on its
Scan, Incoming (sort) and Outgoing (dispatch) pages.

## Manifest workflow

1. Choose the **source hub** (pinned for hub staff).
2. Choose the **destination hub**.
3. Select parcels currently held at the source hub.
4. Create → `CREATED`; dispatch → `DISPATCHED`; destination receives →
   `RECEIVED`; destination verifies → `VERIFIED` (reconciliation reports
   missing/excess parcels).

Important: `GET /hubs` is hub-scoped for hub staff (it returns only their own
hub), so the destination picker uses `GET /hubs/transfer-destinations`, which
returns every *other* active hub. Manifests also only list inventory **after** a
source hub is selected, because the API rejects parcels that are not physically
at the source hub.

## Returns

- **Return Requests** — approve/reject is restricted to admin + hub manager.
- **Return Processing** — `RESTOCK`, `REFUND` (requires a positive refund
  amount) or `DISPOSE` on an approved return.
- Return lists are hub-scoped: hub staff see returns for parcels currently at
  their hub.

## Delivery assignment

`POST /deliveries/assign` requires the parcel to be at the caller's hub (for hub
staff) and the rider to belong to that hub. A successful assignment moves the
parcel to `OUT_FOR_DELIVERY`, which is why it appears on **Active Deliveries**.

## Status filters

| Screen | Statuses queried |
| --- | --- |
| Active Deliveries | `OUT_FOR_DELIVERY`, `DISPATCHED`, `IN_TRANSIT` |
| Delivery Queue | `ARRIVED_HUB`, `SORTED` |
| Create Manifest inventory | `ARRIVED_HUB`, `ARRIVED_DESTINATION_HUB`, `SORTED` |

## Verification

```bash
cd frontend
npx turbo type-check --filter=@crosscart/operations-panel
npx turbo lint --filter=@crosscart/operations-panel
npx turbo build --filter=@crosscart/operations-panel
```

The operations panel uses only existing backend endpoints; no new API routes or
database models are required for it. Deploy the frontend build to pick up the
hub-destination and robustness fixes.
