# Cross Cart Bangladesh API — Master Specification

This document is the canonical specification for the enterprise modules added
on top of the existing courier API (619 legacy operations documented at
`GET /docs` / `GET /docs/json` in development).

Base path: `/api/v1`  
Auth: `Authorization: Bearer <accessToken>` unless marked public.  
Merchant API keys: `X-API-Key: cc_...` (hashed at rest, shown once on creation).  
Pagination: `?page=1&limit=20`; list responses include `meta` with
`total, page, limit, totalPages, hasNext, hasPrev`.  
Success envelope: `{ success, message, data, timestamp, requestId }` (list
endpoints add `meta`). Errors: `{ success: false, message, code, errors?,
timestamp, requestId }`.

---

## 1. Access, Scope & RBAC

### 1.1 Scope model

Users carry optional scope fields. New JWTs include them and `authorize` /
route filters enforce them:

| Field | Meaning |
|---|---|
| `organizationId` | Organization Admin / organization-scoped staff |
| `franchiseId` | Franchise Admin / franchise-scoped staff |
| `branchId` | Branch Manager / branch staff |
| `hubId` | Hub Manager / hub staff |
| `scope` | `GLOBAL`, `ORGANIZATION`, `FRANCHISE`, `BRANCH`, `HUB`, `SELF` |

`SUPER_ADMIN` is always global. An `ADMIN` with no scope fields is global. Any
user with scope fields is restricted to documents matching those fields
(`src/core/utils/scope.ts`). Branch-scoped managers cannot read another
branch's data or another franchise's financials.

### 1.2 Roles

Legacy roles remain valid (`SUPER_ADMIN`, `ADMIN`, `MERCHANT`, `MERCHANT_STAFF`,
`CUSTOMER`, `RIDER`, `HUB_MANAGER`, `HUB_OPERATOR`, `FINANCE_MANAGER`,
`FINANCE_AGENT`, `SUPPORT_MANAGER`, `SUPPORT_AGENT`, `PICKUP_SHOP_MANAGER`,
`PICKUP_SHOP_STAFF`). New roles:

```text
ORGANIZATION_ADMIN · FRANCHISE_ADMIN · BRANCH_MANAGER · OPERATIONS_MANAGER
```

System access roles seeded automatically by the roles API:

```text
GLOBAL_ADMIN · ORGANIZATION_ADMIN · FRANCHISE_ADMIN · BRANCH_MANAGER
HUB_MANAGER · OPERATIONS_MANAGER · FINANCE_OFFICER · SUPPORT_AGENT
RIDER · MERCHANT · CUSTOMER
```

Effective permissions = base `ROLE_PERMISSIONS[role]` + active custom role
assignments + direct `UserPermission` grants. Custom role permissions are
merged into new access tokens at login and refresh.

### 1.3 Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/permissions` | Permission catalog grouped by module |
| POST | `/roles` | Create custom role (`code, name, scope, permissions[]`) |
| GET | `/roles` | List roles (system seeded first), pagination/search |
| GET | `/roles/:id` | Role details + assigned user count |
| PUT | `/roles/:id` | Update name/description/scope/permissions/isActive |
| DELETE | `/roles/:id` | Delete custom role (system roles blocked; active assignments block) |
| POST | `/roles/:id/permissions` | Add permissions to a role |
| PUT | `/roles/:id/permissions` | Replace role permissions |
| GET | `/users/:userId/roles` | Base role, assignments, scope and effective permissions |
| POST | `/users/:userId/roles` | Assign role with scope (`roleId`/`roleCode`, `organizationId`, `franchiseId`, `branchId`, `hubId`, `primaryRole?`) |
| DELETE | `/users/:userId/roles/:roleId` | Remove role assignment (`roleId` or `roleCode`) |

Validation: permission keys must exist in `SYSTEM_PERMISSIONS`; `GLOBAL_ADMIN`
can only be assigned by `SUPER_ADMIN`; organization admins cannot assign global
roles or roles outside their organization; role scope requires the matching
scope id.

---

