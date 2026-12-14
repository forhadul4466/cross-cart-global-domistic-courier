# Smart Locker Display Panel

A separate Vite app for the touchscreen mounted on each parcel locker:
`frontend/apps/locker-panel` (deployed at `locker.crosscart.com.bd`).

One deployment serves every location. Each display is paired to exactly one
locker, so the same build runs on every locker screen.

## What the display does

| Area | Behaviour |
| --- | --- |
| Home | Locker name/address, live compartment map, available/in-use counts, online state |
| Pickup | 6-digit PIN keypad + QR scanner; calls the kiosk unlock endpoint |
| Sender drop-off | Tracking number + 6-digit drop code; stores the parcel in the origin locker |
| Courier access | Rider enters the one-time authorization code from the rider panel; origin collection / destination store / overdue return |
| Success | Shows the compartment label, tracking reference and door-release state |
| Staff mode | 6-digit staff PIN; overview, parcel drop-off, activity trail, maintenance, unpair |
| Idle | Returns to the home screen after 2 minutes; no customer or staff session stays open |
| Refresh | Grid refreshes every 20s, heartbeat every 60s |
| Offline | Clear offline banner; actions are disabled until the connection returns |

The panel never shows recipient names or phone numbers. Customers only see the
compartment they are collecting.

## End-to-end flow

1. **Admin creates the locker** in Admin → Lockers. Compartments `A1..` are
   generated automatically with mixed sizes and occupancy counters.
2. **Admin pairs the display** with the monitor button on the locker row.
   - Enter the locker code and the generated **pairing code** on the display.
   - The admin also receives a **staff PIN** (shown once) for drop-off and
     maintenance.
3. **Staff drop off a parcel** at the display:
   - Enter the tracking number (non-COD only), choose a size, confirm.
   - The API atomically reserves a compartment, generates a 6-digit pickup PIN,
     stores it on the parcel and sets the parcel to out-for-delivery.
   - The recipient is sent an SMS when Twilio/SMS is configured.
4. **Customer collects the parcel**:
   - Enters the pickup PIN (or scans the QR containing the same code).
   - The API validates the code, releases the compartment, marks the parcel
     delivered and writes a tracking event + access log.
   - If a hardware bridge is configured, the panel asks the lock controller to
     open the door.
5. **Admin can revoke** the display at any time. Parcels and compartments are not
   touched.

## Security model

- The long-lived display key is stored **hashed** in `ParcelLocker.kioskKeyHash`.
  The plaintext key exists only in the display's `localStorage` and is returned
  once during pairing.
- The staff PIN is stored hashed (`kioskStaffPinHash`) and is required for
  drop-off, activity, maintenance and unpairing.
- Customer pickup always requires the parcel pickup PIN (`lockerCode`) or the
  delivery OTP. The display's device key never acts as a staff override.
- The public tracking number is not accepted as an unlock credential.
- Failed PIN attempts are rate-limited: 15 failures per locker in 5 minutes
  blocks further attempts for 5 minutes.
- Legacy staff drop-off (`/assign`) rejects COD parcels because staff cannot
  collect cash at the locker. The parcel-level sender drop-off flow allows COD,
  but once `LOCKER_PAYMENT_DUMMY=false` the online payment must clear before
  the compartment opens.
- Pairing codes expire after 15 minutes and are single use.
- Every successful/failed unlock is written to `LockerAccessLog`, and every
  locker store/pickup writes a `TrackingEvent`.

## API

Public/kiosk routes are under `/api/v1/locker-kiosk`. Protected kiosk requests
send `x-locker-key: <device key>`.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `POST` | `/locker-kiosk/pair` | none | Exchange locker code + pairing code for a device key |
| `GET` | `/locker-kiosk/me` | `x-locker-key` | Locker details, compartment grid, occupancy |
| `POST` | `/locker-kiosk/heartbeat` | `x-locker-key` | Update `lastPingAt` |
| `POST` | `/locker-kiosk/unlock` | `x-locker-key` | Customer pickup with `{ otp }` or `{ qr }` |
| `POST` | `/locker-kiosk/drop-off` | `x-locker-key` | Sender origin drop with `{ trackingNumber, dropCode }` |
| `POST` | `/locker-kiosk/courier-access` | `x-locker-key` | Rider one-time code: collect / store / overdue return |
| `POST` | `/locker-kiosk/assign` | `x-locker-key` + staff PIN | Staff drop-off |
| `POST` | `/locker-kiosk/access-logs` | `x-locker-key` + staff PIN | Recent activity |
| `POST` | `/locker-kiosk/maintenance` | `x-locker-key` + staff PIN | AVAILABLE / MAINTENANCE |
| `POST` | `/locker-kiosk/unpair` | `x-locker-key` + staff PIN | Remove the display link |

