import mongoose from 'mongoose';
import { config } from '@config/index.js';
import pino from 'pino';

const logger = pino({ name: 'database' });
let mongod: any = null;
// Shared in-flight connection. `src/index.ts` kicks off `connectDatabase()` at
// import time (test env) and `buildApp()` awaits it again a moment later; both
// callers must share ONE connection attempt, otherwise the second one hits
// "openUri() on an active connection with different connection strings".
let connectPromise: Promise<void> | null = null;

const isMongoUrl = (url: string) => url.startsWith('mongodb://') || url.startsWith('mongodb+srv://');

export async function connectDatabase(): Promise<void> {
  // Already connected (readyState 1): make sure indexes exist, then reuse.
  if (mongoose.connection.readyState === 1) {
    await ensureCollectionsAndIndexes();
    return;
  }

  // A connection attempt is in flight (readyState 2): await the same promise
  // instead of starting a competing one.
  if (connectPromise) {
    await connectPromise;
    return;
  }

  connectPromise = doConnect().finally(() => {
    // Reset after completion so a failed attempt can be retried; on success the
    // readyState === 1 fast path above handles later calls.
    connectPromise = null;
  });
  await connectPromise;
}

async function doConnect(): Promise<void> {
  if (!config.database.url) {
    throw new Error(
      'MONGODB_URI is not set. Provide a MongoDB connection string ' +
        '(for example a MongoDB Atlas URI). Use MONGODB_URI=memory only for local development.',
    );
  }

  // Explicit offline mode: no network required (dev/tests only).
  if (config.database.url === 'memory' || process.env.MONGOMS === '1') {
    if (config.isProd) {
      throw new Error('In-memory MongoDB is not allowed in production — set MONGODB_URI');
    }
    await startInMemoryDb();
    await ensureCollectionsAndIndexes();
    return;
  }

  try {
    await mongoose.connect(config.database.url, { serverSelectionTimeoutMS: 10000 });
    await ensureCollectionsAndIndexes();
    logger.info('Database connected successfully');
  } catch (err: any) {
    // Production must never silently run against a throwaway in-memory database.
    if (config.isProd) {
      logger.error({ error: err.message }, 'MongoDB connection failed');
      throw err;
    }
    logger.warn({ error: err.message }, 'MongoDB not available, falling back to in-memory MongoDB...');
    await startInMemoryDb();
    await ensureCollectionsAndIndexes();
  }
}

/**
 * Create every registered collection and build its indexes before the app
 * starts serving traffic.
 *
 * This matters for multi-document transactions: MongoDB cannot implicitly
 * create a collection (or build an index) inside a transaction, so a new model
 * (e.g. the transactional outbox) would otherwise fail the first safeguarded
 * write with "unable to write due to catalog changes".
 */
async function ensureCollectionsAndIndexes(): Promise<void> {
  const models = Object.values(mongoose.models);
  await Promise.all(
    models.map(async (model: any) => {
      try {
        await model.init();
      } catch (error: any) {
        // Index builds are best-effort at boot; queries still work without
        // them and a background retry happens on the next restart.
        logger.warn({ model: model.modelName, error: error?.message }, 'Model index initialization failed');
      }
    }),
  );
}

/**
 * In-memory MongoDB runs as a single-node REPLICA SET because business
 * services rely on multi-document transactions (session.startTransaction).
 * A standalone mongod does not support transactions.
 */
async function startInMemoryDb() {
  let MongoMemoryReplSet: any;
  try {
    ({ MongoMemoryReplSet } = await import('mongodb-memory-server'));
  } catch {
    const msg =
      'MONGODB_URI=memory requires the dev dependency mongodb-memory-server. ' +
      'Set MONGODB_URI to a real MongoDB connection string in deployed environments.';
    logger.error(msg);
    throw new Error(msg);
  }
  mongod = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
    // Windows and CI machines can take well over the 10s library default to
    // launch mongod (antivirus, cold binary cache). The hook timeout in
    // vitest.config.ts is raised to match.
    instanceOpts: [{ launchTimeout: 60000 }],
  });
  const uri = mongod.getUri();
  await mongoose.connect(uri);
  logger.info('In-memory MongoDB (replica set) started and connected');
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect().catch(() => undefined);
  if (mongod) {
    await mongod.stop();
    mongod = null;
    logger.info('In-memory MongoDB stopped');
  }
  logger.info('Database disconnected');
}

export function getConnection() {
  return mongoose.connection;
}
