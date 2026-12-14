import { describe, it, expect } from 'vitest';
import { mergeAutomationConfig, validateSettingValue, runnerKeyOf, isAutomationRunnable } from '../../../src/modules/automation/services/automation.service';
import { AUTOMATIONS } from '../../../src/core/automation/index';

describe('automation config merge', () => {
  it('applies registry defaults when no SystemConfig rows exist', () => {
    const merged = mergeAutomationConfig(AUTOMATIONS, {});
    expect(merged).toHaveLength(AUTOMATIONS.length);
    for (const item of merged) {
      const def = AUTOMATIONS.find((a) => a.key === item.key)!;
      expect(item.enabled).toBe(def.defaultEnabled);
      expect(item.settings).toEqual(def.settings);
    }
  });

  it('overrides enabled state with stored values', () => {
    const key = AUTOMATIONS[0].key;
    const merged = mergeAutomationConfig(AUTOMATIONS, { [key]: true });
    expect(merged.find((a) => a.key === key)!.enabled).toBe(true);
    expect(merged.find((a) => a.key === key)!.defaultEnabled).toBe(AUTOMATIONS[0].defaultEnabled);
  });

  it('treats truthy-but-not-true stored values as disabled', () => {
    const key = AUTOMATIONS[0].key;
    const merged = mergeAutomationConfig(AUTOMATIONS, { [key]: 'yes' });
    expect(merged.find((a) => a.key === key)!.enabled).toBe(false);
  });

  it('merges stored setting values over defaults and keeps untouched defaults', () => {
    const defWithSettings = AUTOMATIONS.find((a) => Object.keys(a.settings).length > 0)!;
    const firstSetting = Object.keys(defWithSettings.settings)[0];
    const merged = mergeAutomationConfig(AUTOMATIONS, { [firstSetting]: 99 });
    const item = merged.find((a) => a.key === defWithSettings.key)!;
    expect(item.settings[firstSetting]).toBe(99);
    for (const [k, v] of Object.entries(defWithSettings.settings)) {
      if (k !== firstSetting) expect(item.settings[k]).toBe(v);
    }
  });

  it('ignores stored keys that are not part of the definition', () => {
    const merged = mergeAutomationConfig(AUTOMATIONS, { 'unknown.setting': 42 });
    for (const item of merged) {
      expect(Object.keys(item.settings)).not.toContain('unknown.setting');
    }
  });

  it('preserves label/description/default metadata', () => {
    const def = AUTOMATIONS[0];
    const item = mergeAutomationConfig(AUTOMATIONS, { [def.key]: false })[0];
    expect(item.label).toBe(def.label);
    expect(item.description).toBe(def.description);
    expect(item.defaultEnabled).toBe(def.defaultEnabled);
  });

  it('registers the feedback-alert and duplicate-booking automations', () => {
    expect(AUTOMATIONS.some((a) => a.key === 'automation.feedbackAlerts')).toBe(true);
    expect(AUTOMATIONS.some((a) => a.key === 'automation.duplicateOrderCheck')).toBe(true);
    const feedback = AUTOMATIONS.find((a) => a.key === 'automation.feedbackAlerts')!;
    expect(feedback.settings['automation.feedbackAlertMaxRating']).toBe(2);
  });

  it('registers the COD reminder and stale pickup automations', () => {
    const stale = AUTOMATIONS.find((a) => a.key === 'automation.stalePickupCancellation');
    expect(stale).toBeTruthy();
    expect(stale!.settings['automation.stalePickupCancelAfterHours']).toBe(48);

    const cod = AUTOMATIONS.find((a) => a.key === 'automation.codDepositReminders');
    expect(cod).toBeTruthy();
    expect(cod!.settings['automation.codDepositReminderAfterHours']).toBe(24);
    expect(cod!.settings['automation.codDepositReminderMinAmount']).toBe(0);
  });

  it('maps registry keys to the runner keys recorded in execution history', () => {
    expect(runnerKeyOf('automation.slaMonitoring')).toBe('sla.monitor');
    expect(runnerKeyOf('automation.settlementCycles')).toBe('settlement.cycle');
    expect(runnerKeyOf('automation.dailyReports')).toBe('reports.daily');
    expect(runnerKeyOf('automation.customerFeedback')).toBe('feedback.requests');
    expect(runnerKeyOf('automation.codDepositReminders')).toBe('cod.depositReminders');
    expect(runnerKeyOf('automation.stalePickupCancellation')).toBe('pickup.staleCancel');
    // Unknown keys pass through unchanged.
    expect(runnerKeyOf('some.other')).toBe('some.other');
    // Configuration-only automations have no runner registered.
    expect(isAutomationRunnable('automation.notifications')).toBe(false);
  });
});

describe('automation setting validation', () => {
  it('coerces numeric strings and keeps integers usable', () => {
    expect(validateSettingValue('automation.pickupAutoAssignMaxRetries', '5', 3)).toBe(5);
    expect(validateSettingValue('automation.feedbackDelayMinutes', 15, 30)).toBe(15);
  });

  it('rejects negative and non-numeric numeric settings', () => {
    expect(() => validateSettingValue('automation.feedbackDelayMinutes', -1, 30)).toThrow(/non-negative number/);
    expect(() => validateSettingValue('automation.feedbackDelayMinutes', 'soon', 30)).toThrow(/non-negative number/);
  });

  it('rejects empty string settings', () => {
    expect(() => validateSettingValue('automation.settlementCycle', '  ', 'MONTHLY')).toThrow(/non-empty string/);
    expect(validateSettingValue('automation.settlementCycle', ' WEEKLY ', 'MONTHLY')).toBe('WEEKLY');
  });
});
