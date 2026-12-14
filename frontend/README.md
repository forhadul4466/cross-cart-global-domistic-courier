# Cross Cart Frontend — Complete

## Architecture Overview

The frontend is a **monorepo** with **10 applications** and **11 shared packages**, using Turborepo for orchestration.

### Apps (11)

| App | Framework | Port | Description |
|-----|-----------|------|-------------|
| `admin-panel` | Vite + React | 3001 | Full admin dashboard — users, merchants, riders, hubs, parcels, finance |
| `operations-panel` | Vite + React | 3002 | Operations — parcel scanning, delivery queue, manifests, returns |
| `hub-panel` | Vite + React | 3003 | Hub operations — scan, inventory, manifests, transfers, COD |
| `finance-panel` | Vite + React | 3004 | Finance — settlements, payouts, commissions, reports |
| `support-panel` | Vite + React | 3005 | Support — tickets, disputes, knowledge base |
| `rider-panel` | Vite + React | 3006 | Rider PWA - offline-capable with service worker, IndexedDB |
| `locker-panel` | Vite + React | 3010 | Smart-locker touchscreen - paired per locker, pickup PIN + staff drop-off |
| `customer-portal` | Next.js 14 | 3008 | Customer portal — dashboard, tracking, addresses, support |
| `merchant-portal` | Next.js 14 | 3000 | Merchant dashboard — shipments, wallet, invoices, rates |
| `tracking-website` | Next.js 14 | 3000 | Public website — home, services, pricing, track, coverage, FAQ |
| `marketing-website` | Next.js 14 | 3000 | Marketing site — features, pricing, blog, developers |

> **Note:** `merchant-portal`, `tracking-website` and `marketing-website` all default to port **3000** (the Next.js default), so they can't run simultaneously unless you override the port (e.g. `next dev -p 3001`).

### Shared Packages (11)

| Package | Description |
|---------|-------------|
| `@crosscart/types` | All TypeScript enums and interfaces |
| `@crosscart/config` | App configuration, feature flags, districts |
| `@crosscart/api-client` | Axios-based API client with 50+ modules |
| `@crosscart/auth` | Zustand auth store with persist |
| `@crosscart/socket` | Socket.io client integration |
| `@crosscart/hooks` | 200+ custom React hooks |
| `@crosscart/ui` | Full component library (heroui + custom) |
| `@crosscart/utils` | Utility functions (format, export, cn) |
| `@crosscart/constants` | Bangladesh divisions, districts, labels |
| `@crosscart/permissions` | RBAC permission checking |
| `@crosscart/design-tokens` | Design tokens (colors, typography, spacing) |

## Typecheck Status

✅ All apps pass TypeScript typecheck
✅ All packages pass TypeScript typecheck
✅ Backend passes TypeScript typecheck

```bash
# Backend
cd cross-cart-bangladesh-main && npx tsc --noEmit

# Frontend apps
cd frontend && npx tsc --noEmit --project apps/*/tsconfig.json

# Frontend packages
cd frontend && npx tsc --noEmit --project packages/*/tsconfig.json
```

## Running All Apps

```bash
# Install dependencies
cd frontend && npm install

# Dev mode (all apps)
cd frontend && npx turbo run dev

# Build all apps
cd frontend && npx turbo run build

# Typecheck all apps
cd frontend && npx turbo run type-check
```

## Key Features by App

### Admin Panel (`admin-panel`)
- 35+ pages covering all entity management
- Role-based access control (7 roles)
- Real-time sync via Socket.io
- Full CRUD for users, merchants, riders, hubs, lockers, parcels, deliveries, settlements
- Finance management (payouts, invoices, commissions)
- Support ticket management
- Audit log, notifications, settings

### Customer Portal (`customer-portal`)
- Auth: login, register, forgot-password
- Dashboard: parcels, addresses, support, settings
- Track page with live timeline
- Rates page with rate calculator
- Contact, FAQ, profile pages

### Tracking Website (`tracking-website`)
- 12 pages: home, about, services, pricing, track, coverage, service-points, merchant, rider, contact, FAQ, terms, privacy
- Full tracking with real-time status timeline
- Service points listing
- Coverage map
- Rate calculator

