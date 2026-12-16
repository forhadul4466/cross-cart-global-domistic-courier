# DPD-style feature matrix

This matrix maps the requested DPD-style capability list to the Cross Cart
platform. It is a working delivery plan, not a claim that every enterprise
feature is already live.

Status legend:

- **Live** — implemented in the API and at least one portal/app.
- **Added** — implemented in this pass.
- **Partial** — core flow exists; the listed sub-features are not complete.
- **Next** — planned, no implementation yet.

## Part 1 — Internal management

| # | Capability | Status | Where / notes |
|---|---|---|---|
| 1 | Admin dashboard & command centre | Live | Operations panel command centre + admin dashboard, KPI cards, SLA/exceptions, today snapshot. Map view remains partial. |
| 2 | Customer & account management | **Added** | Customers, merchants, KYC, stores, staff, wallets, parent merchant/account manager. **Added:** merchant contracts (payment terms, volume commitment, auto-renew, renewal/termination), credit limits with exposure/available/hold control, customer rate cards synced into merchant pricing, and CRM activity history. |
| 3 | Product, service & pricing | **Added** | Services, zones, weight/dimension bands, surcharges, quote engine, audience pricing, VAT, merchant charge rules. **Added:** promotions with usage limits, finance approval workflow for manual price overrides, and price-list versioning/restore. |
| 4 | Shipment / order management | Live | Create/edit/cancel, bulk CSV/XLSX, labels, barcode, merge/split, hold via status, redirect, returns, tracking, attachments. Customs/dangerous-goods fields remain partial. |
| 5 | Collection management | Partial → **Added** | One-off pickup, rider manifest, failed attempts, charges, bulk scheduling. **Added:** recurring daily/weekly/monthly pickup schedules with scheduler-generated pickup requests. |
| 6 | Depot & hub operations | Live | Inbound/outbound/sort scans, manifests, transfers, exceptions, COD, inventory, hubs. Bay/door/trailer and shift handover are partial. |
| 7 | Route planning & optimisation | Partial | Route service, map optimisation, rider assignment, service areas, live map. Missing: time windows, vehicle capacity constraints, simulation, emissions. |
| 8 | Fleet & vehicle management | Live | Vehicle registry, assignment, maintenance, expiry dates, rider vehicle view. Fuel/telematics and CO2 are partial. |
| 9 | Driver & courier management | Partial | Rider profiles, KYC, attendance, earnings, performance, app account. Missing: rosters/shifts, training, payroll, agency staff, equipment issue. |
| 10 | Pickup shop network | Live | Shop CRUD, scans, stock, collections, commission fields, shop panel, hashed pickup code, COD guard. |
| 11 | Live operations / control tower | Partial | Live ops dashboard, parcel/driver status, exceptions, overdue lists. Missing: drag-and-drop reassignment, weather/traffic, live chat. |
| 12 | Exception & incident management | Live | Exception types, assignment, resolve/dismiss, SLA, evidence/photos, reports. Root-cause/compensation approval is partial. |
| 13 | Customer service / ticketing | Live | Support tickets, macros not yet, customer lookup, parcel actions, SLA, KB, agent queues. |
| 14 | Claims & compensation | Live | Claim intake, evidence, review, decide, settle, finance payout, customer/merchant portals. |
| 15 | Billing, invoicing & finance | Live | Invoices, settlements, credit/prepaid wallet, refunds, reconciliation, expenses, reports, tax. Accounting exports are partial. |
| 16 | Returns management | Live | Return labels/requests, reverse routing, scans, inspection, analytics. Exchange flow is partial. |
| 17 | International & customs | Next | Domestic flows are complete; customs declaration/HS code/duty/broker entities need a separate module. |
| 18 | Compliance, security & audit | Partial | RBAC, audit log, encryption, MFA, rate limits, retention. Missing: DSAR workflow, consent register, PCI evidence, segregation-of-duties reports. |
| 19 | User, role & permission management | Live | Users, roles, permissions, scoping, sessions, 2FA, admin controls. SSO/LDAP remains next. |
| 20 | Master data management | Live | Hubs, zones, areas, postcodes, service points, vehicles, riders, customers, products, templates, import/export. |
| 21 | Communication & notification engine | Live | Email/SMS/push/WhatsApp templates, preferences, lifecycle triggers, in-app inbox, sandbox outbox. |
| 22 | Reporting, analytics & BI | Live | KPI, parcel, rider, merchant, hub, failed, returns, COD, financial, tax, scheduled reports, CSV/XLSX/PDF. Custom builder is partial. |
| 23 | API & integration management | Partial | API keys, webhooks, sandbox, logs, maps/geocoding, payment/SMS hooks. Ecommerce/ERP/WMS/accounting connectors remain next. |
| 24 | Mobile device & app management (MDM) | Next | EAS builds and app config exist; device provisioning/remote wipe/MDM is not built. |
| 25 | Capacity & forecasting | Next | No forecasting/capacity planning module yet. |
| 26 | Sustainability | Next | No CO2 per parcel or emissions reporting yet. |
| 27 | Service disruption & business continuity | Partial | Exceptions/SLA/alerts; formal incident register and crisis workflow are next. |
| 28 | Quality & audit | Partial | Scan history, POD, audit log; mystery shopper/ISO reports are next. |

