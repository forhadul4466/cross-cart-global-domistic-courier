import { describe, it, expect } from 'vitest';
import { isWithinQuietHours, isUrgentNotification } from '@core/infrastructure/queue/workers.js';

// Use UTC in tests so the assertions do not depend on the machine timezone;
// the production default is Asia/Dhaka.
const at = (hour: number, minute = 0) => new Date(Date.UTC(2026, 0, 15, hour, minute, 0, 0));
const within = (
  prefs: { quietHours?: { enabled?: boolean; start?: string; end?: string } },
  hour: number,
  minute = 0,
) => isWithinQuietHours(prefs, at(hour, minute), 'UTC');

describe('quiet hours', () => {
  it('is disabled unless explicitly enabled', () => {
    expect(within({ quietHours: { enabled: false, start: '22:00', end: '07:00' } }, 23)).toBe(false);
    expect(within({}, 23)).toBe(false);
  });

  it('matches a same-day window', () => {
    const prefs = { quietHours: { enabled: true, start: '09:00', end: '17:00' } };
    expect(within(prefs, 8, 59)).toBe(false);
    expect(within(prefs, 9)).toBe(true);
    expect(within(prefs, 16, 59)).toBe(true);
    expect(within(prefs, 17)).toBe(false);
  });

  it('matches a window that crosses midnight', () => {
    const prefs = { quietHours: { enabled: true, start: '22:00', end: '07:00' } };
    expect(within(prefs, 21, 59)).toBe(false);
    expect(within(prefs, 22)).toBe(true);
    expect(within(prefs, 3)).toBe(true);
    expect(within(prefs, 6, 59)).toBe(true);
    expect(within(prefs, 7)).toBe(false);
  });

  it('ignores invalid or empty windows', () => {
    expect(within({ quietHours: { enabled: true, start: '25:00', end: '07:00' } }, 23)).toBe(false);
    expect(within({ quietHours: { enabled: true, start: '22:00' } }, 23)).toBe(false);
    expect(within({ quietHours: { enabled: true, start: '22:00', end: '22:00' } }, 23)).toBe(false);
  });

  it('never suppresses OTP or security alerts', () => {
    expect(isUrgentNotification('DELIVERY_OTP')).toBe(true);
    expect(isUrgentNotification('SECURITY_ALERT')).toBe(true);
    expect(isUrgentNotification('PARCEL_STATUS_CHANGED')).toBe(false);
  });
});
