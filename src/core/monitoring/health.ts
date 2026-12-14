import mongoose from 'mongoose';
import { getRedis } from '@infra/cache/redis.js';

interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  version: string;
  uptime: number;
  timestamp: string;
  checks: {
    database: { status: string; latencyMs?: number };
    redis: { status: string; latencyMs?: number };
  };
}

export async function healthCheck(): Promise<HealthStatus> {
  const checks: HealthStatus['checks'] = {
    database: { status: 'unknown' },
    redis: { status: 'unknown' },
  };

  let overall: HealthStatus['status'] = 'healthy';

  try {
    const dbStart = Date.now();
    if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
      await mongoose.connection.db.admin().ping();
      checks.database = { status: 'up', latencyMs: Date.now() - dbStart };
    } else {
      checks.database = { status: 'down' };
      overall = 'unhealthy';
    }
  } catch {
    checks.database = { status: 'down' };
    overall = 'unhealthy';
  }

  try {
    const redisStart = Date.now();
    const redisUp = await getRedis().ping();
    if (redisUp) {
      checks.redis = { status: 'up', latencyMs: Date.now() - redisStart };
    } else {
      // Redis is optional: caching and async jobs degrade, they do not fail.
      checks.redis = { status: 'down' };
      overall = 'degraded';
    }
  } catch {
    checks.redis = { status: 'down' };
    overall = 'degraded';
  }

  return {
    status: overall,
    version: '1.0.0',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    checks,
  };
}

export async function readinessCheck(): Promise<boolean> {
  // Readiness gates on the database only — Redis is optional (jobs process
  // inline and caching is skipped when it is unavailable).
  try {
    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return false;
    await mongoose.connection.db.admin().ping();
    return true;
  } catch {
    return false;
  }
}

export async function livenessCheck(): Promise<boolean> {
  return true;
}
