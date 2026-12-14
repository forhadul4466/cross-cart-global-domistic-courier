# Operations runbook

This is the on-call guide for the Cross Cart API. Alerts in
`k8s/monitoring/prometheus-rules.yaml` link to the sections below.

## Golden signals

| Signal | Where |
| --- | --- |
| Availability | `GET /health` (liveness), `GET /ready` (DB + Redis), `GET /live` |
| Request rate / errors / latency | `/metrics` (`http_requests_total`, `http_request_duration_ms_bucket`) |
| Automation health | `/metrics` (`automation_runs_total`, `scheduler_job_failures_total`), Admin → Automations |
| Notification health | `/metrics` (`notification_delivery_total`), `notifications` collection |
| Outbox/webhooks | `/metrics` (`outbox_events_*`), Admin → Webhooks |
| Business flow | Admin → Parcels, COD, Settlements; Hub → Inbound/Manifests |

`/metrics` requires `Authorization: Bearer $METRICS_TOKEN` in production.

## First 5 minutes

1. Check `kubectl get pods -n crosscart` (or `docker compose ps`).
2. Call `/ready`. If it fails, check MongoDB and Redis before restarting the
   API — restarting will not fix a dependency outage.
3. Check recent deploys and configuration changes.
4. Read the API logs around the alert start:
   ```bash
   kubectl logs -n crosscart deploy/crosscart-api --since=30m | grep -i error
   ```
5. Do not delete MongoDB volumes or run `--drop` restores unless you have a
   verified backup.

## API down

- `kubectl describe pod -n crosscart -l app=crosscart,tier=api`
- Look for `CrashLoopBackOff`, OOMKilled, image pull errors, or a failed
  startup probe.
- Start locally with `docker compose --profile backup up -d` and inspect
  `docker logs crosscart-app`.
- The API refuses to start in production without `MONGODB_URI`; it never falls
  back to in-memory MongoDB when `NODE_ENV=production`.

## No traffic

- Verify DNS and the ingress/service endpoints:
  `kubectl get ingress,svc -n crosscart`.
- Check the edge (nginx/Cloudflare) health and `/nginx-health`.
- Confirm CORS is not blocking browser calls: `CORS_ORIGINS` must list every
  portal origin.
- Confirm the frontend build used the correct `NEXT_PUBLIC_API_URL` /
  `VITE_API_URL` (build-time variables; rebuild after changing them).

## Redis down

Redis carries the cache and BullMQ queues. The API degrades but does not lose
parcel data.

1. `kubectl logs -n crosscart deploy/redis` or `docker logs crosscart-redis`.
2. Verify `REDIS_URL` credentials and memory (`maxmemory-policy allkeys-lru`).
3. After Redis returns, queued notifications and reports resume automatically.
   Automation runs are persisted in MongoDB and can be retried from Admin →
   Automations.

## High error rate

1. Identify the route from `http_requests_total{status=~"5.."}` and the API
   logs (`requestId` is returned in the error body and logged).
2. MongoDB errors: check the replica set is primary:
   ```bash
   mongosh "$MONGODB_URI" --eval "rs.status()"
   ```
   Transactions (wallet, COD, settlement, delivery) require a replica set.
3. Validation/4xx spikes are usually a client deploy; check the affected
   portal's API URL and request payload.
4. If a deploy caused it, roll back the image tag; migrations are additive.

## High latency

- Look for unindexed parcel queries (tracking number, merchant + createdAt,
  status + hub) and slow operations in MongoDB (`db.currentOp()`).
- Check index builds after a deploy. `ensureCollectionsAndIndexes()` runs at
  boot; if it fails, the warning is logged with the model name.
- Check Redis latency and pod CPU throttling.
- Large report exports are asynchronous; a synchronous heavy request should be
  moved to a queued report.

## Memory pressure

- The default container limit is 2 GiB. A single request can load large result
  sets; check `http_request_duration_ms` for the route involved.
- CSV/XLSX imports are bounded (`bodyLimit` 25 MB); exports stream or write
  files. Report schedulers must not load unbounded collections.
- If memory keeps climbing after traffic stops, capture a heap snapshot and
  restart the pod as a temporary mitigation.

## Automation failures

1. Admin → Automations shows every automation key, enabled state, schedule,
   last run, failures and retry controls.
2. Failed runs keep their error message and input context. Fix the data issue
   (for example a parcel without a rider/area), then press **Retry**.
