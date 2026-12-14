# API Documentation

## Overview

All API endpoints are prefixed with `/api/v1`. Authentication uses JWT Bearer tokens.

## Authentication

### Login
```
POST /api/v1/auth/login
Body: { email: string, password: string }
Response: { accessToken, refreshToken, user }
```

### Refresh Token
```
POST /api/v1/auth/refresh
Header: Cookie: crosscart_refresh=<refreshToken>
Response: { accessToken }
```

### Logout
```
POST /api/v1/auth/logout
Header: Authorization: Bearer <accessToken>
```

### Current profile
```
GET /api/v1/auth/me
Header: Authorization: Bearer <accessToken>
Response: { fullName, phone, email, role, avatarUrl, address, city, district, division, postalCode, ... }
```

### Update my profile (every role)
```
PUT /api/v1/auth/me
Header: Authorization: Bearer <accessToken>
Body: { fullName?, phone?, email?, avatarUrl?, address?, city?, district?, division?, postalCode? }
```
Role, status, verification and merchant/hub links are not editable here. Changing
the email resets email verification and sends a fresh verification link; changing
the phone normalizes the BD number and enforces uniqueness.

### Change password
```
POST /api/v1/auth/password/change
Header: Authorization: Bearer <accessToken>
Body: { currentPassword: string, newPassword: string }
```
The current password is verified, reuse is rejected, and every other session is
revoked while the caller's current session stays signed in.

## Address System

The address hierarchy uses UUID ids. All read endpoints are public; writes are
admin-only. Full integration guide: `docs/ADDRESS_SUGGESTIONS.md`.

### Admin full hierarchy (no pagination)
```
GET /api/v1/address/admin/all
Header: Authorization: Bearer <accessToken>   # ADMIN / SUPER_ADMIN / SUPPORT
Response: { divisions, districts, upazilas, thanas, areas, postalCodes, counts }
```
Returns every row so the Location Management screen can display 1000+ postal
codes without the 100-row public list cap.

### Suggest addresses (canonical autocomplete)
```
GET /api/v1/address/suggest?q=banani&limit=8
GET /api/v1/address/suggest?q=1213&deliveryAvailable=true
GET /api/v1/address/suggest?q=mirpur&districtId=<uuid>&limit=10
Response: { query, normalizedQuery, source, count, suggestions: [{
  label, breadcrumb, areaId, areaName, thanaId, thanaName,
  upazilaId, upazilaName, districtId, districtName, divisionId, divisionName,
  postalCode, postalCodes, deliveryAvailable, zoneId, zoneCode, zoneType,
  latitude, longitude
}] }
```

### Legacy hierarchy search
```
GET /api/v1/address/search?q=banani&limit=10
Response: [ hierarchy match ]
```

### Resolve a full address
```
POST /api/v1/address/resolve
Body: { address, limit?, geocoding?, hints?: { districtName?, postalCode?, latitude?, longitude? } }
Auth: authenticated customer/merchant/rider/hub/support/finance/admin
Response: { status, confident, match, candidates, source, postalCode, ... }
```

### Bulk resolve (CSV/import)
```
POST /api/v1/address/resolve-bulk
Body: { addresses: [{ address, hints? }] } // max 50
```

### Hierarchy and lists
```
GET /api/v1/address/hierarchy
GET /api/v1/address/divisions
GET /api/v1/address/divisions/:id
GET /api/v1/address/districts?divisionId=
GET /api/v1/address/upazilas?districtId=
GET /api/v1/address/thanas?upazilaId=
GET /api/v1/address/areas?districtId=&thanaId=&search=&deliveryAvailable=true
GET /api/v1/address/areas/:id
GET /api/v1/address/postal-codes?districtId=&thanaId=&areaId=
GET /api/v1/address/postal-codes/:code
```

