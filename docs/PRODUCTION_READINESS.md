# Production readiness — full courier lifecycle

This document maps every requirement in the courier automation specification to
the running implementation, the admin configuration that controls it, and the
verification performed. It is the go-live reference for operations and QA.

## Verification status

| Gate | Result |
| --- | --- |
| Node runtime | 22.14.0 (requires `>=22.0.0`) |
| `npm run typecheck` | Pass |
| `npm test` | 273 tests / 31 files pass |
| COD → settlement integration | 2 tests pass (no double collect, handover, or settlement) |
| `npm run build` | Pass |
| `npm audit --omit=dev` | 0 vulnerabilities (backend and frontend) |
| Lint | Backend and frontend: 0 errors |
| Frontend typecheck | 21/21 workspace packages pass |
| Frontend build | 10/10 apps pass (Next 16 Turbopack + Vite 5) |
| MongoDB | Single-node replica set (`rs0`); transactions enabled |
| API framework | Fastify 5.12.8 (patched auth-bypass advisories) |
| Frontend | Next.js 16.4.6, React 18.3, React Router 7, Zod 4 |
| Validation | Zod 4.6.7 with native JSON Schema generation |
| Security libs | bcrypt 6, nodemailer 10.6, sharp 0.35 |

## Lifecycle coverage

### 1. Booking automation

| Requirement | Implementation |
| --- | --- |
| Unique AWB | `generateTrackingNumber()` + unique index on `parcels.trackingNumber` (`parcel.service.ts`) |
| Barcode / QR | `modules/parcel/services/barcode.service.ts`, label/PDF generation |
| Sender/receiver validation | Zod parcel validators + `AddressService` + phone normalization |
| Zone / delivery availability | `RateEngine`/`AddressService`; inactive or unavailable areas rejected |
| Delivery and COD charges | `QuoteEngine`/`RateEngine`, `pricing` module |
| Duplicate detection | `findExistingOrderByMerchantOrder`, gated by `automation.duplicateOrderCheck` |
| Booking invoice | `finance.service.generateInvoice` + `getInvoiceHtml/getInvoicePdf` (finance module) |
| Auto pickup request | `automation.autoCreatePickupRequests` (grouped by store + date) |
| Bulk Excel/CSV | `parseBulkFile`/`mapBulkTable`/`processBulkRows`, `.xlsx` and `.csv` |
| Merchant confirmation | `parcel.created` + `notification-dispatcher` |
| Invalid bookings blocked | Fastify schema + Zod + service guards; 400/422 responses |

### 2. Pickup automation

| Requirement | Implementation |
| --- | --- |
| Auto pickup tasks | Parcel booking creates/attaches a `PickupRequest` |
| Zone-based assignment | `rider-selection.service.ts` (`pickBestRider`), district/zone match |
| Availability + workload | Rider status, concurrent cap, daily cap (rider-specific or global) |
| Rider notification | `pickup.assigned` event → notification dispatcher |
| Accept / reject | `pickupService.acceptTask`, `rejectTask` |
| Auto reassignment | `automation.autoReassignUnacceptedTasks`, scheduler `*/5` |
| Attempts + failure reasons | `PickupRequest.attempts[]`, `recordAttempt` |
| Status after pickup | `pickupService.complete`/`scanBarcode` → `PICKED_UP` |
| Merchant notification | `pickup.completed` event |
| Rescheduling | `reschedulePickup` with `rescheduleCount` history |

### 3. Rider assignment automation

| Requirement | Implementation |
| --- | --- |
| Pickup + delivery assignment | `pickup.autoAssignPickup` / `delivery.autoAssignDelivery` |
| Zone matching | Hub, district and configured `DeliveryZone` districts |
| Availability check | `AVAILABLE_RIDER_STATUSES` (ONLINE/BUSY/ON_DELIVERY) |
| Workload / capacity | `countRiderWorkload`; per-rider caps fall back to admin global caps |
| Duplicate assignment prevention | Atomic assignment guards; active-task counts; `assignedRider` checks |
| Reassign unavailable riders | Sweeps + `autoReassignUnacceptedTasks` |
| Rider notifications | `pickup.assigned`, `delivery.assigned` |
| Manual assign/reassign | `assign`, `reassignDelivery` (authorized roles, audit) |
| Rider performance | `getRiderReport`, rider totals, dashboard |

