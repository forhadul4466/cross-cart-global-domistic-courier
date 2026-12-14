import { describe, expect, it } from 'vitest';
import { computeNextPickupRun } from '../../../src/modules/pickup/services/pickup-schedule.service';

describe('computeNextPickupRun', () => {
  it('returns today when the slot is still ahead in Dhaka time', () => {
    const from = new Date('2026-12-04T02:00:00.000Z'); // 08:00 Dhaka
    const next = computeNextPickupRun(
      {
        frequency: 'DAILY',
        pickupTimeSlot: '09:00-12:00',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
      },
      from,
    );
    expect(next?.toISOString()).toBe('2026-12-04T03:00:00.000Z'); // 09:00 Dhaka
  });

  it('moves daily schedules to tomorrow after the slot has passed', () => {
    const from = new Date('2026-12-04T05:00:00.000Z'); // 11:00 Dhaka
    const next = computeNextPickupRun(
      {
        frequency: 'DAILY',
        pickupTimeSlot: '09:00-12:00',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
      },
      from,
    );
    expect(next?.toISOString()).toBe('2026-12-05T03:00:00.000Z');
  });

  it('honours weekly weekdays', () => {
    const from = new Date('2026-12-04T05:00:00.000Z'); // Friday
    const next = computeNextPickupRun(
      {
        frequency: 'WEEKLY',
        daysOfWeek: [1], // Monday
        pickupTimeSlot: '10:00-13:00',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
      },
      from,
    );
    expect(next?.toISOString()).toBe('2026-12-07T04:00:00.000Z');
  });

  it('honours a monthly day', () => {
    const from = new Date('2026-12-04T05:00:00.000Z');
    const next = computeNextPickupRun(
      {
        frequency: 'MONTHLY',
        dayOfMonth: 10,
        pickupTimeSlot: '09:00-12:00',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
      },
      from,
    );
    expect(next?.toISOString()).toBe('2026-12-10T03:00:00.000Z');
  });

  it('returns null after the end date', () => {
    const from = new Date('2026-12-20T05:00:00.000Z');
    const next = computeNextPickupRun(
      {
        frequency: 'DAILY',
        pickupTimeSlot: '09:00-12:00',
        startDate: new Date('2026-12-01T00:00:00.000Z'),
        endDate: new Date('2026-12-10T00:00:00.000Z'),
      },
      from,
    );
    expect(next).toBeNull();
  });
});