## Part 2 — User-facing

| Area | Status | Where / notes |
|---|---|---|
| A. Recipient mobile/web | **Added / Partial** | Tracking, live map, ETA, notification prefs, in-flight delivery options, pickup-shop redirect, POD, claims, support. **Added:** persistent delivery preferences (safe place, neighbour, preferred shop, language, notification channels) applied automatically to new parcels. |
| B. Occasional sender web | Live | Quote, book, pay, label, collection, saved addresses, returns, support, tracking. Guest checkout and card/PayPal gateways remain next. |
| C. Business shipper portal/API | Live | Dashboard, single/bulk/API booking, address book, labels, manifest, collections, tracking, redirects, returns, billing, reports, API keys, webhooks. |
| D. Driver app | Live | Route/manifest, stop list, map, scanning, POD, failed delivery, offline queue, COD, attendance, performance. Turn-by-turn navigation is external. |
| E. Pickup shop staff | Live (web) | Dedicated `pickup-shop-panel`; a native shop app is **not required for MVP** because the panel is mobile-responsive. |
| F. Public website | Live | Tracking, pricing, quote, coverage, service points, reviews, contact, FAQ. |

## Part 3 — Cross-cutting

| Capability | Status |
|---|---|
| RBAC for every portal | Live |
| Multi-language | Partial (English/Bangla content; UI localization partial) |
| Multi-currency | Partial (BDT-first) |
| Mobile-responsive web | Live |
| Driver offline mode | Live |
| Real-time sync | Live |
| Barcode/QR scanning | Live |
| Signature/photo proof | Live |
| Push/SMS/email | Live with provider configuration |
| Audit trail | Live |
| Encryption/backups/DR | Partial (field encryption, Atlas backups; DR runbook next) |
| API-first/webhooks | Live |
| Scalability/rate limiting/monitoring | Live (metrics, rate limits, health checks) |
| Accessibility/WCAG | Partial |
| GDPR/DSAR | Partial/Next |

## What was added in this pass

### 1. Recurring pickup schedules

- Model: `PickupSchedule` (`DAILY` / `WEEKLY` / `MONTHLY`, weekdays, monthly day,
  time slot, start/end date, pause/resume/cancel, run counters).
- API: `POST/GET /pickups/schedules`, `GET/PUT /pickups/schedules/:id`,
  `PATCH /pickups/schedules/:id/status`.
- Scheduler: every 5 minutes, creates a normal `PickupRequest` when due; the
  existing rider assignment/scan/complete flow is unchanged.
- Automation toggle: `automation.recurringPickups`.
- UI: merchant portal `/pickups/recurring`; merchant mobile
  `/pickups/recurring`.

### 2. Persistent recipient delivery preferences

- Model: `DeliveryPreference` (safe place, property photo, neighbour + consent,
  preferred pickup shop, default instructions, notification channels, language).
- API: `GET/PUT /customer/delivery-preferences`.
- Applied automatically at parcel creation for customer and merchant bookings;
  explicit booking fields still win.
- UI: customer portal Settings → Delivery preferences; customer mobile
  Profile → Delivery preferences.

### 3. Merchant contracts, credit limits and customer rate cards