### Rider Panel (`rider-panel`) — PWA
- **Offline-first**: Service worker, IndexedDB, background sync
- 15 pages: dashboard, deliveries, pickups, earnings, COD deposit, profile, settings
- Barcode/QR scanning
- GPS location tracking with offline queuing
- Earnings and withdrawal management
- Delivery confirmation with OTP/photo/signature

### Merchant Portal (`merchant-portal`)
- Auth with MERCHANT/MERCHANT_STAFF roles
- Dashboard: parcels, pickups, wallet, earnings, invoices, rates, notifications, settings
- Single and bulk shipment creation
- Label generation
- Pending approval banner

### Operations Panel (`operations-panel`)
- 14 pages: dashboard, parcels, scan, pickups, active deliveries, manifests, returns
- 30+ status transitions
- Barcode/QR scanning with hub operations
- Delivery queue management

### Hub Panel (`hub-panel`)
- 20 pages: dashboard, scan, incoming/outgoing parcels, inventory, manifests, riders, COD summary, deliveries, audit
- Parcel transfers between hubs
- Manifest creation and management

### Locker Panel (`locker-panel`)
- Runs on the touchscreen at each physical parcel locker
- Pair once with a locker code + admin pairing code
- Customer pickup with 6-digit PIN or QR, staff drop-off/activity/maintenance behind a staff PIN
- Live compartment map, heartbeat, optional local lock-controller bridge
- See `docs/LOCKER_PANEL.md`

### Finance Panel (`finance-panel`)
- 16 pages: dashboard, settlements, payouts, commissions, invoices, reports, rider deposits/withdrawals
- Financial and tax reporting

### Support Panel (`support-panel`)
- 16 pages: dashboard, tickets, disputes, knowledge base, support reports
- Real-time ticket updates via Socket.io
- Ticket lifecycle management

## Development Commands

```bash
# Start all apps in dev mode
cd frontend && npx turbo run dev

# Start single app
cd frontend/apps/tracking-website && npm run dev

# Build single app
cd frontend/apps/tracking-website && npm run build

# Typecheck single app
cd frontend/apps/tracking-website && npm run type-check

# Run tests
cd cross-cart-bangladesh-main && npm test
```

## Package Structure

### `@crosscart/ui` Components
- **Primitives**: Button, Input, Select, Badge, Card, Modal, Drawer, Tabs, Pagination, Spinner, Avatar
- **Data Display**: DataTable, StatCard, Timeline, Chart (Area, Bar, Pie, Line)
- **Forms**: FormField, FormInput, FormSelect, FormTextarea
- **Layout**: AppLayout, Sidebar, Header, PageHeader, FilterBar, ConfirmDialog
- **Feedback**: Toast, Toaster

### `@crosscart/hooks` Key Hooks
- `useUsers`, `useMerchants`, `useRiders`, `useHubs`, `useLockers`
- `useParcels`, `usePickups`, `useDeliveries`, `useSettlements`
- `useNotifications`, `useDashboardKpi`, `useRealtimeParcels`
- `usePagination`, `useDebounce`, `useQueryParams`

### `@crosscart/api-client` API Modules
- `authApi`, `usersApi`, `merchantsApi`, `parcelsApi`, `ridersApi`
- `pickupsApi`, `deliveriesApi`, `hubsApi`, `financeApi`, `supportApi`
- `knowledgeApi`, `notificationsApi`, `reportingApi`, `pricingApi`
- `lockersApi`, `paymentsApi`, `returnsApi`, `routeApi`, `uploadsApi`
- `siteApi`, `auditApi`, `settingsApi`

## CSS/Tailwind Configuration

All apps share similar Tailwind configurations:
- **Colors**: `primary` (blue), `navy` (dark), `warm` (warm gray)
- **Fonts**: Inter (sans), Space Grotesk (display)
- **Plugins**: @heroui/react, animation plugins
- **Custom classes**: btn-primary, btn-outline, card, input-base

## Deployment

- **Frontend apps**: Vercel (Next.js) or standalone VPS (Vite)
- **Backend**: Fastify on Node.js via PM2
- **Database**: MongoDB Atlas
- **Cache**: Redis
- **CDN**: Vercel handles static assets

## Monitoring

- Pino structured logging
- Winston for file logging
- Socket.io connection monitoring
- Health check endpoint at `/api/v1/health`
