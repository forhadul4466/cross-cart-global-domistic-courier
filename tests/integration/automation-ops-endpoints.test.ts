import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../src/index.js';
import { AutomationRun, Hub, User } from '@dbmodels/models/index.js';
import { hashPassword } from '../../src/core/security/encryption.js';

let app: Awaited<ReturnType<typeof buildApp>>;
let token: string;
let hubId: string;

const PHONE = '+8801700000099';

beforeAll(async () => {
  app = await buildApp();
  await app.ready();

  await User.create({
    _id: crypto.randomUUID(),
    phone: PHONE,
    passwordHash: await hashPassword('password123'),
    fullName: 'Automation Admin',
    role: 'SUPER_ADMIN',
    isActive: true,
  });

  hubId = crypto.randomUUID();
  await Hub.create({
    _id: hubId,
    name: 'Test Delivery Hub',
    code: `HUB-${Date.now()}`,
    type: 'DELIVERY_STATION',
    address: 'Test address',
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
    phone: '+8801700000001',
    isActive: true,
  });

  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    body: { phone: PHONE, password: 'password123' },
  });
  expect(login.statusCode).toBe(200);
  token = login.json().data.accessToken;

  await AutomationRun.create({
    _id: crypto.randomUUID(),
    automation: 'sla.monitor',
    status: 'SUCCESS',
    triggeredBy: 'scheduler',
    input: { manual: false, filter: null },
    output: { scanned: 12, nested: [1, 2, 3], ok: true },
    startedAt: new Date(),
    finishedAt: new Date(),
    durationMs: 25,
  });
});

afterAll(async () => {
  await app.close();
});

describe('automation and ops endpoints', () => {
  it('lists automation runs without a serialization error', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/automations/runs?page=1&limit=20',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data[0].automation).toBe('sla.monitor');
    expect(body.meta.total).toBe(1);
  });

  it('returns the command center snapshot', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/ops/today',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.data.metrics).toBeTruthy();
    expect(Array.isArray(body.data.lists.recentExceptions)).toBe(true);
  });

  it('returns hub delivery stats and a searchable hub delivery list', async () => {
    const stats = await app.inject({
      method: 'GET',
      url: `/api/v1/deliveries/stats?hubId=${hubId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(stats.statusCode).toBe(200);
    expect(stats.json().data).toMatchObject({
      assigned: 0,
      inTransit: 0,
      deliveredToday: 0,
      failedToday: 0,
      total: 0,
    });

    const list = await app.inject({
      method: 'GET',
      url: `/api/v1/deliveries?hubId=${hubId}&search=CCM&page=1&limit=20`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(list.statusCode).toBe(200);
    expect(Array.isArray(list.json().data)).toBe(true);
  });

  it('serves the finance list surfaces without serialization errors', async () => {
    const urls = [
      '/api/v1/finance/settlements?page=1&limit=20',
      '/api/v1/finance/invoices?page=1&limit=20',
      '/api/v1/finance/refunds?page=1&limit=20',
      '/api/v1/finance/rider-deposits?page=1&limit=20',
      `/api/v1/finance/wallets/transactions?page=1&limit=20&merchantId=${crypto.randomUUID()}`,
      '/api/v1/finance/expenses?page=1&limit=20',
      '/api/v1/finance/reconciliation?page=1&limit=20',
      '/api/v1/finance/settlement-disputes?page=1&limit=20',
      '/api/v1/finance/payout-batches?page=1&limit=20',
      '/api/v1/finance/reports/financial',
      '/api/v1/finance/reports/gateway',
      '/api/v1/finance/reports/tax',
      '/api/v1/reports/kpi',
    ];

    for (const url of urls) {
      const response = await app.inject({
        method: 'GET',
        url,
        headers: { authorization: `Bearer ${token}` },
      });
      expect(response.statusCode, url).toBe(200);
      expect(response.json().success, url).toBe(true);
    }
  });

  it('supports expense, reconciliation and invoice automation flows', async () => {
    const expense = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/expenses',
      headers: { authorization: `Bearer ${token}` },
      body: {
        category: 'OPERATIONS',
        amount: 1250,
        expenseDate: new Date().toISOString(),
        paymentMethod: 'CASH',
        note: 'Test expense',
      },
    });
    expect(expense.statusCode).toBe(201);

    const expenseId = expense.json().data.id;
    const reviewed = await app.inject({
      method: 'POST',
      url: `/api/v1/finance/expenses/${expenseId}/review`,
      headers: { authorization: `Bearer ${token}` },
      body: { decision: 'APPROVED' },
    });
    expect(reviewed.statusCode).toBe(200);
    expect(reviewed.json().data.status).toBe('APPROVED');

    const imported = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/reconciliation/import',
      headers: { authorization: `Bearer ${token}` },
      body: {
        rows: [{
          source: 'BANK',
          direction: 'CREDIT',
          transactionDate: new Date().toISOString(),
          amount: 500,
          reference: `TEST-${Date.now()}`,
          description: 'Test statement row',
        }],
      },
    });
    expect(imported.statusCode).toBe(201);
    expect(imported.json().data.unmatched).toBe(1);

    const overdue = await app.inject({
      method: 'POST',
      url: '/api/v1/finance/invoices/mark-overdue',
      headers: { authorization: `Bearer ${token}` },
      body: {},
    });
    expect(overdue.statusCode).toBe(200);
    expect(typeof overdue.json().data.updated).toBe('number');
  });
});