- Models: `MerchantContract` (payment terms, billing cycle, credit limit,
  volume commitment, discount, rate-card link, signed/terminated dates),
  `RateCard` (zone/weight rules, discount, minimum charge) and `CrmActivity`
  (call/email/meeting/note/complaint/follow-up with outcome and follow-up date).
  `Merchant` gains `creditHold`, `creditHoldReason`, `parentMerchantId` and
  `accountManagerId`.
- API: `/api/v1/contracts` CRUD, status change, renewal and stats;
  `/contracts/rate-cards` CRUD/archive/duplicate; `/contracts/merchants/:id/credit`
  and `credit-hold`; `/contracts/merchants/:id/crm` and `/contracts/crm/:id`;
  `/contracts/me/contracts` and `/contracts/me/credit` for merchants.
- Credit: a `CREDIT` parcel payment method is gated on an active contract, a
  positive limit, no hold and available credit. Exposure = unpaid invoices
  (`PENDING`/`SENT`/`OVERDUE`) + unbilled credit-booked parcels. Approved
  bookings are stored as `PENDING_INVOICE` with `creditContractId`.
- Pricing: activating a contract syncs its rate card rules into
  `MerchantPricing` (with `basePrice * (1 - discountPct/100)` and `minCharge`
  floor), so quotes and bookings keep the existing pricing path. Contract rows
  are tagged `source: RATE_CARD`; terminating, expiring or archiving the card
  removes them, while manual merchant pricing is preserved.
- UI: admin `/contracts` page (contracts + rate cards, credit panel, holds) and
  merchant-detail tabs; merchant portal `/contracts`; merchant mobile
  Wallet → Contract & credit.

### 4. Pricing governance: promotions, approvals, versioning

- Models: `Promotion` + `PromotionRedemption` (codes, percentage/fixed/free
  delivery, audience and merchant scope, zone/service filters, minimum order,
  maximum discount, total and per-account usage limits, schedule and status),
  `PricingChangeRequest` (proposed manual price bands with requester, reviewer,
  status and applied version) and `PricingVersion` (snapshots of manual bands
  with `MANUAL`/`APPROVAL`/`RESTORE` sources).
- Promotions only discount the output of the normal quote/charge path. A quote
  with an unusable code keeps the original totals and returns
  `promotionError`; a booking rejects an invalid code. Redemption uses an
  atomic usage increment inside the booking transaction, so a failed booking
  never consumes a use.
- Manual price-list writes are recorded as a new version. A `FINANCE_AGENT`
  or `OPERATIONS_MANAGER` can propose a list; a `FINANCE_MANAGER`/admin
  approves or rejects it (rejection requires a note; requester cannot approve
  its own request unless `SUPER_ADMIN`; one pending request per merchant).
  Approving applies the bands and writes an `APPROVAL` version. Restoring a
  version never touches `source: RATE_CARD` rows, so contract pricing is
  preserved.
- API: `/api/v1/pricing-governance/promotions`, `/promotions/:id`,
  `/promotions/:id/status`, `/promotions/validate`, `/promotions/:id/redemptions`,
  `/pricing-changes`, `/pricing-changes/:id/approve|reject|withdraw`,
  `/merchants/:id/pricing/versions`, `/pricing-versions/:id` and
  `/pricing-versions/:id/restore`.
- Booking and quote accept an optional `promotionCode`
  (`POST /parcels`, `GET /merchants/:id/pricing/quote`).
- UI: admin `/pricing-governance` (promotions, approval queue, version
  history/restore); merchant portal parcel creation has a promotion code
  field on the price preview.

## Next implementation order

1. **Customs/international** — HS codes, origin, commercial invoice, duty/tax,
   dangerous goods, broker/customs status.
2. **Driver shifts/training/equipment** — rosters, certifications, issue logs.
3. **Control tower v2** — live map, drag-and-drop reassignment, weather/traffic,
   driver chat.
4. **Sustainability** — CO2 per parcel/route, EV fleet, customer carbon report.
5. **Forecasting/capacity** — volume forecast, depot/staff/vehicle planning,
   peak-season scenarios.
6. **Integrations** — Shopify/WooCommerce/Magento/Amazon/eBay, accounting
   exports, telematics, label printers.
7. **Compliance** — DSAR workflow, consent register, retention policies,
   segregation-of-duties reporting.
