import { eventBus, DomainEvent } from '@infra/event-bus/event-bus.js';
import { Notification, User, Rider, Parcel, Manifest } from '@dbmodels/models/index.js';
import { UserRole } from '@core/types/index.js';
import { enqueue, QueueName } from '@infra/queue/job-queue.js';
import { logger } from '@infra/logger/logger.js';
import { getAutomationNumber, isAutomationEnabled } from '@core/automation/index.js';

interface EventMessage {
  title: (p: any) => string;
  body: (p: any) => string;
}

const EVENT_MESSAGES: Record<string, EventMessage> = {
  'parcel.created': {
    title: () => 'New parcel created',
    body: (p) => `Parcel ${p.trackingNumber || ''} has been created and is awaiting pickup.`,
  },
  'parcel.pickedup': {
    title: () => 'Parcel picked up',
    body: (p) => `Parcel ${p.trackingNumber || ''} has been picked up by the rider.`,
  },
  'parcel.dispatched': {
    title: () => 'Parcel dispatched',
    body: (p) => `Parcel ${p.trackingNumber || ''} has been dispatched to the destination hub.`,
  },
  'parcel.hub_arrival': {
    title: () => 'Parcel arrived at hub',
    body: (p) => `Parcel ${p.trackingNumber || ''} has arrived at the hub and is being processed.`,
  },
  'parcel.out_for_delivery': {
    title: () => 'Out for delivery',
    body: (p) => `Parcel ${p.trackingNumber || ''} is out for delivery. Keep your OTP ready.`,
  },
  'parcel.delivered': {
    title: () => 'Parcel delivered',
    body: (p) => `Parcel ${p.trackingNumber || ''} has been delivered successfully.`,
  },
  'parcel.failed_delivery': {
    title: () => 'Delivery attempt failed',
    body: (p) => `Delivery of parcel ${p.trackingNumber || ''} failed (attempt ${p.attempts ?? ''}). Reason: ${p.failReason || 'not specified'}.`,
  },
  'parcel.cancelled': {
    title: () => 'Parcel cancelled',
    body: (p) => `Parcel ${p.trackingNumber || ''} has been cancelled.`,
  },
  'parcel.returned': {
    title: () => 'Parcel returned',
    body: (p) => `Parcel ${p.trackingNumber || ''} has been returned to the merchant.`,
  },
};

async function createNotification(userId: string, type: string, title: string, body: string, data?: Record<string, unknown>) {
  const doc = await Notification.create({
    userId,
    type,
    title,
    body,
    data,
    channel: type.toLowerCase(),
    status: 'PENDING',
  });
  await enqueue(QueueName.NOTIFICATION, {
    notificationId: (doc as any)._id,
    userId,
    type,
    title,
    body,
  });
}

async function notifyMerchant(merchantId?: string, type?: string, title?: string, body?: string, data?: Record<string, unknown>) {
  if (!merchantId || !type || !title || !body) return;
  const users = await User.find({
    merchantId,
    role: { $in: [UserRole.MERCHANT, UserRole.MERCHANT_STAFF] },
    isActive: true,
  }).select('_id').lean();
  for (const u of users) {
    await createNotification(String((u as any)._id), type, title, body, data);
  }
}

async function notifyRider(riderId?: string, type?: string, title?: string, body?: string, data?: Record<string, unknown>) {
  if (!riderId || !type || !title || !body) return;
  const rider = await Rider.findById(riderId).select('userId').lean();
  if (!rider?.userId) return;
  await createNotification(String(rider.userId), type, title, body, data);
}

async function notifyCustomerByParcel(parcelId?: string, type?: string, title?: string, body?: string) {
  if (!parcelId || !type || !title || !body) return;
  const parcel = await Parcel.findById(parcelId).select('userId').lean();
  if (!parcel?.userId) return;
  await createNotification(String(parcel.userId), type, title, body, { parcelId });
}

async function notifyUsersByRoles(roles: UserRole[], type: string, title: string, body: string, data?: Record<string, unknown>) {
  const users = await User.find({ role: { $in: roles }, isActive: true }).select('_id').lean();
  for (const u of users) {
    await createNotification(String((u as any)._id), type, title, body, data);
  }
}

async function notifySupervisors(hubId: string | undefined, type: string, title: string, body: string, data?: Record<string, unknown>) {
  if (hubId) {
    // Hub managers first
    const users = await User.find({ hubId, role: UserRole.HUB_MANAGER, isActive: true }).select('_id').lean();
    for (const u of users) await createNotification(String((u as any)._id), type, title, body, data);
  }
  await notifyUsersByRoles([UserRole.ADMIN, UserRole.SUPER_ADMIN], type, title, body, data);
}

