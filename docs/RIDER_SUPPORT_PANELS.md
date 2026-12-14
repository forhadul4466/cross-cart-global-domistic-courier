# Rider & Support Panels

This document covers the two staff-facing panels completed in this pass:
`frontend/apps/rider-panel` (rider.crosscart.com.bd) and
`frontend/apps/support-panel` (support.crosscart.com.bd).

## Rider panel

### Pages

| Page | Route | What it does |
| --- | --- | --- |
| Dashboard | `/dashboard` | Online/offline toggle, AWB scanner, today's deliveries/earnings, rating, success rate, pending actions |
| Today's Route | `/route` | Ordered pickup + delivery stops with call and Google Maps navigation |
| Attendance | `/attendance` | Check in / check out (optional GPS), monthly attendance rate, worked hours and history **(new)** |
| My Deliveries | `/deliveries` | Active delivery assignments |
| Available Deliveries | `/deliveries/available` | Unassigned parcels ready for last-mile delivery |
| Delivery Detail | `/deliveries/:id` | Claim a parcel, hub scan, doorstep scan, photo + OTP confirmation, failure/redelivery |
| Delivery History | `/deliveries/history` | Completed / failed assignments |
| My Pickups | `/pickups` | Pickup tasks assigned to the rider |
| Available Pickups | `/pickups/available` | Pending pickups in the rider's hub district |
| Pickup Detail | `/pickups/:id` | Scan every parcel, complete or cancel the pickup |
| Today's Earnings | `/earnings/today` | Today's trip-level earnings |
| Earnings History | `/earnings/history` | All-time earnings and payout status |
| Withdraw | `/earnings/withdraw` | Wallet withdrawal request (bKash / Nagad / bank) |
| Deposit COD | `/earnings/cod-deposit` | Select delivered COD parcels and hand over to the hub |
| Cash Ledger | `/cash-ledger` | COD in hand, handovers, wallet balance and transactions |
| Notifications | `/notifications` | In-app notification feed |
| My Profile | `/profile` | Personal, vehicle, payout, work and KYC sections, documents and photo |
| Settings | `/settings` | Notification/app preferences |
| Security | `/security` | TOTP two-factor authentication |

### Delivery flow

1. **Available Deliveries** → open a parcel, review customer details, tap **Accept Delivery**.
2. **Hub scan** the barcode → the parcel photo is captured automatically, then
   the assignment becomes `IN_TRANSIT`, parcel becomes `OUT_FOR_DELIVERY`, and the
   recipient OTP SMS is sent.
3. At the door, **scan again** → the doorstep photo is captured automatically;
   enter the recipient OTP and confirm. The same photo is stored as delivery proof.
4. Failure requires a reason; the app can schedule a redelivery.

Every hub scan, pickup scan and doorstep scan requires a photo. Camera scans
capture the frame automatically at the moment the code is read (same behaviour as
the hub panel scanner) and send it with the scan, so there is no separate photo
step. The app captures browser GPS alongside it; the API stores both on the
parcel's scan-history row and admins see each point with its photo and map link.
Manual keyboard entry cannot capture a frame, so the scan is rejected with a
prompt to scan with the camera.

Unassigned parcels cannot be read through the generic `GET /parcels/:id`
(rider access is scoped to assigned parcels), so the rider app uses the new
`GET /deliveries/available/:parcelId` endpoint. It returns only the fields the
delivery screen needs and reports stale links that are already assigned.

### Locker tasks

Riders can receive a pickup task created from a locker (`source: LOCKER`).
**Pickup Detail** shows the origin locker, compartment and a **Generate locker
code** button. The one-time code is entered on the locker display under
**Courier access**; the compartment opens and the rider then scans each parcel
with the normal photo/GPS scanner.

**Delivery Detail** shows the destination locker and compartment. The rider
generates the one-time code and enters it on the display; the parcel is stored,
the recipient PIN is generated and sent to the recipient and sender. The rider
does not see the recipient PIN. A 3-day pickup deadline applies; after that the
same code flow releases the parcel for return to the hub.

### Offline behaviour

Scans, failures and delivery confirmations are queued in `localStorage` when the
browser is offline and replayed by the sync badge. A new `confirm` queue action
replays the full confirmation payload (barcode, OTP, photo, coordinates) with
`confirm: true`.

### Attendance API

`GET /riders/me/attendance`, `GET /riders/me/attendance/summary`,
`POST /riders/me/attendance/check-in` and
`POST /riders/me/attendance/check-out`. The app converts browser coordinates to
the `location` string the API expects.

### Staff attendance

