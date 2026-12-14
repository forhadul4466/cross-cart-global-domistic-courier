# Cross Cart Local Courier — Architecture Documentation

## Overview

Cross Cart Local Courier is a full-stack courier and logistics management platform built for Bangladesh. It handles parcel tracking, COD settlements, rider management, hub operations, and merchant analytics with real-time GPS tracking and WebSocket communication.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14, React 18, TypeScript, Tailwind CSS, shadcn/ui |
| Backend | Node.js 22+, Fastify, TypeScript |
| Database | MongoDB + Mongoose |
| Cache | Redis (optional — jobs run inline without it) |
| Realtime | Socket.IO |
| Maps | OpenStreetMap, Leaflet, OSRM, Nominatim |
| Barcode | Code 128 |
| QR | qrcode |
| Reports | Excel/CSV, PDF |
| Auth | JWT (access + refresh), RBAC + Permissions |
| Deployment | Vercel (frontend), Node/Fastify (backend), MongoDB Atlas |

## Monorepo Structure

```
cross-cart-bangladesh-main/
├── src/                          # Backend Fastify server
│   ├── index.ts                  # Main entry point
│   ├── core/                     # Shared utilities
│   │   ├── middleware/           # Auth, RBAC, rate limiting
│   │   ├── errors/               # Custom error classes
│   │   ├── types/                # TypeScript types
│   │   ├── constants/            # App constants
│   │   └── utils/                # Helpers, response formatters
│   ├── infrastructure/           # Infrastructure layer
│   │   ├── database/             # Mongoose models, connection
│   │   ├── cache/                # Redis client
│   │   └── socket/               # Socket.IO gateway
│   └── modules/                  # Feature modules
│       ├── auth/                 # Authentication
│       ├── address/              # Bangladesh address hierarchy
│       ├── parcel/               # Parcel lifecycle
│       ├── delivery/             # Delivery management
│       ├── hub/                  # Hub operations
│       ├── rider/                # Rider management
│       ├── merchant/             # Merchant management
│       ├── cod/                  # COD workflow
│       ├── settlement/           # Merchant settlements
│       ├── notification/         # SMS/Email/WhatsApp/Push
│       ├── webhooks/             # Webhook system
│       ├── pricing/              # Rate engine
│       ├── reporting/            # Reports & analytics
│       ├── maps/                 # Map/GPS services
│       └── route/                # Route optimization
├── frontend/                     # Next.js monorepo
│   ├── apps/                     # Individual apps
│   │   ├── admin-panel/          # Admin dashboard
│   │   ├── merchant-portal/      # Merchant dashboard
│   │   ├── customer-portal/      # Customer portal
│   │   ├── rider-panel/          # Rider PWA
│   │   ├── hub-panel/            # Hub operations
│   │   ├── tracking-website/     # Public website
│   │   └── operations-panel/     # Operations dashboard
│   ├── packages/                 # Shared packages
│   │   ├── ui/                   # Shared components
│   │   ├── types/                # Shared TypeScript types
│   │   ├── constants/            # Shared constants
│   │   └── utils/                # Shared utilities
│   └── turbo.json                # Turborepo config
├── scripts/                      # Utility scripts
├── docs/                         # Documentation
├── IMPLEMENTATION_PLAN.md        # Detailed implementation plan
└── package.json
```

## Module Architecture

Each module follows a clean architecture pattern:

```
src/modules/{moduleName}/
├── routes/
│   └── index.ts              # Fastify route registration
├── controllers/
│   └── xxx.controller.ts     # Request handlers
├── services/
│   └── xxx.service.ts        # Business logic
├── validators/
│   └── xxx.validator.ts      # Zod validation schemas
└── types/
    └── xxx.types.ts          # TypeScript interfaces
```

## Authentication & Authorization

### JWT Flow
1. User logs in → Server returns `accessToken` (15m) + `refreshToken` (7d)
2. Access token sent in `Authorization: Bearer <token>` header
3. Refresh token sent in HttpOnly cookie
4. Token refresh endpoint issues new access token

### RBAC + Permissions
- Roles: `SUPER_ADMIN`, `ADMIN`, `MERCHANT`, `RIDER`, `HUB_OPERATIONS`, `SUPPORT`
- Each role has permissions defined in `UserPermission` model
- Middleware `authenticate` + `authorize` enforces access control

## Database Schema Highlights