### Service points and zones
```
GET /api/v1/address/service-points?districtId=&areaId=&search=&type=&limit=
GET /api/v1/address/service-points/nearby?lat=23.8103&lng=90.4125&radiusKm=10
GET /api/v1/address/zones?isActive=true
POST /api/v1/address/resolve-zone
Body: { divisionId?, districtId?, upazilaId?, thanaId?, areaId?, postalCode? }
```

### Public price quote (area-aware)
```
GET /api/v1/public/pricing/quote?weight=2&district=Dhaka&areaId=<uuid>&codAmount=0
```

## Parcels

### Receiver identity/history (booking guard)
```
GET /api/v1/parcels/receiver-history?phone=01712345678&name=Karim&limit=10
Auth: customer/merchant/rider/hub/support/finance/admin
Response: {
  normalizedPhone, summary: { total, received, refused, held, failed, returned,
  riskLevel, refusalRate, requiresConfirmation, ... }, recent: [...]
}
```
Booking forms show this card and require an explicit identity confirmation.
See `docs/RECEIVER_IDENTITY.md`.

### Create Shipment
```
POST /api/v1/parcels
Body: {
  merchantId: string,
  recipientName: string,
  recipientPhone: string,
  recipientAddress: string,
  recipientDistrict: string,
  recipientUpazila?: string,
  weight: number,
  length?: number,
  width?: number,
  height?: number,
  codAmount?: number,
  serviceType?: 'STANDARD'|'EXPRESS'|'SAME_DAY'|'ECONOMY',
  parcelType?: 'SMALL_BOX'|'LARGE_BOX'|'DOCUMENT'|'FRAGILE'|'HEAVY'
}
Response: { awb, trackingNumber, labelUrl, qrUrl }
```

### Track Shipment
```
GET /api/v1/parcels/:awb
Response: { awb, status, history: [{ status, hub, timestamp, note }], currentLocation?, codAmount }
```

### Get Shipment Rate Quote
```
GET /api/v1/parcels/rate?weight=2&serviceType=STANDARD&postalCode=1000&codAmount=500
Response: { zoneType, billableWeight, deliveryCharge, codFee, vatAmount, totalCharge }
```

### Update Status
```
PUT /api/v1/parcels/:awb/status
Body: { status, note?, hubId? }
```

### Bulk Booking File
```
GET  /api/v1/parcels/bulk-template     -> .xlsx template (Parcels + Instructions sheets)
POST /api/v1/parcels/bulk-file         multipart field: file (.csv or .xlsx)
Limits: 500 data rows / 5 MB. Legacy .xls is rejected; save as .xlsx.
Response: { created, failed, results: [{ row, ok, trackingNumber?, reason?, message? }] }
```
Headers are matched case-insensitively in English and Bangla. Supported
columns include merchant order id, sender/recipient details, postal code,
weight, package type, contents, declared value, COD amount, delivery charge,
priority and delivery note. Excel numeric phone numbers that lost the leading
zero are repaired automatically.

### Scan evidence

Hub inbound/sort/outbound, pickup barcode scans and rider delivery scans accept
optional `photo`, `latitude` and `longitude`. The API stores them on the
parcel's scan history so admin can show every scan point with a photo and map
link. Clients send a compressed JPEG data URL.

## Deliveries

### Rider Pickup Confirmation
```
POST /api/v1/deliveries/:id/pickup
Body: { otp: string, photo?: string, signature?: string, latitude?: number, longitude?: number }
```

### Rider Delivery Confirmation
```
POST /api/v1/deliveries/:id/deliver
Body: { otp: string, photo?: string, signature?: string, latitude?: number, longitude?: number, codAmount?: number }
```

### Hub Scan
```
POST /api/v1/deliveries/:id/scan
Body: { hubId, action: 'RECEIVE'|'DISPATCH'|'SORT', note?: string }
```

## COD

### Record COD Collection
```
POST /api/v1/cod/collect
Body: { riderId, parcelId, codAmount, depositMethod }
Response: { depositNumber, amount, status }
```

