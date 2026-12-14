import { ParcelClaim, Parcel, User, Merchant, Notification } from '@dbmodels/models/index.js';
import { AuthUser, UserRole } from '@core/types/index.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '@core/errors/index.js';
import { parsePagination } from '@core/utils/helpers.js';

const CLAIM_TYPES = ['LOST', 'DAMAGED', 'MISSING_ITEM', 'DELAY', 'COD_DISPUTE', 'OTHER'] as const;
const OPEN_STATUSES = ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED'];
const STAFF_ROLES: string[] = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.SUPPORT_MANAGER,
  UserRole.SUPPORT_AGENT,
];

function isStaff(actor: AuthUser): boolean {
  return STAFF_ROLES.includes(actor.role);
}

function claimNumber(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `CLM-${stamp}-${suffix}`;
}

export class ClaimsService {
  /** Load a parcel and enforce that the caller may open a claim against it. */
  private async loadClaimableParcel(parcelId: string, actor: AuthUser) {
    if (!parcelId) throw new BadRequestError('parcelId is required');
    const parcel = await Parcel.findById(parcelId).lean();
    if (!parcel) throw new NotFoundError('Parcel not found');
    if ((parcel as any).status === 'CANCELLED') {
      throw new BadRequestError('Claims cannot be opened for a cancelled parcel');
    }

    if (isStaff(actor)) return parcel;

    if (actor.role === UserRole.MERCHANT || actor.role === UserRole.MERCHANT_STAFF) {
      if (!actor.merchantId || String((parcel as any).merchantId) !== String(actor.merchantId)) {
        throw new ForbiddenError('Access denied to this parcel');
      }
      return parcel;
    }

    if (actor.role === UserRole.CUSTOMER) {
      const user = await User.findById(actor.id).select('phone').lean();
      const ownPhone = (user as any)?.phone;
      const owns = String((parcel as any).userId || '') === String(actor.id)
        || (ownPhone && String((parcel as any).recipientPhone || '') === String(ownPhone));
      if (!owns) throw new ForbiddenError('Access denied to this parcel');
      return parcel;
    }

    throw new ForbiddenError('Only customers, merchants and support staff can open claims');
  }

  private async applyScope(filter: Record<string, any>, actor: AuthUser) {
    if (isStaff(actor)) return;
    if (actor.role === UserRole.MERCHANT || actor.role === UserRole.MERCHANT_STAFF) {
      filter.merchantId = actor.merchantId ?? '__none__';
      return;
    }
    if (actor.role === UserRole.CUSTOMER) {
      filter.createdBy = actor.id;
      return;
    }
    if (actor.role === UserRole.RIDER) {
      filter.riderId = actor.id;
      return;
    }
    // Finance and hub roles can read claims in their operational scope.
    if (actor.role === UserRole.HUB_MANAGER || actor.role === UserRole.HUB_OPERATOR) {
      filter.hubId = actor.hubId ?? '__none__';
    }
  }

  private async canAccess(doc: any, actor: AuthUser): Promise<boolean> {
    if (isStaff(actor)) return true;
    if (actor.role === UserRole.MERCHANT || actor.role === UserRole.MERCHANT_STAFF) {
      return String(doc.merchantId || '') === String(actor.merchantId || '');
    }
    if (actor.role === UserRole.CUSTOMER) return String(doc.createdBy) === String(actor.id);
    if (actor.role === UserRole.RIDER) return String(doc.riderId || '') === String(actor.id);
    if (actor.role === UserRole.HUB_MANAGER || actor.role === UserRole.HUB_OPERATOR) {
      return String(doc.hubId || '') === String(actor.hubId || '');
    }
    if (actor.role === UserRole.FINANCE_MANAGER || actor.role === UserRole.FINANCE_AGENT) return true;
    return false;
  }

  private async notifyClaimant(doc: any, title: string, body: string) {
    if (!doc.createdBy) return;
    try {
      await Notification.create({
        userId: doc.createdBy,
        type: 'CLAIM_UPDATE',
        title,
        body,
        data: { screen: 'claim', id: String(doc._id), claimId: String(doc._id), claimNumber: doc.claimNumber },
        channel: 'IN_APP',
        status: 'PENDING',
      });
    } catch {
      // Notifications must never fail the claim transition.
    }
  }

  private async hydrate(docs: any[]) {
    const parcelIds = [...new Set(docs.map((doc) => String(doc.parcelId)).filter(Boolean))];
    const merchantIds = [...new Set(docs.map((doc) => String(doc.merchantId || '')).filter(Boolean))];
    const [parcels, merchants] = await Promise.all([
      Parcel.find({ _id: { $in: parcelIds } })
        .select('trackingNumber recipientName recipientPhone status merchantId currentHubId')
        .lean(),
      Merchant.find({ _id: { $in: merchantIds } }).select('companyName phone').lean(),
    ]);
    const parcelMap = new Map(parcels.map((parcel: any) => [String(parcel._id), parcel]));
    const merchantMap = new Map(merchants.map((merchant: any) => [String(merchant._id), merchant]));
    return docs.map((doc) => ({
      ...doc,
      id: doc._id,
      parcel: parcelMap.get(String(doc.parcelId))
        ? { ...parcelMap.get(String(doc.parcelId)), id: doc.parcelId }
        : null,
      merchant: merchantMap.get(String(doc.merchantId))
        ? { ...merchantMap.get(String(doc.merchantId)), id: doc.merchantId }
        : null,
    }));
  }

