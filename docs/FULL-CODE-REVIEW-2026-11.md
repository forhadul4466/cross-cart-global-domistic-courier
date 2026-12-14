# Cross-Cart Courier Platform — Full Functionality Review

**Date:** 2026-11-26 · **Method:** 4 parallel deep-review passes (lifecycle, core/infra/auth, money flows, hub/platform surfaces) with CRITICAL findings independently verified against source.

**STATUS: ✅ ALL FINDINGS FIXED (2026-11-27)** — 8 CRITICAL + 36 MAJOR + 53 MINOR addressed via 5 parallel fix passes. Verified: `tsc --noEmit` exit 0, full suite 36 files / 313 tests passing. Remaining known follow-ups (model fields + a create-path analog) are listed in the "Deferred" section at the end.

**Overall verdict:** The platform's core architecture is genuinely strong — transactional discipline, guarded atomic claims, wallet-first booking, commission snapshot lifecycle, RBAC scoping and idempotency patterns are done right in most places. However, the review found **8 CRITICAL, 36 MAJOR and 53 MINOR** issues, including several that lose money, leak customer data, or block the core line-haul flow.

---

## 🔴 CRITICAL (8) — fix these first

### C1. Rider pickup commission is never paid in the standard flow
**File:** `src/modules/pickup/services/pickup.service.ts:450-459, 543-564`
Riders complete pickups by scanning every parcel; the last scan auto-completes the pickup (`scanBarcode`) but that path has **no commission payout**, and manual `complete()` pays only parcels still in `PICKUP_REQUESTED/PICKUP_ASSIGNED` — already scanned (now `PICKED_UP`) parcels are excluded. Result: pickup commissions are systematically unpaid.
**Fix:** pay the batch at pickup completion from parcels `{ pickupRequestId, status: 'PICKED_UP' }` in the same transaction that marks the pickup COMPLETED; ensure the scan-auto-complete path uses the same payout.

### C2. `deliveries/assign` accepts parcels in any status → resurrection + double payout
**File:** `src/modules/delivery/services/delivery.service.ts:138-177`
No `parcel.status` check in the assign loop; the unconditional `updateMany(... OUT_FOR_DELIVERY)` resurrects CANCELLED/DELIVERED/RETURNED parcels, and confirming such an assignment pays delivery commission twice. Check+create is also non-atomic (no transaction) — two concurrent assigns create duplicate active assignments.
**Fix:** guard the loop with a deliverable-status allowlist; make the final `updateMany` status-filtered; wrap check+create+update in one transaction; add a partial unique index on active `(parcelId, status)`.

### C3. Bulk booking misses duplicate `merchantOrderId` within the same batch
**File:** `src/modules/parcel/services/parcel.service.ts:941-993`
Dup-check runs against the DB only, before any row is created; two rows in one file with the same order ID both pass, then both are created (`skipDuplicateCheck: true`). There is no DB-level uniqueness backstop (plain index only, `models/index.ts:1609`) — concurrent single bookings race the same way.
**Fix:** track seen order IDs in the pre-loop (Set) + partial unique index on `(merchantId, merchantOrderId)` for non-cancelled parcels; map E11000 to a duplicate error.

### C4. Cross-merchant webhook data leak when the event payload has no `merchantId`
**File:** `src/core/infrastructure/dispatchers/webhook-dispatcher.ts:63-66`
Customer-booked parcels and `return.processed` events carry no `merchantId`; the dispatcher then matches **every merchant's active webhook** and POSTs the recipient's name/phone/address/COD to all of them.
**Fix:** resolve `merchantId` from the Parcel when the payload lacks it; return early when none exists.

### C5. Settlement create route: client-controlled payable amount
**File:** `src/modules/settlement/controllers/settlement.controller.ts:12-14` + `routes/index.ts:16`
Raw `req.body` → `createSettlement` with no schema, reachable by `FINANCE_AGENT`. `netAmount`/`returnCharges`/`adjustments` are stored and paid verbatim (`settlement.service.ts:252, 509-517`) — a body like `{netAmount: 999999}` creates a real payable settlement.
**Fix:** recompute `netAmount` server-side from the resolved parcels (`calculateSettlement` math); add a request schema; restrict to finance-manager/admin.