## 2. Organizations

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/organizations` | Create organization (`name, code` required) |
| GET | `/organizations` | List organizations |
| GET | `/organizations/:id` | Details with parent/children/branches/franchises |
| PUT | `/organizations/:id` | Update organization |
| GET | `/organizations/:id/structure` | Hierarchy tree |
| GET | `/organizations/:id/users` | Users attached to organization |
| GET | `/organizations/:id/branches` | Organization branches |
| GET | `/organizations/:id/franchises` | Organization franchises |
| GET | `/organizations/:id/financial-summary` | Ledger credits/debits/net grouped by type |

Creation/update is limited to `SUPER_ADMIN`/`ADMIN` (organization admin can
read/update own organization). Duplicate `code` → 409.

---

## 3. Franchise Management

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/franchises` | Create franchise application (starts `PENDING`) |
| GET | `/franchises` | List with scope, status, search |
| GET | `/franchises/:id` | Details + counts + active commission rule |
| PUT | `/franchises/:id` | Update profile/territory/commission rate |
| PATCH | `/franchises/:id/status` | `ACTIVE`, `SUSPENDED`, `PENDING`, `INACTIVE` |
| POST | `/franchises/:id/approve` | Approve `PENDING`/`REJECTED` → `ACTIVE` |
| POST | `/franchises/:id/reject` | Reject application with `reason` |
| GET | `/franchises/:id/branches` | Assigned branches |
| POST | `/franchises/:id/branches` | Assign branch (`branchId`) — links branch & organization |
| GET | `/franchises/:id/commission` | Current rule + commission totals |
| PUT | `/franchises/:id/commission` | New commission rule (`ratePercent 0..100`, `fixedFee`, `tiers[]`, `effectiveFrom`) |
| GET | `/franchises/:id/settlements` | Paginated franchise settlements |
| POST | `/franchises/:id/settlements` | Create settlement for period (`periodStart`, `periodEnd`, optional `grossAmount`) |
| POST | `/franchises/:id/settlements/:settlementId/approve` | Approve pending settlement and post ledger |
| GET | `/franchises/:id/ledger` | Paginated ledger + `summary` credits/debits/net |
| GET | `/franchises/:id/performance` | Branches, staff, riders, parcels, transfers, settlements |
| GET | `/franchises/:id/documents` | Agreement/KYC document records |
| POST | `/franchises/:id/documents` | Add document record (`title`, `url`, `type`) |

Settlement math: `commission = gross * ratePercent / 100 + fixedFee`,
`netPayable = gross - commission`. Approval posts two append-only ledger
entries: `FRANCHISE_SETTLEMENT` CREDIT (gross) and `COMMISSION` DEBIT
(commission, if > 0).

---

## 4. Branch Management

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/branches` | Create branch (`name, code`; org/franchise/hub optional but validated) |
| GET | `/branches` | List (default excludes `ARCHIVED`) |
| GET | `/branches/:id` | Details + staff/riders/parcels/transfers counts |
| PUT | `/branches/:id` | Update branch |
| PATCH | `/branches/:id/status` | `ACTIVE`, `SUSPENDED`, `INACTIVE` |
| DELETE | `/branches/:id` | Archive branch (soft delete, deactivates staff) |
| GET | `/branches/:id/staff` | Staff with user summary |
| POST | `/branches/:id/staff` | Assign user (`userId, designation?, role?`) |
| DELETE | `/branches/:id/staff/:userId` | Remove staff assignment |
| GET | `/branches/:id/riders` | Riders attached via user.branchId or staff |
| GET | `/branches/:id/parcels` | Parcels where branch is origin/current |
| GET | `/branches/:id/cod` | Handover totals by status, outstanding rider cash, latest reconciliation |
| GET | `/branches/:id/ledger` | Branch ledger + summary |
| GET | `/branches/:id/performance` | Parcels, delivery rate, transfers, COD, staff/riders |
| GET | `/branches/:id/working-hours` | Working hours |
| PUT | `/branches/:id/working-hours` | Replace working hours (`workingHours` array/object) |

Archive is a soft delete and is idempotent-safe (second archive → 400).

---

## 5. Inter-Branch Transfer & Logistics

Transfer statuses: `DRAFT → VERIFIED → IN_TRANSIT → RECEIVED`,
`PARTIALLY_RECEIVED`, `DISCREPANCY`, `CANCELLED`.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/transfers` | Create draft (`fromType/fromId`, `toType/toId` BRANCH/HUB, optional `parcelIds`) |
| GET | `/transfers` | List with parcel/received counts |
| GET | `/transfers/manifest` | Manifest list |
| GET | `/transfers/:id` | Transfer details |
| POST | `/transfers/:id/parcels` | Add parcels to `DRAFT` (`parcelIds[]`/`parcelId`) |
| DELETE | `/transfers/:id/parcels/:parcelId` | Remove parcel from `DRAFT` |
| POST | `/transfers/:id/verify` | Verify loaded parcels (`DRAFT` → `VERIFIED`) |
| POST | `/transfers/:id/dispatch` | Dispatch (`VERIFIED` → `IN_TRANSIT`); updates parcel status + tracking |
| POST | `/transfers/:id/receive` | Receive (`IN_TRANSIT` → `RECEIVED`/`DISCREPANCY`/`PARTIALLY_RECEIVED`), optional `receivedParcelIds`, `shortages`, `damaged` |
| POST | `/transfers/:id/shortage` | Report missing parcel (`parcelId, note?`) |
| POST | `/transfers/:id/damage` | Report damaged parcel (`parcelId, note?`) |
| GET | `/transfers/:id/timeline` | Handover audit timeline |
| GET | `/transfers/:id/manifest` | Transfer with parcel snapshots and weight/COD totals |

