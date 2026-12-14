# Parcel-Level Locker Booking

This is the backend foundation for booking a locker against a parcel at
creation time, with separate **origin drop** and **destination pickup** legs.

## Target flow

1. Customer/merchant creates a parcel and selects:
   - origin locker (sender drop-off)
   - destination locker (recipient pickup)
   - compartment size
   - fee payer: `SENDER` or `RECEIVER`
2. The system reserves the first free matching compartment:
   - origin drop: **3 days** to drop the parcel;
   - destination pickup: **7 days** while the parcel is in transit.
   After the parcel is stored at the destination, the recipient has **3 days**
   to collect it.
3. Sender drops the parcel at the origin locker with the one-time drop code.
4. Pickup rider collects it from the origin locker with the rider
   authorization code.
5. Parcel moves through the normal hub network.
6. Delivery rider stores it in the destination locker; the system generates the
   recipient pickup PIN and sends it to the receiver **and** the sender.
7. Recipient enters the PIN at the locker display; compartment releases and the
   parcel becomes `DELIVERED`.
8. If the parcel is not collected within 3 days, reminders run and the parcel
   is returned to the hub.

## Implemented in this phase

### Data model

- `LockerBooking` collection:
  - direction `ORIGIN_DROP` / `DESTINATION_PICKUP`
  - payer `SENDER` / `RECEIVER`
  - fee / payment status
  - reserved compartment
  - drop code hash, pickup code hash, rider authorization hash
  - origin 3-day / destination 7-day reservation hold, 3-day pickup
    deadline, stored/collected/returned timestamps
- `Parcel` fields:
  - `lockerMode` (`NONE`, `ORIGIN_ONLY`, `DESTINATION_ONLY`, `BOTH`)
  - `originLockerId`, `destinationLockerId`
  - `originLockerBookingId`, `destinationLockerBookingId`
  - `lockerFeePayer`, `lockerFeeAmount`, `lockerFeeStatus`
- `ParcelLocker.lockerFee` — flat fee per locker leg.
- `LockerCompartment.reservedBy` / `reservedAt` / `reservationExpiresAt`.
- New parcel statuses:
  - `LOCKER_BOOKED`
  - `AT_ORIGIN_LOCKER`
  - `AT_DESTINATION_LOCKER`

### Capacity and reservation

- Booking claims the first free compartment of the requested size atomically.
- Locker counters:
  - booking: `availableSlots -1`, `reservedSlots +1`
  - cancel/expiry: `availableSlots +1`, `reservedSlots -1`
- A unique index prevents two bookings for the same parcel + direction.
- Cancelling the parcel releases every reserved locker leg in the same
  transaction.
- A scheduler releases expired reservations (3-day origin / 7-day destination)
  every 5 minutes.
- Admin can trigger `POST /locker-bookings/admin/expire` manually.

### API

```
GET  /api/v1/locker-bookings/available?district=&city=&areaId=&size=
POST /api/v1/parcels
     Body includes: originLockerId, destinationLockerId, lockerSize, lockerFeePayer

GET  /api/v1/locker-bookings                 # my bookings / staff all
GET  /api/v1/locker-bookings/admin/all       # staff list with filters
GET  /api/v1/locker-bookings/:id
POST /api/v1/locker-bookings/:id/cancel
POST /api/v1/locker-bookings/admin/expire

# Rider panel
GET  /api/v1/locker-bookings/rider/parcel/:parcelId
POST /api/v1/locker-bookings/rider/:id/authorization

# Locker display
POST /api/v1/locker-kiosk/drop-off          # sender drop code
POST /api/v1/locker-kiosk/courier-access    # rider opens by one-time code
POST /api/v1/locker-kiosk/unlock            # recipient pickup PIN

# Hosted locker payment page (public)
GET  /api/v1/locker-payments/:paymentId
POST /api/v1/locker-payments/:paymentId/sandbox-pay
POST /api/v1/payments/webhooks/bangla-qr    # HMAC x-signature
```

Parcel create response includes:

```json
{
  "lockerMode": "BOTH",
  "lockerFeeAmount": 100,
  "lockerFeePayer": "RECEIVER",
  "lockerFeeStatus": "PENDING",
  "lockerBookings": [ ... ],
  "lockerDropCodes": [
    { "bookingId": "...", "direction": "ORIGIN_DROP", "code": "123456" }
  ],
  "lockerPayment": {
    "id": "uuid",
    "paymentNumber": "LP-...",
    "amount": 100,
    "method": "BANGLA_QR",
    "status": "PENDING",
    "payer": "RECEIVER",
    "paymentUrl": "https://app.crosscart.com.bd/locker-pay/uuid",
    "qrCode": "data:image/png;base64,...",
    "sandboxMode": true
  }
}
```

