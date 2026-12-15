# Cross Cart platform audit — apps, APIs, functions and automations

Snapshot: 2026-12-02. Covers:

- Mobile: `D:\cross-cart-domeistic-courier-mobile-apps`
- API + web: `D:\cross-cart-global-domistic-courier`

This is a working audit, not a wish list. Items marked **Done** were implemented
in this pass; items marked **Next** are the remaining high-value work.

## 1. App inventory

### Mobile (Expo, 9 apps)

| App | Folder | Primary role | Current scope |
|---|---|---|---|
| Customer | `apps/customer` | CUSTOMER | Booking, tracking, saved addresses, wallet, hub bookings, returns, claims, support, profile |
| Merchant | `apps/merchant` | MERCHANT / MERCHANT_STAFF | Parcels, bulk import, pickups, stores, address book, EOD manifest, claims, wallet/settlements, profile, staff |
| Rider | `apps/rider` | RIDER | Deliveries, pickups, route, attendance, wallet/COD, assigned vehicle, KYC/profile |
| Hub | `apps/hub` | HUB_MANAGER / HUB_OPERATOR | Inbound/outbound scans, manifests, inventory, deliveries, pickups, returns, exceptions, bookings |
| Staff | `apps/staff` | SUPPORT_MANAGER / AGENT | Support tickets, refunds, payments, pickups, bookings, KB |
| Finance | `apps/finance` | FINANCE_MANAGER / AGENT | Settlements, invoices, refunds, payments, wallets, reports |
| Operations | `apps/operations` | ADMIN / HUB roles | Command centre, parcels, deliveries, pickups, manifests, returns, exceptions |
| Locker | `apps/locker` | Locker display | Pairing, drop-off, pickup, courier access, staff mode, health |
| Admin | `apps/admin` | SUPER_ADMIN / ADMIN | Full system: users, hubs, lockers, merchants, riders, finance, reports, audit, settings, templates, automations |

### Web (12 apps)

| App | Folder | Current scope |
|---|---|---|
| Admin panel | `frontend/apps/admin-panel` | Full back office including pickup shops, claims, fleet, automations, locations, pricing, integrations |
| Customer portal | `frontend/apps/customer-portal` | Booking, tracking, addresses, wallet, support, claims, profile |
| Merchant portal | `frontend/apps/merchant-portal` | Parcels, bulk import, pickups, stores, address book, EOD manifest, claims, wallet, invoices, API keys/webhooks |
| Rider panel | `frontend/apps/rider-panel` | Deliveries, pickups, routes, earnings, COD, profile |
| Hub panel | `frontend/apps/hub-panel` | Inbound/outbound, inventory, manifests, deliveries, pickups, bookings |
| Operations panel | `frontend/apps/operations-panel` | Command centre, deliveries, pickups, manifests, returns |
| Finance panel | `frontend/apps/finance-panel` | Settlements, payments, refunds, claim payouts, wallets, reconciliation, reports |
| Support panel | `frontend/apps/support-panel` | Tickets, lookup, exceptions, disputes, parcel claims, lockers, locations, KB |
| Pickup shop panel | `frontend/apps/pickup-shop-panel` | Shop dashboard, intake, collect, stock, collections, scans, staff, shop settings |
| Locker panel | `frontend/apps/locker-panel` | Pairing and kiosk actions |
| Marketing website | `frontend/apps/marketing-website` | Public site, rate calculator, tracking demo, developer docs |
| Tracking website | `frontend/apps/tracking-website` | Public tracking, pricing, coverage/service points, reviews |

## 2. Address suggestions — completed

One canonical endpoint now serves mobile + web:

```http
GET /api/v1/address/suggest?q=...
```

- Public, 120 req/min, optional hierarchy filters and `deliveryAvailable`.
- Returns stable area IDs, full parent chain, postal code, zone and coordinates.
- `POST /api/v1/address/resolve` now allows CUSTOMER, RIDER, SUPPORT and FINANCE
  roles (previously silently 403 for customer/rider/support web forms).
- Mobile `AddressField` uses `/suggest`, restores area + postal + coordinates,
  and resolves GPS/pin results back to a verified area when possible.
- Web `RecipientAddressInput` and `SmartAddressInput` use
  `locationsApi.suggestAddress`.
- Verified area snapshots are now persisted on customer addresses, merchant
  stores/profiles, hubs, lockers and rider service areas where the models
  support `deliveryArea`.
- Customer parcel creation now goes through `resolveParcelDestination`,
  validates the area, fills district/thana/upazila/zone IDs and sets
  `destinationHubId`.
