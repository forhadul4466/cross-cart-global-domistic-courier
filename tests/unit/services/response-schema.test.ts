/**
 * Regression tests for the shared response-schema helpers.
 *
 * fast-json-stringify serializes an array against an `object` schema as
 * `{"0": ...}` (or `{}`), which silently broke every list endpoint documented
 * as `ok({ key: [...] })` while the controller sent a bare array. The helpers
 * must describe arrays as arrays, and object schemas must stay open so extra
 * fields are not stripped.
 */

import { describe, it, expect, afterAll } from 'vitest';
import Fastify from 'fastify';
import { ok, created } from '@core/utils/swagger.js';

const apps: ReturnType<typeof Fastify>[] = [];

function appWith(response: Record<string, any>, payload: unknown, status = 200) {
  const app = Fastify();
  apps.push(app);
  app.get('/probe', { schema: { response } }, async (_request, reply) => {
    reply.code(status);
    return payload;
  });
  return app;
}

afterAll(async () => {
  await Promise.all(apps.map((app) => app.close()));
});

describe('response schema serialization', () => {
  it('keeps a bare array as an array when the schema declares an array', async () => {
    const app = appWith(
      ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
      { success: true, message: 'ok', data: [{ id: 'a' }, { id: 'b' }] },
    );

    const response = await app.inject({ method: 'GET', url: '/probe' });

    expect(response.statusCode).toBe(200);
    expect(response.json().data).toEqual([{ id: 'a' }, { id: 'b' }]);
  });

  it('keeps created() array payloads as arrays', async () => {
    const app = appWith(
      created({ type: 'array', items: { type: 'object', additionalProperties: true } }),
      { success: true, message: 'created', data: [{ id: 'a' }] },
      201,
    );

    const response = await app.inject({ method: 'GET', url: '/probe' });

    expect(response.statusCode).toBe(201);
    expect(response.json().data).toEqual([{ id: 'a' }]);
  });

  it('documents the broken shape explicitly (guards the helper contract)', async () => {
    const app = appWith(
      ok({ items: { type: 'array', items: { type: 'object', additionalProperties: true } } }),
      { success: true, message: 'ok', data: [{ id: 'a' }] },
    );

    const response = await app.inject({ method: 'GET', url: '/probe' });

    // Arrays under an object schema are re-keyed by index — the exact bug the
    // list endpoints must avoid.
    expect(response.json().data).not.toEqual([{ id: 'a' }]);
  });

  it('does not strip undocumented object fields', async () => {
    const app = appWith(ok({ known: { type: 'string' } }), {
      success: true,
      message: 'ok',
      data: { known: 'yes', extra: 42 },
    });

    const response = await app.inject({ method: 'GET', url: '/probe' });

    expect(response.json().data).toEqual({ known: 'yes', extra: 42 });
  });
});
