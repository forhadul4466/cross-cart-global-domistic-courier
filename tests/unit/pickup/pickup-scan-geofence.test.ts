/**
 * Pickup scan geo-fence — regression tests for the last-known-location
 * fallback.
 *
 * Production bug: the rider app pushes GPS via PUT /riders/me/location and
 * then scans a parcel barcode WITHOUT repeating the coordinates in the scan
 * request — the scan was rejected with "Location required. Send latitude
 * and longitude to scan." The fix falls back to the rider's last known
 * position (max 60 minutes old); a stale position still requires explicit
 * coordinates so a geo-fence can never be bypassed by an old fix.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import mongoose from 'mongoose';

const pickupFindById = vi.fn();
const pickupFindByIdAndUpdate = vi.fn();
const riderFindOne = vi.fn();
const parcelFindOne = vi.fn();
const parcelFindOneAndUpdate = vi.fn();
const trackingCreate = vi.fn();
const scanCreate = vi.fn();
const assignmentUpdateMany = vi.fn();

function queryLean(result: any) {
  return { lean: () => Promise.resolve(result) };
}

vi.mock('@dbmodels/models/index.js', () => ({
  ParcelStatus: {
    CREATED: 'CREATED', PICKUP_REQUESTED: 'PICKUP_REQUESTED', PICKUP_ASSIGNED: 'PICKUP_ASSIGNED',
    PICKED_UP: 'PICKED_UP', ARRIVED_HUB: 'ARRIVED_HUB', SORTED: 'SORTED', DISPATCHED: 'DISPATCHED',
    IN_TRANSIT: 'IN_TRANSIT', ARRIVED_DESTINATION_HUB: 'ARRIVED_DESTINATION_HUB', RIDER_ASSIGNED: 'RIDER_ASSIGNED',
    OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY', DELIVERED: 'DELIVERED', FAILED_DELIVERY: 'FAILED_DELIVERY',
    ON_HOLD: 'ON_HOLD', RETURN_REQUESTED: 'RETURN_REQUESTED', RETURN_IN_TRANSIT: 'RETURN_IN_TRANSIT',
    RETURNED: 'RETURNED', CANCELLED: 'CANCELLED',
  },
  RiderStatus: {
    OFFLINE: 'OFFLINE', ONLINE: 'ONLINE', BUSY: 'BUSY', ON_DELIVERY: 'ON_DELIVERY', ON_BREAK: 'ON_BREAK',
  },
  PickupRequest: {
    findById: (...a: any[]) => pickupFindById(...a),
    findByIdAndUpdate: (...a: any[]) => pickupFindByIdAndUpdate(...a),
  },
  Rider: { findOne: (...a: any[]) => riderFindOne(...a) },
  Parcel: {
    findOne: (...a: any[]) => parcelFindOne(...a),
    findOneAndUpdate: (...a: any[]) => parcelFindOneAndUpdate(...a),
  },
  TrackingEvent: { create: (...a: any[]) => trackingCreate(...a) },
  ScanHistory: { create: (...a: any[]) => scanCreate(...a) },
  PickupAssignment: { updateMany: (...a: any[]) => assignmentUpdateMany(...a) },
  DeliveryAssignment: { countDocuments: vi.fn(async () => 0) },
  DeliveryZone: { findById: vi.fn() },
  Merchant: {}, MerchantStore: {},
}));

vi.mock('@infra/event-bus/event-bus.js', () => ({
  eventBus: { publish: vi.fn() },
}));

vi.mock('@core/automation/index.js', () => ({
  isAutomationEnabled: vi.fn(async () => false),
  getAutomationNumber: vi.fn(async () => 0),
  getAutomationValue: vi.fn(async () => undefined),
}));

vi.mock('@core/automation/runs.js', () => ({ recordRun: vi.fn() }));

import { PickupService } from '../../../src/modules/pickup/services/pickup.service';

const actor = { id: 'rider-user-1', role: 'RIDER', permissions: [] } as any;

const PICKUP_LOCATION = { latitude: 23.7936, longitude: 90.4043 };

function pickupDoc() {
  return {
    _id: 'pickup-1',
    status: 'ASSIGNED',
    assignedTo: 'rider-1',
    merchantId: 'm-1',
    address: 'House 10, Gulshan',
    latitude: PICKUP_LOCATION.latitude,
    longitude: PICKUP_LOCATION.longitude,
    totalParcels: 3,
    collectedParcels: 0,
  };
}

function parcelDoc() {
  return {
    _id: 'parcel-1',
    trackingNumber: 'CCGEO1',
    merchantId: 'm-1',
    status: 'PICKUP_REQUESTED',
    pickupRequestId: 'pickup-1',
  };
}

function riderDoc(lastUpdateAgoMs: number, coords = PICKUP_LOCATION) {
  return {
    _id: 'rider-1',
    currentLatitude: coords.latitude,
    currentLongitude: coords.longitude,
    lastLocationUpdate: new Date(Date.now() - lastUpdateAgoMs),
  };
}

function mockScanDefaults() {
  pickupFindById.mockImplementation(() => queryLean(pickupDoc()));
  riderFindOne.mockImplementation(() => queryLean(riderDoc(10_000)));
  parcelFindOne.mockImplementation(() => queryLean(parcelDoc()));
  parcelFindOneAndUpdate.mockImplementation(() => queryLean({ ...parcelDoc(), status: 'PICKED_UP' }));
  // After the $inc the pickup has 1 of 3 collected — completion not reached.
  pickupFindByIdAndUpdate.mockImplementation(() =>
    queryLean({ ...pickupDoc(), collectedParcels: 1 }),
  );
  trackingCreate.mockResolvedValue([{}]);
  scanCreate.mockResolvedValue([{}]);
  assignmentUpdateMany.mockResolvedValue({});
  const session = {
    startTransaction: vi.fn(),
    commitTransaction: vi.fn(),
    abortTransaction: vi.fn(),
    endSession: vi.fn(),
  };
  vi.spyOn(mongoose, 'startSession').mockResolvedValue(session as any);
  return session;
}

const service = new PickupService();

beforeEach(() => {
  vi.clearAllMocks();
  (mongoose.startSession as any).mockRestore?.();
});

describe('pickup scanBarcode geo-fence fallback', () => {
  it('scans without request coordinates using the rider\'s fresh last-known position', async () => {
    mockScanDefaults();
    // Rider pushed their GPS 10 seconds ago via PUT /riders/me/location.
    riderFindOne.mockImplementation(() => queryLean(riderDoc(10_000)));

    const result = await service.scanBarcode(
      'pickup-1',
      { barcode: 'CCGEO1' } as any, // no latitude / longitude in the scan
      actor,
    );

    expect(result.scanned).toBe(true);
    expect(result.alreadyPicked).toBe(false);
    expect(trackingCreate).toHaveBeenCalledTimes(1);
  });

  it('still rejects when the last-known position is stale (over 60 minutes)', async () => {
    mockScanDefaults();
    riderFindOne.mockImplementation(() => queryLean(riderDoc(2 * 60 * 60 * 1000)));

    await expect(
      service.scanBarcode('pickup-1', { barcode: 'CCGEO1' } as any, actor),
    ).rejects.toThrow(/Location required/i);
    expect(trackingCreate).not.toHaveBeenCalled();
  });

  it('still enforces the distance limit on the last-known position', async () => {
    mockScanDefaults();
    // Fresh GPS but ~12 km away from the pickup location.
    riderFindOne.mockImplementation(() =>
      queryLean(riderDoc(5_000, { latitude: 23.9, longitude: 90.4 })),
    );

    await expect(
      service.scanBarcode('pickup-1', { barcode: 'CCGEO1' } as any, actor),
    ).rejects.toThrow(/away from the pickup location/i);
  });

  it('keeps explicit request coordinates working (unchanged path)', async () => {
    mockScanDefaults();

    const result = await service.scanBarcode(
      'pickup-1',
      { barcode: 'CCGEO1', latitude: PICKUP_LOCATION.latitude, longitude: PICKUP_LOCATION.longitude } as any,
      actor,
    );

    expect(result.scanned).toBe(true);
  });

  it('skips the fence entirely for pickups without coordinates', async () => {
    mockScanDefaults();
    const noCoords = { ...pickupDoc(), latitude: undefined, longitude: undefined };
    pickupFindById.mockImplementation(() => queryLean(noCoords));
    // No last-known position either.
    riderFindOne.mockImplementation(() => queryLean({ _id: 'rider-1' }));

    const result = await service.scanBarcode('pickup-1', { barcode: 'CCGEO1' } as any, actor);
    expect(result.scanned).toBe(true);
  });
});