- Customer saved-address chips restore area, postal, division and coordinates.
- Merchant bulk import resolves addresses with `/resolve-bulk` before creating
  parcels.
- Public price quote accepts `areaId`; customer/merchant parcel forms pass it.
- Tracking pricing, marketing rate calculator and tracking service points use
  area suggestions.
- Full details: `docs/ADDRESS_SUGGESTIONS.md`.

## 2b. Receiver identity confirmation — completed

Booking forms now show the receiver's history before a parcel is created:

- API: `GET /api/v1/parcels/receiver-history?phone=...&name=...&limit=...`
- Matches `017…`, `+88017…` and `88017…` by the last 11 digits.
- Summary: total, received/delivered, refused, on hold, failed, returned,
  active, COD received, refusal rate, success rate, risk level.
- Recent parcel rows include tracking number, status, district, date and a
  refused flag.
- Risk: `NEW`, `LOW`, `MEDIUM`, `HIGH`.
- Booking forms require an explicit “I verified the receiver’s identity and
  phone number” confirmation; the confirmation timestamp/user is stored on the
  parcel.
- Integrated in customer + merchant mobile apps and customer + merchant web
  portals. API is available to staff/admin/support roles for lookup.
- Full detail: `docs/RECEIVER_IDENTITY.md`.

## 2c. Cash / wallet delivery charge and COD settlement — completed

- Senders choose `WALLET` or `CASH` for the delivery charge on customer and
  merchant mobile apps and web portals (`deliveryChargePaymentMethod`).
- Cash charges are collected by the pickup rider, shown in the rider pickup
  screen, added to the rider cash liability and deposited with COD at the hub.
- Hub cash handover verification separates `codAmount` and
  `deliveryChargeAmount` on `RiderDeposit`.
- COD at delivery auto-debits a linked receiver account:
  - customer receiver wallet, or merchant receiver wallet;
  - sender is credited (customer wallet or merchant wallet);
  - parcel becomes `codStatus = SETTLED` so the rider cannot collect it twice.
- Without a receiver account or sufficient balance, the rider collects cash and
  the existing COD deposit/settlement flow applies.
- “My Delivery” lists parcels matched by receiver account, phone (last 11
  digits) or full name:
  - `GET /api/v1/parcels/my-deliveries`
  - customer app/portal and merchant app/portal entries.
- Full detail: `docs/CASH_AND_COD_SETTLEMENT.md`.

## 2d. Pickup shop network — completed

- Roles `PICKUP_SHOP_MANAGER` (shop profile + scans) and
  `PICKUP_SHOP_STAFF` (scans only), scoped through `User.pickupShopId` and the
  JWT `pickupShopId` claim.
- Parcels can be routed to a pickup shop (`deliveryType = PICKUP_SHOP`,
  `pickupShopId`) with an `AT_PICKUP_SHOP` status in the lifecycle.
- Collection code is stored as a SHA-256 hash (`pickupShopPickupCodeHash`) and
  sent to the recipient by SMS/in-app notification; it is never returned in
  plaintext from the API.
- Intake/scan flows support inbound, outbound and collection scans, stock
  counts, staff directory and shop stats.
- COD parcels cannot be handed over unless `codCollected: true`; recipient ID
  is masked in the collect response.
- Admin panel `/pickup-shops` manages shops (create/edit, stats, filters,
  pause/activate) using the shared address input; admin user management can
  assign `pickupShopId` alongside `hubId`.
- Dedicated web portal `frontend/apps/pickup-shop-panel` (login, dashboard,
  intake, collect, stock, collections, scans, staff, settings).
- API: `/api/v1/pickup-shops` (CRUD, stats, nearby, stock/scans/collections).

## 2e. Recipient delivery options and redirect — completed

- `GET/PUT /api/v1/parcels/:id/delivery-options` lets the recipient (or a
  merchant staff member on their behalf) change delivery type, pickup shop,
  delivery date and instructions.
- Changes are blocked once the parcel is `OUT_FOR_DELIVERY`, at a locker/pickup
  shop, delivered, failed, returned or cancelled.
- Cut-off is 18:00 Asia/Dhaka; after cut-off the response returns the next
  valid `effectiveFrom` date.
- Recipients may only redirect to a pickup shop in their own district; admins,
  support and merchant staff can override.
- Every change writes a tracking event and notification with a
  `parcel.delivery_options_updated` event for merchant webhooks.
- Shared web `DeliveryOptionsCard` (`@crosscart/ui`) is used by the customer
  and merchant portals; shared mobile `DeliveryOptionsSection`
  (`@crosscart/mobile-core`) is used by the customer and merchant apps.