Admin caps: `automation.pickupDailyLimit`, `automation.deliveryDailyLimit`,
`automation.maxConcurrentDeliveries` (per-rider values override them).

### 4. Hub receiving automation

| Requirement | Implementation |
| --- | --- |
| Barcode receiving | `hubService.scanInbound` |
| AWB validation | Existence and status checks; unknown parcels rejected |
| Duplicate scans | `ScanHistory` + `DUPLICATE_SCAN` exception |
| Wrong-hub scans | `WRONG_HUB_SCAN` exception |
| Location + status update | `currentHubId`, `ARRIVED_HUB`, tracking event |
| Staff + time | `ScanHistory.scannedBy`, timestamps |
| Missing / unexpected alerts | Manifest reconciliation (`MISSING_PARCEL`), wrong-hub/excess detection |
| Movement history | `TrackingEvent`, `ScanHistory`, `ManifestParcel` |

### 5. Sorting automation

| Requirement | Implementation |
| --- | --- |
| Destination hub / zone | Parcel routing fields + hub/district lookup |
| Hub / zone sorting lists | Hub inventory and reporting endpoints |
| Group by destination | Manifest creation groups parcels by destination hub |
| Incorrect sorting | Wrong-hub and duplicate-sort exceptions |
| Staff notification | `exception.created` → hub managers |
| Status update | `hubService.sortParcels` → `SORTED` + tracking event |

### 6. Bag & manifest automation

| Requirement | Implementation |
| --- | --- |
| Bag/manifest IDs | `Manifest.manifestNumber` (`MF-…`), unique index |
| Barcodes / printable manifest | Manifest schema + PDF/reporting services |
| Add parcels | `ManifestService.create`; source-hub ownership enforced |
| Parcel count / weight | Server-computed `totalParcels`, `totalWeight` |
| Duplicate parcel addition | Unique `(manifestId, parcelId)` index |
| Validate before close | Dispatch blocked until verification rules pass |
| Dispatch / receiving | `dispatch` → `IN_TRANSIT` + events; `receive`/`verify` reconciliation |
| Missing / excess alerts | `MANIFEST_MISMATCH`, `MISSING_PARCEL` exceptions |
| No unverified dispatch | Business-rule guard in manifest service/routes |

### 7. Hub transfer automation

| Requirement | Implementation |
| --- | --- |
| Transfer requests + manifests | `automation.autoCreateHubTransfers` groups sorted parcels into manifests; manual create also supported |
| Source/destination tracking | `sourceHubId`, `destinationHubId`, movement events |
| Incoming-hub notification | `manifest.dispatched` event → destination hub managers/operators |
| Dispatch + receiving confirmation | `ManifestService.dispatch`, `receive`, `verify` |
| Delayed transfers | `sla.dispatchHours` and aging sweep |
| Missing parcels | Manifest reconciliation + exceptions |
| Exception reports | `exceptions` module and reports |

### 8. Delivery automation

| Requirement | Implementation |
| --- | --- |
| Auto delivery tasks | `automation.autoCreateDeliveryTasks`; created on destination arrival |
| Auto assignment | `automation.autoAssignDeliveryRiders` + sweep |
| Rider notification | `delivery.assigned` |
| Customer notification | `parcel.out_for_delivery` |
| Accept task | `acceptDelivery` |
| OTP verification | Mandatory OTP; admin override only with written reason (audited) |
| Recipient / time / rider | `DeliveryAssignment` + parcel fields |
| GPS | `latitude`/`longitude` on delivery confirmation |
| Photo / signature proof | `photo`, `signature` fields |
| Status → DELIVERED | Transactional confirmation |
| COD collection | `codService.collect` at delivery (single collection) |
| Merchant notification | `parcel.delivered` |
| Proof of delivery | Delivery record + tracking history |

### 9. Failed delivery automation

| Requirement | Implementation |
| --- | --- |
| Attempt recording | `DeliveryAssignment.deliveryAttempts`, parcel counter + tracking event per attempt |
| Mandatory reason | `failDelivery` requires a reason |
| Attempt number | Incremented atomically |
| Merchant/customer notification | `parcel.failed_delivery` |
| Reattempts | `automation.autoReattemptFailedDeliveries`, `reattemptDelayHours` |
| Manual reschedule | `scheduleRedelivery` |
| Attempt limit | `automation.maxDeliveryAttempts` |
| Auto return | `automation.autoReturnAfterMaxAttempts` creates `ReturnRequest` |
| Full history | Attempt records + tracking events |

