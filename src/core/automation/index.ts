/**
 * Automation configuration registry.
 *
 * Every automation is gated by a SystemConfig key under the `automation` group.
 * Admin can enable/disable each one and tune limits via
 * `PATCH /settings` (settings module) using these keys. Defaults below keep
 * current behaviour when no configuration exists.
 */
import { SystemConfig } from '@dbmodels/models/index.js';

export interface AutomationDefinition {
  key: string;
  label: string;
  description: string;
  /** Default on/off when no config row exists. */
  defaultEnabled: boolean;
  /** Related tunable settings with defaults. */
  settings: Record<string, number | string | boolean>;
}

export const AUTOMATIONS: AutomationDefinition[] = [
  {
    key: 'automation.autoCreatePickupRequests',
    label: 'Auto-create pickup requests',
    description: 'Automatically create/group pickup requests when parcels are booked with a store.',
    defaultEnabled: true,
    settings: {},
  },
  {
    key: 'automation.duplicateOrderCheck',
    label: 'Duplicate booking detection',
    description: 'Reject a booking when an active parcel already uses the same merchant order ID.',
    defaultEnabled: true,
    settings: {},
  },
  {
    key: 'automation.walletFirstPayment',
    label: 'Wallet-first payment (API bookings without a payment method)',
    description:
      'Fallback payment policy for bookings that carry NO payment method (raw API calls): collect the delivery charge ' +
      '(delivery + COD fee + VAT) from the merchant wallet at booking time and block the booking when the balance is ' +
      'insufficient. An explicit choice always wins — WALLET pays prepaid from the wallet, COD stays postpaid ' +
      '(charges netted from the collected COD at settlement, no wallet balance required).',
    defaultEnabled: true,
    settings: {},
  },
  {
    key: 'automation.recurringPickups',
    label: 'Recurring pickup schedules',
    description:
      'Create normal pickup requests when a merchant or customer recurring schedule reaches its next run time.',
    defaultEnabled: true,
    settings: {},
  },
  {
    key: 'automation.autoAssignPickupRiders',
    label: 'Auto-assign pickup riders',
    description: 'Automatically assign the best available rider to new pickup requests, matching the rider service area (city + zipcode + district) first.',
    defaultEnabled: false,
    settings: {
      'automation.pickupAutoAssignMaxRetries': 3,
      'automation.pickupAcceptTimeoutMinutes': 60,
      'automation.pickupDailyLimit': 20,
      /** When true, tasks without a local rider stay unassigned instead of
       * falling back to riders outside the task's city/zipcode area. */
      'automation.strictRiderZoneMatch': false,
    },
  },
  {
    key: 'automation.autoCreateDeliveryTasks',
    label: 'Auto-create delivery tasks',
    description: 'Automatically create delivery assignments when parcels arrive at the destination hub.',
    defaultEnabled: false,
    settings: {},
  },
  {
    key: 'automation.autoAssignDeliveryRiders',
    label: 'Auto-assign delivery riders',
    description: 'Automatically assign the best available rider to new delivery tasks, matching the rider service area (city + zipcode + district) first.',
    defaultEnabled: false,
    settings: {
      'automation.deliveryAutoAssignMaxRetries': 3,
      'automation.deliveryAcceptTimeoutMinutes': 120,
      'automation.deliveryDailyLimit': 20,
      'automation.maxConcurrentDeliveries': 10,
    },
  },
  {
    key: 'automation.autoCreateHubTransfers',
    label: 'Auto-create hub transfer manifests',
    description:
      'Group sorted parcels whose destination is another hub into a dispatch manifest, ready for the source hub to dispatch.',
    defaultEnabled: false,
    settings: {
      'automation.hubTransferBatchSize': 50,
    },
  },
  {
    key: 'automation.autoReassignUnacceptedTasks',
    label: 'Auto-reassign unaccepted tasks',
    description: 'Scheduler reassigns pickup/delivery tasks that riders rejected or did not accept in time.',
    defaultEnabled: true,
    settings: {
      'automation.reassignMaxAttemptsPerTask': 3,
    },
  },
  {
    key: 'automation.stalePickupCancellation',
    label: 'Stale pickup auto-cancel',
    description: 'Cancel pickup requests that stayed unassigned past the grace window and return their parcels to CREATED so the merchant can schedule again.',
    defaultEnabled: true,
    settings: {
      'automation.stalePickupCancelAfterHours': 48,
    },
  },
  {
    key: 'automation.codDepositReminders',
    label: 'COD deposit reminders',
    description: 'Remind riders who have held collected COD longer than the grace period to hand the cash over at their hub (max one reminder per rider per day).',
    defaultEnabled: true,
    settings: {
      'automation.codDepositReminderAfterHours': 24,
      'automation.codDepositReminderMinAmount': 0,
    },
  },
  {
    key: 'automation.autoReattemptFailedDeliveries',
    label: 'Auto-reattempt failed deliveries',
    description: 'Automatically schedule delivery reattempts after a failed attempt, per company policy.',
    defaultEnabled: true,
    settings: {
      'automation.maxDeliveryAttempts': 3,
      'automation.reattemptDelayHours': 24,
    },
  },
  {
    key: 'automation.autoReturnAfterMaxAttempts',
    label: 'Auto-return after max attempts',
    description: 'Automatically create a return request when the delivery attempt limit is exhausted.',
    defaultEnabled: true,
    settings: {
      'automation.returnChargeAmount': 0,
    },
  },
  {
    key: 'automation.notifications',
    label: 'Customer & merchant notifications',
    description: 'Send booking/pickup/dispatch/delivery/failed/OTP/return notifications across channels.',
    defaultEnabled: true,
    settings: {},
  },
  {
    key: 'automation.customerFeedback',
    label: 'Post-delivery feedback requests',
    description: 'Send a rating/feedback request to customers after successful delivery.',
    defaultEnabled: true,
    settings: { 'automation.feedbackDelayMinutes': 30 },
  },
  {
    key: 'automation.feedbackAlerts',
    label: 'Negative feedback alerts',
    description: 'Raise an operational exception when a customer submits a low delivery rating.',
    defaultEnabled: true,
    settings: { 'automation.feedbackAlertMaxRating': 2 },
  },
  {
    key: 'automation.slaMonitoring',
    label: 'SLA & delay monitoring',
    description: 'Detect overdue pickups/deliveries, parcels stuck at hubs and raise aging alerts.',
    defaultEnabled: true,
    settings: {
      'sla.pickupHours': 24,
      'sla.deliveryHours': 72,
      'sla.hubStuckHours': 24,
      'sla.agingWarnHours': 12,
      'sla.dispatchHours': 12,
      'sla.returnHours': 72,
    },
  },
  {
    key: 'automation.dailyReports',
    label: 'Daily operations reports',
    description: 'Generate daily operational reports and deliver them to configured recipients.',
    defaultEnabled: true,
    settings: { 'automation.dailyReportHourUtc': 2 },
  },
  {
    key: 'automation.settlementCycles',
    label: 'Automatic settlement cycles',
    description: 'Generate merchant settlements on a configured daily/weekly/monthly cycle.',
    defaultEnabled: false,
    settings: { 'automation.settlementCycle': 'MONTHLY' },
  },
  {
    key: 'automation.webhooks',
    label: 'Merchant webhooks',
    description: 'Emit shipment lifecycle webhooks to subscribed merchants.',
    defaultEnabled: true,
    settings: {},
  },
];