### Submit Deposit
```
POST /api/v1/cod/deposit
Body: { riderId, depositNumber, amount, parcelIds[], method, hubId?, note? }
```

### Verify Deposit
```
POST /api/v1/cod/verify
Body: { depositId }
```

### Approve Deposit
```
POST /api/v1/cod/approve
Body: { depositId }
```

### Reject Deposit
```
Finance/admin route: POST /api/v1/finance/rider-deposits/:id/reject   Body: { note? }
Returns the cash to the rider's COD liability and the parcels to COLLECTED.
```

### Adopt Legacy Deposit
```
Finance/admin/hub route: POST /api/v1/finance/rider-deposits/:id/adopt
Legacy PENDING rows predate the cash-handover workflow. Adoption moves the
parcels COLLECTED → DEPOSIT_PENDING, transfers the rider's COD wallet liability,
and sets the row to SUBMITTED so the normal hub-verify → finance-approve path
takes over. Fails safely if the parcels are not COLLECTED, the amount does not
match, or the rider's ledger would go negative.
```

Deposit lifecycle: `COLLECTED` (rider liability ledger) → `SUBMITTED` → `VERIFIED` (hub counted the cash) → `APPROVED` (finance signed off). Rejection is possible until approval. The finance endpoints under `/api/v1/finance/rider-deposits` operate on the same workflow; riders can also create their own handover there (`riderId` + `parcelIds` required, amount optional).

### COD Summary
```
GET /api/v1/cod/summary?hubId=...&riderId=...&fromDate=...&toDate=...
Response: { totalCod, totalCount, pending, verified, approved }
```

## Settlements

### Calculate Settlement
```
POST /api/v1/settlement/calculate
Body: { merchantId, periodStart, periodEnd }
Response: { grossCod, totalDeliveryCharges, totalRefunds, netPayable }
```

### Create Settlement
```
POST /api/v1/settlement
Body: { merchantId, periodStart, periodEnd, totalParcels, totalCodAmount, totalDeliveryCharge, totalCodFee, totalVat, netAmount }
```

### List Settlements
```
GET /api/v1/settlement?merchantId=...&status=...&page=1&limit=20
```

### Approve Settlement
```
POST /api/v1/settlement/:id/approve
```

### Process Settlement
```
POST /api/v1/settlement/:id/process
```

### Mark Paid
```
POST /api/v1/settlement/:id/pay
Body: { paymentMethod?, paymentReference? }
Credits the merchant wallet exactly once (balance += netAmount, pendingBalance -= netAmount).
```

### Add Adjustment
```
POST /api/v1/settlement/:id/adjustments
Body: { amount, reason }        // amount > 0 = credit to merchant, < 0 = debit
Only pending settlements can be adjusted; netAmount is updated immediately.
```

Settlement lifecycle: `PENDING` (wallet `pendingBalance` already reflects the net) → `APPROVED` → `PROCESSING` → `COMPLETED` (wallet credited once, transactionally). The finance endpoints under `/api/v1/finance/settlements` use the same lifecycle, so both surfaces stay consistent.

## Reports

### Shipment Report
```
GET /api/v1/reports/shipments?merchantId=...&status=...&district=...&fromDate=...&toDate=...&page=1&limit=20
Response: { data, meta, summary: { total, delivered, deliveredRate, failed, returned } }
```

### Financial Report
```
GET /api/v1/reports/financial?fromDate=...&toDate=...&merchantId=...
Response: { revenue, codCollected, settlementsPaid, expenses, profit }
```

### Failed Delivery Report
```
GET /api/v1/reports/failed-deliveries?fromDate=...&toDate=...&hubId=...&riderId=...
Response: { rows }
```

### Return (RTO) Report
```
GET /api/v1/reports/returns?fromDate=...&toDate=...&merchantId=...
Response: { rows }
```