### 10. RTO automation

| Requirement | Implementation |
| --- | --- |
| Return request creation | Max-attempt auto-return, customer/merchant requests |
| Reasons | `ReturnRequest.reason` (enum + notes) |
| Return tasks / rider | `ReturnsService.assign` + `return.assigned` event |
| Movement + hub receiving | Return scan/process flow and tracking |
| Return manifests | Hub manifest transfer with return parcels |
| Merchant notifications | `return.created` / status events |
| Merchant return delivery | Return processing tasks |
| Receiving confirmation + proof | `ReturnsService.process`/scan + proof fields |
| Return charges | `automation.returnChargeAmount`, `ReturnRequest.returnCharge`, settlement deduction |
| Status updates | `RETURN_REQUESTED` → `RETURN_IN_TRANSIT` → `RETURNED` |

### 11. COD collection automation

| Requirement | Implementation |
| --- | --- |
| COD at booking | `parcel.codAmount` (server-authoritative) |
| Collection after delivery | `codService.collect`; amount must match parcel |
| Rider-wise records | `RiderDeposit` + `rider_deposits` indexes |
| Rider cash balance | `RiderWallet.codBalance` liability ledger |
| Duplicate prevention | Atomic parcel `codStatus` claim inside transaction |
| Rider cash reports | `CASH_HANDOVER`, `COD_DAILY` reports |
| Mismatch detection | `COD_MISMATCH` exception |
| Accounts notification | `cod.deposit_submitted`, `cod.mismatch` events |
| Transaction history | `RiderWalletTransaction`, `RiderDeposit` |

### 12. Rider cash handover automation

| Requirement | Implementation |
| --- | --- |
| Rider submits cash | `codService.deposit` (`COLLECTED` → `DEPOSIT_PENDING`) |
| Handover record | `RiderDeposit` with number, amount, method, time |
| Accounts verification | `codService.verify` → `DEPOSITED` |
| Collected vs actual | Deposit cannot exceed rider COD balance; parcel ownership checked |
| Shortage / excess alerts | `COD_MISMATCH`, deposit validation |
| Outstanding balances | `getCashHandoverReport.outstandingByRider` |
| Manager notification | `cod.deposit_submitted` to hub managers + finance |
| Complete history | Deposit status timeline + audit log |

### 13. Merchant settlement automation

| Requirement | Implementation |
| --- | --- |
| Payable calculation | `SettlementService.calculateSettlement` |
| Delivery charge deduction | Included in net amount |
| Return charge deduction | `returnCharges` from authorized returns |
| Adjustments | `SettlementAdjustment` with mandatory reason |
| Statement | Settlement record + `SettlementParcel` rows + invoice generator |
| Daily/weekly/monthly | `automation.settlementCycle` |
| Partial settlements | Adjustment/partial support in settlement service |
| Merchant notification | `settlement.created` |
| Payment reference | `paymentReference`, `paymentMethod` |
| Confirmation | `approve`, `process`, `markPaid` (roles + audit) |
| Paid notification | `settlement.paid` |
| Outstanding report | `SETTLEMENT` report (`totalPending`, `byMerchant`) |
| Duplicate prevention | Unique `(merchantId, periodStart, periodEnd)` + transactional parcel stamping |

Settlement includes only delivered parcels with `codAmount > 0` and
`codStatus = DEPOSITED`, so cash handover precedes merchant payout.

### 14. Merchant automation

| Requirement | Implementation |
| --- | --- |
| Dashboard + statuses | Merchant portal APIs, live parcel/settlement data |
| Invoices | Invoice generator / reports |
| COD / settlement / return reports | `COD_DAILY`, `SETTLEMENT`, `RETURN` report types |
| Status notifications | `parcel.*`, `pickup.*`, `return.*` events |
| Failed/completed delivery notices | `parcel.failed_delivery`, `parcel.delivered` |
| Settlement availability | `settlement.created` |
| Merchant-specific pricing | Merchant pricing rules / quote engine |
| Notification preferences | `NotificationPreference` per user/merchant |
| API + webhooks | `/api/v1` API keys, outbox webhook dispatcher |

### 15. Customer notification automation

