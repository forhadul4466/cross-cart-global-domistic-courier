/**
 * Unit tests for the rider commission engine — weight-bracket rules,
 * booking-time snapshot computation, hub-receive confirmation and the
 * staff override guards.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const ruleFind = vi.fn();
const ruleFindOne = vi.fn();
const ruleCreate = vi.fn();
const parcelFindOne = vi.fn();
const parcelFindOneAndUpdate = vi.fn();
const parcelUpdateMany = vi.fn();
const auditRecord = vi.fn();

/** Chainable query stub: .sort().lean() */
function queryChain(result: any) {
  const q: any = {};
  q.sort = () => q;
  q.lean = () => Promise.resolve(result);
  return q;
}

/** Chainable document query stub: .select().lean() */
function docQuery(result: any) {
  const q: any = {};
  q.select = () => q;
  q.lean = () => Promise.resolve(result);
  return q;
}

vi.mock('@dbmodels/models/index.js', () => ({
  RiderCommissionRule: {
    find: (...a: any[]) => ruleFind(...a),
    findOne: (...a: any[]) => ruleFindOne(...a),
    findById: vi.fn(async (id: string) => ruleFindOne({ _id: id })),
    findOneAndUpdate: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    findByIdAndDelete: vi.fn(),
    create: (...a: any[]) => ruleCreate(...a),
    countDocuments: vi.fn(async () => 0),
  },
  Parcel: {
    findOne: (...a: any[]) => parcelFindOne(...a),
    findOneAndUpdate: (...a: any[]) => parcelFindOneAndUpdate(...a),
    updateMany: (...a: any[]) => parcelUpdateMany(...a),
  },
}));

vi.mock('@core/audit/audit.service.js', () => ({
  auditService: { record: (...a: any[]) => auditRecord(...a) },
}));

import { RiderCommissionService } from '../../../src/modules/settlement/services/rider-commission.service';

const actor = { id: 'staff-1', role: 'SUPPORT_MANAGER', permissions: [] } as any;

const rule = (extra: Record<string, any> = {}) => ({
  _id: 'rule-1',
  name: 'Delivery 0-1 kg',
  taskType: 'DELIVERY',
  weightMin: 0,
  weightMax: 1,
  baseAmount: 25,
  perKgAmount: 0,
  codCommissionPct: 1,
  priority: 1,
  isActive: true,
  ...extra,
});

const service = new RiderCommissionService();

beforeEach(() => {
  vi.clearAllMocks();
});

describe('computeSnapshot', () => {
  it('picks the matching pickup + delivery brackets and adds per-kg above the bracket start', async () => {
    ruleFind.mockImplementation((filter: any) =>
      queryChain(filter.taskType === 'PICKUP'
        ? [rule({ _id: 'p-rule', weightMin: 5, weightMax: null, baseAmount: 25, perKgAmount: 2 })]
        : [rule({ _id: 'd-rule', weightMin: 5, weightMax: null, baseAmount: 45, perKgAmount: 3, codCommissionPct: 1 })]),
    );

    const snapshot = await service.computeSnapshot({ weight: 7, volumeWeight: 0 });

    expect(snapshot).not.toBeNull();
    // 7 kg in the open 5+ bracket: base 25 + (7-5) * 2 = 29
    expect(snapshot!.pickupCommission).toBe(29);
    // base 45 + (7-5) * 3 = 51
    expect(snapshot!.deliveryCommission).toBe(51);
    expect(snapshot!.codCommissionPct).toBe(1);
    expect(snapshot!.pickupRuleId).toBe('p-rule');
    expect(snapshot!.deliveryRuleId).toBe('d-rule');
  });

  it('uses the larger of actual and volumetric weight for bracket selection', async () => {
    ruleFind.mockImplementation((filter: any) =>
      queryChain(filter.taskType === 'PICKUP' ? [] : [rule({ weightMin: 0, weightMax: 5, baseAmount: 35 })]),
    );

    const snapshot = await service.computeSnapshot({ weight: 0.5, volumeWeight: 4.2 });

    // 4.2 kg billable (ceil of volumetric) → 1-5 kg bracket, base 35.
    expect(snapshot!.deliveryCommission).toBe(35);
  });

  it('returns null when no rules are configured', async () => {
    ruleFind.mockImplementation(() => queryChain([]));

    const snapshot = await service.computeSnapshot({ weight: 2 });
    expect(snapshot).toBeNull();
  });
});