async function notifyHubManagers(manifestId: string | undefined, type: string, title: string, body: string, data?: Record<string, unknown>) {
  // Incoming-shipment and reconciliation notices are for the destination hub,
  // not every hub in the network.
  if (manifestId) {
    const manifest = await Manifest.findById(manifestId).select('destinationHubId').lean();
    const destinationHubId = (manifest as any)?.destinationHubId;
    if (destinationHubId) {
      const users = await User.find({
        hubId: String(destinationHubId),
        role: { $in: [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
        isActive: true,
      }).select('_id').lean();
      if (users.length > 0) {
        for (const u of users) {
          await createNotification(String((u as any)._id), type, title, body, data);
        }
        return;
      }
    }
  }
  await notifyUsersByRoles([UserRole.HUB_MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN], type, title, body, data);
}

async function notifyFinanceRoles(type: string, title: string, body: string, data?: Record<string, unknown>) {
  await notifyUsersByRoles([UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN], type, title, body, data);
}

async function notifyAdmins(type: string, title: string, body: string, data?: Record<string, unknown>) {
  await notifyUsersByRoles([UserRole.ADMIN, UserRole.SUPER_ADMIN], type, title, body, data);
}

/** Post-delivery feedback request (in-app; rating UI lives in tracking/customer portals). */
async function requestDeliveryFeedback(payload: any) {
  try {
    if (!(await isAutomationEnabled('automation.customerFeedback'))) return;
    // A positive delay is owned by the scheduler sweep, which waits for the
    // configured window and backfills missed deliveries.
    if ((await getAutomationNumber('automation.feedbackDelayMinutes')) > 0) return;
    const parcel = await Parcel.findById(payload.parcelId).select('userId trackingNumber deliveredAt').lean();
    if (!parcel) return;
    // Only ask once per parcel: an existing FEEDBACK notification for this parcel short-circuits.
    const existing = await Notification.findOne({ type: 'feedback.request', 'data.parcelId': payload.parcelId }).select('_id').lean();
    if (existing) return;
    if (parcel.userId) {
      await createNotification(String(parcel.userId), 'feedback.request', 'How was your delivery?', `Please rate your delivery experience for parcel ${parcel.trackingNumber}.`, { parcelId: payload.parcelId, trackingNumber: parcel.trackingNumber });
    }
  } catch (error: any) {
    logger.error({ error: error.message }, 'Feedback request failed');
  }
}

export function initNotificationDispatcher(): void {
  eventBus.subscribeAll(async (event: DomainEvent) => {
    try {
      // Master switch for customer/merchant/rider notifications.
      if (!(await isAutomationEnabled('automation.notifications'))) return;

      const payload = (event.payload || {}) as any;
      const message = EVENT_MESSAGES[event.eventName];
      const type = `parcel.${event.eventName.split('.').pop() || 'update'}`;

      if (message) {
        const title = message.title(payload);
        const body = message.body(payload);
        const data = { trackingNumber: payload.trackingNumber, parcelId: payload.parcelId };

        if (event.eventName.startsWith('parcel.')) {
          await notifyMerchant(payload.merchantId, type, title, body, data);
          // Customers receive the full lifecycle, not just the delivered event.
          await notifyCustomerByParcel(payload.parcelId, type, title, body);
        }
      }

      if (event.eventName === 'pickup.created') {
        await notifyMerchant(
          payload.merchantId,
          'pickup.created',
          'Pickup scheduled',
          `Pickup request ${payload.requestNumber || event.aggregateId} has been created.`,
          { pickupId: event.aggregateId },
        );
      }

      if (event.eventName === 'pickup.completed') {
        // One notification per pickup request even though scanning may emit
        // the event for each parcel.
        const existing = await Notification.findOne({
          type: 'pickup.completed',
          'data.pickupId': event.aggregateId,
        }).select('_id').lean();
        if (!existing) {
          await notifyMerchant(
            payload.merchantId,
            'pickup.completed',
            'Pickup completed',
            `Pickup request ${payload.collectionNumber || event.aggregateId} has been completed.`,
            { pickupId: event.aggregateId },
          );
        }
      }

      if (event.eventName === 'pickup.cancelled') {
        const message = payload.reason === 'AUTO_STALE'
          ? `Pickup request ${payload.requestNumber || event.aggregateId} was auto-cancelled — no rider accepted it in time. Please schedule a new pickup.`
          : `Pickup request ${payload.requestNumber || event.aggregateId} has been cancelled.`;
        if (payload.merchantId) {
          await notifyMerchant(
            payload.merchantId,
            'pickup.cancelled',
            'Pickup cancelled',
            message,
            { pickupId: event.aggregateId },
          );
        }
        // Customer-initiated pickups are notified directly by user id.
        if (payload.customerId) {
          await createNotification(
            String(payload.customerId),
            'pickup.cancelled',
            'Pickup cancelled',
            message,
            { pickupId: event.aggregateId },
          );
        }
      }

      if (event.eventName === 'pickup.assigned') {
        await notifyRider(payload.riderId, 'pickup.assigned', 'New pickup assigned', 'A new pickup task has been assigned to you.');
      }

      if (event.eventName === 'return.assigned') {
        await notifyRider(payload.riderId, 'return.assigned', 'Return assigned', 'A return delivery task has been assigned to you.');
      }

      if (event.eventName === 'pickup.accepted') {
        await notifyRider(payload.riderId, 'pickup.accepted', 'Pickup accepted', 'You accepted the pickup task.');
      }

      if (event.eventName === 'delivery.assigned') {
        await notifyRider(payload.riderId, 'delivery.assigned', 'New delivery assigned', 'A new delivery task has been assigned to you.');
      }

      if (event.eventName === 'delivery.accepted') {
        await notifyRider(payload.riderId, 'delivery.accepted', 'Delivery accepted', 'You accepted the delivery task.');
      }

      if (event.eventName === 'exception.created') {
        const ex = payload.exception || payload;
        await notifySupervisors(ex?.hubId, 'exception.created', `New ${ex?.severity || 'MEDIUM'} exception: ${ex?.type}`, ex?.description || 'An operational exception was detected.', { exceptionId: ex?._id || ex?.id });
      }

      if (event.eventName === 'exception.assigned') {
        const ex = payload.exception || payload;
        await createNotification(String(ex?.assignedTo), 'exception.assigned', 'Exception assigned to you', ex?.description || 'An operational exception was assigned to you.', { exceptionId: ex?._id || ex?.id });
      }

      if (event.eventName === 'cod.mismatch') {
        await notifyFinanceRoles('cod.mismatch', 'COD amount mismatch detected', `Rider deposit mismatch: expected ৳${payload.expected}, submitted ৳${payload.submitted}.`, payload);
      }

      if (event.eventName === 'settlement.created') {
        const st = payload.settlement || payload;
        await notifyMerchant(st?.merchantId, 'settlement.created', 'Settlement generated', `Settlement ${st?.settlementNumber || ''} of ৳${st?.netAmount ?? ''} is pending approval.`, { settlementId: st?._id || st?.id });
      }

      if (event.eventName === 'settlement.paid') {
        const st = payload.settlement || payload;
        await notifyMerchant(st?.merchantId, 'settlement.paid', 'Settlement paid', `Settlement ${st?.settlementNumber || ''} has been paid. Reference: ${payload.paymentReference || st?.paymentReference || '-'}.`, { settlementId: st?._id || st?.id });
      }

      if (event.eventName === 'return.created' || event.eventName === 'return.approved' || event.eventName === 'return.rejected') {
        const ret = payload.return || payload;
        await notifyMerchant(ret?.merchantId, event.eventName.replace('.', '_'), 'Return update', `Return request for parcel is now ${ret?.status || event.eventName}.`, { returnId: ret?._id || ret?.id });
      }

      if (event.eventName === 'return.completed') {
        const ret = payload.return || payload;
        await notifyMerchant(
          ret?.merchantId,
          'return.completed',
          'Return completed',
          `Return request ${ret?.returnNumber || event.aggregateId} has been completed; the parcel is back with you.`,
          { returnId: event.aggregateId, action: ret?.action },
        );
      }

      if (event.eventName === 'cod.deposit_submitted') {
        // The hub must count the cash and the finance team must reconcile it.
        await notifyHubManagers(payload.depositId, 'cod.deposit_submitted', 'COD handover submitted', `A rider submitted a ৳${payload.amount ?? 0} COD handover for verification.`, payload);
        await notifyFinanceRoles('cod.deposit_submitted', 'COD handover submitted', `A ৳${payload.amount ?? 0} COD handover is awaiting verification.`, payload);
      }

      if (event.eventName === 'cod.deposit_verified') {
        await notifyRider(payload.riderId, 'cod.deposit_verified', 'COD handover verified', `Your ৳${payload.amount ?? 0} COD handover was counted and accepted; finance approval is pending.`);
      }

      if (event.eventName === 'cod.deposit_rejected') {
        await notifyRider(payload.riderId, 'cod.deposit_rejected', 'COD handover rejected', `Your ৳${payload.amount ?? 0} COD handover was rejected${payload.note ? `: ${payload.note}` : ''}. The cash is back in your custody.`);
        await notifyFinanceRoles('cod.deposit_rejected', 'COD handover rejected', `A ৳${payload.amount ?? 0} COD handover was rejected and returned to the rider's custody.`, payload);
      }

      if (event.eventName === 'manifest.dispatched') {
        const manifestId = payload.manifestId || event.aggregateId;
        await notifyHubManagers(
          manifestId,
          'manifest.dispatched',
          'Incoming shipment',
          `Manifest ${payload.manifestNumber || manifestId} is on the way with ${payload.totalParcels ?? 0} parcel(s).`,
          { manifestId },
        );
      }

      if (event.eventName === 'manifest.reconciled') {
        await notifyHubManagers(payload.manifestId, 'manifest.reconciled', 'Manifest reconciliation', `Manifest verification found ${payload.missing ?? 0} missing and ${payload.excess ?? 0} excess parcels.`, { manifestId: payload.manifestId });
      }

      if (event.eventName === 'sla.breached') {
        await notifyAdmins('sla.breached', 'SLA breaches detected', `${payload.count ?? 0} shipment(s) breached their SLA deadline.`, payload);
      }

      if (event.eventName === 'parcel.delivered') {
        await requestDeliveryFeedback(payload);
      }
    } catch (error: any) {
      logger.error({ event: event.eventName, error: error.message }, 'Notification dispatcher failed');
    }
  });

  logger.info('Notification dispatcher initialized');
}
