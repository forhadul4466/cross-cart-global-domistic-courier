# Receiver identity confirmation & history

Every parcel booking now shows the receiver's previous parcel history before
the booking is submitted. The booking user must explicitly confirm the
receiver's identity and phone number.

## API

```http
GET /api/v1/parcels/receiver-history?phone=01712345678&name=Karim&limit=10
```

Authenticated; available to customer, merchant, rider, hub, support, finance and
admin roles. Phones are matched by the last 11 digits, so all of these resolve
to the same receiver:

- `01712345678`
- `+8801712345678`
- `8801712345678`

### Response

```json
{
  "phone": "01712345678",
  "normalizedPhone": "01712345678",
  "name": "Karim",
  "checkedAt": "2026-12-02T16:00:00.000Z",
  "summary": {
    "total": 12,
    "received": 8,
    "refused": 2,
    "held": 1,
    "failed": 3,
    "returned": 1,
    "cancelled": 0,
    "active": 0,
    "codReceived": 14500,
    "refusalRate": 16.67,
    "successRate": 66.67,
    "riskLevel": "MEDIUM",
    "requiresConfirmation": true,
    "firstSeenAt": "2025-01-10T...",
    "lastSeenAt": "2026-11-28T...",
    "lastDeliveredAt": "2026-11-28T...",
    "lastRefusedAt": "2026-10-12T..."
  },
  "recent": [
    {
      "trackingNumber": "CC-DHK-123456",
      "recipientName": "Karim",
      "status": "DELIVERED",
      "refused": false,
      "failReason": null,
      "codAmount": 1200,
      "createdAt": "2026-11-25T..."
    }
  ]
}
```

## Risk rules

| Risk | Rule |
|---|---|
| `NEW` | No previous parcels |
| `HIGH` | 2+ refusals, 2+ held parcels, or 40%+ refusal rate |
| `MEDIUM` | 1+ refusal, 1+ held, 2+ failed, or 20%+ refusal rate |
| `LOW` | Otherwise |

`requiresConfirmation` is true for `NEW`, `MEDIUM` and `HIGH`.

## Booking integration

Mobile:

- `ReceiverHistoryCard` in `packages/mobile-core` is shown in customer and
  merchant parcel booking after the phone field.
- Booking submit is blocked until the checkbox is ticked.
- `receiverConfirmed: true` is stored on the parcel with
  `receiverIdentityConfirmedAt` / `receiverIdentityConfirmedBy`.

Web:

- `ReceiverHistoryCard` in `frontend/packages/ui` is used in customer send and
  merchant create-parcel forms.
- Same checkbox requirement and payload flag.

## Notes

- `refused` counts parcels with a delivery assignment whose fail reason is
  `CUSTOMER_REFUSED`.
- `held` counts parcels currently in `ON_HOLD`.
- `received` counts `DELIVERED`; `failed` counts `FAILED_DELIVERY`; `returned`
  counts `RETURNED`.
- The history is aggregate-first; recent rows are capped at 25 (default 10).