const DEFAULTS: Record<string, any> = (() => {
  const out: Record<string, any> = {};
  for (const a of AUTOMATIONS) {
    out[a.key] = a.defaultEnabled;
    for (const [k, v] of Object.entries(a.settings)) out[k] = v;
  }
  return out;
})();

/** Full merged automation config: defaults overridden by stored SystemConfig rows. */
export async function getAutomationConfig(): Promise<Record<string, any>> {
  const rows = await SystemConfig.find({ key: { $in: Object.keys(DEFAULTS) } }).select('key value').lean();
  const stored: Record<string, any> = {};
  for (const r of rows as any[]) stored[r.key] = r.value;
  return { ...DEFAULTS, ...stored };
}

export async function isAutomationEnabled(key: string): Promise<boolean> {
  const row = await SystemConfig.findOne({ key }).select('value').lean();
  if (!row) {
    const def = AUTOMATIONS.find((a) => a.key === key);
    return def ? def.defaultEnabled : false;
  }
  return (row as any).value === true;
}

export async function getAutomationNumber(key: string): Promise<number> {
  const row = await SystemConfig.findOne({ key }).select('value').lean();
  if (!row) {
    const def = DEFAULTS[key];
    return typeof def === 'number' ? def : 0;
  }
  const n = Number((row as any).value);
  return Number.isFinite(n) ? n : 0;
}

export async function getAutomationValue(key: string): Promise<any> {
  const row = await SystemConfig.findOne({ key }).select('value').lean();
  if (!row) return DEFAULTS[key];
  return (row as any).value;
}
