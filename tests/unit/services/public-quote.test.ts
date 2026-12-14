/**
 * Public price checker: GET /api/v1/public/pricing/quote
 *
 * Verifies that an unauthenticated visitor gets a customer-only quote, that
 * price resolution prefers configured CUSTOMER rules and falls back to the
 * advertised delivery charges, and that the query contract rejects
 * tenant-scoped / malformed input.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { buildApp } from '../../../src/index';
import { connectDatabase, disconnectDatabase } from '../../../src/infrastructure/database/mongoose';
import {
  AudiencePricingRule,
  District,
  Division,
  SystemConfig,
  Zone,
} from '../../../src/infrastructure/database/models/index';
import { PublicQuoteService } from '../../../src/modules/pricing/services/public-quote.service';
import { publicQuoteQuerySchema } from '../../../src/modules/pricing/validators/public-quote.validator';

const service = new PublicQuoteService();

let dhakaDivision: any;
let dhakaDistrict: any;
let dhakaZone: any;

beforeAll(async () => {
  await connectDatabase();
}, 60000);

afterAll(async () => {
  await disconnectDatabase();
}, 60000);

beforeEach(async () => {
  await Promise.all([
    AudiencePricingRule.deleteMany({}),
    Zone.deleteMany({}),
    District.deleteMany({}),
    Division.deleteMany({}),
    SystemConfig.deleteMany({ key: 'delivery_charges' }),
  ]);

  dhakaDivision = await Division.create({ name: 'Dhaka', nameBn: 'ঢাকা', code: 'DIV-DHK' });
  dhakaDistrict = await District.create({
    name: 'Dhaka',
    nameBn: 'ঢাকা',
    code: 'DS-DHK',
    divisionId: String(dhakaDivision._id),
  });
  dhakaZone = await Zone.create({
    name: 'Dhaka Urban',
    code: 'DHK-URBAN',
    type: 'URBAN',
    divisionIds: [String(dhakaDivision._id)],
    districtIds: [String(dhakaDistrict._id)],
    isActive: true,
  });
});

describe('public quote query contract', () => {
  it('coerces query strings and accepts a minimal request', () => {
    const parsed = publicQuoteQuerySchema.safeParse({ weight: '2.5' });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.weight).toBe(2.5);
  });

  it('rejects tenant-scoped or unknown parameters', () => {
    expect(publicQuoteQuerySchema.safeParse({ weight: '2', merchantId: 'm-1' }).success).toBe(false);
    expect(publicQuoteQuerySchema.safeParse({ weight: '2', userId: 'u-1' }).success).toBe(false);
    expect(publicQuoteQuerySchema.safeParse({ weight: '2', audience: 'MERCHANT' }).success).toBe(false);
  });

  it('rejects zero, negative and oversized weights', () => {
    expect(publicQuoteQuerySchema.safeParse({ weight: '0' }).success).toBe(false);
    expect(publicQuoteQuerySchema.safeParse({ weight: '-3' }).success).toBe(false);
    expect(publicQuoteQuerySchema.safeParse({ weight: '900' }).success).toBe(false);
  });
});

describe('public quote pricing', () => {
  it('uses the advertised inside-Dhaka rate when no customer rule exists', async () => {
    const quote = await service.quote({ weight: 2, district: 'Dhaka', codAmount: 1000 });

    expect(quote.source).toBe('SITE_CONFIG');
    expect(quote.destination.insideDhaka).toBe(true);
    expect(quote.destination.zone?.code).toBe('DHK-URBAN');
    expect(quote.charges.deliveryCharge).toBe(60);
    expect(quote.charges.codFee).toBe(10);
    expect(quote.charges.vatAmount).toBe(3.5);
    expect(quote.charges.totalCharge).toBe(73.5);
    expect(quote.vatPct).toBe(5);
  });

  it('applies the outside-Dhaka rate for another division', async () => {
    const division = await Division.create({ name: 'Chattogram', nameBn: 'চট্টগ্রাম', code: 'DIV-CTG' });
    await District.create({
      name: 'Chattogram',
      nameBn: 'চট্টগ্রাম',
      code: 'DS-CTG',
      divisionId: String(division._id),
    });

    const quote = await service.quote({ weight: 1, district: 'Chattogram' });
    expect(quote.destination.insideDhaka).toBe(false);
    expect(quote.charges.deliveryCharge).toBe(100);
    expect(quote.destination.zone).toBeNull();
  });

  it('returns an outside-Dhaka estimate for an unknown district instead of failing', async () => {
    const quote = await service.quote({ weight: 1, district: 'Nowhere' });

    expect(quote.destination.zone).toBeNull();
    expect(quote.destination.insideDhaka).toBeNull();
    expect(quote.charges.deliveryCharge).toBe(100);
    expect(quote.estimated).toBe(true);
  });

  it('prefers a configured CUSTOMER pricing rule', async () => {
    await AudiencePricingRule.create({
      audience: 'CUSTOMER',
      name: 'Dhaka standard',
      scope: 'GLOBAL',
      serviceType: 'STANDARD',
      weightMin: 0,
      weightMax: 5,
      basePrice: 100,
      perKgRate: 10,
      codFeePct: 1,
      vatPct: 5,
      isActive: true,
    });

    const quote = await service.quote({ weight: 2, district: 'Dhaka', codAmount: 1000 });

    expect(quote.source).toBe('CUSTOMER_RULE');
    expect(quote.charges.deliveryCharge).toBe(120);
    expect(quote.charges.codFee).toBe(10);
    expect(quote.charges.vatAmount).toBe(6.5);
    expect(quote.charges.totalCharge).toBe(136.5);
    expect(quote.estimated).toBe(false);
  });

  it('bills volumetric weight when the box is larger than the actual weight', async () => {
    const quote = await service.quote({ weight: 1, length: 40, width: 30, height: 20 });

    expect(quote.weight.actualKg).toBe(1);
    expect(quote.weight.volumetricKg).toBe(5);
    expect(quote.weight.billableKg).toBe(5);
  });

  it('honours an explicit zone code over the district lookup', async () => {
    const quote = await service.quote({ weight: 1, zone: 'dhk-urban' });
    expect(quote.destination.zone?.code).toBe('DHK-URBAN');
    expect(quote.destination.zone?.type).toBe('URBAN');
  });
});

describe('GET /api/v1/public/pricing/quote', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('answers without an Authorization header', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/public/pricing/quote?weight=2&district=Dhaka&codAmount=500',
    });

    expect(response.statusCode).toBe(200);
    const body = response.json() as any;
    expect(body.success).toBe(true);
    expect(body.data.currency).toBe('BDT');
    expect(body.data.charges.totalCharge).toBeGreaterThan(0);
    expect(body.data.source).toBe('SITE_CONFIG');
    // Customer-facing payload only: no tenant identifiers or rule internals.
    expect(body.data.appliedRule).toBeUndefined();
    expect(body.data.audience).toBeUndefined();
  });

  it('rejects an invalid weight with a validation error', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/public/pricing/quote?weight=0',
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().code).toBe('VALIDATION_ERROR');
  });

  it('rejects unknown query parameters', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/public/pricing/quote?weight=2&merchantId=abc',
    });

    expect(response.statusCode).toBe(422);
  });
});