## 2f. Merchant address book and end-of-day manifest — completed

- `MerchantAddressBook` entries (soft delete, default entry, usage tracking)
  are separate from return addresses and stores.
- CRUD + default + mark-used endpoints are scoped to
  `MERCHANT`/`MERCHANT_STAFF`; store/staff/API-key routes stay owner-only.
- Merchant web `/address-book` and mobile address book screens; parcel create
  offers saved recipients and marks usage after booking.
- End-of-day manifest uses Dhaka calendar-day boundaries, filters parcels by
  `createdAt`, optional `storeId`/`status`, caps at 2000 rows, and exports CSV.
- Merchant web `/manifests/eod` and mobile EOD manifest screens share the
  finance app's file/share-sheet CSV pattern.

## 2g. Parcel claims — completed

- `ParcelClaim` model with claim number, parcel/merchant/customer/rider/hub
  links, claimant role, type, status, description, evidence URLs, claimed and
  approved amounts, resolution, timeline and payout reference.
- Types: `LOST`, `DAMAGED`, `MISSING_ITEM`, `DELAY`, `COD_DISPUTE`, `OTHER`.
  Statuses: `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `SETTLED`,
  `CANCELLED`.
- Customers/merchants create; support reviews; admin/support manager decides;
  finance/admin settles; the claimant can cancel while open. Ownership and
  role scoping are enforced server-side.
- Admin web `/claims`, support web `/claims`, finance web `/claims` (payout
  settlement), merchant web `/claims`, customer web `/dashboard/claims`,
  customer mobile `/claims` and merchant mobile `/claims`; all push deep links
  resolve through `screen = claim`.
- API: `/api/v1/claims` (create, list, get, stats, review, decide, settle,
  cancel).

## 2h. Fleet and vehicle management — completed

- `Vehicle` (unique registration, type, ownership, status, rider/hub
  assignment, insurance/fitness/tax/registration expiry, odometer, notes,
  documents), `VehicleAssignment` history and `VehicleMaintenance` logs.
- Admin-managed writes; hub/operations/support read. Riders can read their
  assigned vehicle.
- Admin web `/fleet` manages vehicles, assignment, maintenance and stats;
  rider mobile `/vehicle` shows the assigned vehicle, documents and service
  dates.
- API: `/api/v1/vehicles` (CRUD, stats, assign/unassign, maintenance,
  `GET /vehicles/my`). The API field is `modelName` (not `model`).

## 2i. Recurring pickup schedules — completed

- `PickupSchedule` supports daily, weekly and monthly schedules with weekday or
  day-of-month selection, time slot, start/end date, pause/resume/cancel and run
  counters.
- Scheduler creates a normal `PickupRequest` when due, so rider assignment,
  scanning, completion and tracking stay unchanged.
- Automation: `automation.recurringPickups` (default on).
- API: `/api/v1/pickups/schedules` CRUD + status.
- Merchant web `/pickups/recurring`; merchant mobile `/pickups/recurring`.

## 2j. Persistent recipient delivery preferences — completed

- `DeliveryPreference` stores safe place, property photo, neighbour consent,
  preferred pickup shop, default instructions, notification channels and
  language per user.
- API: `GET/PUT /api/v1/customer/delivery-preferences`.
- Applied automatically to new customer and merchant bookings; explicit booking
  fields always win. Pickup-shop defaults are only used when the shop is active
  and in the recipient's district.
- Customer web Settings and customer mobile Profile expose the editor.
- See `docs/DPD_FEATURE_MATRIX.md` for the full requested-feature mapping.

## 2k. Merchant contracts, credit and CRM — completed

- `MerchantContract`, `RateCard` and `CrmActivity` models; merchant credit
  fields (`creditHold`, `creditHoldReason`, `parentMerchantId`,
  `accountManagerId`).
- API: `/api/v1/contracts` CRUD/status/renew/stats, rate-card CRUD/archive/
  duplicate, merchant credit summary and hold control, CRM timeline, and
  merchant self-service `/contracts/me/*`.
- `CREDIT` is now a parcel payment method, gated in the booking transaction by
  the merchant's contract, credit limit, hold flag and exposure (unpaid
  invoices + unbilled credit parcels). Approved bookings use
  `deliveryChargePaymentMethod: 'CREDIT'`, `deliveryChargeStatus:
  'PENDING_INVOICE'` and `creditContractId`.
- Active contracts sync their rate card into `MerchantPricing`, applying the
  card/contract discount and minimum charge, so existing quote and booking
  pricing picks it up unchanged. Synced rows are tagged `source: RATE_CARD`;
  termination, expiry or card archival removes them and leaves manual pricing
  intact.
- UI: admin Contracts & Credit page, merchant-detail Contract/CRM tabs,
  merchant portal `/contracts`, merchant mobile Contract & credit screen.
- Tests: `tests/integration/contracts-credit.test.ts` (contract activation and
  pricing sync, credit booking, limit breach, credit hold, CRM, RBAC).
- See `docs/DPD_FEATURE_MATRIX.md` for the full requested-feature mapping.

## 3. API surface already available

### Identity & accounts

- Auth login/refresh/logout/me, OTP, password reset, sessions, 2FA.
- Users CRUD, roles, granular permissions, activity.
- Customer/merchant/rider profiles, KYC documents, stores, staff, wallet.
- Merchant contracts create/list/detail/update/status/renew/stats, rate-card
  create/list/update/archive/duplicate, merchant credit summary/hold control,
  CRM activity create/update/timeline, merchant self-service contracts/credit.

### Parcel & delivery

- Parcel create/list/detail/update/cancel/label/timeline/scans/tracking/review.
- Bulk create, CSV/XLSX import, merge/split, address resolution.
- Delivery queue, assign/auto-assign/reassign, accept/start/OTP/confirm/fail,
  reattempt, return after max attempts.
- Locker origin/destination bookings, locker payments, kiosk access.

### Pickups, hubs, returns

- Pickup request create/list/assign/accept/reject/attempt/scan/complete/cancel/
  reschedule, auto-assign sweep.
- Hub CRUD, inventory, inbound/outbound/sort scans, scan photos, manifests,
  dispatch/receive/verify, COD summary, transfers.
- Returns list/create/approve/reject/assign/scan/process/cancel.
- Exceptions list/assign/resolve/dismiss and SLA monitoring.
- Pickup shops CRUD/stats/nearby, stock, intake/outbound/collection scans,
  collect with hashed code and COD guard, staff directory.
- Parcel claims create/list/detail/stats/review/decide/settle/cancel.
- Vehicles CRUD/stats/assign/unassign/maintenance, rider `GET /vehicles/my`.
- Merchant address book CRUD/default/usage and end-of-day manifest CSV.

### Finance

- Settlements create/list/approve/process/partial pay/payout batch/disputes.
- Payments initiate/list/approve/reject/execute/webhooks.
- Refunds create/list/approve/reject/process.
- Merchant wallets list/summary/top-up/adjust/transactions.
- Rider wallets, withdrawals, cash ledger, COD deposits.
- Invoices generate/bulk/send/remind/mark overdue/PDF/HTML.
- Expenses, reconciliation, commission rules, revenue/COD/tax/financial/gateway
  reports.

### Platform

- Notifications inbox/preferences/templates; push registration.
- Audit log, system settings, app config, uploads.
- Reports KPI/parcel/rider/merchant/hub/failed/returns/COD, CSV/XLSX/PDF export.
- Address hierarchy/search/suggest/resolve/zones/service points/holidays/
  working hours.
- Maps geocode/reverse/route/ETA/optimize.
- Global search, automations, integrations/SMS/webhooks.

## 4. Automations already in the platform

Registry: `src/core/automation/index.ts`.

| Automation | Default | What it does |
|---|---|---|
| Auto-create pickup requests | on | Creates/groups pickups for store bookings |
| Duplicate order check | on | Blocks duplicate active merchant order IDs |
| Wallet-first payment | on | Charges wallet for API bookings without a payment method |
| Auto-assign pickup riders | off | Best-match pickup rider with service-area scoring |
| Auto-create delivery tasks | off | Creates assignments when parcels reach destination hub |
| Auto-assign delivery riders | off | Best-match delivery rider |
| Auto-create hub transfer manifests | off | Groups sorted parcels for destination hubs |
| Auto-reassign unaccepted tasks | on | Reassigns rejected/timed-out tasks |
| Stale pickup auto-cancel | on | Cancels unassigned pickups after grace period |
| COD deposit reminders | on | Reminds riders holding cash |
| Auto-reattempt failed deliveries | on | Schedules retries |
| Auto-return after max attempts | on | Creates return request when attempts exhaust |
| Customer/merchant notifications | on | Lifecycle notifications across channels |
| Post-delivery feedback requests | on | Requests ratings after delivery |
| Negative feedback alerts | on | Raises exception on low rating |
| SLA & delay monitoring | on | Overdue pickups/deliveries, hub aging |
| Daily operations reports | on | Generates/delivers daily reports |
| Automatic settlement cycles | off | Daily/weekly/monthly settlements |
| Merchant webhooks | on | Emits shipment lifecycle events |

Admin mobile now exposes this registry (`apps/admin/src/app/automations.tsx`):
enable/disable, inspect settings, run now, and recent execution history.
Web admin already has the full automations page.

## 5. Recommended next automations

Priority order:

1. **KYC/document expiry reminders** — merchant/rider documents and vehicle
   insurance/licence expiry; raise exceptions and notify the owner.
2. **Address-quality exceptions** — parcels that failed area resolution or use
   an out-of-network area; suggest the closest valid area and notify ops.
3. **Low wallet / COD-limit alerts** — merchant wallet below threshold, COD
   limit nearly exhausted, rider COD liability above threshold.
4. **Manifest SLA automation** — auto-dispatch created manifests after cutoff,
   auto-escalate received-but-not-verified manifests.
5. **Locker balancing** — flag lockers above 85% occupancy and suggest the
   nearest locker with free compartments.
6. **Pickup slot capacity** — replace client hard-coded slots with availability
   APIs and auto-reschedule when a slot is full.
7. **Recurring pickups** — weekly/daily pickup schedules for merchants.
8. **Rider radius matching** — use `deliveryRadiusKm` and coordinates in
   `pickBestRider` instead of only city/district/postal text.

## 6. Remaining functional/API gaps

### P0 — production blockers

- [ ] Redeploy `dist` and the API. `npm run build` now includes
  `/address/suggest`.
- [ ] Configure external credentials: payment/Bangla QR, SMS, FCM/APNs, SMTP,
  Cloudinary, production Mongo/Redis.
- [ ] Rebuild native apps for `react-native-webview` and the new address UI.

### P1 — high-value product work

- [ ] Customer scheduled/recurring pickups and return pickup address.
- [ ] Bulk pickup assign/auto-assign and one-off alternate pickup address.
- [ ] Admin/service point/zone/holiday/working-hours UI (backend exists).
- [ ] Service-point search by area/nearby on the tracking site (basic area
  filter added; map/nearby can follow).
- [ ] Customer/rider/support ticket attachment uploads.
- [ ] Customer hub booking: nearest-hub search by area.
- [ ] Rider radius/Haversine matching and manual assignment guardrails.
- [ ] Customer parcel update path: drop unvalidated hierarchy IDs when the
  address fails resolution, matching the create path.
- [ ] Address aliases for divisions/districts/upazilas/thanas and more
  neighbourhood aliases (currently only two area aliases).
- [ ] Stable address seed IDs (upsert by code) so stored `deliveryArea`
  snapshots survive a reseed.
- [ ] Pickup shop staff mobile app (web portal exists; staff currently use the
  portal) and pickup-shop push deep links in a native app.
- [ ] Claim evidence upload UI and multi-step claim wizard on mobile.
- [ ] Vehicle maintenance reminders (insurance/fitness/tax expiry automation
  listed in section 5).
- [ ] Merchant pickup-shop redirect defaults (shop selection by district is
  validated, but no saved preferred shop yet).

### P2 — polish

- [ ] Bulk approve settlements/refunds/payments.
- [ ] Rider wallet adjustment in finance/admin.
- [ ] Ticket macros/quick replies, bulk assignment.
- [ ] Marketing/tracking Bangla localization.
- [ ] Scheduled report UI and automation-rule editor on mobile.
- [ ] Address suggestion metrics (empty rate, geocoding rate, selection-to-
  booking conversion).

## 7. Verification

- Backend typecheck: passing.
- Backend tests: **53 files / 468 tests passing** (includes pickup shops,
  delivery options, address book/EOD, claims, vehicles, recurring pickups,
  delivery preferences and the admin full-hierarchy endpoint).
- Address unit tests: 41 passing.
- Mobile: all 9 workspaces typecheck.
- Web: all 23 workspace typecheck tasks pass.
- `docs/ADDRESS_SUGGESTIONS.md` documents address autocomplete.
- `docs/RECEIVER_IDENTITY.md` documents receiver history and booking confirmation.
- Every web panel and mobile app self-service profile editor uses `PUT /auth/me`;
  password changes use `POST /auth/password/change`.

## 8. Environment / deployment notes

- Set `EXPO_PUBLIC_API_URL` before building mobile apps. The shared config now
  reads `process.env.EXPO_PUBLIC_*` statically so Expo actually inlines the
  values.
- `node dist/index.js` deployments need `npm run build` after backend changes.
- `CORS_ORIGINS` must include every web origin and Vercel preview origin.
- Geocoding is disabled unless `GEOCODING_PROVIDER` and credentials are set;
  local address suggestions and resolution work without it.