3. Use **Pause** before deploying a fix that changes a runner's behaviour.
4. Common causes:
   - `pickup.autoAssignSweep` / `delivery.autoAssignSweep`: no active rider in
     the hub area, or `autoReassignUnacceptedTasks` disabled.
   - `settlement.cycle`: merchant has no delivered+COD-deposited parcels in the
     period, or a settlement already exists for the same period.
   - `sla.monitor`: no SLA config for the priority; configure it in Admin.
   - `reports.daily`: `automation.dailyReports` disabled or no recipients.

## Scheduler failures

- `scheduler_job_failures_total{job}` identifies the job. Search the logs for
  the job name.
- The scheduler uses cron expressions from automation settings; an invalid
  expression is rejected when saved.
- In multi-replica deployments each replica runs cron. Automation runs are
  claimed in MongoDB, so duplicate execution is prevented; do not disable the
  scheduler on all replicas.

## Notification failures

- `notification_delivery_total{channel,status,type}` shows the failing channel.
- Provider credentials: `SMS_*`, `WHATSAPP_*`, `SMTP_*`, `FCM_*`.
- Notifications retry with exponential backoff (2, 4, 8 minutes; max 3
  attempts) and are claimed atomically to avoid duplicate sends.
- A `PENDING` notification stuck for more than 15 minutes with no attempts
  means the worker is not running; check `startWorkers()` logs.
- Bangla vs English is selected from `User.language`; if a customer reports the
  wrong language, check the user profile (notification preferences API).

## Outbox failures

- Outbox events are persisted in MongoDB and published by the dispatcher. A
  failure is retried with backoff; `outbox_events_failed_total` counts failed
  publication attempts.
- Check merchant webhook endpoints: they must return 2xx within the timeout.
  Repeated failures can be inspected in Admin → Webhooks; use **Retry** after
  fixing the endpoint.
- Webhook signatures use `PAYMENT_WEBHOOK_SECRET` for payment callbacks and the
  merchant's webhook secret for parcel events. Never log these values.

## MongoDB replica set

Transactions require a replica set. A fresh Compose volume initiates `rs0` via
`docker/init/init-mongo.sh`; an existing standalone volume must be converted:

```bash
mongosh "mongodb://admin:PASSWORD@localhost:27017/admin?directConnection=true" \
  --eval "rs.initiate({_id:'rs0',members:[{_id:0,host:'mongo:27017'}]})"
```

Wait for `rs.status().members[0].stateStr === "PRIMARY"` before starting the
API. Host-side tools must use `directConnection=true`; containers use
`replicaSet=rs0`.

## Settlement unique index

`(merchantId, periodStart, periodEnd)` is unique. If an old database contains
duplicate settlement rows, the index build fails and is logged. Detect them:

```javascript
db.settlements.aggregate([
  { $group: { _id: { m: '$merchantId', s: '$periodStart', e: '$periodEnd' }, n: { $sum: 1 } } },
  { $match: { n: { $gt: 1 } } },
]);
```

Archive the duplicates (do not delete settled records), then restart the API so
the index build retries.

## Backups and restore

See [BACKUP_RESTORE.md](BACKUP_RESTORE.md). Restore is a stop-the-world
operation: stop `app` and `nginx`, restore with `--drop`, verify indexes, then
start the API and confirm `/ready`.

## Secrets rotation

1. Generate new values (`openssl rand -hex 32` for JWT/encryption keys).
2. Update the Kubernetes secret or `.env`.
3. Rolling restart. Rotating `JWT_ACCESS_SECRET`/`JWT_REFRESH_SECRET` invalidates
   existing sessions; schedule a maintenance window.
4. `ENCRYPTION_KEY` protects stored PII/secrets. Rotating it requires a
   re-encryption migration — do not change it without one.
5. `PAYMENT_WEBHOOK_SECRET` must match the payment gateway configuration.

## Useful commands

```bash
# readiness and metrics
curl -fsS http://localhost:4000/ready
curl -fsS -H "Authorization: Bearer $METRICS_TOKEN" http://localhost:4000/metrics

# API logs
kubectl logs -n crosscart deploy/crosscart-api --since=1h -f
docker logs -f crosscart-app

# Mongo shell (replica set)
mongosh "mongodb://admin:PASSWORD@localhost:27017/crosscart?authSource=admin&directConnection=true"

# Redis
redis-cli -u "$REDIS_URL" ping
```
