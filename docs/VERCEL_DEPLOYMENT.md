# Vercel deployment (all frontend panels)

The repository has **11 frontend apps**. Each app is deployed as its own Vercel
project; they all build from the same `frontend/` npm workspace.

> **Important:** Vercel hosts the **frontends only**. The Fastify API cannot run
> as-is on Vercel because it needs a long-running server, Socket.IO, BullMQ
> workers, a 5-minute scheduler and persistent uploads. Host the API on
> Render / Railway / Fly.io / a VPS (MongoDB Atlas + Upstash Redis), then point
> every Vercel panel at that API.

## 1. Deploy the API first

Use the existing backend deployment guide (`docs/DEPLOYMENT.md`) on Render,
Railway, Fly.io or a VPS. Minimum production environment:

```env
NODE_ENV=production
MONGODB_URI=mongodb+srv://...
JWT_ACCESS_SECRET=...
JWT_REFRESH_SECRET=...
ENCRYPTION_KEY=...
PUBLIC_BASE_URL=https://customer.yourdomain.com
CORS_ORIGINS=https://www.yourdomain.com,https://customer.yourdomain.com,https://merchant.yourdomain.com,https://track.yourdomain.com,https://admin.yourdomain.com,https://finance.yourdomain.com,https://hub.yourdomain.com,https://operations.yourdomain.com,https://rider.yourdomain.com,https://support.yourdomain.com,https://locker.yourdomain.com
PUBLIC_LOCKER_BRIDGE_URL=
FEATURE_LOCKER_ENABLED=true
LOCKER_PAYMENT_DUMMY=true
LOCKER_PAYMENT_SANDBOX=true
LOCKER_PAYMENT_LINK_BASE_URL=
PAYMENT_WEBHOOK_SECRET=...
```

Current production Vercel origins are also built into
`src/core/utils/cors.ts` as a safe baseline:

```text
https://ccl-customar.vercel.app
https://ccl-tracking.vercel.app
https://ccl-marketing.vercel.app
https://ccl-admin-panel.vercel.app
https://finance-panel-lake.vercel.app
https://pickup-shop-panel.vercel.app
https://locker-panel-nine.vercel.app
https://support-panel-five.vercel.app
https://operations-panel-three.vercel.app
```

Native mobile apps do not send a browser `Origin` header, so CORS does not
block them. Add custom domains and Vercel preview URLs to `CORS_ORIGINS` when
needed.

Also configure Redis (Upstash REST credentials or `REDIS_URL`), SMS/Twilio if
used, and the Bangla QR credentials when they are ready.

The deployed API base URL must be the same one used below, for example:

```text
https://api.yourdomain.com/api/v1
https://api.yourdomain.com
https://api.yourdomain.com/uploads
```

The current live API gateway is `https://cross-cart-local-load-balancer.onrender.com`
(HTTP routes under `/api/v1`). Socket.IO and file uploads are pinned directly to
one backing Render service, for example
`https://cross-cart-global-domistic-courier-j9zn.onrender.com`, because the gateway
proxies HTTP requests across the fleet while uploads live on each backend.
Frontend config automatically migrates retired `lccg*.onrender.com` env values to
these live hosts, but you should still update every Vercel project's environment
variables and redeploy.

## 2. Create one Vercel project per app

Import the same Git repository 11 times. For every project set:

- **Root Directory:** `frontend/apps/<app>`
- **Node.js Version:** 22.x
- **Install Command:** `cd ../.. && npm ci`
- **Build Command:** `cd ../.. && npm run build --workspace=@crosscart/<app>`

The `vercel.json` files in each app already contain those commands. Do **not**
set the Root Directory to `frontend/`; the commands use `../..` to reach the
frontend workspace root and install the shared packages.

| App | Root Directory | Preset | Output |
| --- | --- | --- | --- |
| Admin panel | `frontend/apps/admin-panel` | Vite | `dist` |
| Finance panel | `frontend/apps/finance-panel` | Vite | `dist` |
| Hub panel | `frontend/apps/hub-panel` | Vite | `dist` |
| Operations panel | `frontend/apps/operations-panel` | Vite | `dist` |
| Rider panel | `frontend/apps/rider-panel` | Vite | `dist` |
| Support panel | `frontend/apps/support-panel` | Vite | `dist` |
| Smart locker display | `frontend/apps/locker-panel` | Vite | `dist` |
| Customer portal | `frontend/apps/customer-portal` | Next.js | auto `.next` |
| Merchant portal | `frontend/apps/merchant-portal` | Next.js | auto `.next` |
| Tracking website | `frontend/apps/tracking-website` | Next.js | auto `.next` |
| Marketing website | `frontend/apps/marketing-website` | Next.js | auto `.next` |

For the Vite projects, Vercel needs the SPA rewrite to `index.html`; this is
already in each `vercel.json`. Hashed `/assets/*` files get a one-year immutable
cache.

For the Next.js projects, `next.config.mjs` disables `output: 'standalone'`
when `VERCEL` is set, because Vercel uses its own Next.js builder. Docker builds
keep standalone output.

## 3. Environment variables

These are **build-time** variables. Set them in Vercel Project Settings before
the first production build, and redeploy after changing them.

### Vite apps (admin, finance, hub, operations, rider, support, locker)

```env
VITE_API_URL=https://cross-cart-local-load-balancer.onrender.com/api/v1
VITE_SOCKET_URL=https://cross-cart-global-domistic-courier-j9zn.onrender.com
VITE_UPLOAD_URL=https://cross-cart-global-domistic-courier-j9zn.onrender.com/uploads
```