### Core Collections
- `users` — Authentication, roles, profiles
- `merchants` — Business details, pricing, KYC
- `riders` — Profile, vehicle, availability, earnings
- `hubs` — Location, capacity, operating hours
- `parcels` — Shipment lifecycle, tracking, COD
- `deliveries` — Delivery attempts, POD, GPS proofs
- `settlements` — Merchant financial settlements
- `cod_transactions` — Cash-on-delivery tracking
- `rider_deposits` — Rider COD deposits
- `rider_wallets` — Rider earnings and withdrawals
- `webhooks` — Merchant webhook configurations
- `notifications` — Notification delivery logs
- `audit_logs` — System activity trail
- `pricing_rules` — Zone-based pricing configuration
- `zones` — Geographic zones for pricing
- `address_hierarchy` — Division/District/Upazila/Thana/Area

### Parcel State Machine
```
BOOKED → PICKUP_REQUESTED → PICKUP_ASSIGNED → PICKED_UP → IN_TRANSIT
  → OUT_FOR_DELIVERY → DELIVERED
  → RETURN_REQUESTED → RETURN_IN_TRANSIT → RETURNED
  → ON_HOLD → RETURNED
  → FAILED_DELIVERY → RETURNED
```

## Real-time Communication

### Socket.IO Events
- `parcel:status-update` — Broadcast status changes
- `rider:location` — Real-time GPS tracking
- `rider:assignment` — New pickup assignment
- `notification:send` — Push notifications
- `hub:scan` — Hub scan events

## API Design

### REST Patterns
- `GET /api/v1/{resource}` — List with pagination
- `GET /api/v1/{resource}/:id` — Get single
- `POST /api/v1/{resource}` — Create
- `PUT /api/v1/{resource}/:id` — Update
- `DELETE /api/v1/{resource}/:id` — Delete
- Public endpoints use `public*` route groups (no auth)
- Admin endpoints use `adminOnly` authorization

### Response Format
```json
{
  "success": true,
  "data": {},
  "message": "Success"
}
```

Paginated responses include `meta` with `total`, `page`, `limit`, `totalPages`.

## Rate Engine

Zone-based pricing with multiple resolution layers:
1. Merchant-specific pricing (from `MerchantPricing`)
2. Global pricing rules (from `PricingRule`)
3. Weight-based fallback calculation

Factors: weight, volumetric weight, service type, COD amount, zone type, distance.

## Notification System

Provider abstraction supporting:
- **SMS**: Twilio, bKash/Nagad SMS API
- **Email**: SMTP (Nodemailer)
- **WhatsApp**: Meta Cloud API
- **Push**: Firebase Cloud Messaging

Each provider implements the same interface: `send()` returns `{ success, provider, messageId? }`.

## Webhook System

- HMAC-SHA256 signature verification
- Idempotent delivery with deduplication keys
- Exponential backoff retry (configurable max 3 attempts)
- Delivery logs with response codes and error details

## Map & GPS Integration

- **Base Maps**: OpenStreetMap tiles via Leaflet
- **Routing**: OSRM for route calculation
- **Geocoding**: Nominatim for address-to-coordinates
- **Live Tracking**: WebSocket-based rider GPS updates
- **Service Points**: Hub/locker/service center locations

## Security

- JWT with access + refresh tokens (HttpOnly cookies)
- Bcrypt password hashing
- Rate limiting on auth endpoints
- Input validation with Zod
- CORS configured per environment
- Audit logs for all sensitive operations
- SQL injection protection via Mongoose ORM
- XSS protection via Helmet headers

## Deployment

### Frontend (Vercel)
- `frontend/apps/*` deployed as individual deployments
- `frontend/apps/tracking-website` is the public marketing site
- Environment variables via Vercel dashboard

### Backend (Node.js)
- Fastify server deployed on Railway in production (`https://ccg-app.up.railway.app`); can also run on a VPS or container
- Environment variables configured per environment (Railway dashboard or `.env`)
- MongoDB Atlas for cloud database

### Database (MongoDB Atlas)
- Replica set with read/write concern
- Indexes on all queryable fields
- Connection pooling configured

## Monitoring & Observability

- Pino structured logging (`pino-pretty` in development, JSON in production)
- Health endpoints: `GET /health`, `/ready`, `/live` (also used by Docker healthchecks)
- Socket.IO connection monitoring
- Redis health checks
- MongoDB connection status monitoring

## Testing Strategy

- **Unit tests (exists):** Vitest — `npm test` runs `vitest run`. Current unit
  tests live in `tests/unit/services/` and cover the webhook, rate-engine, and
  notification services.
- **Integration tests (roadmap):** planned API-endpoint tests against a test
  database; not set up yet (no config/deps — don't advertise the script).
- **E2E tests (roadmap):** planned full-workflow tests; not set up yet.
- **Coverage reporting (roadmap):** needs the coverage dependency and config
  before it can be enabled.

## Contributing

1. Create feature branch from `main`
2. Follow module structure conventions
3. Add tests for new features
4. Update documentation
5. Run `npm run typecheck` (or `npx tsc --noEmit`) before committing
6. Create PR with detailed description
