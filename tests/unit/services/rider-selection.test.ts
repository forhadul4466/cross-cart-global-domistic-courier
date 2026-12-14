/**
 * Unit Tests for the shared rider-selection service (pickBestRider +
 * assertRiderCanTakeDelivery) with mocked model queries — no DB required.
 *
 * Covers:
 * - ranking by least active workload, then higher rating
 * - skipping riders over their concurrent / daily workload caps
 * - district-matched riders preferred, with fallback to any available rider
 * - exclusion of specific rider ids (e.g. riders that rejected the task)
 * - hub scoping of the candidate query
 * - the manual-assignment availability guard
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---- Mock mongoose models ----
const riderFind = vi.fn();
const deliveryCount = vi.fn();
const pickupCount = vi.fn();

/** Chainable query stub: .select().limit().lean() */
function queryChain(result: any) {
  const q: any = {};
  q.select = () => q;
  q.limit = () => q;
  q.lean = () => Promise.resolve(result);
  return q;
}

vi.mock('@dbmodels/models/index.js', () => ({
  RiderStatus: { OFFLINE: 'OFFLINE', ONLINE: 'ONLINE', BUSY: 'BUSY', ON_DELIVERY: 'ON_DELIVERY', ON_BREAK: 'ON_BREAK' },
  Rider: { find: (...a: any[]) => riderFind(...a) },
  PickupAssignment: { countDocuments: (...a: any[]) => pickupCount(...a) },
  DeliveryAssignment: { countDocuments: (...a: any[]) => deliveryCount(...a) },
  DeliveryZone: { findById: vi.fn() },
}));

// Global automation caps are stored in SystemConfig; unit tests have no DB.
const automationValueMock = vi.fn(async () => undefined);
vi.mock('@core/automation/index.js', () => ({
  getAutomationNumber: vi.fn(async () => 0),
  getAutomationValue: (...a: any[]) => automationValueMock(...a),
  isAutomationEnabled: vi.fn(async () => false),
}));

import {
  pickBestRider,
  assertRiderCanTakeDelivery,
} from '../../../src/modules/rider/services/rider-selection.service';

/**
 * Stub the workload counters per rider id.
 * DeliveryAssignment.countDocuments is called twice per candidate: once for
 * the concurrent count (no createdAt in the filter) and once for today's
 * count (createdAt present). PickupAssignment.countDocuments once.
 */
function mockWorkloads(perRider: Record<string, { concurrent?: number; today?: number; pickups?: number }>) {
  deliveryCount.mockImplementation((filter: any) => {
    const w = perRider[String(filter.riderId)] ?? {};
    return Promise.resolve(filter.createdAt ? (w.today ?? 0) : (w.concurrent ?? 0));
  });
  pickupCount.mockImplementation((filter: any) => {
    const w = perRider[String(filter.riderId)] ?? {};
    return Promise.resolve(w.pickups ?? 0);
  });
}

const rider = (id: string, extra: Record<string, any> = {}) => ({
  _id: id,
  hubId: 'hub1',
  status: 'ONLINE',
  rating: 0,
  isActive: true,
  deletedAt: null,
  maxConcurrentDeliveries: 10,
  ...extra,
});

beforeEach(() => {
  riderFind.mockReset();
  deliveryCount.mockReset();
  pickupCount.mockReset();
  // Restores the default "no config row" behaviour after the strict-mode test.
  automationValueMock.mockReset();
});