  async create(data: any, actor: AuthUser) {
    const type = String(data?.type || '').toUpperCase();
    if (!CLAIM_TYPES.includes(type as any)) {
      throw new BadRequestError(`type must be one of ${CLAIM_TYPES.join(', ')}`);
    }
    if (!String(data?.description || '').trim()) {
      throw new BadRequestError('Describe what happened so support can review the claim');
    }

    const parcel = await this.loadClaimableParcel(String(data?.parcelId || ''), actor);

    const existing = await ParcelClaim.findOne({
      parcelId: parcel._id,
      type,
      status: { $in: OPEN_STATUSES },
      deletedAt: null,
    }).lean();
    if (existing) {
      throw new BadRequestError('An open claim of this type already exists for the parcel');
    }

    const merchantId = actor.merchantId || (parcel as any).merchantId || undefined;
    const customerId = actor.role === UserRole.CUSTOMER ? actor.id : (parcel as any).userId;
    const claim = await ParcelClaim.create({
      claimNumber: claimNumber(),
      parcelId: parcel._id,
      merchantId,
      customerId,
      riderId: (parcel as any).currentRiderId || (parcel as any).assignedRiderId || undefined,
      hubId: (parcel as any).currentHubId || undefined,
      claimantRole: actor.role,
      type,
      status: 'SUBMITTED',
      description: String(data.description).trim(),
      evidenceUrls: Array.isArray(data.evidenceUrls) ? data.evidenceUrls.slice(0, 10) : [],
      claimedAmount: data.claimedAmount != null ? Math.max(0, Number(data.claimedAmount)) : undefined,
      createdBy: actor.id,
      timeline: [{ status: 'SUBMITTED', note: 'Claim submitted', by: actor.id, at: new Date() }],
    });

    await this.notifyClaimant(
      { ...claim.toObject(), createdBy: actor.id },
      'Claim submitted',
      `Claim ${claim.claimNumber} for ${(parcel as any).trackingNumber} is under review.`,
    );

    return { claim: await this.hydrateOne(String(claim._id)) };
  }

  private async hydrateOne(id: string) {
    const doc = await ParcelClaim.findById(id).lean();
    if (!doc) throw new NotFoundError('Claim not found');
    const [hydrated] = await this.hydrate([doc]);
    return hydrated;
  }

