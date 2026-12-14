import 'dotenv/config';

process.env.NODE_ENV = 'test';
// Never run tests against the database configured in `.env`: dotenv has already
// loaded it above, so the previous `|| 'memory'` silently connected to the real
// cluster and the suites deleted each other's data (and could wipe dev data).
// Set USE_REAL_DB=1 in the shell to opt in explicitly.
if (process.env.USE_REAL_DB !== '1') {
  process.env.MONGODB_URI = 'memory'; // offline in-memory MongoDB
}
process.env.REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-key-32-chars-long!!';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-key-32-chars-long!!';
process.env.ENCRYPTION_KEY = 'test-encryption-key-32-chars-long!!!';
process.env.PORT = '0'; // random port
// Tests exercise the sandbox completion paths; production defaults stay off.
process.env.PAYMENT_SANDBOX = 'true';
process.env.LOCKER_PAYMENT_SANDBOX = 'true';
process.env.PAYMENT_WEBHOOK_SECRET =
  process.env.PAYMENT_WEBHOOK_SECRET || 'test-payment-webhook-secret';
