import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OperationException } from '../../../src/infrastructure/database/models/index';
import { eventBus } from '../../../src/core/infrastructure/event-bus/event-bus';
import { auditService } from '../../../src/core/audit/audit.service';
import { ExceptionService, exceptionDedupeFilter } from '../../../src/modules/exceptions/services/exception.service';
import { decideInboundArrival } from '../../../src/modules/hub/services/hub.service';
import { reconcileManifestRows } from '../../../src/modules/hub/submodules/manifest/services/manifest.service';

/**
 * Focused unit tests for the operations-exception dedup and the
 * hub/manifest reconciliation helpers (no database required — model
 * statics and the event bus are mocked/spied).
 */

function leanDoc(data: any) {
  return { ...data };
}

describe('exceptionDedupeFilter', () => {
  it('anchors on type + OPEN status', () => {
    const filter = exceptionDedupeFilter({ type: 'DUPLICATE_SCAN' });
    expect(filter).toEqual({ type: 'DUPLICATE_SCAN', status: 'OPEN' });
  });

  it('anchors on manifestId when provided', () => {
    const filter = exceptionDedupeFilter({ type: 'MANIFEST_MISMATCH', manifestId: 'mf-1' });
    expect(filter.manifestId).toBe('mf-1');
  });

  it('anchors on parcelId when provided', () => {
    const filter = exceptionDedupeFilter({ type: 'COD_MISMATCH', parcelId: 'p-1' });
    expect(filter.parcelId).toBe('p-1');
  });
});

describe('ExceptionService.recordException dedup', () => {
  let service: ExceptionService;
  let publishSpy: any;

  beforeEach(() => {
    service = new ExceptionService();
    publishSpy = vi.spyOn(eventBus, 'publish').mockImplementation(() => undefined as any);
  });

  afterEach(() => vi.restoreAllMocks());

  it('bumps the existing OPEN exception instead of creating a duplicate', async () => {
    const existing = leanDoc({
      _id: 'ex-1', type: 'DUPLICATE_SCAN', status: 'OPEN', severity: 'LOW',
      description: 'first scan', details: { occurrences: 1, trackingNumber: 'CC-1' },
    });
    const findOneSpy = vi.spyOn(OperationException, 'findOne')
      .mockReturnValue({ lean: async () => existing } as any);
    const createSpy = vi.spyOn(OperationException, 'create').mockImplementation(() => Promise.resolve([]) as any);
    const updateSpy = vi.spyOn(OperationException, 'findByIdAndUpdate')
      .mockReturnValue({ lean: async () => ({ ...existing, description: 'second scan' }) } as any);

    const result = await service.recordException({
      type: 'DUPLICATE_SCAN',
      description: 'second scan',
      parcelId: 'p-1',
      hubId: 'h-1',
      details: { trackingNumber: 'CC-1' },
    });

    expect(findOneSpy).toHaveBeenCalledTimes(1);
    expect(createSpy).not.toHaveBeenCalled();
    // Dedup keeps the earliest createdAt by reusing the existing row.
    expect(updateSpy).toHaveBeenCalledWith(
      'ex-1',
      expect.objectContaining({
        $set: expect.objectContaining({
          description: 'second scan',
          details: expect.objectContaining({ occurrences: 2, trackingNumber: 'CC-1' }),
        }),
      }),
      expect.objectContaining({ new: true }),
    );
    expect(result).toMatchObject({ _id: 'ex-1', description: 'second scan' });
    // No event for a dedup bump: nothing genuinely new happened.
    expect(publishSpy).not.toHaveBeenCalled();
  });

  it('creates a new exception and publishes exception.created when none is open', async () => {
    const created = leanDoc({ _id: 'ex-2', type: 'WRONG_HUB_SCAN', status: 'OPEN' });
    vi.spyOn(OperationException, 'findOne').mockReturnValue({ lean: async () => null } as any);
    vi.spyOn(OperationException, 'create').mockImplementation((() => Promise.resolve([
      { toObject: () => created },
    ])) as any);

    const result = await service.recordException({
      type: 'WRONG_HUB_SCAN',
      description: 'scanned at wrong hub',
      parcelId: 'p-2',
      hubId: 'h-1',
      details: { expectedHub: 'h-9' },
    });

    expect(result).toMatchObject({ _id: 'ex-2' });
    expect(publishSpy).toHaveBeenCalledTimes(1);
    const event = publishSpy.mock.calls[0][0];
    expect(event.eventName).toBe('exception.created');
    expect(event.aggregateId).toBe('ex-2');
    expect(event.aggregateType).toBe('operation_exception');
    expect(event.payload.exception).toMatchObject({ _id: 'ex-2' });
  });
});

