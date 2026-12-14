/**
 * Boot migration regression test — replicates the EXACT production crash
 * from the first API-key-hashing deploy:
 *
 *   - a legacy NON-SPARSE unique `key_1` index on api_keys,
 *   - one row already half-migrated (keyHash set, key unset),
 *   - several rows with plaintext keys.
 *
 * The naive backfill crashed with E11000 the moment it unset the second
 * row (two nulls against a non-sparse unique index). runBootMigrations()
 * must: drop the legacy index, create the sparse one, migrate every row,
 * and never throw. Also verifies the Parcel duplicate-order backstop and
 * the active DeliveryAssignment index get installed over legacy shapes.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../src/infrastructure/database/mongoose.js';
import mongoose from 'mongoose';
import {
  ApiKey,
  Parcel,
  DeliveryAssignment,
} from '@dbmodels/models/index.js';
import { runBootMigrations } from '../../src/infrastructure/database/migrations.js';

async function collectionIndexes(name: string): Promise<any[]> {
  return (await mongoose.connection.collection(name).listIndexes().toArray()) as any[];
}

async function refreshModels() {
  // Model indexes are auto-built on connect; drop the auto-created ones so
  // this test fully controls the starting state like an OLD deployment.
  await mongoose.connection.collection('api_keys').drop().catch(() => undefined);
  await mongoose.connection.collection('parcels').drop().catch(() => undefined);
  await mongoose.connection.collection('delivery_assignments').drop().catch(() => undefined);
}

beforeAll(async () => {
  await connectDatabase();
  await refreshModels();
});

afterAll(async () => {
  await disconnectDatabase();
});

describe('runBootMigrations — legacy index surgery + API key backfill', () => {
  it('survives the exact broken production state and migrates everything', async () => {
    // ---- Build the broken state ------------------------------------
    const apiKeys = mongoose.connection.collection('api_keys');

    // LEGACY index: unique, NON-sparse (what the old schema created).
    await apiKeys.createIndex({ key: 1 }, { unique: true, name: 'key_1' });

    // Three legacy plaintext keys.
    await apiKeys.insertMany([
      { _id: 'k1', key: 'cc_legacy_1', merchantId: 'm1', isActive: true },
      { _id: 'k2', key: 'cc_legacy_2', merchantId: 'm2', isActive: true },
      { _id: 'k3', key: 'cc_legacy_3', merchantId: 'm3', isActive: true },
    ]);
    // The half-migrated row the crashed deploy left behind: keyHash set,
    // plaintext already unset — this is what made the next boot's second
    // $unset hit the non-sparse unique index.
    await apiKeys.updateOne(
      { _id: 'k1' },
      { $set: { keyHash: 'alreadyhashed' }, $unset: { key: 1 } },
    );

    // Parcel legacy index: plain, non-unique (old schema).
    const parcels = mongoose.connection.collection('parcels');
    await parcels.insertOne({ _id: 'p1', merchantId: 'm1', merchantOrderId: 'ORD-1' });
    await parcels.createIndex(
      { merchantId: 1, merchantOrderId: 1 },
      { name: 'merchantId_1_merchantOrderId_1' },
    );

    // DeliveryAssignment legacy: plain (non-partial) same-name index.
    const assignments = mongoose.connection.collection('delivery_assignments');
    await assignments.insertOne({ _id: 'a1', parcelId: 'p1', status: 'COMPLETED', riderId: 'r1' });
    await assignments.createIndex(
      { parcelId: 1, status: 1 },
      { name: 'parcelId_1_status_1' },
    );

    // ---- Run the migration — must NOT throw ------------------------
    const report = await runBootMigrations();

    // ---- ApiKey assertions ----------------------------------------
    const apiKeyIndexes = await collectionIndexes('api_keys');
    const keyIndex = apiKeyIndexes.find((i) => i.name === 'key_1');
    expect(keyIndex).toBeTruthy();
    expect(keyIndex.sparse).toBe(true);
    expect(keyIndex.unique).toBe(true);

    // Every remaining row is hash-migrated; plaintext is gone.
    const rows = await apiKeys.find({}).toArray();
    for (const row of rows) {
      expect(row.keyHash).toBeTruthy();
      expect(row.key).toBeUndefined();
    }
    // The pre-migrated row kept its existing hash; the others got sha256.
    expect(rows.find((r: any) => r._id === 'k1')!.keyHash).toBe('alreadyhashed');

    expect(report.apiKeysMigrated).toBeGreaterThanOrEqual(2);
    expect(report.apiKeyBackfillFailures).toBe(0);
    expect(report.apiKeyPlaintextRemoved).toBe(true);

    // Hash-only auth works for the migrated keys.
    const lookup = await ApiKey.findOne({
      keyHash: require('node:crypto').createHash('sha256').update('cc_legacy_2', 'utf8').digest('hex'),
    }).lean();
    expect(lookup).toBeTruthy();
    expect(String((lookup as any)._id)).toBe('k2');

    // ---- Parcel duplicate-order backstop --------------------------
    const parcelIndexes = await collectionIndexes('parcels');
    const orderIndex = parcelIndexes.find((i) => i.name === 'merchantId_1_merchantOrderId_1');
    expect(orderIndex).toBeTruthy();
    expect(orderIndex.unique).toBe(true);
    expect(orderIndex.partialFilterExpression).toBeTruthy();
    // Enforced: a second live order with the same id is rejected.
    await expect(
      parcels.insertOne({ _id: 'p2', merchantId: 'm1', merchantOrderId: 'ORD-1', status: 'CREATED' }),
    ).rejects.toThrow(/duplicate key|E11000/i);

    // ---- DeliveryAssignment active guard --------------------------
    const assignmentIndexes = await collectionIndexes('delivery_assignments');
    const guardIndex = assignmentIndexes.find((i) => i.name === 'parcelId_1_status_1');
    expect(guardIndex).toBeTruthy();
    expect(guardIndex.unique).toBe(true);
    expect(guardIndex.partialFilterExpression).toBeTruthy();
    // Closed assignments can repeat; a second ACTIVE one is rejected.
    await assignments.insertOne({ _id: 'a2', parcelId: 'p1', status: 'COMPLETED', riderId: 'r2' });
    await assignments.insertOne({ _id: 'a3', parcelId: 'p1', status: 'ASSIGNED', riderId: 'r3' });
    await expect(
      assignments.insertOne({ _id: 'a4', parcelId: 'p1', status: 'ASSIGNED', riderId: 'r4' }),
    ).rejects.toThrow(/duplicate key|E11000/i);
  });

  it('is idempotent — a second boot changes nothing and never throws', async () => {
    const before = (await mongoose.connection.collection('api_keys').find({}).toArray()).length;
    const report = await runBootMigrations();
    expect(report.apiKeysMigrated).toBe(0);
    expect(report.apiKeyBackfillFailures).toBe(0);
    const after = (await mongoose.connection.collection('api_keys').find({}).toArray()).length;
    expect(after).toBe(before);
  });
});
