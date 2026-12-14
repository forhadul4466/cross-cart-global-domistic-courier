import { describe, it, expect } from 'vitest';
import {
  REPORT_FREQUENCIES,
  nextReportRun,
} from '../../../src/modules/reporting/services/reporting.service';

describe('scheduled report cadence', () => {
  it('supports the documented frequencies', () => {
    expect(REPORT_FREQUENCIES).toEqual(['HOURLY', 'DAILY', 'WEEKLY', 'MONTHLY']);
  });

  it('advances hourly schedules by one hour', () => {
    const from = new Date('2026-01-01T10:15:00.000Z');
    expect(nextReportRun('HOURLY', from).getTime() - from.getTime()).toBe(3600_000);
  });

  it('advances daily schedules by one day', () => {
    const from = new Date('2026-01-01T10:15:00.000Z');
    const next = nextReportRun('DAILY', from);
    expect(next.getDate()).not.toBe(from.getDate());
    expect(next.getTime()).toBeGreaterThan(from.getTime());
  });

  it('advances weekly schedules by seven days', () => {
    const from = new Date('2026-01-01T10:15:00.000Z');
    expect(nextReportRun('WEEKLY', from).getTime() - from.getTime()).toBe(7 * 24 * 3600_000);
  });

  it('advances monthly schedules into the next month', () => {
    const from = new Date('2026-01-15T10:15:00.000Z');
    const next = nextReportRun('MONTHLY', from);
    expect(next.getMonth()).toBe((from.getMonth() + 1) % 12);
    expect(next.getTime()).toBeGreaterThan(from.getTime());
  });

  it('defaults unknown frequencies to daily', () => {
    const from = new Date('2026-01-01T10:15:00.000Z');
    const next = nextReportRun('SOMETIMES', from);
    expect(next.getTime()).toBeGreaterThan(from.getTime());
    expect(next.getTime() - from.getTime()).toBeLessThanOrEqual(25 * 3600_000);
  });
});
