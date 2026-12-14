/**
 * Unit Tests for shared guards:
 * - escapeRegex (user input embedded in $regex queries)
 * - webhook event alias canonicalization & subscription matching
 */

import { escapeRegex } from '../../../src/core/utils/helpers';
import {
  resolveCanonicalEvent,
  webhookEventMatchFilter,
} from '../../../src/core/infrastructure/dispatchers/webhook-dispatcher';

describe('escapeRegex', () => {
  it('escapes regex metacharacters', () => {
    expect(escapeRegex('a.b*c+d?')).toBe('a\\.b\\*c\\+d\\?');
    expect(escapeRegex('($$$)')).toBe('\\(\\$\\$\\$\\)');
  });

  it('leaves plain tracking numbers untouched', () => {
    expect(escapeRegex('CC123456BD')).toBe('CC123456BD');
  });

  it('neutralizes malicious unbalanced groups', () => {
    const escaped = escapeRegex('.*)(admin');
    expect(new RegExp(escaped).test('.*')).toBe(false);
    expect(new RegExp(`^${escaped}$`).test('anything')).toBe(false);
  });
});

describe('webhook event canonicalization', () => {
  it('maps legacy parcel events to canonical shipment events', () => {
    expect(resolveCanonicalEvent('parcel.created')).toBe('shipment.created');
    expect(resolveCanonicalEvent('parcel.pickedup')).toBe('shipment.picked_up');
    expect(resolveCanonicalEvent('parcel.delivered')).toBe('shipment.delivered');
    expect(resolveCanonicalEvent('parcel.returned')).toBe('shipment.returned');
    expect(resolveCanonicalEvent('parcel.cancelled')).toBe('shipment.cancelled');
  });

  it('passes canonical/unknown events through unchanged', () => {
    expect(resolveCanonicalEvent('shipment.created')).toBe('shipment.created');
    expect(resolveCanonicalEvent('payment.completed')).toBe('payment.completed');
  });

  it('matches subscriptions on either the legacy or canonical name', () => {
    expect(webhookEventMatchFilter('parcel.created').$in).toEqual(['parcel.created', 'shipment.created']);
    expect(webhookEventMatchFilter('shipment.created').$in).toEqual(['shipment.created']);
  });
});
