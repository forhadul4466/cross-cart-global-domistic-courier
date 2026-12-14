# Database Documentation

## Overview

MongoDB database with Mongoose ODM. All models are defined in `src/infrastructure/database/models/`.

## Connection

```typescript
import { connectDatabase } from '@dbmodels/mongoose.js';
await connectDatabase();
```

Uses MongoDB Atlas in production, local MongoDB in development.

## Models

### User Model (`users`)
| Field | Type | Description |
|-------|------|-------------|
| email | String | Unique, indexed |
| password | String | Bcrypt hashed |
| role | String | SUPER_ADMIN, ADMIN, MERCHANT, RIDER, HUB_OPERATIONS, SUPPORT |
| status | String | ACTIVE, INACTIVE, SUSPENDED |
| profile | Mixed | Role-specific profile data |
| permissions | Array | Permission strings |
| lastLoginAt | Date | |
| refreshToken | String | |
| createdAt | Date | |
| updatedAt | Date | |

### Merchant Model (`merchants`)
| Field | Type | Description |
|-------|------|-------------|
| userId | ObjectId | Reference to User |
| companyName | String | |
| companyId | String | NID/TIN |
| email | String | |
| phone | String | |
| address | String | |
| division, district, upazila | String | |
| postalCode | String | |
| kycStatus | String | PENDING, VERIFIED, REJECTED |
| pricingActive | Boolean | |
| codEnabled | Boolean | |
| codLimit | Number | |
| createdAt | Date | |

### Rider Model (`riders`)
| Field | Type | Description |
|-------|------|-------------|
| userId | ObjectId | Reference to User |
| fullName | String | |
| phone | String | |
| nid | String | |
| vehicleType | String | BIKE, AUTO, VAN, TRUCK |
| vehicleNumber | String | |
| licenseNumber | String | |
| status | String | ACTIVE, INACTIVE, SUSPENDED, ON_DUTY |
| currentLocation | Mixed | { lat, lng } |
| available | Boolean | |
| walletId | ObjectId | Reference to RiderWallet |
| performance | Mixed | Delivery stats |
| createdAt | Date | |

### Hub Model (`hubs`)
| Field | Type | Description |
|-------|------|-------------|
| name | String | |
| code | String | Unique |
| type | String | HUB, SORTING_CENTER, LOCKER, SERVICE_CENTER |
| division, district | String | |
| address | String | |
| lat, lng | Number | |
| capacity | Number | Max parcels |
| currentCount | Number | |
| operatingHours | Mixed | |
| isActive | Boolean | |
| createdAt | Date | |

### Parcel Model (`parcels`)
| Field | Type | Description |
|-------|------|-------------|
| trackingNumber | String | Unique, AWB |
| merchantId | ObjectId | |
| riderId | ObjectId | Assigned rider |
| hubId | ObjectId | Current hub |
| recipientName | String | |
| recipientPhone | String | |
| recipientAddress | String | |
| recipientDivision, district, upazila | String | |
| recipientPostalCode | String | |
| weight | Number | kg |
| dimensions | Mixed | { length, width, height } cm |
| codAmount | Number | |
| codStatus | String | NOT_APPLICABLE, COLLECTED, SUBMITTED, VERIFIED |
| serviceType | String | STANDARD, EXPRESS, SAME_DAY, ECONOMY |
| parcelType | String | SMALL_BOX, LARGE_BOX, DOCUMENT, FRAGILE, HEAVY |
| priority | String | Same as serviceType |
| status | String | Parcel status enum |
| deliveryCharge | Number | |
| codFee | Number | |
| totalCharge | Number | |
| estimatedDelivery | Date | |
| deliveredAt | Date | |
| createdAt | Date | |
| updatedAt | Date | |

### Delivery Model (`deliveries`)
| Field | Type | Description |
|-------|------|-------------|
| parcelId | ObjectId | |
| riderId | ObjectId | |
| otp | String | |
| otpVerified | Boolean | |
| status | String | PENDING, IN_PROGRESS, DELIVERED, FAILED, RETURNED |
| pickupLat, pickupLng | Number | |
| deliveryLat, deliveryLng | Number | |
| photo | String | Pickup/delivery photo URL |
| signature | String | Digital signature |
| proofOfDelivery | Mixed | |
| attempts | Number | |
| createdAt | Date | |

### Settlement Model (`settlements`)
| Field | Type | Description |
|-------|------|-------------|
| settlementNumber | String | Unique |
| merchantId | ObjectId | |
| periodStart, periodEnd | Date | |
| totalParcels | Number | |
| totalCodAmount | Number | |
| totalDeliveryCharge | Number | |
| totalCodFee | Number | |
| totalVat | Number | |
| totalDiscount | Number | |
| netAmount | Number | |
| status | String | PENDING, APPROVED, PROCESSING, PAID |
| approvedBy | String | |
| approvedAt | Date | |
| paymentMethod | String | |
| paymentReference | String | |
| createdAt | Date | |

### COD Transaction Model (`cod_transactions`)
| Field | Type | Description |
|-------|------|-------------|
| depositNumber | String | |
| riderId | ObjectId | |
| parcelId | ObjectId | |
| amount | Number | |
| method | String | BANK_TRANSFER, BKASH, NAGAD, CASH |
| status | String | COLLECTED, SUBMITTED, VERIFIED, APPROVED |
| hubId | ObjectId | |
| collectedBy | String | |
| createdAt | Date | |

### Rider Wallet Model (`rider_wallets`)
| Field | Type | Description |
|-------|------|-------------|
| riderId | ObjectId | Unique |
| balance | Number | |
| totalEarned | Number | |
| totalWithdrawn | Number | |
| pendingBalance | Number | |
| lastTransactionAt | Date | |
| createdAt | Date | |