| Requirement | Implementation |
| --- | --- |
| Booking / pickup / dispatch / arrival | `parcel.created`, `pickup.completed`, `parcel.dispatched`, `parcel.hub_arrival` |
| Out for delivery | `parcel.out_for_delivery` |
| Delivered / failed / OTP / return | `parcel.delivered`, `parcel.failed_delivery`, delivery OTP SMS, `return.*` |
| Feedback request | `automation.customerFeedback` sweep |
| Bangla + English | `core/i18n/notification-catalog.ts`, `sms/templates/sms-templates.ts`, `User.language` |
| SMS / email / WhatsApp / in-app | Notification worker providers + in-app records |
| Duplicate prevention | Atomic claim (`PENDING`/`FAILED` → `SENDING`), dedupe keys |
| Delivery history | `Notification` collection + `notification_delivery_total` metrics |
| Retry | Exponential backoff (2/4/8 min), max 3 attempts |

### 16. SLA & delay monitoring automation

| Requirement | Implementation |
| --- | --- |
| Pickup / delivery deadlines | `slaPickupDueAt`, `slaDeliveryDueAt`, `sla.monitor` |
| Dispatch deadline | `sla.dispatchHours` sweep |
| Hub processing / stuck | `sla.hubStuckHours` sweep |
| Return deadline | `sla.returnHours` sweep |
| Overdue + aging alerts | `DELAYED_SHIPMENT` exceptions, `sla.breached` event |
| Supervisor/manager escalation | `exception.created` → hub managers; `sla.breached` → admins |
| Daily SLA report | `OVERDUE_SHIPMENTS` report type |
| Branch/rider SLA performance | `OVERDUE_SHIPMENTS.byHub` / `byRider`, `RIDER`/`HUB` reports |

Admin settings: `sla.pickupHours`, `sla.deliveryHours`, `sla.hubStuckHours`,
`sla.agingWarnHours`, `sla.dispatchHours`, `sla.returnHours`.

### 17. Shipment exception automation

| Requirement | Implementation |
| --- | --- |
| Missing parcels | `MISSING_PARCEL` on manifest verification |
| Duplicate scans | `DUPLICATE_SCAN` |
| Wrong-hub scans | `WRONG_HUB_SCAN` |
| Delayed shipments | `DELAYED_SHIPMENT` from SLA monitor |
| Manifest mismatches | `MANIFEST_MISMATCH` |
| Failed transfers | Manifest reconciliation + `DELAYED_SHIPMENT` |
| COD mismatches | `COD_MISMATCH` |
| Exception records | `OperationException` with dedupe/occurrence count |
| Assign to staff | `exceptionService.assign` |
| Supervisor notification | `exception.created` event |
| Resolution tracking | OPEN → ASSIGNED → RESOLVED/DISMISSED with mandatory note/reason |
| History | Exception fields + audit log |

### 18. Customer feedback automation

| Requirement | Implementation |
| --- | --- |
| Post-delivery request | `feedback.requests` sweep (`automation.customerFeedback`) |
| Ratings + delivery experience | `ParcelReview` (rating/comment) |
| Complaints | Support tickets linked to parcels |
| Negative-feedback alert | `automation.feedbackAlerts` + `feedbackAlertMaxRating` |
| Rider/branch CSAT | Review aggregation + rider/hub reports |

### 19. Daily operations reports automation

All report types are available for on-demand and scheduled runs at
`/api/v1/reports` and `/api/v1/reports/scheduled`:

`PARCEL`, `PICKUP`, `RIDER`, `MERCHANT`, `HUB`, `FINANCE`,
`FAILED_DELIVERY`, `RETURN`, `COD_DAILY`, `CASH_HANDOVER`, `SETTLEMENT`,
`PENDING_SHIPMENTS`, `OVERDUE_SHIPMENTS`.

The scheduler runs due reports hourly and sends them to the configured
recipients (email HTML + attachment where supported); `automation.dailyReports`
gates the sweep.

### 20. Automation management