  async list(query: Record<string, any>, actor: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { deletedAt: null };
    await this.applyScope(filter, actor);

    if (query.status) filter.status = String(query.status).toUpperCase();
    if (query.type) filter.type = String(query.type).toUpperCase();
    if (query.parcelId) filter.parcelId = String(query.parcelId);
    if (query.merchantId && isStaff(actor)) filter.merchantId = String(query.merchantId);
    if (query.search) {
      const search = String(query.search).trim();
      const parcels = await Parcel.find({ trackingNumber: { $regex: search, $options: 'i' } })
        .select('_id')
        .lean();
      filter.$or = [
        { claimNumber: { $regex: search, $options: 'i' } },
        { parcelId: { $in: parcels.map((parcel: any) => parcel._id) } },
      ];
    }

    const [data, total] = await Promise.all([
      ParcelClaim.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      ParcelClaim.countDocuments(filter),
    ]);

    return {
      data: await this.hydrate(data as any[]),
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNext: page * limit < total,
        hasPrev: page > 1,
      },
    };
  }

  async getById(id: string, actor: AuthUser) {
    const doc = await ParcelClaim.findOne({ _id: id, deletedAt: null }).lean();
    if (!doc) throw new NotFoundError('Claim not found');
    if (!(await this.canAccess(doc, actor))) throw new ForbiddenError('Access denied to this claim');
    return { claim: await this.hydrateOne(id) };
  }

  async review(id: string, data: any, actor: AuthUser) {
    if (!isStaff(actor)) throw new ForbiddenError('Only support staff can review claims');
    const doc = await ParcelClaim.findOne({ _id: id, deletedAt: null });
    if (!doc) throw new NotFoundError('Claim not found');
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(String(doc.status))) {
      throw new BadRequestError(`A ${doc.status} claim cannot be moved back under review`);
    }
    doc.status = 'UNDER_REVIEW';
    doc.reviewedBy = actor.id;
    doc.reviewedAt = new Date();
    if (data?.note) doc.resolutionNote = String(data.note).slice(0, 1000);
    doc.timeline = [
      ...(doc.timeline ?? []),
      { status: 'UNDER_REVIEW', note: data?.note, by: actor.id, at: new Date() },
    ];
    await doc.save();
    await this.notifyClaimant(doc, 'Claim under review', `Claim ${doc.claimNumber} is being reviewed by support.`);
    return { claim: await this.hydrateOne(id) };
  }

  async decide(id: string, data: any, actor: AuthUser) {
    if (!isStaff(actor)) throw new ForbiddenError('Only support staff can decide claims');
    const decision = String(data?.status || '').toUpperCase();
    if (!['APPROVED', 'REJECTED'].includes(decision)) {
      throw new BadRequestError('status must be APPROVED or REJECTED');
    }
    const doc = await ParcelClaim.findOne({ _id: id, deletedAt: null });
    if (!doc) throw new NotFoundError('Claim not found');
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(String(doc.status))) {
      throw new BadRequestError(`A ${doc.status} claim cannot be decided`);
    }

    const approvedAmount = data?.approvedAmount != null ? Math.max(0, Number(data.approvedAmount)) : undefined;
    if (decision === 'APPROVED' && approvedAmount != null && approvedAmount > Number(doc.claimedAmount || 0)) {
      throw new BadRequestError('approvedAmount cannot exceed the claimed amount');
    }

    doc.status = decision;
    doc.decidedBy = actor.id;
    doc.decidedAt = new Date();
    doc.approvedAmount = decision === 'APPROVED' ? approvedAmount ?? doc.claimedAmount ?? 0 : 0;
    if (data?.resolutionNote) doc.resolutionNote = String(data.resolutionNote).slice(0, 2000);
    doc.timeline = [
      ...(doc.timeline ?? []),
      { status: decision, note: data?.resolutionNote, by: actor.id, at: new Date() },
    ];
    await doc.save();
    await this.notifyClaimant(
      doc,
      decision === 'APPROVED' ? 'Claim approved' : 'Claim rejected',
      decision === 'APPROVED'
        ? `Claim ${doc.claimNumber} was approved. Finance will process the settlement.`
        : `Claim ${doc.claimNumber} was rejected. ${doc.resolutionNote ?? ''}`.trim(),
    );
    return { claim: await this.hydrateOne(id) };
  }

  async settle(id: string, data: any, actor: AuthUser) {
    if (![UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER].includes(actor.role)) {
      throw new ForbiddenError('Only finance or admin can settle claims');
    }
    const doc = await ParcelClaim.findOne({ _id: id, deletedAt: null });
    if (!doc) throw new NotFoundError('Claim not found');
    if (doc.status !== 'APPROVED') {
      throw new BadRequestError('Only an approved claim can be settled');
    }
    doc.status = 'SETTLED';
    doc.settledBy = actor.id;
    doc.settledAt = new Date();
    doc.payoutReference = data?.payoutReference ? String(data.payoutReference).slice(0, 120) : undefined;
    doc.timeline = [
      ...(doc.timeline ?? []),
      { status: 'SETTLED', note: doc.payoutReference, by: actor.id, at: new Date() },
    ];
    await doc.save();
    await this.notifyClaimant(
      doc,
      'Claim settled',
      `Claim ${doc.claimNumber} was settled for BDT ${Number(doc.approvedAmount || 0).toLocaleString('en-BD')}.`,
    );
    return { claim: await this.hydrateOne(id) };
  }

  async cancel(id: string, actor: AuthUser) {
    const doc = await ParcelClaim.findOne({ _id: id, deletedAt: null });
    if (!doc) throw new NotFoundError('Claim not found');
    if (!(await this.canAccess(doc, actor))) throw new ForbiddenError('Access denied to this claim');
    if (!['SUBMITTED', 'UNDER_REVIEW'].includes(String(doc.status))) {
      throw new BadRequestError(`A ${doc.status} claim cannot be cancelled`);
    }
    doc.status = 'CANCELLED';
    doc.timeline = [
      ...(doc.timeline ?? []),
      { status: 'CANCELLED', note: 'Cancelled by claimant', by: actor.id, at: new Date() },
    ];
    await doc.save();
    return { claim: await this.hydrateOne(id) };
  }

  async stats(actor: AuthUser) {
    const base: Record<string, any> = { deletedAt: null };
    await this.applyScope(base, actor);
    const [byStatus, byType, totals] = await Promise.all([
      ParcelClaim.aggregate([{ $match: base }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
      ParcelClaim.aggregate([{ $match: base }, { $group: { _id: '$type', count: { $sum: 1 } } }]),
      ParcelClaim.aggregate([
        { $match: base },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            claimedAmount: { $sum: { $ifNull: ['$claimedAmount', 0] } },
            approvedAmount: { $sum: { $ifNull: ['$approvedAmount', 0] } },
          },
        },
      ]),
    ]);
    const summary = totals[0] ?? { total: 0, claimedAmount: 0, approvedAmount: 0 };
    return {
      total: summary.total,
      claimedAmount: Math.round(summary.claimedAmount * 100) / 100,
      approvedAmount: Math.round(summary.approvedAmount * 100) / 100,
      byStatus: byStatus.map((row) => ({ status: row._id, count: row.count })),
      byType: byType.map((row) => ({ type: row._id, count: row.count })),
    };
  }
}

export const claimsService = new ClaimsService();