### Daily COD Report
```
GET /api/v1/reports/cod-daily?fromDate=...&toDate=...
Response: { totalCollected, totalDeposited, totalOutstanding, rows }
```

All three are also available as ad-hoc (`POST /api/v1/reports/generate`) and scheduled report types (`FAILED_DELIVERY`, `RETURN`, `COD_DAILY`).

### Export CSV
```
GET /api/v1/reports/shipments/export-csv?...
Response: text/csv
```

## Webhooks

### Register Webhook
```
POST /api/v1/webhooks
Body: { url, events: string[], secret }
```

### Verify Signature
```
POST /api/v1/webhooks/verify-signature
Body: { payload, signature, secret }
Response: { valid }
```

### Generate Idempotency Key
```
POST /api/v1/webhooks/generate-idempotency
Body: { webhookId, event, payload }
Response: { idempotencyKey }
```

### Retry Delay
```
GET /api/v1/webhooks/retry-delay?retryCount=2
Response: { retryCount, delayMs }
```

## Maps & GPS

### Geocode Address
```
GET /api/v1/maps/geocode?query=Dhaka+Banladesh
Response: [{ lat, lng, display_name, type }]
```

### Reverse Geocode
```
GET /api/v1/maps/reverse?lat=23.8103&lng=90.4125
Response: { address, division, district, upazila }
```

### Get Route
```
GET /api/v1/maps/route?origin=lat,lng&destination=lat,lng&overview=full
Response: { distance, duration, geometry }
```

### Update Rider Location
```
POST /api/v1/maps/rider/:riderId/location
Body: { latitude, longitude }
```

### Get Rider Location
```
GET /api/v1/maps/rider/:riderId/location
Response: { latitude, longitude, updatedAt }
```

## Notification

### Send Notification
```
POST /api/v1/notifications/send
Body: { userId, type, title, body, channel: 'sms'|'email'|'whatsapp'|'push', variables? }
```

### Get Notification History
```
GET /api/v1/notifications?userId=...&channel=...&status=...
```

## Rate Engine

### Calculate Rate
```
GET /api/v1/rates/calculate?weight=2&serviceType=STANDARD&originDivision=Dhaka&destinationDivision=Chattogram&codAmount=500
Response: { zoneType, billableWeight, deliveryCharge, codFee, vatAmount, totalCharge }
```

### List Pricing Rules
```
GET /api/v1/rates/rules?type=WEIGHT&zones=NATIONWIDE&page=1&limit=20
```

### Create Pricing Rule (Admin)
```
POST /api/v1/rates/rules
Body: { type, zones, weightMin, weightMax, baseRate, perUnitRate, minCharge, priority, serviceTypes }
```

## Audience Pricing (multi-audience price rules)

Unified pricing for **CUSTOMER**, **MERCHANT** and **HUB_BOOKING** audiences.
Read access: SUPER_ADMIN, ADMIN, SUPPORT_MANAGER, SUPPORT_AGENT, FINANCE_MANAGER, FINANCE_AGENT.
Write access: SUPER_ADMIN, ADMIN, SUPPORT_MANAGER, FINANCE_MANAGER.
The quote endpoint is open to any authenticated user.

Resolution order (first match wins): audience + scopeId → audience + zone →
audience GLOBAL rule → built-in fallback (a quote is **never** null).
VAT% comes from the rule (`vatPct`, default 5); service-type multipliers:
STANDARD ×1, EXPRESS ×1.5, SAME_DAY ×2, NEXT_DAY ×1.25, ECONOMY ×0.8.

### Price Quote
```
GET /api/v1/pricing/rules/quote?audience=CUSTOMER&weight=2&zone=Dhaka&codAmount=500&serviceType=STANDARD
Response: { audience, billableWeight, basePrice, weightCharge, distanceCharge, deliveryCharge, codFee, vatAmount, totalCharge, appliedRule, fallback }
```