### Rider Earning Model (`rider_earnings`)
| Field | Type | Description |
|-------|------|-------------|
| riderId | ObjectId | |
| type | String | DELIVERY_FEE, PICKUP_FEE, COD_COMMISSION, BONUS, PENALTY |
| amount | Number | |
| parcelId | ObjectId | |
| description | String | |
| status | String | COMPLETED, PENDING |
| createdAt | Date | |

### Zone Model (`zones`)
| Field | Type | Description |
|-------|------|-------------|
| name | String | |
| code | String | Unique |
| type | String | URBAN, SUBURBAN, REGIONAL, RURAL |
| divisionIds | Array | |
| districtIds | Array | |
| upazilaIds | Array | |
| areaIds | Array | |
| postalCodes | Array | |
| baseRate | Number | |
| perUnitRate | Number | |
| isActive | Boolean | |

### Pricing Rule Model (`pricing_rules`)
| Field | Type | Description |
|-------|------|-------------|
| name | String | |
| type | String | WEIGHT, FLAT, ZONE |
| zones | String | Zone type |
| weightMin, weightMax | Number | |
| baseRate | Number | |
| perUnitRate | Number | |
| minCharge | Number | |
| codFeePct | Number | |
| priority | Number | |
| serviceTypes | Array | |
| isActive | Boolean | |

### Webhook Model (`webhooks`)
| Field | Type | Description |
|-------|------|-------------|
| merchantId | ObjectId | |
| url | String | |
| events | Array | Event names |
| secret | String | HMAC secret |
| isActive | Boolean | |
| createdAt | Date | |

### Notification Model (`notifications`)
| Field | Type | Description |
|-------|------|-------------|
| userId | ObjectId | |
| type | String | |
| title, body | String | |
| channel | String | sms, email, whatsapp, push |
| status | String | SENT, DELIVERED, FAILED |
| provider | String | |
| providerId | String | |
| createdAt | Date | |

### Audit Log Model (`audit_logs`)
| Field | Type | Description |
|-------|------|-------------|
| userId | String | |
| action | String | |
| entity | String | |
| entityId | String | |
| details | Mixed | |
| ip | String | |
| userAgent | String | |
| createdAt | Date | |

## Indexes

All models have appropriate indexes for query performance:

- `users.email` — Unique index
- `parcels.trackingNumber` — Unique index
- `parcels.merchantId` — Index
- `parcels.status` — Index
- `parcels.createdAt` — Index (compound with merchantId)
- `settlements.merchantId` — Index
- `settlements.status` — Index
- `rider_wallets.riderId` — Unique index
- `cod_transactions.riderId` — Index
- `cod_transactions.status` — Index
- `hubs.code` — Unique index
- `zones.code` — Unique index
- `webhooks.merchantId` — Index
- `zones.postalCodes` — Index (for zone lookup)

## Address Hierarchy

```
Division (8)
  └── District (64)
       └── Upazila (495)
            └── Thana
                 └── Area
                      └── PostalCode
```

### Address Data & Delivery Areas

The hierarchy is seeded from the public datasets in `scripts/data`:

```bash
npm run seed:addresses
```

> **Destructive:** this deletes and rebuilds `divisions`, `districts`,
> `upazilas`, `thanas`, `areas` and `postal_codes`, and generates new ids on
> every run. Run it only when no hubs, zones or service points reference the
> old ids.

Ongoing changes must not use the full seed. Use the safe, idempotent scripts:

```bash
# Locality aliases (e.g. "Mohakhali DOHS" -> Dhaka Cantonment-TSO).
# Dry run by default; --apply writes only the `aliases` field.
npm run addresses:aliases -- --apply
npm run addresses:aliases -- --apply --replace   # replace instead of append
npm run addresses:aliases -- --file=./my-aliases.json

# Fill stable recipient area ids on legacy parcels that only have free text.
# Dry run by default; only confident, deliverable matches are written.
npm run addresses:backfill-parcels
npm run addresses:backfill-parcels -- --apply --limit=500
```

Alias rows match exactly one area by `division` / `district` / `thana` /
`area` name; ambiguous rows are reported and skipped. `Area.aliases`,
`Area.deliveryAvailable` and `Area.zoneId` are admin-editable.

Address auto-detection works entirely offline against the seeded data.
The optional geocoding fallback is disabled by default
(`GEOCODING_PROVIDER=none`); see `.env.example` for
`GEOCODING_PROVIDER` / `GEOCODING_API_KEY` / `GEOCODING_ENDPOINT` /
`GEOCODING_TIMEOUT_MS` / `GEOCODING_REGION`. Provider results only supply
coordinates — zones and charges always come from internal area ids.

### First Admin

The first super admin is created through the setup wizard
(frontend `/setup` → `POST /api/v1/auth/setup`), not via seeding.

## Query Patterns

### Common Aggregations
- Parcel status counts by period
- COD collection by hub/rider
- Settlement calculations by merchant
- Rider earnings by period
- Delivery performance metrics

### Pagination
All list endpoints use `page` and `limit` query parameters. Default limit is 20, max is 100.

## Data Retention

- Parcel data: Retained indefinitely
- Audit logs: 90 days
- Notification logs: 30 days
- Settlement data: Retained indefinitely

## Backup Strategy

- MongoDB Atlas: Automated nightly backups with point-in-time recovery
- Local: `mongodump` cron job daily
- Retention: 7 daily backups, 4 weekly, 12 monthly
