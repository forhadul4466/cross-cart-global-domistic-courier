/**
 * Integration test for the money path that must never double-charge or
 * double-pay:
 *
 *   delivered COD → rider collection → rider cash handover →
 *   hub verification (DEPOSITED) → merchant settlement (once per period)
 *
 * Runs against the in-memory MongoDB replica set (tests/setup.ts) so the
 * transactions inside CodService and SettlementService are exercised for real.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  connectDatabase,
  disconnectDatabase,
} from '../../src/infrastructure/database/mongoose.js';
import {
  Parcel,
  Merchant,
  Rider,
  RiderWallet,
  RiderWalletTransaction,
  DeliveryAssignment,
  Settlement,
  SettlementParcel,
  MerchantWallet,
} from '@dbmodels/models/index.js';
import { CodService } from '../../src/modules/cod/services/cod.service.js';
import { SettlementService } from '../../src/modules/settlement/services/settlement.service.js';

const cod = new CodService();
const settlementService = new SettlementService();

const admin = { id: 'admin-1', role: 'ADMIN' };
const NOW = new Date();
const PERIOD_START = new Date(NOW.getTime() - 86_400_000);
const PERIOD_END = new Date(NOW.getTime() + 86_400_000);

let merchantId: string;
let riderId: string;
let parcelId: string;

async function seed(overrides: { codAmount?: number } = {}) {
  const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();

  const merchant = await Merchant.create({
    companyName: `COD Merchant ${suffix}`,
    registrationNumber: `REG-${suffix}`,
    phone: `+88017${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
    city: 'Dhaka',
    district: 'Dhaka',
    division: 'Dhaka',
  });
  merchantId = String(merchant._id);

  const rider = await Rider.create({
    userId: crypto.randomUUID(),
    phone: `+88018${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
    status: 'ONLINE',
    isActive: true,
    isVerified: true,
    maxConcurrentDeliveries: 10,
  });
  riderId = String(rider._id);

  await RiderWallet.create({ riderId, codBalance: 0 });

  const parcel = await Parcel.create({
    trackingNumber: `CC-COD-${suffix}`,
    merchantId,
    status: 'DELIVERED',
    senderName: 'Merchant',
    senderPhone: '+8801700000000',
    senderAddress: 'Dhaka',
    recipientName: 'Customer',
    recipientPhone: '+8801711111111',
    recipientAddress: 'House 1, Dhaka',
    recipientCity: 'Dhaka',
    recipientDistrict: 'Dhaka',
    recipientDivision: 'Dhaka',
    weight: 1,
    codAmount: overrides.codAmount ?? 1000,
    deliveryCharge: 100,
    codFee: 10,
    vatAmount: 0,
    deliveredAt: NOW,
    deliveryAssignedTo: riderId,
  });
  parcelId = String(parcel._id);

  await DeliveryAssignment.create({
    parcelId,
    riderId,
    assignedBy: 'dispatcher',
    status: 'DELIVERED',
    deliveredAt: NOW,
  });
}

beforeAll(async () => {
  await connectDatabase();
});

afterAll(async () => {
  await Parcel.deleteMany({});
  await Merchant.deleteMany({});
  await Rider.deleteMany({});
  await RiderWallet.deleteMany({});
  await RiderWalletTransaction.deleteMany({});
  await DeliveryAssignment.deleteMany({});
  await Settlement.deleteMany({});
  await SettlementParcel.deleteMany({});
  await MerchantWallet.deleteMany({});
  await disconnectDatabase();
});

beforeEach(async () => {
  await Promise.all([
    Parcel.deleteMany({}),
    Merchant.deleteMany({}),
    Rider.deleteMany({}),
    RiderWallet.deleteMany({}),
    RiderWalletTransaction.deleteMany({}),
    DeliveryAssignment.deleteMany({}),
    Settlement.deleteMany({}),
    SettlementParcel.deleteMany({}),
    MerchantWallet.deleteMany({}),
  ]);
});

describe('COD → handover → settlement', () => {
  it('collects once, deposits once, and settles the deposited COD exactly once', async () => {
    await seed();

    // 1. Rider collects COD: parcel is stamped and the rider's liability rises.
    const collected = await cod.collect({
      riderId,
      parcelId,
      codAmount: 1000,
      depositMethod: 'CASH',
    }, admin);

    expect(collected.codBalance).toBe(1000);
    expect((await Parcel.findById(parcelId).lean() as any).codStatus).toBe('COLLECTED');
    expect((await RiderWallet.findOne({ riderId }).lean() as any).codBalance).toBe(1000);

    // 2. A second collection must be rejected (no double COD).
    await expect(cod.collect({
      riderId,
      parcelId,
      codAmount: 1000,
      depositMethod: 'CASH',
    }, admin)).rejects.toThrow(/already been collected/i);

    // 3. Rider hands the cash over: liability is cleared, parcel awaits hub check.
    const deposited = await cod.deposit({
      riderId,
      amount: 1000,
      parcelIds: [parcelId],
      method: 'CASH',
      hubId: 'hub-1',
    }, admin);

    expect(deposited.codBalance).toBe(0);
    expect((await Parcel.findById(parcelId).lean() as any).codStatus).toBe('DEPOSIT_PENDING');

    // 4. Hub counts the cash and marks the parcel COD deposited.
    await cod.verify({ depositId: String((deposited as any)._id) }, admin);
    expect((await Parcel.findById(parcelId).lean() as any).codStatus).toBe('DEPOSITED');

    // 5. Settlement calculation includes the deposited COD.
    const calc = await settlementService.calculateSettlement({
      merchantId,
      periodStart: PERIOD_START,
      periodEnd: PERIOD_END,
    });
    expect(calc.totalDelivered).toBe(1);
    expect(calc.grossCod).toBe(1000);
    expect(calc.netPayable).toBe(890);

    // 6. Settlement creates ledger rows, stamps the parcel SETTLED and credits
    //    the merchant's pending balance.
    const created = await settlementService.createSettlement({
      merchantId,
      periodStart: PERIOD_START,
      periodEnd: PERIOD_END,
      totalParcels: 1,
      totalCodAmount: calc.grossCod,
      totalDeliveryCharge: calc.totalDeliveryCharges,
      totalCodFee: calc.totalCodFees,
      totalVat: calc.totalVat,
      netAmount: calc.netPayable,
    }, admin);

    expect(Number((created as any).netAmount)).toBe(890);
    expect((await Parcel.findById(parcelId).lean() as any).codStatus).toBe('SETTLED');
    expect(await SettlementParcel.countDocuments({ settlementId: String((created as any)._id) })).toBe(1);
    expect(Number((await MerchantWallet.findOne({ merchantId }).lean() as any).pendingBalance)).toBe(890);

    // 7. The same period can never be settled twice.
    await expect(settlementService.createSettlement({
      merchantId,
      periodStart: PERIOD_START,
      periodEnd: PERIOD_END,
      totalParcels: 1,
      totalCodAmount: calc.grossCod,
      totalDeliveryCharge: calc.totalDeliveryCharges,
      totalCodFee: calc.totalCodFees,
      totalVat: calc.totalVat,
      netAmount: calc.netPayable,
    }, admin)).rejects.toThrow(/already exists for an overlapping period/i);

    expect(await Settlement.countDocuments({ merchantId })).toBe(1);
  });

  it('rejects a handover amount that does not match the collected parcels', async () => {
    await seed();
    await cod.collect({ riderId, parcelId, codAmount: 1000, depositMethod: 'CASH' }, admin);

    await expect(cod.deposit({
      riderId,
      amount: 900,
      parcelIds: [parcelId],
      method: 'CASH',
      hubId: 'hub-1',
    }, admin)).rejects.toThrow(/does not match/i);

    // The failed handover must not move the parcel or the wallet.
    expect((await Parcel.findById(parcelId).lean() as any).codStatus).toBe('COLLECTED');
    expect((await RiderWallet.findOne({ riderId }).lean() as any).codBalance).toBe(1000);
  });
});