### List / Get Rules
```
GET /api/v1/pricing/rules?audience=CUSTOMER&scope=GLOBAL&serviceType=STANDARD&isActive=true&page=1&limit=20
GET /api/v1/pricing/rules/:id
```

### Create / Update / Toggle / Delete Rule (writers)
```
POST   /api/v1/pricing/rules
Body: { audience, name, scope, scopeId?, zones?, serviceType, weightMin, weightMax, basePrice, perKgRate, perKmRate, codFeePct, codFeeMin, codFeeMax?, pickupFee, deliveryFee, remoteSurcharge, fuelSurcharge, minCharge, maxCharge?, vatPct, discountPct, priority, isActive, effectiveFrom?, effectiveTo? }
PUT    /api/v1/pricing/rules/:id
PATCH  /api/v1/pricing/rules/:id/status     Body: { isActive }
DELETE /api/v1/pricing/rules/:id
```

### Duplicate / Bulk / Preview (writers / viewers)
```
POST /api/v1/pricing/rules/:id/duplicate        → copies the rule as an inactive draft
POST /api/v1/pricing/rules/bulk-update          Body: { ids: [], isActive?, priority? }
POST /api/v1/pricing/rules/preview              Body: { audience, weight, zone?, codAmount?, serviceType?, ... }
```

## Customer Wallet

Customer wallets are created lazily on first use. Top-ups flow through the
sandbox payment gateway (purpose `CUSTOMER_WALLET_TOPUP`) — complete them with
`POST /api/v1/payments/:id/execute`.

### My Wallet
```
GET /api/v1/customer/wallet
Response: { balance, bonusBalance, totalTopUp, totalSpent, totalRefunded, status }
```

### My Transactions
```
GET /api/v1/customer/wallet/transactions?type=TOPUP&page=1&limit=20
```

### Top Up
```
POST /api/v1/customer/wallet/top-up
Body: { amount, method: BKASH | NAGAD | CARD | BANK }   (min ৳10)
Response: { paymentNumber, gateway: { redirectUrl: /payments/:id/execute, sandboxMode: true } }
```

### Pay a Parcel from Wallet
```
POST /api/v1/customer/wallet/pay
Body: { parcelId }
```
Parcel creation also accepts `paymentMethod: 'WALLET'` to charge the wallet at
creation time (see Parcels).

### Staff Views (ADMIN / FINANCE / SUPPORT)
```
GET  /api/v1/customer/wallet/admin/wallets?status=ACTIVE&page=1&limit=20
GET  /api/v1/customer/wallet/admin/transactions?userId=&type=&page=1&limit=20
GET  /api/v1/customer/wallet/admin/:userId
```

### Staff Adjust / Refund (SUPER_ADMIN / ADMIN / FINANCE_MANAGER)
```
POST /api/v1/customer/wallet/admin/:userId/adjust
Body: { amount, type: BONUS | ADMIN_ADJUST | ADMIN_DEDUCT, reason }

POST /api/v1/customer/wallet/admin/refund
Body: { parcelId, reason? }   → credits a wallet-paid parcel charge back to the customer
```

## Lockers & Smart Display

Admin lockers (staff JWT):
```
GET    /api/v1/lockers?district=&status=&page=1&limit=20
POST   /api/v1/lockers
GET    /api/v1/lockers/:id
PUT    /api/v1/lockers/:id
DELETE /api/v1/lockers/:id
POST   /api/v1/lockers/:id/assign          Body: { parcelId, size? }
POST   /api/v1/lockers/:id/compartments/:compartmentId/unlock
PATCH  /api/v1/lockers/:id/status
POST   /api/v1/lockers/:id/pairing-code    Admin only - pairing code + staff PIN
DELETE /api/v1/lockers/:id/kiosk           Admin only - revoke display
```

