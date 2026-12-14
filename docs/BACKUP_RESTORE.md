# Backup & restore

## Automated daily backups (Docker Compose)

The `backup` service in `docker/docker-compose.yml` runs `mongodump` once a
day into `docker/backups/` and prunes archives older than
`BACKUP_RETENTION_DAYS` (default 14).

Enable it on the production host:

```bash
cd docker
docker compose --profile backup up -d backup
```

Verify the first archive was written:

```bash
ls -lh docker/backups/
docker logs --tail 50 crosscart-backup
```

Environment knobs (`.env` next to the compose file):

| Variable | Default | Meaning |
| --- | --- | --- |
| `BACKUP_RETENTION_DAYS` | `14` | Days of archives to keep |
| `BACKUP_INTERVAL_SECONDS` | `86400` | Seconds between dumps |

Copy archives off-host (S3, Backblaze B2, another server) — a backup that only
lives on the database host does not survive host loss. Example:

```bash
aws s3 sync docker/backups/ s3://YOUR_BUCKET/crosscart/mongo/ --delete
```

## Manual backup

```bash
mongodump \
  --uri="mongodb://admin:PASSWORD@localhost:27017/crosscart?authSource=admin&directConnection=true" \
  --archive="crosscart-$(date -u +%Y%m%dT%H%M%SZ).gz" --gzip
```

## Restore

1. **Stop the app** so writes cannot race the restore:
   ```bash
   docker compose stop app nginx
   ```
2. Restore into the same database name:
   ```bash
   mongorestore \
     --uri="mongodb://admin:PASSWORD@mongo:27017/crosscart?authSource=admin&replicaSet=rs0" \
     --archive="crosscart-20260101T020000Z.gz" --gzip --drop
   ```
3. Start the app and verify:
   ```bash
   docker compose start app nginx
   curl -fsS http://localhost:4000/ready
   ```
4. Check that indexes were restored (`db.parcels.getIndexes()`), then confirm a
   read-only smoke test: sign in as admin and open the dashboard.

## Redis

Redis holds caches and BullMQ jobs, not the source of truth. Losing it only
loses queued jobs; notifications and automation runs are persisted in Mongo and
can be retried from Admin → Automations. `appendonly yes` is enabled in the
Compose service for short-term durability.
