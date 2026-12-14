/**
 * The Location Management screen needs every hierarchy row, not the first
 * paginated page. This guards the admin-only full endpoint and keeps the
 * public list contract paginated.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { PostalCode } from '@dbmodels/models/index.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let token = '';

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  const setup = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/setup',
    body: { fullName: 'Location Admin', phone: '+8801999500091', password: 'password123' },
  });
  expect(setup.statusCode).toBe(201);

  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    body: { phone: '+8801999500091', password: 'password123' },
  });
  expect(login.statusCode).toBe(200);
  token = (login.json() as any).data.accessToken;

  await PostalCode.insertMany(
    Array.from({ length: 150 }, (_, index) => ({
      code: String(9000 + index),
      officeName: `Test Post Office ${index}`,
      officeNameBn: `টেস্ট পোস্ট অফিস ${index}`,
      deliveryType: 'DELIVERY',
      isActive: true,
    })),
  );
});

afterAll(async () => {
  await app.close();
});

describe('GET /address/admin/all', () => {
  it('returns every row for an admin', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/address/admin/all',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const data = (res.json() as any).data;
    expect(data.postalCodes).toHaveLength(150);
    expect(data.counts.postalCodes).toBe(150);
    expect(data.postalCodes[0].id).toBeTruthy();
  });

  it('keeps the public list endpoint paginated', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/address/postal-codes',
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as any;
    expect(body.data).toHaveLength(20);
    expect(body.meta.total).toBe(150);
  });

  it('accepts a trailing slash on public hierarchy routes', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/address/upazilas/',
    });
    expect(res.statusCode).toBe(200);
    expect(Array.isArray((res.json() as any).data)).toBe(true);
  });

  it('requires authentication', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/v1/address/admin/all',
    });
    expect(res.statusCode).toBe(401);
  });
});
