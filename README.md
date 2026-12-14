# Cross Cart Local Courier

**Fast Delivery. Secure Handling. Trusted Service.** — Bangladesh's premier courier and logistics platform.

## Quick Start

### Prerequisites
- Node.js 22+ (required by Mongoose 9; Node 20 is end-of-life)
- MongoDB 7+ as a **single-node replica set** (`rs0`) — required for wallet,
  COD, settlement and delivery transactions
- Redis 7+ — **optional**: without it, caching is skipped and queued jobs run inline
- npm (included with Node 22+)

### Installation

```bash
# Clone repository
git clone <repo-url>
cd cross-cart-bangladesh-main

# Install dependencies
npm install
cd frontend && npm install && cd ..

# Setup environment
cp .env.example .env
# Edit .env with your configuration

# Start MongoDB (Redis optional)
mongod &

# Typecheck backend
npx tsc --noEmit

# Typecheck frontend
cd frontend && npx tsc --noEmit && cd ..

# Start development server (port 4000)
npm run dev
```

### First-time setup (super admin)

There is **no seed script**. The first super admin is created through the setup wizard:

1. Start the backend (`npm run dev`) and the frontend.
2. Open the frontend **`/setup`** wizard (or call the API directly).
3. The wizard creates the first super admin via `POST /api/v1/auth/setup`.
4. Registering later users/merchants/riders goes through the normal auth endpoints
   (`POST /api/v1/auth/register`, including email verification via
   `POST /api/v1/auth/email/verify` and `POST /api/v1/auth/email/resend`).

### Available Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Start the backend dev server (`tsx watch`, port 4000) |
| `npm run build` | Build production bundle |
| `npm start` | Run the built backend (`dist/index.js`) |
| `npm run typecheck` | TypeScript type check |
| `npm run lint` | ESLint |
| `npm test` | Run unit tests (Vitest) |
| `npm run docker:dev` | Start Docker Compose dev stack (see Docker section) |
| `npm run docker:prod` | Start Docker Compose prod stack |
| `npm run docker:build` | Build backend Docker images |
| `npm run docker:frontend` | Build and start all 10 portal containers behind nginx |

## Features

- **Real-time parcel tracking** with GPS location and status timeline
- **COD (Cash on Delivery)** management with automatic settlement
- **Zone-based pricing** engine for Bangladesh-specific rates
- **Multi-channel notifications** — SMS, Email, WhatsApp, Push
- **Webhook system** with signature verification and retry logic
- **Merchant portal** — Create shipments, view settlements, analytics
- **Rider panel (PWA)** — Offline-capable mobile app with service worker
- **Hub operations** — Scanning, manifest management, route optimization
- **Interactive maps** — OpenStreetMap, OSRM routing, Nominatim geocoding
- **Barcode & QR codes** — AWB generation and scanning
- **Reports & analytics** — Excel/CSV/PDF export
- **Role-based access control** — RBAC + permission system
- **Audit logging** — Complete activity trail
- **API & Webhook** integrations for third-party systems

## API Documentation

### Interactive Swagger UI (development only)

With the dev server running, interactive OpenAPI docs are served at:

```
http://localhost:4000/docs
```

Swagger UI is registered only when `NODE_ENV=development` (`config.isDev`) — it is
not available in production. Static endpoint reference: `docs/API.md`.

### Base URL
```
http://localhost:4000/api/v1
```

### Health checks

Health endpoints live at the server root (not under `/api/v1`):

| Endpoint | Description |
|----------|-------------|
| `GET /health` | General health check |
| `GET /ready` | Readiness (DB/Redis connectivity) |
| `GET /live` | Liveness |

### Authentication
All protected endpoints require `Authorization: Bearer <access_token>` header.

Get tokens via `POST /api/v1/auth/login`. The first super admin is created via
`POST /api/v1/auth/setup` (see "First-time setup" above).

### Key Endpoints

| Endpoint | Method | Description | Auth |
|----------|--------|-------------|------|
| `/auth/login` | POST | Login and get tokens | Public |
| `/auth/refresh` | POST | Refresh access token | Public |
| `/auth/setup` | POST | Create first super admin (setup wizard) | Public (first run) |
| `/auth/email/verify` | POST | Verify email address | Public |
| `/auth/email/resend` | POST | Resend verification email | Public |
| `/address/hierarchy` | GET | Get divisions/districts | Public |
| `/address/service-points/nearby` | GET | Find nearby service points | Public |
| `/parcels` | POST | Create shipment | Merchant |
| `/parcels/:awb` | GET | Track shipment | Authenticated |
| `/deliveries/:id/pickup` | POST | Rider pickup confirmation | Rider |
| `/deliveries/:id/deliver` | POST | Rider delivery confirmation | Rider |
| `/cod/collect` | POST | Record COD collection | Rider |
| `/settlement` | POST | Calculate settlement | Merchant |
| `/settlement/:id/approve` | POST | Approve settlement | Admin |
| `/webhooks` | POST | Register webhook | Merchant |
| `/webhooks/verify-signature` | POST | Verify webhook signature | Authenticated |