Admin routes:

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/v1/lockers/:id/pairing-code` | Generate pairing code + staff PIN |
| `DELETE` | `/api/v1/lockers/:id/kiosk` | Revoke the paired display |

## Hardware lock bridge (optional)

Without a bridge the panel runs in **software release mode**: the compartment is
released in the courier system, the customer takes the parcel and closes the
door.

A real lock controller should expose a local HTTP endpoint:

```
POST {VITE_LOCKER_BRIDGE_URL}/open
Body: {
  "lockerCode": "LKR-DHK-001",
  "compartment": "A7",
  "requestId": "..."
}
Response: { "opened": true }
```

The bridge URL is configured **per display**, not per build:

- at pairing time (optional field on the setup screen), or
- later in **Staff mode → Settings → Lock controller bridge**.

A build-time `VITE_LOCKER_BRIDGE_URL` can provide a default for the whole fleet,
but the per-display value wins. This lets one deployment serve lockers on
different local networks.

The panel calls the bridge only after the backend has successfully unlocked the
compartment. If the bridge fails, the success screen tells the customer to
contact staff; the backend state remains delivered. The bridge must allow the
locker panel origin (`https://locker.crosscart.com.bd`) in CORS.

**HTTPS and mixed content:** a production panel served over HTTPS cannot call a
plain `http://192.168.x.x` bridge (Chrome blocks mixed content). Use one of:

- a local HTTPS bridge with a certificate trusted by the display, or
- a hardware vendor bridge served over HTTPS, or
- a Chromium kiosk profile/enterprise policy that explicitly allows the local
  controller origin.

A `localhost` bridge is treated more leniently by some browsers, but private
LAN HTTP is not reliable from an HTTPS page. Test this on the actual display
before rollout.

Supported integration styles for the controller: HTTP bridge, MQTT-to-HTTP
sidecar, or vendor cloud API wrapped in a tiny local service. The web app never
talks to lock hardware directly.

## Local development

```bash
cd frontend
npm install
npm run dev:locker
```

Runs on `http://localhost:3010` and proxies `/api` to `http://localhost:4000`.

To pair locally:

1. Start the backend and admin panel.
2. Admin → Lockers → create a locker → **Pair display**.
3. Open `http://localhost:3010`, enter the locker code + pairing code.

## Deployment

- Build/run the `locker-panel` workspace (`npm run build:locker`).
- Docker: `docker-compose.frontend.yml` includes `web-locker`.
- Nginx: `locker.crosscart.com.bd` → `crosscart-web-locker:80`.
- Add `https://locker.crosscart.com.bd` to `CORS_ORIGINS` on the API.
- Optional fleet-wide bridge default: `PUBLIC_LOCKER_BRIDGE_URL` (Docker build
  arg) or `VITE_LOCKER_BRIDGE_URL` (local build).
- The panel calls `POST /api/v1/locker-kiosk/pair` unauthenticated; the route is
  rate limited (10 requests/minute/IP).
- The backend must be redeployed for the new `/locker-kiosk` routes.

Recommended display launch (Chromium kiosk mode, auto-restart on crash):

```bat
chrome.exe --kiosk --app=https://locker.crosscart.com.bd
```

Use a dedicated persistent browser profile (not incognito), otherwise the
paired device key in `localStorage` is lost when the browser closes.

The panel requests the Screen Wake Lock API where the browser supports it, and
returns to the home screen after 2 minutes of inactivity. Use the device's
auto-start/kiosk launcher to reopen the URL after a reboot.

## Compartment setup

Admin → Lockers and Support → Locker Setup both expose **Compartments**.
Each physical cell (A1, A10, ...) has its own size (`SMALL`, `MEDIUM`, `LARGE`,
`XLARGE`) and active switch. Occupied/reserved cells cannot be deactivated.
Saving updates `availableSlots` immediately.

## Parcel-level locker bookings

The display pairs to one locker, while parcel booking (origin drop + destination
pickup) is now a separate backend module. See
[LOCKER_BOOKING.md](./LOCKER_BOOKING.md) for the booking model, reservation
rules and phase plan.

Locker fees are paid on the hosted payment page
(`PUBLIC_BASE_URL/locker-pay/:paymentId`); the display never accepts cash or
card data. The payer can scan the Bangla QR from the link. While
`LOCKER_PAYMENT_SANDBOX=true` the page can simulate a successful payment; a
live provider uses the signed `/payments/webhooks/bangla-qr` callback.

## Current boundaries

- SMS actually sends only when Twilio/SMS credentials are configured; otherwise
  the provider logs the message (console fallback) and staff should hand the PIN
  to the recipient.
- Legacy staff drop-off still uses `OUT_FOR_DELIVERY`. Parcel-level bookings use
  the dedicated `LOCKER_BOOKED`, `AT_ORIGIN_LOCKER` and
  `AT_DESTINATION_LOCKER` states.
- Parcel-level destination parcels expire after 3 days and the scheduler creates
  a return-to-hub pickup task automatically. Legacy staff drop-off has no
  automatic expiry and must be handled manually.
- No real door hardware is operated unless the optional bridge is configured.

## Tests

```bash
npx vitest run tests/integration/locker-kiosk.test.ts
```

Covers pairing, one-time codes, device-key auth, non-COD drop-off, pickup PIN
validation, invalid attempts, re-use rejection, maintenance blocking, COD
rejection, activity safety and admin revoke.