Rules: terminal parcels (`DELIVERED`, `CANCELLED`, `RETURNED`) cannot be added;
dispatch only updates non-terminal parcels and appends `DISPATCHED` tracking
events; receive appends `ARRIVED_HUB`; discrepancy items put parcels `ON_HOLD`
and append tracking events. Branch/hub scoped users only see transfers touching
their branch/hub.

---

## 6. Parcel Operational Control

Existing `/parcels` prefix; singular `/parcel` aliases are also registered for
the operational endpoints below.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/parcels/:id/reassign` | Reassign active delivery assignment or assign rider (`riderId, reason?`) |
| POST | `/parcels/:id/hold` | Set `ON_HOLD` with mandatory `reason`; records action + tracking event |
| POST | `/parcels/:id/release` | Release hold to previous (`status?`) status; records action + tracking event |
| GET | `/parcels/:id/actions` | Operational action history |

Terminal parcels cannot be held/reassigned. Hold/release are rejected when the
parcel is already on hold / not on hold.

---

## 7. Delivery Proof & Attempts

Plural `/deliveries` is canonical; `/delivery` aliases are registered.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/deliveries/:id/proof` | Proof of delivery (assignment id or parcel id): recipient, signature, photo, geo, OTP, POD |
| GET | `/deliveries/:id/attempts` | All delivery assignments/attempts for the parcel with fail/reject reasons |

Merchant/customer ownership is enforced. Rider roles can only read deliveries
linked to their own scope in existing delivery routes; proof endpoint checks
merchant/customer ownership.

---

## 8. COD Collections & Daily Settlement

### 8.1 Standard COD (existing)

`POST /cod/collect`, `POST /cod/deposit`, `POST /cod/verify`,
`POST /cod/approve`, `GET /cod/summary` remain unchanged.