## Development

### Adding a New Module
1. Create `src/modules/{name}/` directory
2. Add `routes/index.ts`, `controllers/xxx.controller.ts`, `services/xxx.service.ts`
3. Add validators, types as needed
4. Register routes in `src/index.ts`
5. Export from `src/core/types/index.ts` if needed

### Database Migrations
The system uses Mongoose schema definitions. Changes to schemas are handled via direct schema updates. For production, use `mongosh` or Atlas Data Explorer to verify.

## Docker

Real compose files live in `docker/`:

- `docker/docker-compose.yml` — base stack: MongoDB, Redis, app, Nginx, Mongo Express
- `docker/docker-compose.dev.yml` — dev overrides (hot reload, Redis Commander)
- `docker/docker-compose.prod.yml` — production overrides

```bash
# Dev stack
npm run docker:dev
# equivalent to:
docker compose -f docker/docker-compose.yml -f docker/docker-compose.dev.yml up

# Prod stack
npm run docker:prod
# equivalent to:
docker compose -f docker/docker-compose.yml -f docker/docker-compose.prod.yml up

# Build images only
npm run docker:build
```

The production backend image is the root multi-stage `Dockerfile`
(node:22-slim, runs as a non-root user, healthcheck on `GET /health`).
There is no frontend Dockerfile — the frontend deploys on Vercel.

## CI/CD

`.github/workflows/ci.yml` runs on pushes/PRs to `main` and `develop`:

- **Backend** — typecheck, lint, Vitest unit tests, build (Node 22)
- **Frontend** — install, type-check, lint, build (Turborepo)
- **Docker** — production image build on every run

Deployments are handled by the platforms' Git integrations: Render redeploys
the API on every push to `main`, and Vercel builds each `frontend/apps/*`
project. No deploy token is required in CI.

## Environment Variables

Copy `.env.example` to `.env` and fill in real values — it documents every
backend variable. Variables marked required in `.env.example` (e.g.
`MONGODB_URI`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ENCRYPTION_KEY`)
throw at startup in production when missing. Key ones:

| Variable | Purpose |
|----------|---------|
| `PORT` | Backend port (default `4000`) |
| `MONGODB_URI` | MongoDB connection string (`memory` for an in-memory dev DB) |
| `REDIS_URL` | Optional Redis; jobs run inline when unreachable |
| `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` | JWT signing secrets |
| `ENCRYPTION_KEY` | Encrypts sensitive fields at rest |
| `PUBLIC_BASE_URL` | Public origin used in email links |
| `CORS_ORIGINS` | Comma-separated CORS allowlist (see `docs/SECURITY.md`) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `EMAIL_FROM` | Email delivery |

## Production deployment

- **Full-lifecycle coverage:** [`docs/PRODUCTION_READINESS.md`](docs/PRODUCTION_READINESS.md)
  maps every booking → pickup → hub → delivery → RTO → COD → settlement
  requirement to its implementation and admin setting.
- **UX upgrades:** [`docs/UX_UPGRADES.md`](docs/UX_UPGRADES.md) covers the
  command center, global search, dark mode/Bangla toggle, offline rider queue,
  cash ledger, delivery preferences and finance/support improvements.
- **Finance panel:** [`docs/FINANCE_PANEL.md`](docs/FINANCE_PANEL.md) lists every
  finance page, the reliability fixes and the remaining product gaps (invoice
  lifecycle, expenses, reconciliation, partial payouts, disputes).
- **Operations runbook:** [`docs/OPERATIONS.md`](docs/OPERATIONS.md) covers
  alerts, incident response, replica-set recovery and secret rotation.
- **Backup & restore:** [`docs/BACKUP_RESTORE.md`](docs/BACKUP_RESTORE.md).
- **Monitoring:** `k8s/monitoring/prometheus-rules.yaml` (PrometheusRule) with
  availability, error-rate, latency, automation, notification and outbox alerts.
- **Containers:** `Dockerfile` (API), `frontend/Dockerfile.next` and
  `frontend/Dockerfile.vite` (portals). Compose stacks:
  `docker/docker-compose.yml` + `docker/docker-compose.frontend.yml`.
- **CI gates:** backend typecheck/lint/test/build, frontend typecheck/lint/build,
  API image build, one Next.js image and one Vite image build.

Before going live, follow the checklist in `docs/PRODUCTION_READINESS.md`
(#go-live-checklist): rotate secrets, initiate the Mongo replica set, enable
the `backup` profile, verify `/ready` and `/metrics`, then run one parcel
through the full lifecycle in staging.

## Contributing

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for module structure and contribution guidelines.

## License

Proprietary — Cross Cart Local Courier

## Support

- Email: support@crosscart.com.bd
- Phone: +880-1710-000001
- Website: https://crosscart.com.bd
