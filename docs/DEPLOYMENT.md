# Deployment Guide

## Prerequisites

- Node.js 22+
- MongoDB 6+ or MongoDB Atlas
- Redis 6+ (optional — jobs run inline without it)
- npm (included with Node 22+)

## Environment Setup

```bash
# Clone
git clone <repo-url>
cd cross-cart-bangladesh-main

# Install backend
npm install

# Install frontend
cd frontend && npm install && cd ..

# Environment
cp .env.example .env
# Configure MONGODB_URI, JWT secrets, Redis URL, SMTP
```

## Local Development

### Start Infrastructure
```bash
# Terminal 1: MongoDB
mongod --dbpath ./data/db

# Terminal 2: Redis (optional)
redis-server

# Terminal 3: Backend — listens on port 4000
npm run dev

# Terminal 4: Frontend
cd frontend && npm run dev && cd ..
```

The API base URL is `http://localhost:4000/api/v1`; Swagger UI is available at
`http://localhost:4000/docs` in development only.

### First-Time Setup (super admin)

There is no seed script. After starting the stack, create the first super admin
via the frontend **`/setup`** wizard, which calls `POST /api/v1/auth/setup`.
Later users register through the normal auth endpoints (including email
verification: `POST /api/v1/auth/email/verify` / `/email/resend`).

### Verify
```bash
# Backend typecheck
npx tsc --noEmit

# Frontend typecheck
cd frontend && npx tsc --noEmit && cd ..
```

## Production Deployment

Deploy targets: **backend → Railway** (`https://ccg-app.up.railway.app`),
**frontend → Vercel**. The VPS/PM2/Nginx path below remains a valid
self-hosted alternative.

### Backend on Railway

Railway (and Render) auto-deploy when the repository is linked and a push lands
on `main`. The GitHub Actions workflow only verifies the build; it does not
push deployments, so no deploy token is needed.

**Environment variable checklist (Railway dashboard):**

| Variable | Notes |
|----------|-------|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `JWT_ACCESS_SECRET` | Strong secret (32+ chars) |
| `JWT_REFRESH_SECRET` | Strong secret (32+ chars) |
| `ENCRYPTION_KEY` | 32+ char key for field-level encryption |
| `PUBLIC_BASE_URL` | Public origin of the backend (e.g. `https://ccg-app.up.railway.app`) |
| `CORS_ORIGINS` | Comma-separated frontend origins, e.g. `https://app.example.com,https://admin.example.com` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | Email delivery |
| `EMAIL_FROM` | From-header for outgoing email |
| `REDIS_URL` | Optional |

### Backend on VPS or Container (alternative)

1. **Build the backend:**
```bash
npm run build
```

2. **Start with PM2:**
```bash
npm install -g pm2
pm2 start dist/index.js --name crosscart-backend --instances max --exp-backoff-restart-delay=100
pm2 save
pm2 startup
```

3. **Nginx reverse proxy** (backend listens on port 4000):
```nginx
server {
    listen 443 ssl;
    server_name api.crosscart.com.bd;

    ssl_certificate /etc/letsencrypt/live/api.crosscart.com.bd/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.crosscart.com.bd/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
    }
}
```

4. **Environment:**
```env
NODE_ENV=production
MONGODB_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/cross-cart-bangladesh
REDIS_URL=redis://localhost:6379
JWT_ACCESS_SECRET=<strong-secret>
JWT_REFRESH_SECRET=<strong-secret>
ENCRYPTION_KEY=<32+ char key>
PUBLIC_BASE_URL=https://api.crosscart.com.bd
CORS_ORIGINS=https://crosscart.com.bd,https://admin.crosscart.com.bd
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=<smtp-user>
SMTP_PASS=<smtp-password>
EMAIL_FROM=Cross Cart <noreply@crosscart.com.bd>
```

### Frontend on Vercel

1. **Connect repository** to Vercel
2. **Set environment variables** in Vercel dashboard:
```
NEXT_PUBLIC_API_URL=https://ccg-app.up.railway.app
NEXT_PUBLIC_APP_URL=https://crosscart.com.bd
```
3. **Configure build:**
```json
{
  "buildCommand": "next build",
  "devCommand": "next dev",
  "installCommand": "npm install",
  "framework": "nextjs"
}
```

4. **Deploy** — each app in `frontend/apps/` deploys as a separate project

### MongoDB Atlas Setup

1. Create free tier cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas)
2. Create database user with readWrite permissions
3. Whitelist IP: `0.0.0.0/0` (or specific VPS IP)
4. Get connection string: `mongodb+srv://<user>:<pass>@cluster.mongodb.net/cross-cart-bangladesh`
5. Set `MONGODB_URI` to connection string
6. Enable automated backups and monitoring
7. Set up cluster-level encryption at rest