| Requirement | Implementation |
| --- | --- |
| Enable/disable automations | `AUTOMATIONS` registry + `PATCH /api/v1/automations/:key` |
| Configure rules/limits | Settings module validates numeric/string values |
| Pickup/delivery limits | Rider caps + global `pickupDailyLimit` / `deliveryDailyLimit` / `maxConcurrentDeliveries` |
| SLA durations | `sla.*` settings |
| Notification preferences | User/merchant preferences + provider settings |
| Auto rider assignment | `autoAssignPickupRiders`, `autoAssignDeliveryRiders` |
| Reattempt limits | `maxDeliveryAttempts`, `reattemptDelayHours` |
| Return policy | `autoReturnAfterMaxAttempts`, `returnChargeAmount` |
| Settlement schedules | `settlementCycles`, `settlementCycle` (DAILY/WEEKLY/MONTHLY) |
| Execution history | `AutomationRun` records (`recordRun`) |
| Failed tasks + retry | Admin → Automations (`retry`) |
| Pause temporarily | Admin → Pause/Resume |
| Audit history | `auditService` + automation run records |

### 21. Business-rule guards

| Rule | Guard |
| --- | --- |
| No duplicate AWB | Unique index + generator retry |
| No duplicate pickup/delivery tasks | Atomic assignment and active-task checks |
| No unverified dispatch | Pre-dispatch verification of every parcel (source hub + dispatchable state) |
| No manifest count mismatch closure | Reconciliation blocks verify/dispatch |
| No delivery without verification | OTP mandatory; admin override requires reason + audit |
| No double COD | Transactional `codStatus` claim |
| No double settlement | Unique period index + transactional parcel stamping |
| No deletion of financial records | Soft status transitions; audit trail |
| No unauthorized status override | RBAC + `authorize` + audit actions |
| Complete movement/task/COD/handover history | Tracking, assignment, deposit and audit collections |
| Branch/merchant/role scoping | Actor hub/merchant filters across services |
| Manual overrides with reasons | Override reason required and audited |
| Configurable limits/schedules | `AUTOMATIONS` registry + settings validation |

## Admin configuration keys

| Key | Default | Purpose |
| --- | --- | --- |
| `automation.autoCreatePickupRequests` | on | Create pickup requests on booking |
| `automation.duplicateOrderCheck` | on | Reject duplicate merchant order IDs |
| `automation.autoAssignPickupRiders` | off | Assign pickup riders automatically |
| `automation.pickupDailyLimit` | 20 | Global daily pickup cap per rider |
| `automation.pickupAcceptTimeoutMinutes` | 60 | Reassign after no acceptance |
| `automation.autoCreateDeliveryTasks` | off | Create delivery tasks at destination hub |
| `automation.autoAssignDeliveryRiders` | off | Assign delivery riders automatically |
| `automation.deliveryDailyLimit` | 20 | Global daily delivery cap per rider |
| `automation.maxConcurrentDeliveries` | 10 | Global concurrent delivery cap |
| `automation.deliveryAcceptTimeoutMinutes` | 120 | Reassign after no acceptance |
| `automation.autoReassignUnacceptedTasks` | on | Sweep rejected/unaccepted tasks |
| `automation.reassignMaxAttemptsPerTask` | 3 | Reassignment attempts |
| `automation.autoCreateHubTransfers` | off | Group sorted parcels into transfer manifests |
| `automation.hubTransferBatchSize` | 50 | Parcels per auto transfer manifest |
| `automation.autoReattemptFailedDeliveries` | on | Schedule delivery reattempts |
| `automation.maxDeliveryAttempts` | 3 | Attempts before return |
| `automation.reattemptDelayHours` | 24 | Reattempt delay |
| `automation.autoReturnAfterMaxAttempts` | on | Create return at attempt limit |
| `automation.returnChargeAmount` | 0 | Default return charge |
| `automation.notifications` | on | Outbound notifications |
| `automation.customerFeedback` | on | Post-delivery feedback requests |
| `automation.feedbackDelayMinutes` | 30 | Feedback delay |
| `automation.feedbackAlerts` | on | Negative-feedback exceptions |
| `automation.feedbackAlertMaxRating` | 2 | Alert threshold |
| `automation.slaMonitoring` | on | SLA sweep |
| `sla.pickupHours` | 24 | Pickup deadline |
| `sla.deliveryHours` | 72 | Delivery deadline |
| `sla.hubStuckHours` | 24 | Hub processing deadline |
| `sla.agingWarnHours` | 12 | No-progress warning |
| `sla.dispatchHours` | 12 | Dispatch deadline |
| `sla.returnHours` | 72 | Return workflow deadline |
| `automation.dailyReports` | on | Scheduled report sweep |
| `automation.dailyReportHourUtc` | 2 | Report hour |
| `automation.settlementCycles` | off | Automatic settlements |
| `automation.settlementCycle` | MONTHLY | DAILY / WEEKLY / MONTHLY |
| `automation.webhooks` | on | Merchant webhooks |