`lockerDropCodes` is returned once to the booking creator; only the hash is
stored. One `Payment` (`purpose: LOCKER_FEE`, `method: BANGLA_QR`) covers the
whole locker fee and is linked to every booking and the parcel.

### Portals

- Customer portal **Send Parcel** page:
  - normal / origin-only / destination-only / both
  - origin and destination locker pickers
  - compartment size and fee payer
  - locker fee preview
- Merchant portal **Create Parcel** page:
  - same locker options, using the selected store district and recipient district
- Customer parcel detail shows each locker leg, compartment, status, fee and hold.

### Admin panel

- New **Locker Bookings** page:
  - filter by status / direction
  - see parcel, locker, compartment, fee payer and hold expiry
  - cancel a reserved booking
  - release expired reservations
- Locker create/edit now accepts a per-leg fee.

## Fee and payment (sandbox attached)

The fee is stored on each booking and summarised on the parcel:

- `lockerFeePayer` = `SENDER` or `RECEIVER`.
- `lockerFeeStatus` starts as `PENDING` when the total fee is greater than 0.
- Parcel create creates one `Payment`:
  - `method = BANGLA_QR`, `purpose = LOCKER_FEE`;
  - `reference = parcelId`, status `PENDING`;
  - every locker booking stores `paymentId`, and the parcel stores
    `lockerFeePaymentId`.
- The create response returns the hosted payment link and QR image.
- The payer opens `PUBLIC_BASE_URL/locker-pay/:paymentId` (override with
  `LOCKER_PAYMENT_LINK_BASE_URL`). The public page shows only the fee, tracking
  number and locker legs — no phone numbers or internal account data.
- `POST /locker-payments/:id/sandbox-pay` simulates a successful gateway
  response while `LOCKER_PAYMENT_SANDBOX=true`.
- A live provider can sign the raw body with `PAYMENT_WEBHOOK_SECRET` and POST to
  `/payments/webhooks/bangla-qr`; the same completion path marks the payment,
  every active booking and the parcel `PAID`.
- Replaying sandbox completion or a webhook is idempotent.
- Cancelling the whole parcel refunds a completed sandbox payment and marks the
  locker fee `REFUNDED` in the same transaction.

### Enforcement

`LOCKER_PAYMENT_DUMMY=true` (default) records payments without blocking any
locker action.

With `LOCKER_PAYMENT_DUMMY=false`:

- **sender-pay fee** must be `PAID` before the sender can drop at the origin;
- **receiver-pay fee** and **COD** must be `PAID` before the destination locker
  opens for the recipient;
- the rider's origin collection, destination store and overdue return are never
  blocked by payment.

> The sandbox link collects the **locker fee only**. COD online collection is
> gated by `parcel.paymentStatus`, but the sandbox page does not settle COD yet;
> keep `LOCKER_PAYMENT_DUMMY=true` for COD parcels until the COD payment amount
> and provider settlement rule are connected.

### Live Bangla QR

The sandbox path is fully usable. For live collection, configure the merchant
QR/API credentials, callback URL and secret, then:

1. set `LOCKER_PAYMENT_SANDBOX=false`;
2. keep the same `BANGLA_QR` payment method and signed webhook endpoint;
3. verify amount/reference in the provider callback before settling;
4. switch `LOCKER_PAYMENT_DUMMY=false` when fee enforcement is approved.

**Still needed for live:** merchant QR image or API credentials, callback
secret, exact payload/signature format, and refund/partial-payment rules.

## End-to-end flow now implemented

- Sender drop-off at the origin locker with the one-time drop code.
- A locker-source pickup request is created automatically.
- Rider panel shows the origin/destination locker card and a **one-time
  15-minute authorization code**.
- Rider enters the code on the display under **Courier access**:
  - origin: compartment is released for collection;
  - destination: parcel is stored, recipient PIN generated, SMS sent to both
    recipient and sender;
  - overdue destination: parcel is released for return to the hub.
- Rider scans the parcel through the normal pickup scan (photo/GPS evidence).
- Recipient enters the PIN at the display; compartment releases and the booking
  becomes `COLLECTED`.
- A scheduler runs every 5 minutes and creates a return-to-hub pickup task once
  the 3-day pickup deadline passes, sending an overdue SMS to both parties.

## Next steps

- Pilot with one locker, one merchant, one rider and one recipient in sandbox
  mode.
- Connect the live Bangla QR provider using the signed webhook above.
- Hardware bridge rollout (already optional per display).
