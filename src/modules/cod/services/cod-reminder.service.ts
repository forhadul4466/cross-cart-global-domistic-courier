/**
 * COD deposit reminders.
 *
 * Riders hold collected cash as a wallet liability (codBalance). When that
 * liability sits untouched for longer than the configured window, this sweep
 * reminds them to hand the cash over at their hub. Reminders are capped at
 * one per rider per 24 hours so an aggressive schedule cannot spam anyone.
 */
import { Notification, Rider, RiderWallet } from '@dbmodels/models/index.js';
import { getAutomationNumber, isAutomationEnabled } from '@core/automation/index.js';
import { enqueue, QueueName } from '@infra/queue/job-queue.js';
import { logger } from '@infra/logger/logger.js';

/** Cap per run so a large backlog cannot stall the sweep. */
const MAX_PER_RUN = 200;
/** Minimum gap between reminders for the same rider. */
const REMINDER_COOLDOWN_HOURS = 24;

export interface CodReminderResult {
  reminded: number;
  candidates: number;
}

export async function runCodDepositReminderSweep(): Promise<CodReminderResult> {
  if (!(await isAutomationEnabled('automation.codDepositReminders'))) {
    return { reminded: 0, candidates: 0 };
  }

  const minAmount = await getAutomationNumber('automation.codDepositReminderMinAmount');
  const afterHours = Math.max(1, await getAutomationNumber('automation.codDepositReminderAfterHours'));
  const idleCutoff = new Date(Date.now() - afterHours * 3_600_000);
  const cooldown = new Date(Date.now() - REMINDER_COOLDOWN_HOURS * 3_600_000);

  // Outstanding liability with no wallet movement inside the window: the cash
  // has been with the rider longer than the configured grace period.
  const wallets = await RiderWallet.find({
    codBalance: { $gte: Math.max(0, minAmount) },
    $or: [
      { lastTransactionAt: { $lt: idleCutoff } },
      { lastTransactionAt: { $exists: false } },
    ],
  })
    .limit(MAX_PER_RUN)
    .lean();

  if (wallets.length === 0) return { reminded: 0, candidates: 0 };

  const riders = await Rider.find({
    _id: { $in: wallets.map((w: any) => w.riderId) },
  }).select('userId name').lean() as any[];
  const riderById = new Map(riders.map((r) => [String(r._id), r]));

  // One reminder per rider per day, regardless of the sweep cadence.
  const recent = await Notification.find({
    type: 'cod.deposit_reminder',
    createdAt: { $gte: cooldown },
  }).select('data.riderId').lean();
  const recentlyReminded = new Set((recent as any[]).map((n: any) => String(n?.data?.riderId || '')));

  let reminded = 0;
  for (const wallet of wallets as any[]) {
    const rider = riderById.get(String(wallet.riderId));
    if (!rider?.userId) continue;
    if (recentlyReminded.has(String(wallet.riderId))) continue;

    const balance = Number(wallet.codBalance || 0);
    const body = `You are holding ৳${balance.toLocaleString()} of collected COD. Please hand it over at your hub and submit a deposit.`;

    const doc = await Notification.create({
      userId: rider.userId,
      type: 'cod.deposit_reminder',
      title: 'COD deposit reminder',
      body,
      data: { riderId: String(wallet.riderId), codBalance: balance },
      channel: 'in-app',
      status: 'PENDING',
    });

    await enqueue(QueueName.NOTIFICATION, {
      notificationId: String((doc as any)._id),
      userId: String(rider.userId),
      type: 'cod.deposit_reminder',
      title: 'COD deposit reminder',
      body,
    });

    reminded += 1;
  }

  if (reminded > 0) {
    logger.info({ reminded, candidates: wallets.length }, 'COD deposit reminders sent');
  }
  return { reminded, candidates: wallets.length };
}