describe('pickBestRider', () => {
  it('ranks by least active workload then higher rating', async () => {
    riderFind.mockImplementation(() => queryChain([
      rider('r1', { rating: 4.0 }),
      rider('r2', { rating: 4.9 }),
      rider('r3', { rating: 5.0 }),
    ]));
    mockWorkloads({
      r1: { concurrent: 1, today: 1 },
      r2: { concurrent: 0, today: 0 },
      r3: { concurrent: 3, today: 3 },
    });

    const best = await pickBestRider({ hubId: 'hub1', district: 'Dhaka' });
    expect(String(best._id)).toBe('r2');
    expect(best.__activeToday).toBe(0);
  });

  it('skips riders at maxConcurrentDeliveries', async () => {
    riderFind.mockImplementation(() => queryChain([
      rider('r1', { maxConcurrentDeliveries: 1 }),
      rider('r2', { maxConcurrentDeliveries: 10 }),
    ]));
    mockWorkloads({
      r1: { concurrent: 1, today: 1 },
      r2: { concurrent: 0, today: 0 },
    });

    const best = await pickBestRider({});
    expect(String(best._id)).toBe('r2');
  });

  it('skips riders at maxDailyDeliveries (deliveries + pickups today)', async () => {
    riderFind.mockImplementation(() => queryChain([
      rider('r1', { maxDailyDeliveries: 2 }),
      rider('r2', { maxDailyDeliveries: 5 }),
    ]));
    mockWorkloads({
      r1: { concurrent: 1, today: 1, pickups: 1 },
      r2: { concurrent: 1, today: 1, pickups: 0 },
    });

    const best = await pickBestRider({});
    expect(String(best._id)).toBe('r2');
  });

  it('prefers district-matched riders and falls back when none serves the district', async () => {
    riderFind.mockImplementation((filter: any) => {
      if (filter.$or) return queryChain([]); // nobody geo-matches Dhaka
      return queryChain([rider('r1')]);
    });
    mockWorkloads({ r1: { concurrent: 0, today: 0 } });

    const best = await pickBestRider({ district: 'Dhaka' });
    expect(String(best._id)).toBe('r1');
    // First call carried the geo $or clauses, the second one is the fallback.
    expect(riderFind).toHaveBeenCalledTimes(2);
    const geoClauses = riderFind.mock.calls[0][0].$or as any[];
    expect(geoClauses).toContainEqual({ serviceDistricts: 'Dhaka' });
    expect(riderFind.mock.calls[1][0].$or).toBeUndefined();
  });

  it('matches riders by zipcode and ranks them above workload-only riders', async () => {
    riderFind.mockImplementation(() => queryChain([
      rider('r1', { deliveryArea: { postalCodes: ['1213'] } }),
      rider('r2', {}),
    ]));
    mockWorkloads({
      r1: { concurrent: 2, today: 2 },
      r2: { concurrent: 0, today: 0 },
    });

    const best = await pickBestRider({ city: 'Dhaka', postalCode: '1213' });
    // r1 serves the destination zipcode (score 100) so it beats the
    // idle-but-unknown-area rider r2 (score 0).
    expect(String(best._id)).toBe('r1');
  });

  it('matches riders by city name (case-insensitive) via their flat district field', async () => {
    riderFind.mockImplementation(() => queryChain([
      rider('r1', { district: 'chattogram' }),
      rider('r2', { district: 'Dhaka' }),
    ]));
    mockWorkloads({
      r1: { concurrent: 0, today: 0 },
      r2: { concurrent: 0, today: 0 },
    });

    const best = await pickBestRider({ city: 'DHAKA', district: 'dhaka' });
    expect(String(best._id)).toBe('r2');
  });

  it('stays unassigned in strict zone mode when no local rider exists', async () => {
    automationValueMock.mockImplementation(async (key: string) =>
      key === 'automation.strictRiderZoneMatch' ? true : undefined);
    riderFind.mockImplementation((filter: any) => {
      if (filter.$or) return queryChain([]); // no geo-matched rider
      return queryChain([rider('r1')]); // would be the fallback
    });
    mockWorkloads({ r1: { concurrent: 0, today: 0 } });

    const best = await pickBestRider({ district: 'Sylhet' });
    expect(best).toBeNull();
    // Only the geo query ran — the fallback tier was suppressed.
    expect(riderFind).toHaveBeenCalledTimes(1);
  });

  it('excludes rejected riders and scopes candidates to the hub', async () => {
    riderFind.mockImplementation(() => queryChain([rider('r2')]));
    mockWorkloads({ r2: { concurrent: 0, today: 0 } });

    const best = await pickBestRider({ hubId: 'hub1', excludeRiderIds: ['r1'] });
    expect(String(best._id)).toBe('r2');

    const filter = riderFind.mock.calls[0][0];
    expect(filter.hubId).toBe('hub1');
    expect(filter._id).toEqual({ $nin: ['r1'] });
    expect(filter.isActive).toBe(true);
    expect(filter.deletedAt).toBeNull();
    expect(filter.status.$in).toContain('ONLINE');
  });

  it('returns null when no candidate passes the workload caps', async () => {
    riderFind.mockImplementation(() => queryChain([
      rider('r1', { maxConcurrentDeliveries: 2 }),
    ]));
    mockWorkloads({ r1: { concurrent: 2, today: 2 } });

    const best = await pickBestRider({});
    expect(best).toBeNull();
  });
});

describe('assertRiderCanTakeDelivery', () => {
  it('rejects inactive or unavailable riders', async () => {
    await expect(
      assertRiderCanTakeDelivery(rider('r1', { isActive: false })),
    ).rejects.toThrow(/not active/);
    await expect(
      assertRiderCanTakeDelivery(rider('r1', { status: 'OFFLINE' })),
    ).rejects.toThrow(/offline/);
  });

  it('rejects riders over their workload caps', async () => {
    mockWorkloads({ r1: { concurrent: 10, today: 0 } });
    await expect(
      assertRiderCanTakeDelivery(rider('r1', { maxConcurrentDeliveries: 10 })),
    ).rejects.toThrow(/concurrent deliveries/);

    mockWorkloads({ r1: { concurrent: 1, today: 3, pickups: 2 } });
    await expect(
      assertRiderCanTakeDelivery(rider('r1', { maxDailyDeliveries: 5 })),
    ).rejects.toThrow(/daily limit/);
  });

  it('accepts an available rider under both caps', async () => {
    mockWorkloads({ r1: { concurrent: 2, today: 1, pickups: 1 } });
    await expect(
      assertRiderCanTakeDelivery(rider('r1', { maxDailyDeliveries: 5, maxConcurrentDeliveries: 10 })),
    ).resolves.toBeUndefined();
  });
});
