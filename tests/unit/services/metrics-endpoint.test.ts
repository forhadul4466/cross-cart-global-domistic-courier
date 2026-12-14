/**
 * Smoke test for the Prometheus scrape endpoint. Uses the real Fastify app
 * (no listener): /metrics must be public, text/plain and include the
 * application counters rendered by the metrics registry.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../../src/index';

describe('GET /metrics', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves Prometheus text exposition', async () => {
    const response = await app.inject({ method: 'GET', url: '/metrics' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.body).toContain('process_uptime_seconds');
    expect(response.body).toContain('process_resident_memory_bytes');

    // The first scrape records its own request in onResponse, so the second
    // scrape must include the HTTP counter for the /metrics route.
    const second = await app.inject({ method: 'GET', url: '/metrics' });
    expect(second.body).toContain('# TYPE http_requests_total counter');
    expect(second.body).toContain('route="/metrics"');
  });
});