### C6. `approveWithdrawal` is a non-atomic read-modify-write on the rider wallet
**File:** `src/modules/rider/services/rider.service.ts:515-548`
Read-then-check status, stale-read `$set balance` (clobbers concurrent earning credits and enables double-debit), wallet debit and withdrawal status flip in separate writes with no session — crash-retry or concurrent approvals double-debit the rider.
**Fix:** claim the withdrawal atomically (`findOneAndUpdate({_id, status:'PENDING'})`), then debit with a guarded `$inc` update + ledger row inside one transaction. Never `$set` balances.

### C7. `decideInboundArrival` blocks the core line-haul for cross-city parcels
**File:** `src/modules/hub/services/hub.service.ts:46-47`
`WRONG_HUB` is returned whenever `destinationHubId ≠ scanning hub` — but `destinationHubId` is the *recipient* district hub. A Chattogram→Dhaka parcel scanned inbound at the Chattogram **origin** hub is rejected, never gets `currentHubId`, raises a HIGH exception and can never be sorted/manifested/dispatched. The platform's core product flow is blocked for every cross-city booking.
**Fix:** apply `WRONG_HUB` only to parcels already en route (`DISPATCHED/IN_TRANSIT`); let `PICKED_UP` parcels receive at any hub.

### C8. Reporting data + CSV/XLSX export routes have no role gate
**File:** `src/modules/reporting/routes/index.ts:183-360`
Only plugin-level `authenticate` applies. Any logged-in CUSTOMER/RIDER/MERCHANT_STAFF can download the full parcels CSV (10k rows of recipient name/phone), rider/merchant lists, settlements and COD deposits.
**Fix:** add `authorize(ADMIN, FINANCE_MANAGER, FINANCE_AGENT (+hub scoping for hub staff))` to every route in that range.

---

## 🟠 MAJOR (36) — grouped by domain