Smart-locker display (no staff JWT; paired requests send `x-locker-key`):
```
POST /api/v1/locker-kiosk/pair          Body: { code, pairingCode } -> deviceKey (shown once)
GET  /api/v1/locker-kiosk/me
POST /api/v1/locker-kiosk/heartbeat
POST /api/v1/locker-kiosk/unlock        Body: { otp? , qr? }
POST /api/v1/locker-kiosk/assign        Body: { staffPin, trackingNumber, size? }
POST /api/v1/locker-kiosk/access-logs   Body: { staffPin, limit? }
POST /api/v1/locker-kiosk/maintenance   Body: { staffPin, status }
POST /api/v1/locker-kiosk/unpair        Body: { staffPin }
```

A pickup PIN is the parcel `lockerCode` issued at drop-off (or its
`deliveryOtp`). The AWB is never a credential. COD parcels are rejected by the
legacy locker-assignment route.
See [LOCKER_PANEL.md](./LOCKER_PANEL.md) for the display flow and hardware
bridge.

### Parcel-level locker bookings

Parcels can reserve an origin drop and a destination pickup compartment when
they are created.

```
GET  /api/v1/locker-bookings/available?district=&city=&areaId=&size=
POST /api/v1/parcels
     Body adds: originLockerId, destinationLockerId, lockerSize, lockerFeePayer
GET  /api/v1/locker-bookings
GET  /api/v1/locker-bookings/admin/all
GET  /api/v1/locker-bookings/:id
POST /api/v1/locker-bookings/:id/cancel
POST /api/v1/locker-bookings/admin/expire

GET  /api/v1/locker-bookings/rider/parcel/:parcelId
POST /api/v1/locker-bookings/rider/:id/authorization
POST /api/v1/locker-kiosk/drop-off
POST /api/v1/locker-kiosk/courier-access

GET  /api/v1/locker-payments/:paymentId
POST /api/v1/locker-payments/:paymentId/sandbox-pay
POST /api/v1/payments/webhooks/bangla-qr

PUT  /api/v1/lockers/:id/compartments
     Body: { compartments: [{ id, size?, isActive? }] }
```

`PUT /lockers/:id/compartments` is available to **admin and support**
(`SUPPORT_MANAGER`, `SUPPORT_AGENT`). It sets the size of individual cells
(A1, A10, ...), can deactivate a free cell, and keeps `availableSlots` in sync.
Occupied or reserved cells cannot be deactivated. The same roles can update
locker details and locker status.

Parcel create returns `lockerPayment` with a hosted payment link and Bangla QR
data URL. The public payment page exposes only fee, tracking number and locker
legs. `sandbox-pay` completes it while `LOCKER_PAYMENT_SANDBOX=true`; a live
provider uses the HMAC `x-signature` webhook instead.

The first free matching compartment is reserved atomically for 3 days.
Cancelling the parcel releases every reserved leg. `lockerBookings` and
`lockerDropCodes` are returned once from parcel create. See
[LOCKER_BOOKING.md](./LOCKER_BOOKING.md).

New parcel statuses: `LOCKER_BOOKED`, `AT_ORIGIN_LOCKER`,
`AT_DESTINATION_LOCKER`. Locker fees and COD are recorded; with
`LOCKER_PAYMENT_DUMMY=true` they do not block the flow. Set
`LOCKER_PAYMENT_DUMMY=false` to require a sender-pay fee before origin drop and
the receiver-pay fee/COD before destination unlock.

Locker pickup requests use `source: LOCKER`. The origin drop creates one
automatically. Destination store generates the recipient PIN and sends it to
the recipient and the sender. After 3 days the return-to-hub task is created.

## Hub Bookings

Customers reserve a hub drop-off slot (optionally a locker). Prices come from
`HUB_BOOKING` audience pricing rules; `WALLET` payments debit instantly and are
refunded automatically on cancellation.