Optional:

```env
VITE_CUSTOMER_PORTAL_URL=https://customer.yourdomain.com
VITE_MERCHANT_PORTAL_URL=https://merchant.yourdomain.com
VITE_TRACKING_BASE_URL=https://track.yourdomain.com
VITE_LOCKER_PANEL_URL=https://locker.yourdomain.com
VITE_LOCKER_BRIDGE_URL=http://192.168.1.50:8080
```

`VITE_LOCKER_BRIDGE_URL` is only for the smart-locker display and is optional
(leave empty for software release mode).

### Next.js apps (customer, merchant, tracking, marketing)

```env
NEXT_PUBLIC_API_URL=https://cross-cart-local-load-balancer.onrender.com/api/v1
NEXT_PUBLIC_SOCKET_URL=https://cross-cart-global-domistic-courier-j9zn.onrender.com
NEXT_PUBLIC_UPLOAD_URL=https://cross-cart-global-domistic-courier-j9zn.onrender.com/uploads
```

Merchant portal also uses:

```env
NEXT_PUBLIC_TRACKING_URL=https://track.yourdomain.com
```

Marketing website optionally uses:

```env
NEXT_PUBLIC_APP_STORE_URL=
NEXT_PUBLIC_PLAY_STORE_URL=
```

Never put JWT secrets, Mongo URLs, Twilio passwords, payment secrets or the
locker device key in any `VITE_*` / `NEXT_PUBLIC_*` variable. Those are bundled
into browser JavaScript.

## 4. Custom domains

Attach one subdomain per Vercel project, for example:

| Vercel project | Domain |
| --- | --- |
| Marketing | `www.yourdomain.com` |
| Customer portal | `customer.yourdomain.com` |
| Merchant portal | `merchant.yourdomain.com` |
| Tracking | `track.yourdomain.com` |
| Admin | `admin.yourdomain.com` |
| Finance | `finance.yourdomain.com` |
| Hub | `hub.yourdomain.com` |
| Operations | `operations.yourdomain.com` |
| Rider | `rider.yourdomain.com` |
| Support | `support.yourdomain.com` |
| Locker display | `locker.yourdomain.com` |

At the DNS provider add a `CNAME` for each subdomain pointing to Vercel's
provided target (usually `cname.vercel-dns.com`), or use Vercel DNS. After the
domains are active, put every origin in the backend `CORS_ORIGINS` and redeploy
the API.

Vercel preview deployment URLs are random. They will be blocked by CORS unless
you add each preview origin to the backend allowlist. For QA, use the production
custom domains or temporarily add the preview URL.

## 5. CLI alternative

From each app directory:

```bash
npm i -g vercel
cd frontend/apps/admin-panel
vercel link
vercel --prod
```

The checked-in `vercel.json` supplies the install/build/output settings. Repeat
for all 11 app directories, or use the Vercel dashboard to create the projects.
Set environment variables per project with `vercel env add` or the dashboard.

## 6. Post-deploy checklist

1. Open every panel on its custom domain.
2. Confirm login against the live API gateway (`https://cross-cart-local-load-balancer.onrender.com/api/v1`), not a retired `lccg*.onrender.com` host.
3. Confirm `/api/v1/lockers` and the compartment setup modal load.
4. Confirm Socket.IO shows live tracking updates (requires API WebSocket
   support and correct CORS).
5. Confirm locker payment links point to the customer portal:
   `PUBLIC_BASE_URL` / `LOCKER_PAYMENT_LINK_BASE_URL` must be set correctly.
6. On the locker display, pair a device and check heartbeat / QR camera.
7. Hard refresh after changing any `VITE_*` or `NEXT_PUBLIC_*` value.

## Common errors

| Error | Cause / fix |
| --- | --- |
| `404` on an admin/support/portal refresh | Missing SPA rewrite. The app's `vercel.json` must be present and the project Root Directory must be the app folder. |
| Build cannot find `@crosscart/ui` | Wrong Root Directory or install command. Use `frontend/apps/<app>` and `cd ../.. && npm ci`. |
| Build says `next: not found` | Install command ran at the wrong directory. Keep the checked-in `vercel.json`; do not set Root Directory to `frontend/`. |
| API calls go to an old `lccg*.onrender.com` host | Retired hosts are migrated automatically in current bundles; if an old bundle is still cached, redeploy after setting `VITE_API_URL` / `NEXT_PUBLIC_API_URL` to `https://cross-cart-local-load-balancer.onrender.com/api/v1`. |
| CORS error | Add the exact panel origin (including `https://`) to backend `CORS_ORIGINS`, then redeploy the API. |
| Socket connection fails | Vercel cannot host the Socket.IO server. Check the API host, `CORS_ORIGINS`, and that the backend is running. |
| Vercel build output not found | Vite projects must output `dist`; Next projects use `.next`. Check the Root Directory and `vercel.json`. |
| Locker payment link opens 404 | Set `PUBLIC_BASE_URL` to the customer portal origin or set `LOCKER_PAYMENT_LINK_BASE_URL=https://customer.yourdomain.com/locker-pay`. |

## Can the API run on Vercel too?

Not without a refactor. This backend is a stateful Fastify service with:

- Socket.IO real-time delivery
- BullMQ / Redis workers
- a persistent scheduler (locker expiry, overdue returns, SLA sweeps)
- local file uploads and long-lived MongoDB/Mongoose connection

Vercel Functions are short-lived and do not support a Socket.IO server, so the
API should stay on a normal Node host. Vercel is a good fit for all 11 panels,
but not for the API process.