### Redis Setup

**Option A: Redis on VPS**
```bash
sudo apt install redis-server
sudo systemctl enable redis-server
sudo systemctl start redis-server
```

**Option B: Redis Cloud / Upstash**
```env
REDIS_URL=redis://:<password>@host:port
REDIS_PASSWORD=<password>
```

### SSL Certificate
```bash
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d api.crosscart.com.bd -d crosscart.com.bd
sudo certbot renew --dry-run
```

## Docker Compose

The real compose files live in `docker/` (there is no root-level compose file
for this stack):

- `docker/docker-compose.yml` — base stack: MongoDB, Redis, app, Nginx, Mongo Express
- `docker/docker-compose.dev.yml` — dev overrides (hot reload, Redis Commander)
- `docker/docker-compose.prod.yml` — production overrides

```bash
# Development stack
npm run docker:dev
# equivalent to:
docker-compose -f docker/docker-compose.yml -f docker/docker-compose.dev.yml up

# Production stack
npm run docker:prod
# equivalent to:
docker-compose -f docker/docker-compose.yml -f docker/docker-compose.prod.yml up

# Build images only
npm run docker:build
# equivalent to:
docker-compose -f docker/docker-compose.yml build
```

The production backend image is the root multi-stage `Dockerfile`
(node:22-slim, non-root user, healthcheck against `GET /health`).
There is **no frontend Dockerfile** — the frontend is deployed on Vercel.

## Render (current live deployment)

- **API base URL:** `https://cross-cart-local-load-balancer.onrender.com` (`/api/v1` for routes)
- **Health:** `GET /health`, `GET /ready`, `GET /live`
- **Metrics:** `GET /metrics` (Prometheus text; set `METRICS_TOKEN` to require a bearer token)
- **API docs:** `GET /docs` — only registered when `NODE_ENV=development`

Required environment variables on the Render service:

```env
NODE_ENV=production          # MUST be production on a public host
MONGODB_URI=mongodb+srv://... # Atlas connection string (replica set for transactions)
REDIS_URL=rediss://...       # optional: without it jobs run inline and /health reports "degraded"
JWT_ACCESS_SECRET=<32+ random chars>
JWT_REFRESH_SECRET=<32+ random chars>
CORS_ORIGINS=https://ccl-customar.vercel.app,https://ccl-tracking.vercel.app,https://ccl-marketing.vercel.app,https://ccl-admin-panel.vercel.app,https://finance-panel-lake.vercel.app,https://pickup-shop-panel.vercel.app,https://locker-panel-nine.vercel.app,https://support-panel-five.vercel.app,https://operations-panel-three.vercel.app
PUBLIC_BASE_URL=https://cross-cart-local-load-balancer.onrender.com
METRICS_TOKEN=<random token>  # recommended: keeps /metrics private
```

> `NODE_ENV=development` on a public host is unsafe: Swagger UI stays public,
> CORS reflects any origin (with credentials), and `required()` secrets fall
> back to the `dev-*` placeholders committed in this repository.

## Monitoring

- **PM2 logs:** `pm2 logs crosscart-backend`
- **Health check:** `GET /health` (also `GET /ready` and `GET /live`)
- **Metrics:** `GET /metrics` (Prometheus format)
- **Redis:** `redis-cli ping`
- **MongoDB:** `mongosh --eval "db.ping()"`
- **Deploys:** backend → Render (`https://cross-cart-local-load-balancer.onrender.com`) and frontend → Vercel, both triggered by the platform Git integrations on pushes to `main` (`.github/workflows/ci.yml` only runs checks)

## Scaling

- **Backend:** Add more PM2 instances (`--instances max`)
- **Frontend:** Vercel auto-scales
- **Database:** MongoDB Atlas auto-scales with read replicas
- **Redis:** Use Redis Sentinel or Cluster for high availability
- **CDN:** CloudFlare for static assets (optional)

## SSL/HTTPS

- Use Let's Encrypt for free SSL certificates
- Configure Nginx with SSL termination
- Set `NODE_ENV=production` for secure headers
- Use `helmet` middleware for security headers
- Redirect HTTP to HTTPS

## Database Maintenance

- **Backup:** Automated daily via MongoDB Atlas or `mongodump` cron
- **Compact:** Run `db.runCommand({ compact: 'parcels' })` monthly
- **Index optimization:** Review slow query log weekly
- **Cleanup:** Remove expired sessions, old audit logs (>90 days)