### Quote / Create / List / Cancel
```
GET  /api/v1/hub-bookings/quote?hubId=&lockerSize=SMALL|MEDIUM|LARGE&parcelCount=1
POST /api/v1/hub-bookings
Body: { hubId, slotDate: "YYYY-MM-DD", slotTime: "HH:mm", lockerSize?, parcelCount?, paymentMethod: WALLET|CASH|ONLINE, notes? }
GET  /api/v1/hub-bookings?status=&page=1&limit=20        → my bookings
POST /api/v1/hub-bookings/:id/cancel
```

### Staff (ADMIN / HUB / SUPPORT)
```
GET  /api/v1/hub-bookings/admin/all?hubId=&userId=&status=&page=1&limit=20
POST /api/v1/hub-bookings/admin/:id/complete
```

## Mobile Bootstrap

### App config
```
GET /api/v1/app/config        (public)
Response: {
  minVersion, latestVersion, forceUpdate, maintenance, maintenanceMessage,
  supportPhone, supportEmail,
  features: { locker, whatsapp, bulkImport, ... }
}
```
Only `SystemConfig` documents flagged `isPublic` override the environment
defaults; operational secrets are never returned. The mobile apps use
`minVersion` (and `forceUpdate` with `latestVersion`) for the update gate and
`maintenance` for the maintenance screen. A failed request fails open, so a
config outage never blocks login.

## Auth (Public)

### Register Merchant
```
POST /api/v1/auth/register/merchant
Body: { email, password, companyName, phone, address }
```

### Register Rider
```
POST /api/v1/auth/register/rider
Body: { email, password, fullName, phone, nid, vehicleType, vehicleNumber }
```

### Forgot Password
```
POST /api/v1/auth/forgot-password
Body: { email }
```

### Reset Password
```
POST /api/v1/auth/reset-password
Body: { token, newPassword }
```

## Account Closure

### Delete my account
```
DELETE /api/v1/auth/account
Auth: Bearer access token
Response: { success: true, data: null, message: "Account deleted" }
```
Self-service and immediate. The user is deactivated, every session, trusted
device and push token is revoked, permissions and OTPs are deleted, and PII is
anonymized in place (phone becomes `deleted-<userId>`, email/password/2FA/avatar
are removed). Saved customer addresses, in-app notifications and merchant staff
memberships are deleted or deactivated. Rider KYC/bank details and merchant
business details are scrubbed from their profile documents (NID, licence,
photos, payout accounts, address, tax/registration details), and uploaded KYC or
avatar files are removed from storage. Financial, parcel and audit records keep
their immutable `userId` reference. Access tokens already issued are rejected
immediately by the API instance that handled the closure, and by every instance
sharing the same Redis deployment; without Redis they expire within 15 minutes.
The operation is idempotent: retrying after a network failure succeeds.

## WebSocket Events

### Client → Server
- `join-parcel:{awb}` — Join room for parcel tracking
- `join-rider:{riderId}` — Join room for rider tracking
- `request-location:{riderId}` — Request current rider location
- `send-notification` — Send notification to user

### Server → Client
- `parcel:status-update` — `{ awb, status, timestamp, hub? }`
- `parcel:location-update` — `{ awb, lat, lng }`
- `rider:assigned` — `{ parcelId, riderId, pickupLocation }`
- `rider:location` — `{ riderId, lat, lng }`
- `notification` — `{ userId, title, body }`
- `delivery:updated` — `{ parcelId, status, note }`

## Error Format

```json
{
  "success": false,
  "error": {
    "code": "BAD_REQUEST",
    "message": "Validation error",
    "details": [...]
  }
}
```

### Error Codes
- `BAD_REQUEST` — Invalid input
- `NOT_FOUND` — Resource not found
- `UNAUTHORIZED` — Missing/invalid token
- `FORBIDDEN` — Insufficient permissions
- `CONFLICT` — Duplicate resource
- `RATE_LIMITED` — Too many requests
- `INTERNAL_ERROR` — Server error
