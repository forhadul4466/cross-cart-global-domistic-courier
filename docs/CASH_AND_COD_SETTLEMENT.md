# Cash and COD settlement

This document describes how the delivery charge and cash-on-delivery (COD)
money move through booking, pickup, delivery, rider handover and settlement.

## Booking choice

The sender chooses how the **delivery charge** is paid:

| `deliveryChargePaymentMethod` | Behaviour |
| --- | --- |
| `WALLET` | Debited from the customer/merchant wallet at booking. `paymentStatus = PAID`, `deliveryChargeStatus = PAID`. |
| `CASH` | Collected by the pickup rider. `deliveryChargeStatus = PENDING_PICKUP`, `deliveryChargeCollection = totalCharge`. |

`POST /api/v1/customer/parcels` and `POST /api/v1/parcels` accept
`deliveryChargePaymentMethod`. The legacy `paymentMethod` field still works and
maps to the same choice.

## Pickup rider collection

When a pickup is completed, every parcel with a cash delivery charge still in
`PENDING_PICKUP` is marked:

- `deliveryChargeStatus = COLLECTED`
- `deliveryChargeCollectedBy = <rider id>`
- `deliveryChargeCollectedAt = now`

The total is added to the rider's cash liability (`RiderWallet.codBalance`) with
a `DELIVERY_CHARGE_COLLECTED` ledger row. The rider app shows the amount to
collect before confirming the pickup.

## Rider handover at the hub

`POST /api/v1/cod/deposit` accepts parcels that have either:

- `codStatus = COLLECTED` (cash COD), or
- `deliveryChargeStatus = COLLECTED` (cash delivery charge).

A single deposit can cover both. The deposit records `codAmount` and
`deliveryChargeAmount` separately, marks each parcel `DEPOSIT_PENDING`, and
reduces `RiderWallet.codBalance`.

`PATCH /api/v1/cod/deposits/:id/verify` (hub staff) marks the deposit
`VERIFIED`, sets COD parcels to `DEPOSITED`, sets delivery-charge parcels to
`DEPOSITED` and `paymentStatus = PAID`. Settlement therefore never deducts a
cash delivery charge from the merchant's COD payout a second time.

## COD at delivery

`DeliveryService.confirm` runs this order:

1. If COD was already collected, keep it.
2. Otherwise try to settle the COD from the receiver's wallet.
3. If the receiver has no account or insufficient balance, collect cash and add
   it to the delivery rider's `RiderWallet.codBalance`.

Receiver-wallet settlement:

- Receiver is matched by `recipientUserId`, or by the last 11 phone digits.
- Customer receiver → debit `CustomerWallet`.
- Merchant receiver → debit `MerchantWallet`.
- Parcel is stamped `codStatus = SETTLED`, `codPaymentMethod = RECEIVER_WALLET`.
- Sender is credited:
  - customer sender → `CustomerWallet` with `COD_RECEIVED`
  - merchant sender → `MerchantWallet` with `COD_RECEIVED`
- No rider COD liability or COD commission is created for that parcel.

Because the parcel is already `SETTLED`, neither `/cod/collect` nor
`/cod/deposit` can collect the same COD again.

## My Delivery

`GET /api/v1/parcels/my-deliveries` lists parcels where the authenticated user
is the receiver, matched by:

- linked `recipientUserId`,
- phone number (last 11 digits), or
- full name (case-insensitive exact).

Customers and merchants can open the normal parcel detail screen for these
parcels. Web entry points:

- Customer portal: `/dashboard/deliveries`
- Merchant portal: `/parcels/incoming`

Mobile entry points:

- Customer app: Home → My delivery (`/parcels/incoming`)
- Merchant app: Home → My delivery (`/parcels/incoming`)