## Go-live checklist

1. **Runtime + dependencies**
   - Deploy on Node 22 (`npm ci`, `npm run build`, `npm start`).
   - `npm audit --omit=dev` must stay at 0 vulnerabilities.
2. **Database**
   - Provision MongoDB 7 as replica set `rs0`.
   - For an existing standalone volume, run `rs.initiate(...)` and wait for
     PRIMARY before starting the API.
   - Confirm `db.settlements.getIndexes()` includes the unique
     `(merchantId, periodStart, periodEnd)` index; clean duplicates first.
3. **Secrets**
   - Set strong values for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`,
     `ENCRYPTION_KEY`, `PAYMENT_WEBHOOK_SECRET`, `METRICS_TOKEN`.
   - Rotating JWT/encryption keys invalidates sessions and encrypted data
     respectively; plan a maintenance window and re-encryption migration.
4. **Edge + portals**
   - Set `CORS_ORIGINS` to every portal origin.
   - Build portals with production `NEXT_PUBLIC_*` / `VITE_*` URLs, then start
     `docker compose -f docker-compose.yml -f docker-compose.frontend.yml up -d`.
   - Point DNS at the edge for each hostname in
     `docker/nginx/sites/portals.conf`.
5. **Operations**
   - Enable the backup profile (`docker compose --profile backup up -d backup`)
     and copy archives off-host.
   - Load `k8s/monitoring/prometheus-rules.yaml`; confirm alerts reach the
     on-call channel.
   - Verify `GET /health`, `/ready`, `/live`, and authenticated `/metrics`.
6. **Functional smoke test (staging)**
   - Create a merchant order → confirm pickup request and AWB.
   - Assign/accept pickup → scan at hub → sort → manifest → dispatch → receive.
   - Create delivery task → OTP delivery with COD → merchant notification.
   - Verify COD `COLLECTED` → rider deposit → finance verify `DEPOSITED`.
   - Run settlement → approve → mark paid; confirm no duplicate for the period.
   - Force a failed delivery to the limit → confirm RTO + return charge.
   - Submit feedback and confirm negative-feedback exception.
7. **Admin setup**
   - Review every key in the table above; enable only the automations the
     operation is ready for (auto-assignment defaults to off).
   - Configure SLA durations, reattempt limits, return charges and settlement
     cycle.
   - Create at least one scheduled report per daily report type.

## UX coverage

The admin, merchant, rider, hub, customer/tracking, finance and support portals
include the A–F experience upgrades: command center, role-scoped global search
(`Ctrl/Cmd+K`), accessible dialogs, dark mode, Bangla/English navigation, saved
views and bulk actions, merchant onboarding and COD health, rider offline queue,
OTP keypad, cash ledger and Today’s Route, hub Dock & Dispatch board, delivery
preferences and live rider map, finance COD aging and reconciliation, and the
support negative-feedback queue. See [`docs/UX_UPGRADES.md`](UX_UPGRADES.md).

## Known upgrade notes

- **React 18.3** is supported by Next.js 16.4 but Next prints a deprecation
  warning (React 19 is required by Next 17). Plan the React 19 migration before
  upgrading Next again; every portal/framework already supports React 19
  (`@heroui/react`, `framer-motion` 12, React Router 7).
- **Next.js 16** uses Turbopack for production builds. All four Next apps build
  with `output: 'standalone'`; the Docker runtime path is
  `apps/<APP>/server.js`.
- **Zod 4** request schemas are converted with `z.toJSONSchema(..., { target:
  'draft-7', io: 'input' })`; do not reintroduce `zod-to-json-schema` (it
  silently returns an empty schema under Zod 4, which would disable validation).
- **Windows checkouts:** keep all text files UTF-8 without BOM. Turbopack fails
  with `invalid utf-8 sequence` / `package.json is not parseable` on BOM or
  Windows-1252 files. Use `.editorconfig`/Prettier and avoid PowerShell
  `Set-Content -Encoding utf8` (it adds a BOM in Windows PowerShell 5.1).