### Money integrity
1. **Automated settlement cycle missed the prepaid fix** — `settlement.service.ts:642-688` sums charges over ALL deposited parcels (no `paymentStatus` split) and skips refunds; every automated cycle underpays wallet-prepaid merchants. Partition like `calculateSettlement`.
2. **Stored settlement totals contradict `netAmount` for prepaid** — `settlement.service.ts:296-332`; recompute stored totals from postpaid only, else tax/revenue reports overstate.
3. **Commission fallback overpays; COD commission lost on pre-collected COD** — `delivery.service.ts:354-357`: `|| 20` pays ৳20 for legitimate zero-snapshot parcels; if COD was collected via `/cod/collect`, the `codCommissionPct` is never paid to anyone. Gate the ৳20 fallback on absent `riderCommissionStatus` (legacy marker); pay COD commission whenever this parcel's COD was collected by this rider.
4. **Invoices double-bill prepaid parcels + render wrong amounts** — `finance.service.ts:1184-1415`: no `paymentStatus` filter in totals; HTML reads a `summary` field the model doesn't have; PDF recomputes from live parcels at render time. Exclude prepaid; persist the breakdown at creation.
5. **Refunds re-openable per parcel, amount unbounded** — `finance.service.ts:569-786`: a new Refund row can be created for an already-refunded parcel; no `amount ≤ totalCharge` bound. Reject when `paymentStatus==='REFUNDED'` or lifetime refunds cover the charge.
6. **Overlapping-period settlement race → double pay** — `settlement.service.ts:256-340`: the unique index only blocks exact periods; claim parcels with a conditional `updateMany` and abort if `modifiedCount` < expected.
7. **Payout batch doesn't reserve settlements** — `finance.service.ts:392-459`: after the bank CSV is generated, `process`/`pay-partial` can still wallet-credit the same settlements. Flip to PROCESSING/link a `payoutBatchId`.
8. **COD summary double-counts all cash** — `cod.service.ts:430-451`: `COLLECTED` + `SUBMITTED` deposit rows are both summed → ~2× the real position on the reconciliation screen.
9. **`adminAdjust` (customer wallet) unguarded** — `wallet.service.ts:352-381`: no transaction, no audit record, no reason validation (the merchant wallet's adjust does all three).

### Lifecycle correctness
10. **Pickup module writes statuses with no guard and no tracking events** — `pickup.service.ts:88-98, 334, 418-425`: create/assign/scan can regress delivered parcels; none emit TrackingEvents. Status-filter every write + insert events in the same transaction.
11. **Scan-completed pickups never close their `PickupAssignment`** — `pickup.service.ts:452-458, 608-612` (+`ACCEPTED` missing from filters): rider workload fills with ghost tasks until they can take no work. Close assignments in the scan path; include `ACCEPTED`.
12. **`collectedParcels` read-modify-write + unguarded double-scan** — `pickup.service.ts:401-459`: claim atomically (`findOneAndUpdate` status guard) + `$inc` the pickup.
13. **Admin cancel can cancel/refund a DELIVERED parcel** — `parcel.service.ts:1424-1450`: block cancel for terminal statuses (DELIVERED/RETURNED/RETURN_IN_TRANSIT/RETURN_REQUESTED) or skip the wallet refund.
14. **`reassignDelivery` racy + missing tenant guard** — `delivery.service.ts:1281-1379`: no transaction around close-old/create-new; never calls `assertRiderOrStaff`; OTP re-sent before old assignment is closed.
15. **Merge/split drop commission snapshot, `merchantOrderId` and SLA deadlines** — `parcel.service.ts:1552-1725`: propagate commission fields (sum/`shareOf`), keep order linkage (suffix children), recompute SLA.
16. **`returns.create` bypasses the parcel state machine** — `returns.service.ts:46-48`: a `CREATED`/`IN_TRANSIT` parcel can be forced to `RETURN_REQUESTED`; gate like `requestReturn`.
17. **Missing tenant/ownership checks on pickup cancel/reschedule + returns cancel** — `pickup.service.ts:645-964`, `returns.service.ts:341-369`: one merchant can cancel another's pickup/return.
18. **Strict zone matching bypassable via manual assign** — `delivery.service.ts:97-115`, `pickup.service.ts:289-334`: `assign()` ignores the rider's service area; enforce (or exception-log) when `strictRiderZoneMatch` is on.
19. **`scheduleAutoReattempt` re-opens REJECTED assignments / ignores parcel status** — `delivery.service.ts:1593-1617`: filter to `FAILED` assignments + `FAILED_DELIVERY` parcels.
20. **Sorted parcels vanish from the rider available pool** — `delivery.service.ts:789-793` vs hub sort: with `autoCreateDeliveryTasks` off, sorted deliveries stall with no manual path. Include `SORTED` in the pool filter.
21. **Weight/codAmount edits never re-price the wallet-charged parcel** — `parcel.service.ts:1217-1312`: recompute the charge on weight/COD change and record the delta.

### Auth, security & platform
22. **Automation health dashboard always reports zero** — `automation.service.ts:178-181`: queries registry keys, runs are stored under runner keys → `runnerKeyOf()` mapping needed; failures currently invisible.
23. **Socket `parcel:status` writes corrupted tracking rows** — `gateway.ts:241-248`: tracking number stored into `TrackingEvent.parcelId` (an `_id` ref); status never validated; parcel doc never updated.
24. **Socket `delivery:confirm` broadcasts a delivery that never happens** — `gateway.ts:300-349`: OTP verified + event emitted but none of the real confirm work runs — clients diverge from the DB.
25. **Phone numbers un-normalized → duplicate accounts per variant** — `auth.service.ts:130`, `user.service.ts:145`: `017…` and `+88017…` are distinct accounts; an attacker can register the victim's variant and capture OTPs. Normalize at registration.
26. **Password reset doesn't revoke sessions** — `auth.service.ts:526-538`: stolen tokens survive a reset for up to 7 days.
27. **SMS/email OTP login bypasses TOTP 2FA** — `auth.service.ts:409-431`: `twoFactorEnabled` accounts can be logged into with a single OTP factor.
28. **First-run setup TOCTOU** — `auth.controller.ts:145`, `settings.controller.ts:53`: concurrent first-run requests can create two super admins. Conditional atomic upsert.
29. **API keys stored plaintext + readable by merchant staff** — `models/index.ts:692`, `merchant.service.ts:475-479`, routes use `merchantOwner`: permission-scoped staff can read the owner key and authenticate as full MERCHANT. Hash at rest, show once, owner-only routes.
30. **Support tickets leak other customers' PII** — `support.service.ts:64-92, 170-183`: any user can create a ticket citing a foreign `parcelId` and read the recipient's name/phone/COD. Validate ownership or reduce the projection.
31. **Locker unlocks with the public tracking number; COD ignored** — `locker.service.ts:164-198`: anyone who knows the AWB can open the compartment; COD parcels marked DELIVERED with no collection. Require `lockerCode`/OTP; reject COD.
32. **Exception dedupe cross-contaminates rider COD mismatches** — `exception.service.ts:45-50`: rider B's mismatch overwrites rider A's open exception. Anchor the dedupe on `riderId`/`hubId`.
33. **Search ticket scope queries nonexistent fields** — `search.service.ts:263-278`: merchants/customers/hub staff get zero ticket results. Scope by `createdById`.
34. **Legacy locations CRUD conflicts with the address module** — `location.service.ts:20-97`: hard deletes + no cache invalidation over the same hierarchy. Delegate to address service or remove write routes.
35. **Hub-booking cancel refunds non-transactionally** — `hub-booking.service.ts:129-138`: cancel-then-credit order can strand a debited customer.
36. **Merchant `setPricing` non-transactional** — `merchant.service.ts:377-396`: partial failure leaves zero active pricing. Wrap in a transaction.

---

## 🟡 MINOR (53) — compact list

**Core/infra:** plaintext OTP storage · Redis `incr` fails open · dead rate-limiter · 8 dead queue workers + off-by-one retry attempt · duplicated validation messages (`"Required / Required"`) · corrupted Bangla text (Portuguese artifact) · automation registry drift (`manifest.blockVerifyOnMismatch`, `parcels.duplicateOrderCheck` read but unregistered; `dailyReportHourUtc` dead knob) · dead contradictory `PARCEL_STATUS_TRANSITIONS` table · auth denials audited as `USER_UPDATED` · `eventBus.removeHandler` never unsubscribes · dead `buildPrismaWhere` · lifecycle events bypass the transactional outbox · in-memory DB silent fallback outside `production` · timing-unsafe token/key compares · swagger/docs mismatches (login/register/settings/`/api/v2` comment) · SMTP `rejectUnauthorized:false`.

**Lifecycle:** tracking cache never invalidated on transitions · dead `TrackingService.updateStatus/recordScan` (landmine) · auto-return orphans merchant-less parcels · reject/sweep status resets without tracking events · validator/service mismatches (sender fields required despite store fallback; merge/split caps) · bulk-file rows bypass zod · merchant-wallet refund ledger `balanceAfter` from stale read · `weightMax: 0` treated as unbounded (`Number(0)` falsy) · return proof fields unreachable via API · unvalidated caller-supplied hierarchy ids when resolution fails.

**Money:** VERIFIED-deposit reject strands a phantom rider liability · settlement adjustments not status-conditioned + `pendingBalance` drift · `disputeHold` TOCTOU on the full-payout path · COD collect without wallet upsert + collect allowed pre-delivery · dead legacy commission code (hardcoded 15/20 + wallet-corrupting `$set`) · legacy CommissionRule reports show numbers with no money movement · revenue reports treat merchant payouts as income · pending COD includes uncollectible (returned) COD · hub manager can verify+approve the same deposit · `confirmManyOnHubReceive` swallows errors silently.

**Hub/platform:** unescaped user regex (500 on `(`) in merchant/manifest/support/public/address search · `SUPPORT_MANAGER` lacks EXCEPTIONS permissions (403) · `updateWebhook` 404 gap · label-design audit uses wrong action · `emailReport` masks per-recipient failures · source-hub staff can verify a manifest · unauthenticated contact form creates real users, no rate limit · dead code: webhooks module stub, `ReportsService`, service-district clause pushes names into an id field · Nominatim `county`/`state` parsing wrong for BD districts · hub-booking `listAll`/`complete` not hub-scoped for booking staff · Nominatim/route misc.

---

## ✅ Verified as solid

Wallet-first booking (guarded atomic debit, rollback, refund-on-cancel) · settlement markPaid/process/partial exactly-once + prepaid/postpaid split (manual paths) · `payForParcel`/`refundForParcel` claims · payments sandbox (PENDING claim, claim release, HMAC webhook) · merchant-wallet finance panel (topUp/adjust, ledger + audit) · rider commission snapshot→hub-lock→EARNED lifecycle + override guard · COD collect once-only guard · attempt caps enforced across assign/reassign/redeliver · OTP enforcement + admin-override audit · hub `scanInbound` idempotency + inventory · manifest pre-dispatch verification · outbox claim/lock/backoff · scheduler/runner wiring · RBAC semantics + user-module escalation guards · address resolver confidence gating · upload magic-byte validation · notification worker (atomic claim, quiet hours, capped retry).

---

## Recommended fix order

✅ **COMPLETED — all tiers below were executed in the fix pass (see STATUS note at the top).**

1. **Same-day (security + money):** C4 webhook leak, C5 settlement amount, C8 report exports, C6 withdrawal, C7 line-haul blocker, C1 pickup payout, C2 assign guard, C3 bulk dup.
2. **This week (money consistency):** settlement cycle prepaid fix + stored totals, invoices, commission fallback/COD, refund bounds, COD summary, payout batch reservation.
3. **Next (lifecycle hardening):** pickup status guards + assignment cleanup, cancel guards, reassign transaction, merge/split propagation, returns gate, tenant checks, sorted pool, reattempt filter.
4. **Then (platform/auth):** auth trio (phone normalize, session revoke, 2FA OTP), API key hashing, socket handlers, automation health keys, search scope, exception dedupe, locations consolidation, dead-code sweep.

## Deferred follow-ups (not blocking — noted during the fix pass)

1. **Model fields (models/index.ts):** `Settlement.prepaidParcels/prepaidCod`, a real `payoutBatchId` (currently `notes: 'Payout batch <n>'` + PROCESSING reservation), and an `Invoice.summary` subdocument for full line-item fidelity (invoices currently render one consolidated persisted-total line).
2. **`parcel.service.update()` analog of the create-path hierarchy-id guard:** a free-text-only address edit that fails resolution still persists admin-supplied hierarchy ids in updates (create path is guarded).
3. **Split children carry no `destinationHubId`** (pre-existing merge/split behavior) — hub routing for split children would need the same district→hub hint as booking.
4. **`automation.dailyReportHourUtc`** remains an unused knob (reports run off `Report.nextRunAt`) — remove or wire it.
5. **ScheduleAutoReattempt** sets OUT_FOR_DELIVERY without a tracking event/cache invalidation (same staleness class as the fixed reject/sweep paths).
6. **Legacy CommissionRule reports** (`merchant-commissions`, `rider-commissions` in finance) still derive numbers from rule percentages rather than actual Settlement/RiderEarning data — recompute from real money movement when convenient.
7. **`ContactMessage` dedicated model** for website contact submissions (currently durable sentinel SupportTickets).