### 8.2 Reconciliation workflow

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/cod/collections` | Per-parcel collected rows (riders scoped to own profile) |
| GET | `/cod/deposits` | Rider deposits/handovers (excluding collection rows) |
| GET | `/cod/reconciliation` | List daily branch reconciliations |
| GET | `/cod/daily-summary` | Daily handover totals, delivered COD, reconciliations |
| GET | `/cod/riders/:riderId/collections` | Rider's unhanded collections, wallet liability, recent handovers |
| POST | `/cod/riders/:riderId/handover` | Submit handover (`parcelIds?`, `branchId?`, `hubId?`, `method?`) → creates `SUBMITTED` deposit |
| POST | `/cod/handovers/:id/confirm` | Branch confirms cash receipt → `VERIFIED`, parcels `DEPOSITED` |
| POST | `/cod/handovers/:id/dispute` | Record mismatch (`reason` required) → `DISPUTED` |
| GET | `/cod/branches/:branchId/reconciliation` | Get/create daily branch reconciliation with totals + pending handovers |
| POST | `/cod/reconciliation/:id/verify` | Finance verifies branch reconciliation (blocks while pending/disputed handovers exist) |
| POST | `/cod/reconciliation/:id/close` | Close verified reconciliation; posts `FINANCE_VERIFICATION` ledger entry |
| GET | `/cod/merchants/:merchantId/payable` | Payable calculation + `codReconciled`/`settlementReady`/pending parcels |
| POST | `/cod/merchant-settlements/calculate` | Calculate payable without creating settlement |
| POST | `/cod/merchant-settlements` | Create settlement only when every cash-COD parcel has an `APPROVED` handover |
| POST | `/cod/merchant-settlements/:id/approve` | Approve settlement after re-checking COD readiness |
| POST | `/cod/merchant-settlements/:id/pay` | Process + mark paid; posts `SETTLEMENT` ledger entry |

**Non-negotiable business rule:** Merchant settlement create/approve is blocked
until Rider handover → Branch confirmation → Finance verification (`RiderDeposit`
status `APPROVED`) are complete for every delivered cash-COD parcel in the
period. `POST /api/v1/settlements` (legacy finance creation route) is unchanged
for existing clients, but the dedicated COD settlement workflow enforces the
full chain.

### 8.3 Immutable financial ledger

Collection `financial_ledger` is append-only. `updateOne`, `updateMany`,
`findOneAndUpdate`, `replaceOne`, `deleteOne`, `deleteMany` and
`findOneAndDelete` hooks throw `Financial ledger is immutable; post a reversal
or adjustment entry instead`. Corrections must be posted as `REVERSAL` or
`ADJUSTMENT` entries (`src/core/utils/ledger.ts`).

---

## 9. Existing-Module Extensions

### 9.1 Pricing

| Method | Endpoint | Purpose |
|---|---|---|
| GET/POST | `/pricing/zones` | List/create pricing zones (`code, name, baseRate`, `perKgRate`, `codFeePercent`, `coverage`) |
| GET/PUT/DELETE | `/pricing/zones/:id` | Get/update/deactivate zone |
| PATCH | `/pricing/zones/:id/status` | Activate/deactivate (`isActive`) |
| GET/POST | `/pricing/surcharges` | List/create surcharges (`amountType FIXED|PERCENT`, `amount`, `conditions`) |
| GET/PUT/DELETE | `/pricing/surcharges/:id` | Get/update/deactivate surcharge |
| PATCH | `/pricing/surcharges/:id/status` | Activate/deactivate |
| GET | `/pricing/history` | Change history (`ruleType`, `ruleId`, `action`, `before`, `after`) |

Existing `/pricing` rules, `/pricing/quote` and public quote endpoints unchanged.

#### Pricing governance (`/pricing-governance`)

Reads: `SUPER_ADMIN`, `ADMIN`, `FINANCE_MANAGER`, `FINANCE_AGENT`,
`OPERATIONS_MANAGER`, `SUPPORT_MANAGER`. Promotion/approval writes:
`SUPER_ADMIN`, `ADMIN`, `FINANCE_MANAGER`. Price-change requests: also
`FINANCE_AGENT`, `OPERATIONS_MANAGER`.

| Method | Endpoint | Purpose |
|---|---|---|
| GET/POST | `/pricing-governance/promotions` | List/create promotions (`code`, `name`, `type PERCENTAGE|FIXED|FREE_DELIVERY`, `value`, `appliesTo DELIVERY_CHARGE|COD_FEE`, `audience`, filters, limits, schedule) |
| GET/PUT | `/pricing-governance/promotions/:id` | Detail/update (code immutable) |
| PATCH | `/pricing-governance/promotions/:id/status` | `DRAFT`, `ACTIVE`, `PAUSED`, `EXPIRED` |
| POST | `/pricing-governance/promotions/validate` | Evaluate a code without consuming a use (`valid`, `discountAmount`, customer-safe `reason`) |
| GET | `/pricing-governance/promotions/:id/redemptions` | Redemption log |
| GET/POST | `/pricing-governance/pricing-changes` | List/propose manual price list (`merchantId`, `rules`, `reason`); one `PENDING` per merchant |
| GET | `/pricing-governance/pricing-changes/:id` | Detail with merchant and requester |
| POST | `/pricing-governance/pricing-changes/:id/approve` | Apply bands + write `APPROVAL` version (self-approval blocked except `SUPER_ADMIN`) |
| POST | `/pricing-governance/pricing-changes/:id/reject` | Reject with required `reviewNote` |
| POST | `/pricing-governance/pricing-changes/:id/withdraw` | Requester cancels a pending request (`WITHDRAWN`) |
| GET | `/pricing-governance/merchants/:merchantId/pricing/versions` | Paginated manual-price versions |
| GET | `/pricing-governance/pricing-versions/:id` | Version detail with rules |
| POST | `/pricing-governance/pricing-versions/:id/restore` | Re-apply a version as a new `RESTORE` version; `RATE_CARD` rows untouched |

`PUT /merchants/:id/pricing` now writes a `MANUAL` version and only updates
non-rate-card rows. `POST /parcels` and `GET /merchants/:id/pricing/quote`
accept an optional `promotionCode`; booking stores `discountAmount`,
`promotionCode`, `promotionId` and `promotionDiscount`, and redeems the use in
the booking transaction. VAT is recomputed on the discounted delivery/COD
charges.

### 9.2 Hubs

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/hubs/:id/capacity` | Capacity, current parcels/weight/COD, utilization, availability status |
| PUT | `/hubs/:id/capacity` | Update parcel capacity |
| GET | `/hubs/:id/reconciliation` | Current hub stock + latest physical count/difference |
| POST | `/hubs/:id/reconciliation` | Record physical count (`physicalParcels`, optional `physicalWeightKg`, `date`) |

