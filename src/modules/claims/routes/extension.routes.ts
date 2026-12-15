import { FastifyInstance } from 'fastify';
import { authenticate, authorize } from '@core/middleware/auth.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { sendCreated, sendSuccess } from '@core/utils/response.js';
import { UserRole, AuthUser } from '@core/types/index.js';
import { ParcelClaim } from '@dbmodels/models/index.js';
import { ClaimAttachment } from '@dbmodels/enterprise.models.js';

const READ_ROLES = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER,
  UserRole.FINANCE_AGENT, UserRole.CUSTOMER, UserRole.MERCHANT, UserRole.MERCHANT_STAFF,
  UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.RIDER, UserRole.OPERATIONS_MANAGER,
] as const;

function canAccess(user: AuthUser, claim: any): void {
  if ([UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.OPERATIONS_MANAGER].includes(user.role as any)) return;
  if (user.role === UserRole.MERCHANT || user.role === UserRole.MERCHANT_STAFF) {
    if (claim.merchantId && user.merchantId && String(claim.merchantId) !== String(user.merchantId)) {
      throw new ForbiddenError('Claim belongs to another merchant');
    }
    return;
  }
  if (user.role === UserRole.CUSTOMER) {
    if (claim.customerId && String(claim.customerId) !== String(user.id)) {
      throw new ForbiddenError('Claim belongs to another customer');
    }
    return;
  }
  // Hub/rider staff may view a claim they are attached to, otherwise deny.
  if (user.role === UserRole.RIDER && claim.riderId && String(claim.riderId) !== String(user.id)) {
    throw new ForbiddenError('Claim belongs to another rider');
  }
}

async function loadClaim(id: string, user: AuthUser) {
  const claim = await ParcelClaim.findById(id).lean() as any;
  if (!claim || claim.deletedAt) throw new NotFoundError('Claim not found');
  canAccess(user, claim);
  return claim;
}

export async function claimExtensionRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', authenticate);

  app.get('/:id/attachments', {
    schema: { tags: ['Claims'], summary: 'List claim attachments' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const claim = await loadClaim((request.params as any).id, request.user as AuthUser);
    const attachments = await ClaimAttachment.find({ claimId: claim._id }).sort({ createdAt: -1 }).lean();
    sendSuccess(reply, {
      claimId: claim._id,
      evidenceUrls: claim.evidenceUrls || [],
      total: attachments.length,
      attachments: attachments.map((a: any) => ({ ...a, id: a._id })),
    });
  });

  app.post('/:id/attachments', {
    schema: { tags: ['Claims'], summary: 'Add evidence attachment to a claim' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const actor = request.user as AuthUser;
    const claim = await loadClaim((request.params as any).id, actor);
    const body = (request.body || {}) as any;
    if (!body.url) throw new BadRequestError('url is required');
    const attachment = await ClaimAttachment.create({
      claimId: claim._id,
      title: body.title,
      type: body.type ? String(body.type).toUpperCase() : 'EVIDENCE',
      url: String(body.url),
      fileName: body.fileName,
      uploadedBy: actor.id,
    });
    await ParcelClaim.updateOne(
      { _id: claim._id },
      {
        $addToSet: { evidenceUrls: String(body.url) },
        $push: {
          timeline: {
            status: claim.status,
            note: `Attachment added${body.title ? `: ${body.title}` : ''}`,
            by: actor.id,
            at: new Date(),
          },
        },
      },
    );
    sendCreated(reply, { ...(attachment as any).toObject(), id: (attachment as any)._id }, 'Attachment added');
  });

  app.get('/:id/history', {
    schema: { tags: ['Claims'], summary: 'Claim status and evidence history' },
    preHandler: [authorize(...READ_ROLES)],
  }, async (request, reply) => {
    const claim = await loadClaim((request.params as any).id, request.user as AuthUser);
    const attachments = await ClaimAttachment.find({ claimId: claim._id }).sort({ createdAt: 1 }).lean();
    const history = [
      ...((claim.timeline || []).map((t: any, index: number) => ({ ...t, id: `timeline-${index}` }))),
      ...attachments.map((a: any) => ({
        status: 'ATTACHMENT_ADDED',
        note: `Attachment${a.title ? `: ${a.title}` : ''}`,
        by: a.uploadedBy,
        at: a.createdAt,
        attachment: { ...a, id: a._id },
      })),
    ].sort((a: any, b: any) => new Date(a.at || 0).getTime() - new Date(b.at || 0).getTime());
    sendSuccess(reply, {
      claimId: claim._id,
      claimNumber: claim.claimNumber,
      status: claim.status,
      timeline: claim.timeline || [],
      attachments: attachments.map((a: any) => ({ ...a, id: a._id })),
      history,
    });
  });
}
