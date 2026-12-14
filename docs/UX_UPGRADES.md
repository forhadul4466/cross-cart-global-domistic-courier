# UX & operations upgrade (A–F)

This release adds the requested user-experience upgrades across every portal,
plus the four quick wins (accessible modal, global search, command center,
unified parcel timeline).

## Shared foundation (`packages/ui`)

- **Accessible dialogs** — `Modal` and `Drawer` now use Radix focus trapping,
  `role="dialog"`, `aria-modal`, ESC close, labelled close buttons and focus
  restoration. Icon-only buttons get an `aria-label`.
- **Theme** — `ThemeProvider` with light/dark/system, persisted in
  `localStorage` and applied through the existing `.dark` design tokens. The
  header has a one-click toggle.
- **Language** — `I18nProvider` with English/Bangla dictionaries for navigation
  and common actions, persisted per browser. The header has an `EN / বাং`
  toggle. Notification templates remain server-side localized by
  `User.language`.
- **Command palette** — `CommandPalette` opens with `Ctrl/Cmd+K`, debounces
  search, supports ↑/↓/Enter/Esc and navigates to the selected record.
- **Skip link** — keyboard users can jump straight to `#main-content`.
- **Dark-mode bridge** — legacy `bg-white` / `text-gray-900` screens are mapped
  to semantic tokens so they remain readable in dark mode.

## Admin panel

- **Command Center** (`/command-center`) - today's bookings, pickups, delivered,
  failed, out-for-delivery, RTO, COD collected/pending, settlements, SLA and
  exceptions; lists for open exceptions, failed deliveries, overdue parcels and
  pending settlements; automation health with failing jobs. If the deployed API
  predates `/ops/today`, the page falls back to the older reporting/exception/
  finance endpoints, marks unavailable metrics with “—” and shows a deployment
  banner instead of a blank error.
- **Global search** in the header (`Ctrl/Cmd+K`), role-scoped across parcels,
  merchants, riders, hubs, tickets and users.
- **Saved views + bulk actions** on Parcels: status filter, named saved views in
  `localStorage`, multi-select, bulk label printing and CSV export.
- **Parcel timeline** — Parcel Detail “Activity” now uses the unified timeline
  (tracking + audit + delivery attempts + COD + returns + exceptions).
- **Automation health** — `/automations/health` shows last run, 7-day success
  rate, failures and average duration.

## Merchant portal

- **Onboarding checklist** — verify account → add store → first parcel, with
  progress and deep links (dismissible).
- **Create Parcel wizard progress** — three-step indicator (store/sender,
  recipient, parcel/payment).
- **Merchant order ID** field with duplicate-booking detection.
- **COD & settlement card** — COD outstanding, settlement due, return rate,
  COD aging buckets and last settlement.
- **Invoice & settlement export** — CSV download on Invoices and Earnings.
- **Settlement dispute** — one click opens a high-priority support ticket with
  the settlement number and net amount attached.
- Existing bulk upload, labels, invoices and notification centre remain.

## Rider panel

- **Offline queue** — accept/start/scan/fail actions can be queued while offline
  and flushed automatically on reconnect; a `SyncStatus` badge shows pending
  actions and a manual Sync button.
- **OTP keypad** — large numeric keypad, clear/backspace and a 60-second resend
  cooldown for the recipient OTP.
- **Scan-first dashboard** — scan or type an AWB to jump straight to the
  delivery task.
- **Cash ledger** (`/cash-ledger`) — COD in hand, deposited, pending handovers,
  wallet balance, parcel-level COD rows, deposits and wallet transactions.
- **Today’s Route** (`/route`) — ordered pickup + delivery stops, current
  location, tap-to-call and Google Maps navigation.
- Settings’ language/dark-mode toggles now use the shared providers.

## Hub panel

- **Dock & Dispatch Board** (`/dock`) - inbound loads awaiting receive/verify
  and outbound loads ready to dispatch side by side, with one-click actions and
  live counts.
- **Delivery board** (`/deliveries`) - today's assigned/in-transit/delivered/
  failed counters, rider and status filters, tracking/recipient search, bulk
  assign, auto-assign to the best rider, reassign, start, fail, redeliver, OTP
  resend and recipient-OTP verification before confirm. Live OTP codes are no
  longer exposed to hub staff.
- **Manifest receiving progress** — received/expected count with a progress bar
  and a warning when verifying before all parcels arrive.
- Existing scan console (camera/manual, inbound/outbound, duplicate/wrong-hub
  handling) remains the primary scanning surface.

## Customer & public tracking

- **Delivery preferences** — new notification card in customer settings for
  SMS/email/WhatsApp/push, Bangla/English and quiet hours. Non-urgent outbound
  channels are suppressed inside the quiet window; OTP and security alerts
  always bypass it.
- **Tracking OTP guidance** — out-for-delivery/assigned shipments show a
  “keep your OTP ready” card and link to delivery preferences.
- **Live rider map** — out-for-delivery shipments show the assigned rider’s
  approximate location (~100 m rounded), cached for at most 30 seconds.
- **ETA** now uses the parcel’s `expectedDelivery` (not the delivered event).

## Finance panel

- **COD aging** chart (0-3, 4-7, 8-14, 15+ days) from `/finance/reports/cod`.
- **Cash handover queue** - submitted rider deposits awaiting finance.
- **Settlement reconciliation** - parcel-level net + adjustments - returns vs
  settlement net, with a reconciled/difference badge.
- **Refunds** (`/refunds`) - create, approve, reject and process refunds.
- **Wallet ledger** (`/wallets`) - every merchant wallet credit/debit with
  merchant/type/status/date filters.
- **Resilience** - older API response shapes are normalized (amount/parcel
  count aliases) and each page is wrapped in an error boundary.

## Support panel

- **Canned replies** in the ticket composer.
- **Assign to me** one-click assignment.
- **Resolution SLA countdown** (overdue/due) in ticket details.
- **Negative feedback queue** (`/feedback/negative`) — 1–2 star ratings with
  comment, ticket and parcel context.

## New APIs

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/search?q=` | role-scoped global search |
| GET | `/api/v1/ops/today` | admin command center snapshot |
| GET | `/api/v1/parcels/:id/timeline` | unified parcel timeline |
| GET | `/api/v1/automations/health` | automation health/7-day metrics |
| GET | `/api/v1/riders/:id/cash-ledger` | rider COD/cash ledger |
| GET | `/api/v1/merchants/:id/health` | COD aging, RTO, SLA, settlement exposure |
| GET | `/api/v1/finance/reports/cod` | now includes `aging` buckets |
| GET | `/api/v1/support/negative-feedback` | 1–2 star feedback queue |

## Permissions

- Search respects merchant, customer, rider, hub, support and finance scopes.
- Command Center is `SUPER_ADMIN`/`ADMIN`.
- Cash ledger is staff/finance plus the rider themself.
- Merchant health is staff/finance plus the owning merchant.
- Negative feedback is support staff/admin.

## Next candidates

- Playwright E2E for booking → pickup → delivery → COD → settlement.
- Cursor pagination and ETag caching on large lists.
- Async export jobs for very large CSV/XLSX downloads.
- Partial settlement/payment (current flow pays the full net amount).
- Full page-by-page Bangla copy (the current dictionary covers navigation and
  common actions).
