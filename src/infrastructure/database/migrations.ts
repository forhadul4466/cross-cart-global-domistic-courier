/**
 * Boot migrations — index surgery + data backfills that must survive any
 * production database state.
 *
 * Why this exists: deployed databases already carry indexes created by the
 * OLD schema definitions. When a definition changes (e.g. `key` unique →
 * sparse-unique, or a plain index → partial unique index) the auto-generated
 * index NAME stays the same, so MongoDB refuses to recreate it ("An existing
 * index has the same name…") and the OLD index keeps enforcing OLD rules.
 * The ApiKey migration then crashed mid-way (second `$unset` of `key`
 * violated the legacy non-sparse unique index → E11000 → boot failure).
 *
 * Every step here is:
 *   - idempotent (safe on every boot), and
 *   - fault-tolerant (logged, never thrown — a failed step must never
 *     prevent the server from starting).
 */
import mongoose from 'mongoose';
import { ApiKey, Parcel, DeliveryAssignment } from '@dbmodels/models/index.js';
import { sha256Hex } from '@core/middleware/auth.js';
import { logger } from '@infra/logger/logger.js';

interface IndexInfo {
  name: string;
  key: Record<string, any>;
  unique?: boolean;
  sparse?: boolean;
  partialFilterExpression?: Record<string, any>;
}

async function listIndexes(collectionName: string): Promise<IndexInfo[]> {
  try {
    return (await mongoose.connection
      .collection(collectionName)
      .listIndexes()
      .toArray()) as unknown as IndexInfo[];
  } catch {
    // Collection does not exist yet (fresh database) — nothing to migrate.
    return [];
  }
}

async function dropIndex(collectionName: string, indexName: string): Promise<boolean> {
  try {
    await mongoose.connection.collection(collectionName).dropIndex(indexName);
    return true;
  } catch (error: any) {
    logger.error(
      { collection: collectionName, index: indexName, err: error?.message },
      'Boot migration: failed to drop legacy index',
    );
    return false;
  }
}

/**
 * Replace a legacy index with the current schema definition.
 * Returns true when the target index now matches the schema (or nothing
 * needed to change); false when the migration could not complete (caller
 * should degrade gracefully).
 */
async function ensureCurrentIndex(
  collectionName: string,
  indexName: string,
  isLegacy: (index: IndexInfo) => boolean,
  model: any,
  label: string,
): Promise<boolean> {
  const indexes = await listIndexes(collectionName);
  const existing = indexes.find((i) => i.name === indexName);

  // No conflict (fresh database or already migrated) — make sure the model's
  // declared indexes exist.
  if (!existing || !isLegacy(existing)) {
    try {
      await model.syncIndexes();
    } catch (error: any) {
      // e.g. a unique index that existing data violates — the application
      // keeps running with its code-level guards.
      logger.error({ model: label, err: error?.message }, 'Boot migration: syncIndexes failed');
      return false;
    }
    return true;
  }

  // Legacy index present: drop it, recreate from the schema, verify.
  const dropped = await dropIndex(collectionName, indexName);
  if (!dropped) return false;
  try {
    await model.syncIndexes();
  } catch (error: any) {
    logger.error({ model: label, err: error?.message }, 'Boot migration: syncIndexes failed after drop');
    return false;
  }
  const after = (await listIndexes(collectionName)).find((i) => i.name === indexName);
  const fixed = !!after && !isLegacy(after);
  if (fixed) {
    logger.warn(
      { collection: collectionName, index: indexName },
      `Boot migration: legacy index on ${label} replaced with the current definition`,
    );
  }
  return fixed;
}

/**
 * Hash any plaintext merchant API keys onto `keyHash` and remove the
 * plaintext column. The plaintext `$unset` only runs when the sparse
 * `key_1` index is actually in place — otherwise the legacy non-sparse
 * unique index would reject the second key-less row (the exact crash the
 * first rollout hit). When the index cannot be fixed, rows still get their
 `keyHash` (auth works — lookup is hash-only) and keep the plaintext until
 * a later boot completes the cleanup.
 */
export async function backfillApiKeyHashes(): Promise<{ migrated: number; failed: number; plaintextRemoved: boolean }> {
  const indexOk = await ensureCurrentIndex(
    'api_keys',
    'key_1',
    (idx) => idx.sparse !== true,
    ApiKey,
    'ApiKey',
  );
  const safeToUnset = indexOk;

  const legacy = (await ApiKey
    .find({ key: { $exists: true, $ne: null } })
    .select('_id key keyHash')
    .lean()) as Array<{ _id: string; key: string; keyHash?: string }>;

  let migrated = 0;
  let failed = 0;
  for (const row of legacy) {
    try {
      const keyHash = row.keyHash || sha256Hex(String(row.key));
      await ApiKey.updateOne(
        { _id: row._id },
        {
          $set: { keyHash },
          ...(safeToUnset ? { $unset: { key: 1 } } : {}),
        },
      );
      migrated += 1;
    } catch (error: any) {
      failed += 1;
      logger.error(
        { apiKeyId: String(row._id), err: error?.message },
        'Boot migration: API key hash backfill failed for one row',
      );
    }
  }

  if (migrated > 0 || failed > 0) {
    logger.info(
      { migrated, failed, plaintextRemoved: safeToUnset },
      'Boot migration: API key hash backfill finished',
    );
  }
  return { migrated, failed, plaintextRemoved: safeToUnset };
}

/**
 * All boot migrations. Call once after the database connects. NEVER throws —
 * returns a report so the boot log shows exactly what happened.
 */
export async function runBootMigrations(): Promise<Record<string, any>> {
  const report: Record<string, any> = {};

  // 1. ApiKey: replace the legacy non-sparse `key_1` index, then hash any
  //    plaintext keys (fault-tolerant per row).
  try {
    const backfill = await backfillApiKeyHashes();
    report.apiKeysMigrated = backfill.migrated;
    report.apiKeyBackfillFailures = backfill.failed;
    report.apiKeyPlaintextRemoved = backfill.plaintextRemoved;
  } catch (error: any) {
    report.apiKeysMigrated = 'failed';
    logger.error({ err: error?.message }, 'Boot migration: ApiKey step failed (non-fatal)');
  }

  // 2. Parcel: replace the legacy non-unique (merchantId, merchantOrderId)
  //    index with the partial unique duplicate-order backstop.
  try {
    report.parcelOrderIndex = await ensureCurrentIndex(
      'parcels',
      'merchantId_1_merchantOrderId_1',
      (idx) => idx.partialFilterExpression === undefined,
      Parcel,
      'Parcel',
    );
  } catch (error: any) {
    report.parcelOrderIndex = 'failed';
    logger.error({ err: error?.message }, 'Boot migration: Parcel order index step failed (non-fatal)');
  }

  // 3. DeliveryAssignment: make sure the partial unique active-assignment
  //    index exists (no legacy same-name index expected, but the check is
  //    cheap and idempotent).
  try {
    report.activeAssignmentIndex = await ensureCurrentIndex(
      'delivery_assignments',
      'parcelId_1_status_1',
      (idx) => idx.partialFilterExpression === undefined,
      DeliveryAssignment,
      'DeliveryAssignment',
    );
  } catch (error: any) {
    report.activeAssignmentIndex = 'failed';
    logger.error({ err: error?.message }, 'Boot migration: DeliveryAssignment index step failed (non-fatal)');
  }

  return report;
}