describe('confirmManyOnHubReceive', () => {
  it('locks only PENDING parcels that carry a commission', async () => {
    parcelUpdateMany.mockResolvedValue({ modifiedCount: 3 });

    const count = await service.confirmManyOnHubReceive(['p1', 'p2', 'p3']);

    expect(count).toBe(3);
    const filter = parcelUpdateMany.mock.calls[0][0];
    expect(filter._id).toEqual({ $in: ['p1', 'p2', 'p3'] });
    expect(filter.riderCommissionStatus).toBe('PENDING');
    expect(filter.$or).toEqual([
      { riderDeliveryCommission: { $gt: 0 } },
      { riderPickupCommission: { $gt: 0 } },
    ]);
    expect(parcelUpdateMany.mock.calls[0][1]).toEqual({ $set: { riderCommissionStatus: 'CONFIRMED' } });
  });

  it('never throws and skips empty batches', async () => {
    parcelUpdateMany.mockRejectedValue(new Error('db down'));
    await expect(service.confirmManyOnHubReceive(['p1'])).resolves.toBe(0);
    await expect(service.confirmManyOnHubReceive([])).resolves.toBe(0);
    expect(parcelUpdateMany).toHaveBeenCalledTimes(1);
  });
});

describe('overrideParcelCommission', () => {
  const parcelDoc = (extra: Record<string, any> = {}) => ({
    _id: 'parcel-1',
    trackingNumber: 'CC123',
    riderDeliveryCommission: 35,
    riderCommissionStatus: 'PENDING',
    riderCommissionOverride: null,
    ...extra,
  });

  it('fixes the commission and records the audit trail', async () => {
    parcelFindOne.mockImplementation(() => docQuery(parcelDoc()));
    parcelFindOneAndUpdate.mockImplementation((_f: any, update: any) => ({
      lean: async () => ({ ...parcelDoc(), ...update.$set }),
    }));

    const result = await service.overrideParcelCommission(
      'parcel-1',
      { amount: 50, reason: 'Heavy parcel, rider negotiated rate' },
      actor,
    );

    expect(result.amount).toBe(50);
    expect(result.previousAmount).toBe(35);
    expect(result.commissionStatus).toBe('CONFIRMED');
    const update = parcelFindOneAndUpdate.mock.calls[0][1].$set;
    expect(update.riderDeliveryCommission).toBe(50);
    expect(update.riderCommissionStatus).toBe('CONFIRMED');
    expect(update.riderCommissionOverride.reason).toContain('negotiated');
    expect(auditRecord).toHaveBeenCalledTimes(1);
  });

  it('rejects an override without a reason', async () => {
    parcelFindOne.mockImplementation(() => docQuery(parcelDoc()));
    await expect(
      service.overrideParcelCommission('parcel-1', { amount: 50, reason: 'x' }, actor),
    ).rejects.toThrow(/reason/i);
    expect(parcelFindOneAndUpdate).not.toHaveBeenCalled();
  });

  it('never rewrites a commission that was already paid out (EARNED)', async () => {
    parcelFindOne.mockImplementation(() => docQuery(parcelDoc({ riderCommissionStatus: 'EARNED' })));

    await expect(
      service.overrideParcelCommission('parcel-1', { amount: 50, reason: 'too late' }, actor),
    ).rejects.toThrow(/already paid/);
    expect(parcelFindOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('createRule', () => {
  it('rejects an overlapping active bracket so booking snapshots stay deterministic', async () => {
    ruleFindOne.mockImplementation(() => docQuery(rule({ name: 'Delivery 0-1 kg', weightMin: 0, weightMax: 1 })));

    await expect(
      service.createRule(
        { name: 'Delivery 0-2 kg', taskType: 'DELIVERY', weightMin: 0, weightMax: 2, baseAmount: 40 },
        actor,
      ),
    ).rejects.toThrow(/already covers this weight range/i);
    expect(ruleCreate).not.toHaveBeenCalled();
  });

  it('rejects weightMax below weightMin', async () => {
    ruleFindOne.mockImplementation(() => docQuery(null));
    await expect(
      service.createRule(
        { name: 'Bad bracket', taskType: 'PICKUP', weightMin: 5, weightMax: 2, baseAmount: 20 },
        actor,
      ),
    ).rejects.toThrow(/weightMax/);
  });
});
