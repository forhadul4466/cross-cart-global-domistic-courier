# Frontend deployment

For Vercel, see **[VERCEL_DEPLOYMENT.md](./VERCEL_DEPLOYMENT.md)**. Each of the
11 panels is a separate Vercel project; the API stays on a Node host.

The `frontend/` workspace contains four Next.js apps and seven Vite SPAs. Two
generic images build any app from the monorepo:

| Image | Apps |
| --- | --- |
| `frontend/Dockerfile.next` | `customer-portal`, `merchant-portal`, `tracking-website`, `marketing-website` |
| `frontend/Dockerfile.vite` | `admin-panel`, `finance-panel`, `hub-panel`, `operations-panel`, `rider-panel`, `support-panel`, `locker-panel` |

Next apps use `output: 'standalone'` with `outputFileTracingRoot` set to the
workspace root, so the runtime image only contains the traced server and its
dependencies.

## Build one app

```bash
cd frontend

# Next.js
docker build -f Dockerfile.next \
  --build-arg APP=merchant-portal \
  --build-arg NEXT_PUBLIC_API_URL=https://api.crosscart.com.bd/api/v1 \
  --build-arg NEXT_PUBLIC_SOCKET_URL=https://api.crosscart.com.bd \
  --build-arg NEXT_PUBLIC_UPLOAD_URL=https://api.crosscart.com.bd/uploads \
  -t crosscart-merchant .

# Vite
docker build -f Dockerfile.vite \
  --build-arg APP=admin-panel \
  --build-arg VITE_API_URL=https://api.crosscart.com.bd/api/v1 \
  --build-arg VITE_SOCKET_URL=https://api.crosscart.com.bd \
  --build-arg VITE_UPLOAD_URL=https://api.crosscart.com.bd/uploads \
  -t crosscart-admin .
```

`NEXT_PUBLIC_*` / `VITE_*` are **build-time** values baked into the bundle.
Rebuild after changing the API hostname; runtime environment changes have no
effect on the client bundle.

## Run the whole portal stack

From the repository root:

```bash
# Put PUBLIC_API_URL / PUBLIC_SOCKET_URL / PUBLIC_UPLOAD_URL in docker/.env
docker compose \
  -f docker/docker-compose.yml \
  -f docker/docker-compose.frontend.yml \
  up -d --build
```

This starts:

| Hostname (nginx) | Container | App |
| --- | --- | --- |
| `crosscart.com.bd`, `www.crosscart.com.bd` | `crosscart-web-marketing` | marketing-website |
| `customer.crosscart.com.bd` | `crosscart-web-customer` | customer-portal |
| `merchant.crosscart.com.bd` | `crosscart-web-merchant` | merchant-portal |
| `track.crosscart.com.bd` | `crosscart-web-tracking` | tracking-website |
| `admin.crosscart.com.bd` | `crosscart-web-admin` | admin-panel |
| `finance.crosscart.com.bd` | `crosscart-web-finance` | finance-panel |
| `hub.crosscart.com.bd` | `crosscart-web-hub` | hub-panel |
| `operations.crosscart.com.bd` | `crosscart-web-operations` | operations-panel |
| `rider.crosscart.com.bd` | `crosscart-web-rider` | rider-panel |
| `support.crosscart.com.bd` | `crosscart-web-support` | support-panel |
| `locker.crosscart.com.bd` | `crosscart-web-locker` | locker-panel |
| `api.crosscart.com.bd` | `crosscart-app` | API + `/socket.io` |

Routes live in `docker/nginx/sites/portals.conf`; add TLS server blocks there
or terminate TLS at the cloud load balancer. Portals call the API on the
`api.crosscart.com.bd` origin, so set `CORS_ORIGINS` on the backend to every
portal origin.

## Health and caching

- Next images probe `/` on port 3000.
- Vite images serve `/healthz` and use `try_files … /index.html` for SPA routes.
- Hashed Vite assets are cached for one year; `index.html` is `no-cache`.
