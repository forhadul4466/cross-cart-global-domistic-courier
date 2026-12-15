import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendSuccess } from '@core/utils/response.js';
import { UserRole, AuthUser } from '@core/types/index.js';
import { DeliveryAssignment, Parcel } from '@dbmodels/models/index.js';
import { DeliveryAttempt } from '@dbmodels/enterprise.models.js';

const READ_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.OPERATIONS_MANAGER,
  UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
  UserRole.MERCHANT, UserRole.MERCHANT_STAFF, UserRole.RIDER, UserRole.CUSTOMER,
] as const;

async function locate(id: string) {
  let assignment = await DeliveryAssignment.findById(id).lean() as any;
  if (!assignment) {
    assignment = await DeliveryAssignment.findOne({ parcelId: id }).sort({ createdAt: -1 }).lean() as any;
  }
  if (!assignment) throw new NotFoundError('Delivery assignment not found');
  const parcel = await Parcel.findById(assignment.parcelId).lean() as any;
  if (!parcel) throw new NotFoundError('Parcel not found');
  return { assignment, parcel };
}

function assertReadAccess(user: AuthUser, parcel: any): void {
  if (user.role === UserRole.MERCHANT || user.role === UserRole.MERCHANT_STAFF) {
    if (!user.merchantId || String(parcel.merchantId) !== String(user.merchantId)) {
      throw new ForbiddenError('Delivery proof belongs to another merchant');
    }
  }
  if (user.role === UserRole.CUSTOMER) {
    if (parcel.userId && user.id && String(parcel.userId) !== String(user.id) && String(parcel.recipientUserId || '') !== String(user.id)) {
      throw new ForbiddenError('Delivery proof belongs to another customer');
    }
  }
}

export async function deliveryExtensionRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/:id/proof', {
    schema: { tags: ['Deliveries'], summary: 'Proof of delivery for an assignment or parcel' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const { assignment, parcel } = await locate((request.params as any).id);
    assertReadAccess(request.user as AuthUser, parcel);
    const deliveredAssignment = assignment.status === 'DELIVERED'
      ? assignment
      : await DeliveryAssignment.findOne({ parcelId: assignment.parcelId, status: 'DELIVERED' }).sort({ createdAt: -1 }).lean() as any;
    const proofSource = deliveredAssignment || assignment;
    sendSuccess(reply, {
      assignmentId: assignment._id,
      parcelId: assignment.parcelId,
      trackingNumber: parcel.trackingNumber,
      parcelStatus: parcel.status,
      delivered: Boolean(deliveredAssignment),
      recipientName: parcel.recipientName,
      deliveredAt: proofSource.deliveredAt || parcel.deliveredAt || null,
      recipientNameConfirmed: proofSource.recipientName || parcel.recipientName,
      signature: proofSource.signature || parcel.deliverySignature || parcel.podSignature || null,
      deliveryPhoto: proofSource.deliveryPhoto || parcel.deliveryPhoto || parcel.podPhoto || null,
      deliveryLocation: proofSource.deliveryLocation || parcel.deliveryLocation || null,
      latitude: proofSource.deliveryLatitude ?? parcel.deliveryLatitude ?? null,
      longitude: proofSource.deliveryLongitude ?? parcel.deliveryLongitude ?? null,
      otpVerified: Boolean(proofSource.otpVerified),
      otpVerifiedAt: proofSource.otpVerifiedAt || null,
      deliveryNote: parcel.deliveryNote || null,
      proof: deliveredAssignment ? {
        signature: proofSource.signature || null,
        photo: proofSource.deliveryPhoto || null,
        location: proofSource.deliveryLocation || null,
        latitude: proofSource.deliveryLatitude ?? null,
        longitude: proofSource.deliveryLongitude ?? null,
        deliveredAt: proofSource.deliveredAt || null,
      } : null,
    });
  });

  app.get('/:id/attempts', {
    schema: { tags: ['Deliveries'], summary: 'Delivery attempt history' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const { assignment, parcel } = await locate((request.params as any).id);
    assertReadAccess(request.user as AuthUser, parcel);
    const [assignments, recorded] = await Promise.all([
      DeliveryAssignment.find({ parcelId: assignment.parcelId }).sort({ createdAt: 1 }).lean(),
      DeliveryAttempt.find({ parcelId: assignment.parcelId }).sort({ attemptedAt: 1 }).lean(),
    ]);
    const attempts = (assignments as any[]).map((a, index) => ({
      attemptNumber: a.deliveryAttempts || index + 1,
      assignmentId: a._id,
      riderId: a.riderId,
      status: a.status,
      reason: a.failReason || a.rejectedReason || null,
      note: a.notes || null,
      signature: a.signature || null,
      photo: a.deliveryPhoto || null,
      location: a.deliveryLocation || null,
      latitude: a.deliveryLatitude ?? null,
      longitude: a.deliveryLongitude ?? null,
      otpVerified: Boolean(a.otpVerified),
      assignedAt: a.createdAt,
      acceptedAt: a.acceptedAt || null,
      rejectedAt: a.rejectedAt || null,
      startedAt: a.startedAt || null,
      deliveredAt: a.deliveredAt || null,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    }));
    const extra = (recorded as any[]).map((r) => ({ ...r, id: r._id }));
    sendSuccess(reply, {
      assignmentId: assignment._id,
      parcelId: assignment.parcelId,
      trackingNumber: parcel.trackingNumber,
      totalAttempts: Math.max(attempts.length, extra.length * 0 + attempts.length),
      attempts,
      recordedAttempts: extra,
    });
  });
}