`/hub/:id/...` aliases are registered.

### 9.3 Fleet / Vehicles

| Method | Endpoint | Purpose |
|---|---|---|
| GET/POST | `/vehicles/:id/trips` | List/record trips (odometer-derived distance) |
| PATCH | `/vehicles/:id/trips/:tripId` | Update trip/status/odometer |
| GET/POST | `/vehicles/:id/fuel` | Fuel logs + totals |
| GET/POST | `/vehicles/:id/expenses` | Expense logs + totals |
| PATCH | `/vehicles/:id/expenses/:expenseId/status` | Approve/reject expense |

### 9.4 Claims

| Method | Endpoint | Purpose |
|---|---|---|
| GET/POST | `/claims/:id/attachments` | List/add evidence attachments (also updates `evidenceUrls` + timeline) |
| GET | `/claims/:id/history` | Combined claim timeline + attachment history sorted chronologically |

### 9.5 Audit / Security / System

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/health/live` | Liveness (`/api/v1/health/live` alias) |
| GET | `/health/ready` | Readiness — database ping (`/api/v1/health/ready` alias) |
| GET | `/metrics` | Prometheus metrics (existing) |
| GET | `/audit/export` | CSV audit export with filters (`action, actorId, resourceType, from, to, limit≤10000`) |
| GET | `/audit/:id` | Audit detail with sensitive keys redacted |
| GET | `/security/events` | Authorization denials + auth/permission/role events |
| GET | `/security/login-attempts` | LoginHistory with filters |
| POST | `/security/sessions/revoke-all` | Deactivate active sessions for self or (admin) target user |
| GET/POST | `/backups` | Backup history / request backup record (`type, note`) |
| GET | `/jobs` | BackgroundJob list with status summary |
| GET | `/jobs/:id` | Job details |
| POST | `/jobs/:id/retry` | Requeue `FAILED`/`CANCELLED` job |
| GET | `/system/queues` | BullMQ/Redis status + BackgroundJob counts by queue/status |
| GET | `/system/errors` | SystemErrorLog list (500 errors recorded by global error handler) |
| PATCH | `/system/errors/:id/resolve` | Mark error resolved |

---

## 10. New Production Modules (P1)

### 10.1 Employees (`/employees`)

`POST /`, `GET /`, `GET /:id`, `PUT /:id`, `DELETE /:id` (archive),
`GET|POST /:id/documents`, `GET|POST /:id/branches`,
`DELETE /:id/branches/:branchId`. `employeeCode` unique; salary default used for
payroll when `basicSalary` omitted. Scope enforced by organization/franchise/
branch/hub.

### 10.2 Payroll (`/payroll`)

`GET /` (month/status/employee/branch filters + summary), `POST /` (single
employee or batch for active employees; `month` must be `YYYY-MM`; duplicate
employee+month → 409), `GET /:id`, `POST /:id/approve`
(`PENDING → APPROVED`), `POST /:id/pay` (`APPROVED → PAID`, posts `PAYROLL`
DEBIT ledger entry). `netPayable = basic + allowances + bonus + overtime -
deductions`.

### 10.3 SLA (`/sla`)

`GET/POST /rules`, `GET/PUT/DELETE /rules/:id`; metrics `DELIVERY_TIME`,
`PICKUP_TIME`, `TRANSIT_TIME`, `ATTEMPT_COUNT`; optional priority/district
filters. `GET /violations` refreshes active rules against up to 1000 recent
parcels and upserts unique `(ruleId, parcelId)` violations.
`PATCH /violations/:id/status` transitions `OPEN/ACKNOWLEDGED/RESOLVED/WAIVED`.
`GET /reports` returns per-rule evaluated count, violations, open violations,
compliance rate and average actual minutes.

### 10.4 Fraud (`/fraud`)

`GET/POST /rules`, `PUT/DELETE /rules/:id`; rule types `MAX_COD`, `MAX_WEIGHT`,
`HIGH_FREQUENCY`, `BLACKLIST_PHONE`, `DUPLICATE_ORDER`, `MISMATCH_ADDRESS`,
`CUSTOM`. `GET /alerts`; `POST /check` evaluates context
(`codAmount, weight, phone, merchantId, orderCount, orderId, ...`) and creates
`FraudAlert` rows; `POST /:id/investigate` sets
`INVESTIGATING|CONFIRMED|DISMISSED`.

### 10.5 Inventory (`/inventory`)

`GET/POST /`, `GET/PUT/DELETE /:id`, `GET/POST /adjustments` (types `IN`, `OUT`,
`ADJUSTMENT`, `DAMAGE`, `RETURN`; negative stock blocked),
`GET/POST /reconciliation` (per-item physical counts, optional `apply:true`
creates adjustments and updates stock; discrepancy status).

### 10.6 Developer (`/developer`)

Merchant-scoped (admins may pass `merchantId`):
`GET/POST /api-keys`, `DELETE /api-keys/:id` (revoke — raw key returned once,
stored as SHA-256 hash); `GET/POST /webhooks`, `GET/PUT/DELETE /webhooks/:id`
(secret returned only on create, omitted from list; `whsec_...` generated);
`GET /logs` (WebhookDelivery logs).

---

## 11. Legacy Compatibility & Canonical Routes

The existing 619 operations remain live. Canonical ownership:

| Domain | Canonical | Compatibility surface | Status |
|---|---|---|---|
| Locations | `/api/v1/address` | `/api/v1/locations` | `X-API-Canonical: /api/v1/address`, `Deprecation: true` header |
| App config | `/api/v1/app/config` | `app-config` module not registered | Single live endpoint |
| Settlements | `/api/v1/settlements` | `/api/v1/finance/settlements*` | `X-API-Canonical: /api/v1/settlements`, `Deprecation: true` header |
| Transfer | `/api/v1/transfers` | — | New dedicated module; hub manifests retained |
| Attendance | `/api/v1/attendance` (staff) | `/api/v1/riders/me/attendance` (rider) | Separate store models; rider endpoints remain |
| Booking | `/api/v1/parcels` | `/api/v1/customer/parcels` | Customer service delegates `ParcelService` for cancel/update; booking creation shared parcel model |
| Wallets | `/api/v1/customer/wallet` (customer) | `/api/v1/finance/wallets` (merchant/rider) | Distinct ledger domains (customer vs merchant vs rider) |
| News | `/api/v1/public/news` (public) | `/api/v1/site/news` (admin) | Same controller/service, different auth surface |

Rule: financial transactions, parcel tracking events and completed settlements
must never be hard-deleted. Use reversal/void/adjustment endpoints or status
transitions; `FinancialLedger` enforces this at the Mongoose middleware layer.

---

## 12. Merchant Contracts, Credit & CRM

### 12.1 Roles

- Read: `SUPER_ADMIN`, `ADMIN`, `FINANCE_MANAGER`, `FINANCE_AGENT`,
  `SUPPORT_MANAGER`.
- Write (contracts, rate cards, credit hold): `SUPER_ADMIN`, `ADMIN`,
  `FINANCE_MANAGER`.
- CRM write: `SUPER_ADMIN`, `ADMIN`, `SUPPORT_MANAGER`, `SUPPORT_AGENT`.
- Merchant self-service reads its own contracts/credit via `/me/*` endpoints.

### 12.2 Contracts

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/contracts` | List contracts (`merchantId`, `status`, `paymentTerms`, `search`, `expiringDays`) |
| POST | `/contracts` | Create contract (`merchantId`, `title` required); returns `{ contract, credit }` |
| GET | `/contracts/:id` | Contract detail + credit summary |
| PUT | `/contracts/:id` | Update terms, dates, limit, rate card, status |
| PATCH | `/contracts/:id/status` | Change status (`DRAFT/PENDING_SIGNATURE/ACTIVE/EXPIRED/TERMINATED`) |
| POST | `/contracts/:id/renew` | Extend `endDate`, optionally limit/payment terms; reactivates |
| GET | `/contracts/stats` | Aggregate contracts, expiring, holds, approved limits |
| GET | `/contracts/me/contracts` | Merchant's own contracts |
| GET | `/contracts/me/credit` | Merchant's own credit position |

### 12.3 Rate cards

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/contracts/rate-cards` | List cards (`status`, `search`) |
| POST | `/contracts/rate-cards` | Create card with zone/weight rules |
| GET | `/contracts/rate-cards/:id` | Card detail |
| PUT | `/contracts/rate-cards/:id` | Update card; re-syncs attached active contracts |
| POST | `/contracts/rate-cards/:id/archive` | Archive; removes its pricing from active contracts |
| POST | `/contracts/rate-cards/:id/duplicate` | Copy as `DRAFT` |

Rules require `zoneType` in `LOCAL`, `IN_CITY`, `IN_DIVISION`,
`OUT_OF_DIVISION`, `weightMax >= weightMin` and a non-negative `basePrice`.
Sync writes only `source: RATE_CARD` rows in `merchant_pricing`, applying
`basePrice * (1 - discountPct/100)` with `minCharge` as the floor. Terminating
or expiring the primary contract removes those rows; manual pricing survives.

### 12.4 Credit control

- The primary contract is the latest `ACTIVE` contract for the merchant.
- Exposure = unpaid invoices (`PENDING`, `SENT`, `OVERDUE`) + unbilled
  `CREDIT` parcels (in-flight, or delivered after the last invoice period).
- `GET /contracts/merchants/:merchantId/credit` returns limit, exposure,
  unbilled, available, utilisation, hold state and status
  (`OK/NEAR_LIMIT/OVER_LIMIT/HOLD/PREPAID`).
- `PUT /contracts/merchants/:merchantId/credit-hold` sets/clears the hold;
  a hold blocks new `CREDIT` bookings immediately.
- Parcel booking with `paymentMethod: CREDIT` requires an active contract, a
  positive limit, no hold and enough available credit. Approved parcels store
  `deliveryChargePaymentMethod: CREDIT`, `deliveryChargeStatus:
  PENDING_INVOICE`, `paymentStatus: UNPAID` and `creditContractId`.

### 12.5 CRM

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/contracts/merchants/:merchantId/crm` | Timeline (`type`, `page`, `limit`) |
| POST | `/contracts/merchants/:merchantId/crm` | Log call/email/meeting/note/complaint/follow-up |
| PATCH | `/contracts/crm/:id` | Update activity |
| DELETE | `/contracts/crm/:id` | Delete activity |

---

## 13. Error & Validation Conventions

- 400 `BAD_REQUEST` — malformed input / invalid business transition.
- 401 `UNAUTHORIZED` — missing/invalid JWT or API key.
- 403 `FORBIDDEN` — role or scope denial.
- 404 `NOT_FOUND` — missing entity or out-of-scope entity.
- 409 `CONFLICT` — duplicate code/SKU/role/assignment, active-role deletion.
- 422 `VALIDATION_ERROR` — Mongoose schema validation.
- 500 `INTERNAL_ERROR` — recorded to `system_error_logs` (with stack/request id)
  and surfaced without leaking internals.

All new routes are implemented under `src/modules/*` and covered by
`tests/integration/enterprise-modules.test.ts` and
`tests/integration/contracts-credit.test.ts`.