The same attendance screen is shared by the hub, operations, admin, finance and
support panels (`/attendance`). Staff accounts have no rider profile, so they
use a separate staff collection and endpoints:

`GET /attendance/me`, `GET /attendance/me/summary`,
`POST /attendance/me/check-in` and `POST /attendance/me/check-out`.

Allowed roles: `SUPER_ADMIN`, `ADMIN`, `HUB_MANAGER`, `HUB_OPERATOR`,
`FINANCE_MANAGER`, `FINANCE_AGENT`, `SUPPORT_MANAGER`, `SUPPORT_AGENT`.
Customers, merchants and riders do not use these endpoints; riders keep the
`/riders/me/attendance` routes above.

### Attendance oversight (admin)

The admin Attendance page has a **Team Attendance** tab, and every user detail
except customers/merchants has an **Attendance** tab. Both read:

`GET /attendance/overview` (all staff and riders, filterable by role, status,
date range and name/phone/email search), `GET /attendance/users/:userId` and
`GET /attendance/users/:userId/summary`.

Only `SUPER_ADMIN` and `ADMIN` can call these routes. Customers, merchants and
merchant staff are excluded from the overview and rejected by the per-user
routes.

## Support panel

### Pages

| Page | Route | Roles |
| --- | --- | --- |
| Dashboard | `/dashboard` | Support staff |
| All / Open / My Tickets | `/tickets`, `/tickets/open`, `/tickets/my` | Support staff |
| Create Ticket | `/tickets/create` | Support staff |
| Ticket Detail | `/tickets/:id` | Support staff |
| Negative Feedback | `/feedback/negative` | Support staff |
| All / Open Disputes | `/disputes`, `/disputes/open` | Support staff |
| Escalated / Level 2 | `/escalated`, `/escalations/level2` | Support manager, admin |
| Knowledge Base / Articles | `/knowledge`, `/knowledge/articles` | Support staff |
| Support Reports | `/reports` | Support manager, admin |
| Locker Setup | `/lockers` | Support + admin |
| Locations | `/locations` | Admin |
| COD / Delivery Pricing | `/cod-pricing`, `/delivery-pricing` | Admin |
| Parcel Pricing | `/pricing/parcel` | Support + finance (writes: manager/admin) |
| Pricing Rules (global) | `/pricing/rules` | Admin |
| Commission Rules | `/finance/commission-rules` | Finance (writes: manager/admin) |
| Payments / Settlements / Invoices | `/payments`, `/settlements`, `/invoices` | Finance roles |
| Security | `/security` | Support staff |

Route guards now match the backend gates, so support agents no longer land on
finance/admin pages that return 403.

**Locker Setup** lets support managers and agents edit locker address, fee,
capacity and status, and open the **Compartments** editor to set each physical
cell (A1, A10, ...) to `SMALL`, `MEDIUM`, `LARGE` or `XLARGE`, or take a free
cell out of service. The same editor is available in Admin → Lockers.

### Ticket workflow

- Support managers and admins see **all** tickets; agents see open tickets plus
  their own assignments.
- Assignment is manager/admin only; the UI hides assign actions for agents.
- A ticket can be resolved, escalated (increments level and raises priority),
  closed and reopened.
- CSAT rating is only offered to the user who opened the ticket (the backend
  rejects anyone else).
- Internal notes are staff-only.
- Creating a ticket with **Customer Phone** resolves the customer account and
  makes that customer the ticket owner, so the customer can reply and rate the
  interaction. Unknown phone numbers return a clear validation error.
- SLA panel on the dashboard shows breached, at-risk, awaiting-first-response
  counts and compliance rate. Support managers/admins can persist breaches with
  **Refresh SLA**.

### Finance helpers

Payments approval accepts **Gateway Fee** in addition to the transaction id and
note; the API records the fee and the net amount used by the gateway report.
Settlements and invoices are read-only in this panel.

## API changes

| Endpoint | Change |
| --- | --- |
| `GET /deliveries/available/:parcelId` | **New** — rider-scoped detail for an unclaimed delivery |
| `POST /support` | Accepts optional `customerPhone`; support staff can open a ticket for that customer |
| `GET /support` | Support managers now get the full ticket list (agents stay scoped) |

## Verification

```bash
# Backend
npm run typecheck && npm run build

# Rider panel
cd frontend
npx turbo type-check --filter=@crosscart/rider-panel
npx turbo build --filter=@crosscart/rider-panel

# Support panel
npx turbo type-check --filter=@crosscart/support-panel
npx turbo build --filter=@crosscart/support-panel
```

Deployment: rebuild the API for the new/updated endpoints, then deploy the
rider and support frontends. No database migration is required.
