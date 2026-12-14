import { describe, it, expect } from 'vitest';
import {
  SUPPORT_SLA_HOURS,
  computeSlaDeadlines,
} from '../../../src/modules/support/services/support.service';

const HOUR = 3600_000;

describe('support SLA policy', () => {
  it('owns deterministic windows per priority', () => {
    expect(SUPPORT_SLA_HOURS.URGENT).toEqual({ response: 1, resolution: 4 });
    expect(SUPPORT_SLA_HOURS.HIGH).toEqual({ response: 4, resolution: 12 });
    expect(SUPPORT_SLA_HOURS.MEDIUM).toEqual({ response: 8, resolution: 24 });
    expect(SUPPORT_SLA_HOURS.LOW).toEqual({ response: 24, resolution: 48 });
  });

  it('derives response and resolution deadlines from ticket creation', () => {
    const createdAt = new Date('2026-01-01T09:00:00.000Z');
    const urgent = computeSlaDeadlines('URGENT', createdAt);
    expect(urgent.slaResponseDueAt.getTime() - createdAt.getTime()).toBe(1 * HOUR);
    expect(urgent.slaResolutionDueAt.getTime() - createdAt.getTime()).toBe(4 * HOUR);

    const low = computeSlaDeadlines('LOW', createdAt);
    expect(low.slaResponseDueAt.getTime() - createdAt.getTime()).toBe(24 * HOUR);
    expect(low.slaResolutionDueAt.getTime() - createdAt.getTime()).toBe(48 * HOUR);
  });

  it('falls back to the MEDIUM policy for unknown priorities', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const unknown = computeSlaDeadlines('NOT_A_PRIORITY', createdAt);
    expect(unknown.slaResponseDueAt.getTime() - createdAt.getTime()).toBe(8 * HOUR);
    expect(unknown.slaResolutionDueAt.getTime() - createdAt.getTime()).toBe(24 * HOUR);
  });

  it('tightens the window as priority increases', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const order = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];
    const windows = order.map((priority) => computeSlaDeadlines(priority, createdAt).slaResolutionDueAt.getTime());
    expect(windows).toEqual([...windows].sort((a, b) => b - a));
  });
});
