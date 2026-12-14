/**
 * Regression: the first-run setup endpoint returned the raw user document,
 * including the password hash. Responses must use an explicit public
 * projection, so no credential material ever reaches the client.
 */

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';

let app: Awaited<ReturnType<typeof buildApp>>;

beforeAll(async () => {
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe('POST /auth/setup response', () => {
  it('initializes the system without exposing credential fields', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/setup',
      body: { fullName: 'First Admin', phone: '+8801999500001', password: 'password123' },
    });
    expect(res.statusCode).toBe(201);

    const body = res.body;
    expect(body).not.toContain('passwordHash');
    expect(body).not.toContain('twoFactorSecret');
    expect(body).not.toContain('twoFactorRecoveryCodes');

    const user = (res.json() as any).data.user;
    expect(user.role).toBe('SUPER_ADMIN');
    expect(user.phone).toBe('+8801999500001');
    expect(user.id).toBeTruthy();
  });
});