describe('ExceptionService lifecycle guards', () => {
  let service: ExceptionService;
  let publishSpy: any;
  let auditSpy: any;

  beforeEach(() => {
    service = new ExceptionService();
    publishSpy = vi.spyOn(eventBus, 'publish').mockImplementation(() => undefined as any);
    auditSpy = vi.spyOn(auditService, 'record').mockImplementation(() => Promise.resolve() as any);
  });

  afterEach(() => vi.restoreAllMocks());

  it('assigns an OPEN exception and publishes exception.assigned', async () => {
    vi.spyOn(OperationException, 'findById')
      .mockReturnValue({ lean: async () => leanDoc({ _id: 'ex-1', type: 'COD_MISMATCH', status: 'OPEN' }) } as any);
    vi.spyOn(OperationException, 'findByIdAndUpdate')
      .mockReturnValue({ lean: async () => leanDoc({ _id: 'ex-1', status: 'ASSIGNED', assignedTo: 'u-2' }) } as any);

    const result = await service.assign('ex-1', 'u-2', { id: 'u-1', role: 'ADMIN', permissions: [] } as any);

    expect(result).toMatchObject({ status: 'ASSIGNED', assignedTo: 'u-2' });
    expect(auditSpy).toHaveBeenCalledWith(expect.objectContaining({
      action: 'EXCEPTION_ASSIGNED', resourceType: 'operation_exception', resourceId: 'ex-1',
    }));
    expect(publishSpy).toHaveBeenCalledTimes(1);
    expect(publishSpy.mock.calls[0][0].eventName).toBe('exception.assigned');
  });

  it('refuses to assign a non-OPEN exception', async () => {
    vi.spyOn(OperationException, 'findById')
      .mockReturnValue({ lean: async () => leanDoc({ _id: 'ex-1', status: 'RESOLVED' }) } as any);

    await expect(service.assign('ex-1', 'u-2', { id: 'u-1', role: 'ADMIN', permissions: [] } as any))
      .rejects.toThrow('Only open exceptions can be assigned');
    expect(publishSpy).not.toHaveBeenCalled();
  });

  it('refuses to resolve an already-dismissed exception', async () => {
    vi.spyOn(OperationException, 'findById')
      .mockReturnValue({ lean: async () => leanDoc({ _id: 'ex-1', status: 'DISMISSED' }) } as any);

    await expect(service.resolve('ex-1', 'done', { id: 'u-1', role: 'ADMIN', permissions: [] } as any))
      .rejects.toThrow('Only open or assigned exceptions can be resolved');
  });

  it('refuses to dismiss a resolved exception', async () => {
    vi.spyOn(OperationException, 'findById')
      .mockReturnValue({ lean: async () => leanDoc({ _id: 'ex-1', status: 'RESOLVED' }) } as any);

    await expect(service.dismiss('ex-1', 'not a problem', { id: 'u-1', role: 'ADMIN', permissions: [] } as any))
      .rejects.toThrow('Only open or assigned exceptions can be dismissed');
  });
});

describe('decideInboundArrival', () => {
  it('flags a repeated scan of a parcel already received at this hub', () => {
    const parcel = { status: 'ARRIVED_HUB', currentHubId: 'h-1' };
    expect(decideInboundArrival(parcel, 'h-1')).toBe('DUPLICATE_SCAN');
  });

  it('flags a repeated destination-hub arrival', () => {
    const parcel = { status: 'ARRIVED_DESTINATION_HUB', currentHubId: 'h-1' };
    expect(decideInboundArrival(parcel, 'h-1')).toBe('DUPLICATE_SCAN');
  });

  it('flags a wrong-hub scan without claiming the parcel', () => {
    const parcel = { status: 'DISPATCHED', currentHubId: 'h-2', destinationHubId: 'h-9' };
    expect(decideInboundArrival(parcel, 'h-1')).toBe('WRONG_HUB');
  });

  it('routes a dispatched parcel whose manifest destination is this hub', () => {
    const parcel = { status: 'DISPATCHED', currentHubId: 'h-2' };
    expect(decideInboundArrival(parcel, 'h-1', 'h-1')).toBe('RECEIVE_DESTINATION');
  });

  it('routes an in-transit parcel to the destination-hub state', () => {
    const parcel = { status: 'IN_TRANSIT', currentHubId: 'h-2' };
    expect(decideInboundArrival(parcel, 'h-1')).toBe('RECEIVE_DESTINATION');
  });

  it('falls back to the plain hub arrival for a fresh parcel', () => {
    const parcel = { status: 'PICKED_UP', currentHubId: null };
    expect(decideInboundArrival(parcel, 'h-1')).toBe('RECEIVE_HUB');
  });
});

describe('reconcileManifestRows', () => {
  const dest = 'h-dest';

  it('separates arrived parcels from missing ones', () => {
    const rows = [
      { parcelId: { trackingNumber: 'CC-1', status: 'ARRIVED_DESTINATION_HUB', currentHubId: dest } },
      { parcelId: { trackingNumber: 'CC-2', status: 'ARRIVED_HUB', currentHubId: 'h-src' } },
      { parcelId: { trackingNumber: 'CC-3', status: 'ARRIVED_DESTINATION_HUB', currentHubId: 'h-other' } },
      { parcelId: { trackingNumber: 'CC-4', status: 'DISPATCHED', currentHubId: null } },
    ];

    const { received, missing } = reconcileManifestRows(rows, dest);

    expect(received.map((r: any) => r.parcelId.trackingNumber)).toEqual(['CC-1']);
    expect(missing.map((r: any) => r.parcelId.trackingNumber)).toEqual(['CC-2', 'CC-3', 'CC-4']);
  });

  it('treats an empty manifest as fully missing nothing', () => {
    const { received, missing } = reconcileManifestRows([], dest);
    expect(received).toEqual([]);
    expect(missing).toEqual([]);
  });
});
