# Finance Panel — functionality

## Pages

| Page | Route | What it does |
| --- | --- | --- |
| Dashboard | `/dashboard` | KPI, revenue, COD collected/pending, COD aging, cash-handover queue |
| All Settlements | `/settlements` | Status/merchant filters, open settlement detail |
| Pending Settlements | `/settlements/pending` | Approve PENDING settlements |
| Process Settlements | `/payouts` | Pay APPROVED settlements, continue PARTIALLY_PAID ones, bulk payout CSV |
| Settlement History | `/settlements/history` | COMPLETED/FAILED/PROCESSING/PARTIALLY_PAID history |
| Settlement Detail | `/settlements/:id` | Reconciliation, adjustments, partial payments, disputes, approve/pay |
| Create Settlement | `/payouts/create` | Create a settlement batch for a merchant period |
| Commission Rules | `/commissions/rules` | CRUD/toggle commission rules |
| Merchant Commissions | `/commissions/merchants` | Delivered-parcel commission report |
| Rider Commissions | `/commissions/riders` | Rider commission/payable report |
| Invoices | `/invoices` | List, view/print, PDF, send, remind, mark paid/cancelled/overdue, bulk generate |
| Generate Invoice | `/invoices/generate` | Create a merchant invoice for delivered parcels |
| Payments | `/payments` | Gateway/manual payments, approve/reject, gateway fee + net amount |
| Refunds | `/refunds` | Create, approve, reject and process merchant refunds |
| Wallet Ledger | `/wallets` | All merchant wallet transactions with merchant/type/status/date filters |
| Expenses | `/expenses` | Record and approve operating expenses; feeds true P&L |
| Reconciliation | `/reconciliation` | Import bank/bKash/Nagad/gateway statements, auto/manual match, ignore |
| Financial Reports | `/reports/financial` | Revenue, expenses, profit, margin, XLSX/PDF export |
| Gateway Report | `/reports/gateway` | Gross, gateway fees and net received by payment method |
| Tax Reports | `/reports/tax` | Tax records, search and CSV/PDF export |
| Scheduled Reports | `/reports/scheduled` | Create/pause/run recurring reports emailed to recipients |
| Audit Log | `/audit` | Finance actions by actor/resource/date |
| COD Deposits | `/rider-payments/deposits` | Verify/approve/reject rider cash handovers, adopt legacy rows |
| Withdrawals | `/rider-payments/withdrawals` | Approve/reject/process rider payouts |
| Attendance | `/attendance` | Staff check-in / check-out with optional GPS, monthly rate, worked hours and history |
| Security | `/security` | TOTP two-factor setup/disable |

## Implemented workflows

### Invoice lifecycle
- Status transitions: PENDING → SENT → PAID/OVERDUE/CANCELLED.
- Send invoice email to the merchant, bulk generation for selected merchants,
  overdue sweep, reminder emails with count/last-reminder tracking.
- Printable HTML + PDF download.

### Expenses and true P&L
- Expense categories, pending → approved/rejected review.
- `/finance/reports/financial` now includes approved expenses in monthly
  revenue/expense/profit and category breakdown, so margin is real.

### Reconciliation
- CSV import of date/amount/reference/direction/source/description.
- Auto-match settlements by payment reference and completed payments by
  gateway/reference; unmatched rows stay visible.
- Manual match to settlement/payment/refund, or ignore with a reason.

### Partial settlement and payout batches
- `APPROVED` and `PARTIALLY_PAID` settlements accept partial payments.
- Each payment credits the merchant wallet once with a
  `SETTLEMENT_PARTIAL` ledger row; the status becomes COMPLETED only when the
  remaining balance reaches zero.
- Approved settlements can be exported as one bank/bKash payout CSV with
  merchant bank/bKash account details.

### Settlement disputes
- Open a dispute against a settlement; payouts (full and partial) are blocked
  while it is open.
- Statuses OPEN → UNDER_REVIEW → RESOLVED/REJECTED with resolution note and
  audit entry; the hold clears when no open disputes remain.

### Notifications
- Invoice send/reminder emails.
- Refund approved/processed emails to the merchant.
- Scheduled report emails to configured recipients.

### Reliability
- API response normalization for older builds (`amount`/`parcelCount` aliases).
- Per-page error boundary, safe money/date formatting, chart fallbacks.
- Serial Vitest execution so Mongo replica-set startup is not starved.

## Version-skew behaviour
New finance APIs require the latest backend deployment. The frontend still
renders lists against older API builds through normalization; unavailable
metrics show “—” or an explanatory note instead of crashing.

## Optional next steps
- Direct gateway API settlement imports (bKash/Nagad/SSLCommerz statements).
- Per-bank CSV layouts and bank acknowledgement upload.
- Multi-currency and FX gain/loss.
- Maker-checker approval thresholds for large payouts.
- Merchant self-service dispute/reconciliation portal.
