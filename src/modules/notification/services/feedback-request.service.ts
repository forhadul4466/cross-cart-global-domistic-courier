/**
 * Delayed post-delivery feedback requests.
 *
 * The notification dispatcher asks for feedback immediately when
 * `automation.feedbackDelayMinutes` is 0. For any positive delay this sweep
 * runs on the scheduler and creates the request once the delay has elapsed.
 * It is also a safety net for deliveries whose event was missed: any delivered
 * parcel in the lookback window without a `feedback.request` notification is
 * picked up.
 */
import { Notification, Parcel } from '@dbmodels/models/index.js';
import { ParcelStatus } from '@core/types/index.js';
import { getAutomationNumber, isAutomationEnabled } from '@core/automation/index.js';
import { enqueue, QueueName } from '@infra/queue/job-queue.js';
import { logger } from '@infra/logger/logger.js';

/** Cap per run so a large backlog cannot stall the sweep. */
const MAX_PER_RUN = 200;
/** Never backfill feedback requests for very old deliveries. */
const LOOKBACK_DAYS = 30;

export interface FeedbackSweepResult {
  created: number;
  candidates: number;
}

export async function runFeedbackRequestSweep(): Promise<FeedbackSweepResult> {
  if (!(await isAutomationEnabled('automation.customerFeedback'))) {
    return { created: 0, candidates: 0 };
  }

  const delayMinutes = Math.max(0, await getAutomationNumber('automation.feedbackDelayMinutes'));
  const now = Date.now();
  // One-minute floor lets the immediate dispatcher handle delay=0 deliveries
  // without racing the sweep on the same parcel.
  const cutoff = new Date(now - Math.max(1, delayMinutes) * 60_000);
  const since = new Date(now - LOOKBACK_DAYS * 86_400_000);

  const parcels = await Parcel.find({
    status: ParcelStatus.DELIVERED,
    userId: { $ne: null },
    deliveredAt: { $gte: since, $lte: cutoff },
  })
    .select('_id trackingNumber userId deliveredAt')
    .sort({ deliveredAt: 1 })
    .limit(MAX_PER_RUN)
    .lean();

  if (parcels.length === 0) return { created: 0, candidates: 0 };

  const existing = await Notification.find({
    type: 'feedback.request',
    'data.parcelId': { $in: parcels.map((p: any) => p._id) },
  })
    .select('data.parcelId')
    .lean();
  const alreadyRequested = new Set(
    (existing as any[]).map((n) => String(n?.data?.parcelId || '')),
  );

  let created = 0;
  for (const parcel of parcels as any[]) {
    if (alreadyRequested.has(String(parcel._id))) continue;

    const doc = await Notification.create({
      userId: parcel.userId,
      type: 'feedback.request',
      title: 'How was your delivery?',
      body: `Please rate your delivery experience for parcel ${parcel.trackingNumber}.`,
      data: { parcelId: parcel._id, trackingNumber: parcel.trackingNumber },
      channel: 'feedback.request',
      status: 'PENDING',
    });

    await enqueue(QueueName.NOTIFICATION, {
      notificationId: String((doc as any)._id),
      userId: String(parcel.userId),
      type: 'feedback.request',
      title: 'How was your delivery?',
      body: `Please rate your delivery experience for parcel ${parcel.trackingNumber}.`,
    });

    created += 1;
  }

  if (created > 0) logger.info({ created }, 'Post-delivery feedback requests created');
  return { created, candidates: parcels.length };
}
