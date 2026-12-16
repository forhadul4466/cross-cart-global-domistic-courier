import { Merchant, MerchantWallet, MerchantPricing, ApiKey, Webhook, WebhookDelivery, Settlement, Invoice, MerchantDocument, MerchantLabelDesign, ReturnAddress, MerchantStore, MerchantAddressBook, Parcel, User, UserPermission, Session } from '@dbmodels/models/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { AuditAction, AuthUser, UserRole } from '@core/types/index.js';
import { NotFoundError, BadRequestError } from '@core/errors/index.js';
import { generateApiKey, hashPassword } from '@core/security/encryption.js';
import { parsePagination, normalizeBdPhone, phoneSearchVariants, escapeRegex } from '@core/utils/helpers.js';
import { ROLE_PERMISSIONS } from '@core/constants/index.js';
import { uploadFile, isCloudinaryConfigured } from '@infra/storage/cloudinary.js';
import { enqueue, QueueName } from '@infra/queue/job-queue.js';
import { calculateQuote } from '@modules/pricing/services/quote-engine.service.js';
import { pricingGovernanceService } from '@modules/pricing-governance/services/governance.service.js';
import { promotionsService } from '@modules/pricing-governance/services/promotions.service.js';
import crypto from 'crypto';
import mongoose from 'mongoose';

const TERMINAL_STATUSES = ['DELIVERED', 'CANCELLED', 'RETURNED'];
const round2 = (value: number) => Math.round((Number(value) || 0) * 100) / 100;

export class MerchantService {
  async list(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { deletedAt: null };
    if (query.verificationStatus) filter.verificationStatus = query.verificationStatus;
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true';
    if (query.district) filter.district = query.district;
    if (query.search) {
      const search = escapeRegex(String(query.search));
      filter.$or = [
        { companyName: { $regex: search, $options: 'i' } },
        { phone: { $regex: search } },
        { email: { $regex: search, $options: 'i' } },
      ];
    }

    const [data, total] = await Promise.all([
      Merchant.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      Merchant.countDocuments(filter),
    ]);

    const merchantIds = data.map((m: any) => m._id);
    const wallets = await MerchantWallet.find({ merchantId: { $in: merchantIds } }).lean();
    const walletMap: Record<string, any> = {};
    for (const w of wallets) {
      walletMap[w.merchantId] = w;
    }

    return {
      data: data.map((m: any) => ({
        ...m,
        id: m._id,
        walletBalance: walletMap[m._id]?.balance || 0,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  /** Lightweight merchant list for pickers (id / name / phone only). */
  async lookup(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { deletedAt: null };
    if (query.search) {
      const search = escapeRegex(String(query.search));
      filter.$or = [
        { companyName: { $regex: search, $options: 'i' } },
        { tradeName: { $regex: search, $options: 'i' } },
        { phone: { $regex: search } },
      ];
    }

    const [data, total] = await Promise.all([
      Merchant.find(filter)
        .select('companyName tradeName phone isActive verificationStatus')
        .skip(skip)
        .limit(limit)
        .sort({ companyName: 1 })
        .lean(),
      Merchant.countDocuments(filter),
    ]);

    return {
      data: data.map((m: any) => ({
        id: m._id,
        companyName: m.companyName,
        tradeName: m.tradeName,
        phone: m.phone,
        isActive: m.isActive,
        verificationStatus: m.verificationStatus,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getById(id: string) {
    const merchant = await Merchant.findById(id).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const [wallets, pricingRules, merchantDocuments, returnAddresses, users, permissions] = await Promise.all([
      MerchantWallet.find({ merchantId: id }).lean(),
      MerchantPricing.find({ merchantId: id, isActive: true }).sort({ priority: 1 }).lean(),
      MerchantDocument.find({ merchantId: id }).lean(),
      [], // returnAddresses - no model found
      User.find({ merchantId: id }).select('fullName phone email role isActive hubId').lean(),
      UserPermission.find().lean(),
    ]);

    const permissionMap: Record<string, string[]> = {};
    for (const p of permissions) {
      const userId = String((p as any).userId);
      if (!permissionMap[userId]) permissionMap[userId] = [];
      permissionMap[userId].push((p as any).permission);
    }

    return {
      ...merchant,
      id: merchant._id,
      wallets: wallets.map((w: any) => ({ ...w, id: w._id })),
      pricingRules: pricingRules.map((p: any) => ({ ...p, id: p._id })),
      merchantDocuments: merchantDocuments.map((d: any) => ({ ...d, id: d._id })),
      returnAddresses,
      users: users.map((u: any) => ({
        ...u, id: u._id,
        permissions: permissionMap[String(u._id)] || [],
      })),
      _count: { parcels: 0, users: users.length, staff: 0, apiKeys: 0, webhooks: 0 },
    };
  }

  async create(data: any, actor: AuthUser) {
    const existing = await Merchant.findOne({ phone: data.phone }).lean();
    if (existing) throw new BadRequestError('Merchant with this phone already exists');

    if (data.user) {
      const existingUser = await User.findOne({ phone: data.phone }).lean();
      if (existingUser) throw new BadRequestError('Phone already in use by another account');
    }

    const session = await mongoose.startSession();
    let merchant: any;
    try {
      session.startTransaction();
      const doc = await Merchant.create([{
        companyName: data.companyName,
        tradeName: data.tradeName,
        businessType: data.businessType,
        email: data.email,
        phone: data.phone,
        address: data.address,
        city: data.city,
        district: data.district,
        division: data.division,
        postalCode: data.postalCode,
        deliveryArea: data.deliveryArea,
        latitude: data.latitude,
        longitude: data.longitude,
      }], { session });
      merchant = (doc[0] as any).toObject();
      if (data.user) {
        const passwordHash = await hashPassword(data.user.password);
        await User.create([{
          fullName: data.user.fullName, phone: data.phone, email: data.user.email || data.email || undefined,
          passwordHash, role: UserRole.MERCHANT, merchantId: merchant._id,
        }], { session });
      }
      await MerchantWallet.create([{ merchantId: merchant._id }], { session });
      await session.commitTransaction();
    } finally {
      session.endSession();
    }
    const result = { id: merchant._id, ...merchant };

    await auditService.record({
      action: AuditAction.USER_CREATED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'merchant', resourceId: result.id,
    });

    return result;
  }

  async update(id: string, data: any, actor: AuthUser) {
    const merchant = await Merchant.findById(id).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    // Whitelist in case a proxy / test client bypasses the route schema.
    const editableFields = [
      'companyName', 'tradeName', 'businessType', 'registrationNumber', 'taxId',
      'website', 'email', 'phone', 'alternatePhone', 'logo', 'address', 'city',
      'district', 'division', 'postalCode', 'googleMapsLink', 'latitude',
      'longitude', 'deliveryArea', 'verificationStatus', 'rejectionReason', 'isActive',
      'codEnabled', 'codLimit',
    ] as const;

    const patch: Record<string, any> = {};
    const unset: Record<string, 1> = {};

    for (const field of editableFields) {
      const value = data?.[field];
      if (value === undefined) continue;
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (trimmed === '') {
          // Empty input means "clear this optional field".
          unset[field] = 1;
          continue;
        }
        patch[field] = trimmed;
      } else {
        patch[field] = value;
      }
    }

    if (patch.phone) {
      const phone = normalizeBdPhone(String(patch.phone));
      if (!/^\+8801[3-9]\d{8}$/.test(phone)) {
        throw new BadRequestError('Invalid Bangladesh phone number. Use 01XXXXXXXXX, 8801XXXXXXXXX or +8801XXXXXXXXX');
      }
      patch.phone = phone;
      if (phone !== (merchant as any).phone) {
        const variants = phoneSearchVariants(phone);
        const duplicate = await Merchant.findOne({
          phone: { $in: variants },
          _id: { $ne: id },
          deletedAt: null,
        }).lean();
        if (duplicate) {
          throw new BadRequestError('Another merchant already uses this phone number');
        }

        // The owner's login phone follows the merchant phone when they match.
        const owner = await User.findOne({
          merchantId: id,
          role: UserRole.MERCHANT,
          phone: { $in: phoneSearchVariants((merchant as any).phone) },
        }).lean();
        if (owner) {
          const userDuplicate = await User.findOne({
            phone: { $in: variants },
            _id: { $ne: (owner as any)._id },
          }).lean();
          if (userDuplicate) {
            throw new BadRequestError('This phone number is already used by another account');
          }
        }
      }
    }

    if (patch.registrationNumber && patch.registrationNumber !== (merchant as any).registrationNumber) {
      const duplicate = await Merchant.findOne({
        registrationNumber: patch.registrationNumber,
        _id: { $ne: id },
      }).lean();
      if (duplicate) {
        throw new BadRequestError('Another merchant already uses this registration number');
      }
    }

    if (patch.verificationStatus && patch.verificationStatus !== (merchant as any).verificationStatus) {
      if (patch.verificationStatus === 'VERIFIED') {
        patch.verifiedAt = new Date();
        patch.verifiedBy = actor.id;
        unset.rejectionReason = 1;
      } else {
        unset.verifiedAt = 1;
        unset.verifiedBy = 1;
        if (patch.verificationStatus !== 'REJECTED') {
          unset.rejectionReason = 1;
        }
      }
    }

    if (patch.isActive === true) {
      // Re-activating a soft-deleted merchant should make it visible again.
      unset.deletedAt = 1;
    }

    const update: Record<string, any> = {};
    if (Object.keys(patch).length > 0) update.$set = patch;
    if (Object.keys(unset).length > 0) update.$unset = unset;
    if (Object.keys(update).length === 0) {
      return { ...merchant, id: (merchant as any)._id };
    }

    const updated = await Merchant.findByIdAndUpdate(id, update, {
      returnDocument: 'after',
      runValidators: true,
    }).lean();

    // Keep the owner's login phone in sync when it was tied to the merchant
    // phone. Staff users keep their own individual phone numbers.
    if (patch.phone && patch.phone !== (merchant as any).phone) {
      await User.updateMany(
        {
          merchantId: id,
          role: UserRole.MERCHANT,
          phone: { $in: phoneSearchVariants((merchant as any).phone) },
        },
        { $set: { phone: patch.phone } },
      );
    }

    const changedFields = Object.keys(patch).filter(
      (key) => JSON.stringify((merchant as any)[key]) !== JSON.stringify(patch[key]),
    );
    await auditService.record({
      action: AuditAction.MERCHANT_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'merchant',
      resourceId: id,
      details: { fields: changedFields, unset: Object.keys(unset) },
    });

    return { ...updated, id: (updated as any)._id };
  }

  /**
   * Self-service profile update for the authenticated merchant. Reuses the
   * admin update pipeline but only forwards business-address fields, so a
   * merchant can never change verification / activation / COD flags.
   */
  async updateMyProfile(id: string, data: any, actor: AuthUser) {
    const allowed = [
      'companyName', 'tradeName', 'businessType', 'website', 'email', 'phone',
      'alternatePhone', 'logo', 'address', 'city', 'district', 'division',
      'postalCode', 'googleMapsLink', 'latitude', 'longitude', 'deliveryArea',
    ] as const;
    const safe: Record<string, any> = {};
    for (const field of allowed) {
      if (data?.[field] !== undefined) safe[field] = data[field];
    }
    return this.update(id, safe, actor);
  }

  async remove(id: string) {
    const merchant = await Merchant.findById(id).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');
    await Merchant.findByIdAndUpdate(id, { $set: { isActive: false, deletedAt: new Date() } });
    return { id };
  }

  async verify(id: string, actor: AuthUser) {
    const merchant = await Merchant.findById(id).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const updated = await Merchant.findByIdAndUpdate(id, {
      $set: { verificationStatus: 'VERIFIED', verifiedAt: new Date(), verifiedBy: actor.id },
    }, { returnDocument: 'after' }).lean();

    await auditService.record({
      action: AuditAction.MERCHANT_VERIFIED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'merchant', resourceId: id,
    });

    return { ...updated, id: (updated as any)._id };
  }

  async reject(id: string, data: { reason?: string }, actor: AuthUser) {
    const merchant = await Merchant.findById(id).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');
    if (merchant.verificationStatus === 'VERIFIED') throw new BadRequestError('Verified merchants cannot be rejected');

    const updated = await Merchant.findByIdAndUpdate(id, {
      $set: {
        verificationStatus: 'REJECTED',
        verifiedAt: undefined,
        verifiedBy: undefined,
        rejectionReason: data.reason,
      },
    }, { returnDocument: 'after' }).lean();

    await auditService.record({
      action: AuditAction.MERCHANT_REJECTED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'merchant', resourceId: id,
      details: { reason: data.reason },
    });

    return { ...updated, id: (updated as any)._id };
  }

  async getPricing(id: string) {
    const data = await MerchantPricing.find({ merchantId: id, isActive: true }).sort({ priority: 1 }).lean();
    return data.map((d: any) => ({ ...d, id: d._id }));
  }

  async setPricing(id: string, data: any[], actor: AuthUser) {
    // Pricing writes go through the governance service: it validates the
    // bands, keeps contract/rate-card rows untouched, and snapshots a new
    // price-list version so a past tariff can be restored.
    const result = await pricingGovernanceService.applyRules(id, data, {
      actorId: actor.id,
      source: 'MANUAL',
      note: 'Manual price list update',
    });
    return result.rules;
  }

  async quotePricing(id: string, query: Record<string, any>) {
    const merchant = await Merchant.findById(id).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const weight = Number(query.weight) || 0;
    const codAmount = Number(query.codAmount) || 0;
    const length = Number(query.length);
    const width = Number(query.width);
    const height = Number(query.height);
    const volumeWeight = length && width && height ? Math.ceil((length * width * height) / 5000) : 0;
    const effectiveWeight = Math.max(weight, volumeWeight);

    const pricing = await MerchantPricing.findOne({
      merchantId: id,
      isActive: true,
      weightMin: { $lte: effectiveWeight },
      weightMax: { $gte: effectiveWeight },
    }).sort({ source: -1, priority: 1 }).lean();

    if (!pricing) {
      // Consolidated pricing: when a merchant has no bespoke weight slab,
      // fall back to the canonical audience/global quote engine instead of
      // failing the quote outright.
      const quote = await calculateQuote({
        audience: 'MERCHANT',
        merchantId: id,
        weight: effectiveWeight,
        length,
        width,
        height,
        codAmount,
      });
      return this.applyPromotionToQuote({
        weight,
        length,
        width,
        height,
        volumeWeight,
        effectiveWeight,
        codAmount,
        deliveryCharge: quote.deliveryCharge,
        codFee: quote.codFee,
        vatAmount: quote.vatAmount,
        totalCharge: quote.totalCharge,
        rule: quote.appliedRule,
        source: quote.fallback ? 'FALLBACK' : 'GLOBAL_PRICING',
      }, id, query);
    }

    const basePrice = (pricing as any).basePrice;
    const additionalWeightPrice = (pricing as any).additionalWeightPrice || 0;
    const coveredWeight = (pricing as any).weightMax || effectiveWeight;
    const additionalWeight = effectiveWeight > coveredWeight ? effectiveWeight - coveredWeight : 0;
    const additionalCharge = additionalWeight * additionalWeightPrice;

    const deliveryCharge = basePrice + additionalCharge;
    const codFee = codAmount > 0 ? (codAmount * ((pricing as any).codFeePct || 0)) / 100 : 0;
    const vatAmount = (deliveryCharge + codFee) * 0.05;
    const totalCharge = deliveryCharge + codFee + vatAmount;

    return this.applyPromotionToQuote({
      weight,
      length,
      width,
      height,
      volumeWeight,
      effectiveWeight,
      codAmount,
      deliveryCharge: round2(deliveryCharge),
      codFee: round2(codFee),
      vatAmount: round2(vatAmount),
      totalCharge: round2(totalCharge),
      rule: pricing,
      zoneType: (pricing as any).zoneType,
      source: 'MERCHANT_PRICING',
    }, id, query);
  }

  /**
   * Apply an optional promotion to a quote. A quote never fails because of a
   * bad code: the error is returned next to the original totals so checkout can
   * keep showing the price.
   */
  private async applyPromotionToQuote(quote: Record<string, any>, merchantId: string, query: Record<string, any>) {
    const code = String(query.promotionCode || '').trim();
    if (!code) return { ...quote, discountAmount: 0, promotion: null };

    const evaluation = await promotionsService.evaluate(code, {
      audience: 'MERCHANT',
      merchantId,
      zoneType: quote.zoneType,
      serviceType: quote.serviceType,
      deliveryCharge: Number(quote.deliveryCharge) || 0,
      codFee: Number(quote.codFee) || 0,
    });
    if (!evaluation.valid) {
      return { ...quote, discountAmount: 0, promotion: null, promotionError: evaluation.reason };
    }

    const discount = evaluation.discountAmount;
    const deliveryCharge = round2(
      evaluation.appliesTo === 'DELIVERY_CHARGE'
        ? Math.max(0, Number(quote.deliveryCharge) - discount)
        : Number(quote.deliveryCharge),
    );
    const codFee = round2(
      evaluation.appliesTo === 'COD_FEE' ? Math.max(0, Number(quote.codFee) - discount) : Number(quote.codFee),
    );
    const vatAmount = round2((deliveryCharge + codFee) * 0.05);
    return {
      ...quote,
      deliveryCharge,
      codFee,
      vatAmount,
      totalCharge: round2(deliveryCharge + codFee + vatAmount),
      discountAmount: discount,
      promotion: {
        id: evaluation.promotion?.id,
        code: evaluation.code,
        appliesTo: evaluation.appliesTo,
      },
    };
  }

  async getApiKeys(id: string) {
    // The secret is never selectable: only metadata is returned, so merchant
    // staff (or anyone with DB read access) can never recover the key.
    const data = await ApiKey.find({ merchantId: id })
      .select('label permissions isActive lastUsedAt expiresAt createdAt')
      .lean();
    return data.map((d: any) => ({ ...d, id: d._id }));
  }

  async createApiKey(id: string, data: { label: string; permissions?: string[] }, actor: AuthUser) {
    const key = `cc_${crypto.randomBytes(32).toString('hex')}`;
    // Only a SHA-256 hash of the key is persisted; the plaintext is returned
    // exactly once in the response below and can never be read back.
    const keyHash = crypto.createHash('sha256').update(key).digest('hex');
    const doc = await ApiKey.create({
      merchantId: id,
      keyHash,
      label: data.label,
      permissions: data.permissions || [],
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id, key };
  }

  async revokeApiKey(id: string, keyId: string) {
    await ApiKey.findOneAndUpdate(
      { _id: keyId, merchantId: id },
      { $set: { isActive: false } },
    );
  }

  async getWebhooks(id: string) {
    const data = await Webhook.find({ merchantId: id }).lean();
    return data.map((d: any) => ({ ...d, id: d._id }));
  }

  async createWebhook(id: string, data: { url: string; events: string[] }, actor: AuthUser) {
    const secret = crypto.randomBytes(32).toString('hex');
    const doc = await Webhook.create({
      merchantId: id, url: data.url, secret, events: data.events,
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id };
  }

  async updateWebhook(id: string, webhookId: string, data: any) {
    const updated = await Webhook.findOneAndUpdate(
      { _id: webhookId, merchantId: id },
      { $set: { url: data.url, events: data.events, isActive: data.isActive } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) throw new NotFoundError('Webhook not found');
    return { ...updated, id: (updated as any)._id };
  }

  async getWallet(id: string) {
    const wallet = await MerchantWallet.findOne({ merchantId: id }).lean();
    if (!wallet) throw new NotFoundError('Wallet not found');
    return { ...wallet, id: wallet._id };
  }

  /** Portal: wallet summary for the logged-in merchant (zeros when no wallet yet). */
  async getMyWallet(merchantId: string) {
    const wallet = await MerchantWallet.findOne({ merchantId }).lean();
    const hasWallet = Boolean(wallet);
    return {
      balance: wallet?.balance ?? 0,
      pendingBalance: wallet?.pendingBalance ?? 0,
      totalCharges: wallet?.totalCharges ?? 0,
      lastTransactionAt: wallet?.lastTransactionAt ?? null,
      hasWallet,
    };
  }

  async getSettlements(id: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { merchantId: id };
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      Settlement.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      Settlement.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getInvoices(id: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { merchantId: id };
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      Invoice.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      Invoice.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async uploadDocument(id: string, data: { documentType: string; buffer: Buffer; mimetype: string; originalname: string }, actor: AuthUser) {
    if (!isCloudinaryConfigured()) {
      throw new BadRequestError('File storage is not configured. Set CLOUDINARY_* env vars.');
    }
    const allowedTypes = ['TIN', 'TRADE_LICENSE', 'BANK_ACCOUNT', 'NID', 'OTHERS'];
    if (!allowedTypes.includes(data.documentType)) {
      throw new BadRequestError(`documentType must be one of: ${allowedTypes.join(', ')}`);
    }
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowedMimes.includes(data.mimetype)) {
      throw new BadRequestError('Only JPG, PNG, WEBP or PDF files are allowed');
    }
    const publicId = `${id}_${data.documentType.toLowerCase()}_${Date.now()}`;
    const { secureUrl } = await uploadFile(data.buffer, {
      folder: 'merchant-documents',
      publicId,
      resourceType: data.mimetype === 'application/pdf' ? 'raw' : 'image',
    });

    const doc = await MerchantDocument.create({
      merchantId: id,
      documentType: data.documentType,
      documentUrl: secureUrl,
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id };
  }

  async getLabelDesign(id: string) {
    const merchant = await Merchant.findById(id).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const design = await MerchantLabelDesign.findOne({ merchantId: id }).lean();
    if (!design) {
      const created = await MerchantLabelDesign.create({ merchantId: id });
      return { ...(created as any).toObject(), id: (created as any)._id };
    }
    return { ...design, id: (design as any)._id };
  }

  async updateLabelDesign(id: string, data: any, actor: AuthUser) {
    const merchant = await Merchant.findById(id).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const allowed = [
      'widthCm', 'heightCm', 'logoUrl', 'headerText', 'footerText',
      'showMerchantName', 'showTrackingNumber', 'showBarcode', 'showQrCode',
      'showRecipientName', 'showRecipientPhone', 'showRecipientAddress',
      'showSenderName', 'showWeight', 'showCodAmount', 'showPackageType', 'fontSize',
    ];

    const patch: Record<string, any> = {};
    for (const key of allowed) {
      if (data[key] !== undefined) patch[key] = data[key];
    }

    const updated = await MerchantLabelDesign.findOneAndUpdate(
      { merchantId: id },
      { $set: patch },
      { returnDocument: 'after', upsert: true },
    ).lean();

    await auditService.record({
      action: AuditAction.MERCHANT_UPDATED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'merchant_label_design', resourceId: id,
    });

    return { ...(updated as any), id: (updated as any)._id };
  }

  async getDashboard(id: string, query: Record<string, any> = {}) {
    const merchant = await Merchant.findById(id).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

    const filter: Record<string, any> = { merchantId: id };

    const [totalParcels, activeParcels, deliveredTotal, deliveredToday, pendingPickups, failedCount, cancelledCount, returnedCount, codAgg, monthEarningsAgg, statusBreakdown, recentParcels] = await Promise.all([
      Parcel.countDocuments(filter),
      Parcel.countDocuments({ ...filter, status: { $nin: TERMINAL_STATUSES } }),
      Parcel.countDocuments({ ...filter, status: 'DELIVERED' }),
      Parcel.countDocuments({ ...filter, status: 'DELIVERED', deliveredAt: { $gte: startOfToday, $lte: endOfToday } }),
      Parcel.countDocuments({ ...filter, status: { $in: ['PICKUP_REQUESTED', 'PICKUP_ASSIGNED'] } }),
      Parcel.countDocuments({ ...filter, status: 'FAILED_DELIVERY' }),
      Parcel.countDocuments({ ...filter, status: 'CANCELLED' }),
      Parcel.countDocuments({ ...filter, status: 'RETURNED' }),
      Parcel.aggregate([
        { $match: { ...filter, status: 'DELIVERED' } },
        { $group: { _id: null, total: { $sum: '$codAmount' } } },
      ]).then((r: any[]) => r[0]?.total || 0),
      Parcel.aggregate([
        { $match: { ...filter, status: 'DELIVERED', deliveredAt: { $gte: startOfMonth } } },
        { $group: { _id: null, total: { $sum: '$totalCharge' } } },
      ]).then((r: any[]) => r[0]?.total || 0),
      Parcel.aggregate([
        { $match: filter },
        { $group: { _id: '$status', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]).then((r: any[]) => r.map((s: any) => ({ status: s._id, count: s.count }))),
      Parcel.find(filter)
        .select('trackingNumber status recipientName recipientCity codAmount totalCharge priority createdAt')
        .sort({ createdAt: -1 })
        .limit(8)
        .lean(),
    ]);

    const trendStart = new Date(now);
    trendStart.setDate(trendStart.getDate() - 6);
    trendStart.setHours(0, 0, 0, 0);

    const trendParcels = await Parcel.find({ ...filter, createdAt: { $gte: trendStart } })
      .select('status deliveredAt createdAt')
      .lean();

    const volumeTrend = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now);
      d.setDate(d.getDate() - (6 - i));
      return {
        date: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('en-US', { weekday: 'short' }),
        count: 0,
        delivered: 0,
      };
    });

    for (const p of trendParcels as any[]) {
      const created = new Date(p.createdAt);
      const idx = 6 - Math.floor((now.getTime() - new Date(created.getFullYear(), created.getMonth(), created.getDate()).getTime()) / 86400000);
      if (idx >= 0 && idx < 7) {
        volumeTrend[idx].count += 1;
        if (p.status === 'DELIVERED') volumeTrend[idx].delivered += 1;
      }
    }

    return {
      overview: {
        totalParcels,
        activeParcels,
        deliveredTotal,
        deliveredToday,
        pendingPickups,
        failedCount,
        cancelledCount,
        returnedCount,
        successRate: totalParcels ? Math.round((deliveredTotal / totalParcels) * 10000) / 100 : 0,
        totalCodAmount: Math.round(codAgg * 100) / 100,
        earningsThisMonth: Math.round(monthEarningsAgg * 100) / 100,
      },
      statusBreakdown,
      volumeTrend,
      recentParcels: recentParcels.map((p: any) => ({ ...p, id: p._id })),
    };
  }

  /** Merchant operational health: COD aging, RTO rate, SLA and settlement exposure. */
  async getHealth(id: string) {
    const merchant = await Merchant.findById(id).select('companyName phone district verificationStatus').lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const now = new Date();
    const since = new Date(now.getTime() - 30 * 86_400_000);
    const filter = { merchantId: id };

    const [total, delivered, returned, failed, slaBreached, avgDelivery, codAging, settlementPending, lastSettlement] = await Promise.all([
      Parcel.countDocuments(filter),
      Parcel.countDocuments({ ...filter, status: 'DELIVERED' }),
      Parcel.countDocuments({ ...filter, status: 'RETURNED', returnedAt: { $gte: since } }),
      Parcel.countDocuments({ ...filter, status: 'FAILED_DELIVERY' }),
      Parcel.countDocuments({ ...filter, slaBreached: true, status: { $nin: TERMINAL_STATUSES } }),
      Parcel.aggregate([
        { $match: { ...filter, status: 'DELIVERED', deliveredAt: { $gte: since }, createdAt: { $exists: true } } },
        { $project: { hours: { $divide: [{ $subtract: ['$deliveredAt', '$createdAt'] }, 3_600_000] } } },
        { $group: { _id: null, avg: { $avg: '$hours' } } },
      ]).then((rows: any[]) => Number(rows[0]?.avg || 0)),
      Parcel.aggregate([
        { $match: { ...filter, codAmount: { $gt: 0 }, codStatus: { $in: ['COLLECTED', 'DEPOSIT_PENDING'] } } },
        {
          $project: {
            amount: { $ifNull: ['$codCollection', '$codAmount'] },
            ageDays: { $divide: [{ $subtract: [now, { $ifNull: ['$codCollectedAt', '$deliveredAt'] }] }, 86_400_000] },
          },
        },
        {
          $bucket: {
            groupBy: '$ageDays',
            boundaries: [0, 4, 8, 15, 1_000_000],
            default: 'unknown',
            output: { count: { $sum: 1 }, amount: { $sum: '$amount' } },
          },
        },
      ]),
      Settlement.aggregate([
        { $match: { merchantId: id, status: { $in: ['PENDING', 'APPROVED', 'PROCESSING'] } } },
        { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$netAmount' } } },
      ]).then((rows: any[]) => rows[0] || { count: 0, amount: 0 }),
      Settlement.findOne({ merchantId: id, status: 'COMPLETED' }).sort({ processedAt: -1 }).select('settlementNumber netAmount processedAt').lean(),
    ]);

    const num = (v: any) => Math.round(Number(v || 0) * 100) / 100;
    const buckets = [
      { label: '0–3 days', boundary: 0 },
      { label: '4–7 days', boundary: 4 },
      { label: '8–14 days', boundary: 8 },
      { label: '15+ days', boundary: 15 },
    ].map((b) => {
      const row = (codAging as any[]).find((x) => x._id === b.boundary) || {};
      return { label: b.label, count: Number(row.count || 0), amount: num(row.amount) };
    });

    return {
      merchant: { id: String((merchant as any)._id), ...merchant },
      periodDays: 30,
      metrics: {
        totalParcels: total,
        delivered,
        returned,
        failed,
        returnRate: total > 0 ? Math.round((returned / total) * 10000) / 100 : 0,
        successRate: total > 0 ? Math.round((delivered / total) * 10000) / 100 : 0,
        slaBreached,
        avgDeliveryHours: Math.round(avgDelivery * 10) / 10,
        codOutstanding: num(buckets.reduce((s, b) => s + b.amount, 0)),
        settlementPendingCount: Number(settlementPending.count || 0),
        settlementPendingAmount: num(settlementPending.amount),
        lastSettlement: lastSettlement
          ? {
              settlementNumber: (lastSettlement as any).settlementNumber,
              netAmount: num((lastSettlement as any).netAmount),
              processedAt: (lastSettlement as any).processedAt,
            }
          : null,
      },
      codAging: buckets,
    };
  }

  async getEarningsSummary(id: string) {
    const merchant = await Merchant.findById(id).lean();
    if (!merchant) throw new NotFoundError('Merchant not found');

    const now = new Date();
    const sixMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const filter: Record<string, any> = { merchantId: id };

    const [wallet, deliveredAgg, pendingSettlement, completedSettlement, monthlyAgg] = await Promise.all([
      MerchantWallet.findOne(filter).lean(),
      Parcel.aggregate([
        { $match: { ...filter, status: 'DELIVERED' } },
        { $group: { _id: null, totalCharge: { $sum: '$totalCharge' }, deliveryCharge: { $sum: '$deliveryCharge' }, codFee: { $sum: '$codFee' }, vatAmount: { $sum: '$vatAmount' }, codCollected: { $sum: '$codAmount' }, count: { $sum: 1 } } },
      ]).then((r: any[]) => r[0] || { totalCharge: 0, deliveryCharge: 0, codFee: 0, vatAmount: 0, codCollected: 0, count: 0 }),
      Settlement.aggregate([
        { $match: { ...filter, status: { $in: ['PENDING', 'APPROVED', 'PROCESSING'] } } },
        { $group: { _id: null, net: { $sum: '$netAmount' } } },
      ]).then((r: any[]) => r[0]?.net || 0),
      Settlement.aggregate([
        { $match: { ...filter, status: 'COMPLETED' } },
        { $group: { _id: null, net: { $sum: '$netAmount' }, count: { $sum: 1 } } },
      ]).then((r: any[]) => r[0] || { net: 0, count: 0 }),
      Parcel.aggregate([
        { $match: { ...filter, status: 'DELIVERED', deliveredAt: { $gte: sixMonthsAgo } } },
        { $group: { _id: { y: { $year: '$deliveredAt' }, m: { $month: '$deliveredAt' } }, total: { $sum: '$totalCharge' } } },
        { $sort: { '_id.y': 1, '_id.m': 1 } },
      ]).then((r: any[]) => r.map((x: any) => ({ year: x._id.y, month: x._id.m, total: x.total }))),
    ]);

    const monthMap: Map<string, number> = new Map(monthlyAgg.map((m: any) => [`${m.year}-${m.month}`, m.total as number]));
    const months: { label: string; total: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${d.getMonth() + 1}`;
      months.push({
        label: d.toLocaleDateString('en-US', { month: 'short' }),
        total: Math.round((monthMap.get(key) || 0) * 100) / 100,
      });
    }

    return {
      wallet: {
        balance: wallet?.balance || 0,
        pendingBalance: wallet?.pendingBalance || 0,
        totalSettled: wallet?.totalSettled || 0,
        totalCodCollected: wallet?.totalCodCollected || 0,
        totalCharges: wallet?.totalCharges || 0,
      },
      summary: {
        totalEarnings: Math.round((deliveredAgg.totalCharge || 0) * 100) / 100,
        deliveredParcels: deliveredAgg.count || 0,
        pendingSettlement: Math.round(pendingSettlement * 100) / 100,
        totalSettled: Math.round(completedSettlement.net * 100) / 100,
        settledCount: completedSettlement.count || 0,
      },
      breakdown: {
        deliveryCharge: Math.round((deliveredAgg.deliveryCharge || 0) * 100) / 100,
        codFee: Math.round((deliveredAgg.codFee || 0) * 100) / 100,
        vatAmount: Math.round((deliveredAgg.vatAmount || 0) * 100) / 100,
        codCollected: Math.round((deliveredAgg.codCollected || 0) * 100) / 100,
        netAfterCharges: Math.round(((deliveredAgg.codCollected || 0) - (deliveredAgg.codFee || 0) - (deliveredAgg.vatAmount || 0)) * 100) / 100,
      },
      monthly: months,
    };
  }

  async getAddresses(id: string) {
    const data = await ReturnAddress.find({ merchantId: id }).sort({ isDefault: -1, createdAt: -1 }).lean();
    return data.map((d: any) => ({ ...d, id: d._id }));
  }

  async createAddress(id: string, data: any) {
    if (data.isDefault) {
      await ReturnAddress.updateMany({ merchantId: id }, { $set: { isDefault: false } });
    }
    // merchantId always comes from the path, never from the request body.
    const doc = await ReturnAddress.create({
      merchantId: id,
      label: data.label,
      fullName: data.fullName,
      phone: data.phone,
      alternatePhone: data.alternatePhone,
      address: data.address,
      city: data.city,
      district: data.district,
      division: data.division,
      postalCode: data.postalCode,
      deliveryArea: data.deliveryArea,
      isDefault: !!data.isDefault,
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id };
  }

  async updateAddress(id: string, addressId: string, data: any) {
    if (data.isDefault) {
      await ReturnAddress.updateMany({ merchantId: id, _id: { $ne: addressId } }, { $set: { isDefault: false } });
    }
    const patch: Record<string, any> = {};
    for (const field of [
      'label', 'fullName', 'phone', 'alternatePhone', 'address', 'city',
      'district', 'division', 'postalCode', 'deliveryArea', 'isDefault',
    ]) {
      if (data[field] !== undefined) patch[field] = data[field];
    }
    const updated = await ReturnAddress.findOneAndUpdate(
      { _id: addressId, merchantId: id },
      { $set: patch },
      { returnDocument: 'after', runValidators: true },
    ).lean();
    if (!updated) throw new NotFoundError('Address not found');
    return { ...updated, id: (updated as any)._id };
  }

  async deleteAddress(id: string, addressId: string) {
    await ReturnAddress.deleteOne({ _id: addressId, merchantId: id });
  }

  async setDefaultAddress(id: string, addressId: string) {
    const exists = await ReturnAddress.findOne({ _id: addressId, merchantId: id }).lean();
    if (!exists) throw new NotFoundError('Address not found');
    await ReturnAddress.updateMany({ merchantId: id }, { $set: { isDefault: false } });
    await ReturnAddress.updateOne({ _id: addressId }, { $set: { isDefault: true } });
  }

  // ===== Recipient address book =====
  async listAddressBook(merchantId: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { merchantId, isActive: true, deletedAt: null };
    if (query.district) filter.district = { $regex: `^${escapeRegex(String(query.district))}$`, $options: 'i' };
    if (query.search) {
      const search = String(query.search).trim();
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [
        { fullName: regex },
        { label: regex },
        { address: regex },
        { phone: { $in: phoneSearchVariants(search) } },
      ];
    }
    const [data, total] = await Promise.all([
      MerchantAddressBook.find(filter)
        .sort({ isDefault: -1, lastUsedAt: -1, updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      MerchantAddressBook.countDocuments(filter),
    ]);
    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async createAddressBookEntry(merchantId: string, data: any) {
    if (!data?.fullName?.trim()) throw new BadRequestError('Contact name is required');
    if (!data?.address?.trim()) throw new BadRequestError('Address is required');
    if (!data?.city?.trim() || !data?.district?.trim() || !data?.division?.trim()) {
      throw new BadRequestError('City, district and division are required');
    }
    const phone = normalizeBdPhone(String(data.phone || '')) || String(data.phone || '').trim();
    if (!phone) throw new BadRequestError('Phone is required');

    const existingCount = await MerchantAddressBook.countDocuments({ merchantId, isActive: true, deletedAt: null });
    const makeDefault = data.isDefault === true || existingCount === 0;
    if (makeDefault) {
      await MerchantAddressBook.updateMany({ merchantId }, { $set: { isDefault: false } });
    }
    const doc = await MerchantAddressBook.create({
      merchantId,
      label: data.label?.trim(),
      fullName: data.fullName.trim(),
      phone,
      alternatePhone: data.alternatePhone
        ? normalizeBdPhone(String(data.alternatePhone)) || String(data.alternatePhone).trim()
        : undefined,
      address: data.address.trim(),
      city: data.city.trim(),
      district: data.district.trim(),
      division: data.division.trim(),
      postalCode: data.postalCode,
      latitude: data.latitude,
      longitude: data.longitude,
      googleMapsLink: data.googleMapsLink,
      deliveryArea: data.deliveryArea,
      isDefault: makeDefault,
      isActive: true,
      usageCount: 0,
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id };
  }

  async updateAddressBookEntry(merchantId: string, addressId: string, data: any) {
    const existing = await MerchantAddressBook.findOne({ _id: addressId, merchantId, deletedAt: null }).lean();
    if (!existing) throw new NotFoundError('Address book entry not found');
    if (data.isDefault === true) {
      await MerchantAddressBook.updateMany(
        { merchantId, _id: { $ne: addressId } },
        { $set: { isDefault: false } },
      );
    }
    const patch: Record<string, any> = {};
    for (const field of [
      'label', 'fullName', 'phone', 'alternatePhone', 'address', 'city', 'district',
      'division', 'postalCode', 'latitude', 'longitude', 'googleMapsLink', 'deliveryArea', 'isDefault',
    ]) {
      if (data[field] !== undefined) patch[field] = data[field];
    }
    if (patch.phone) patch.phone = normalizeBdPhone(String(patch.phone)) || String(patch.phone).trim();
    if (patch.alternatePhone) {
      patch.alternatePhone = normalizeBdPhone(String(patch.alternatePhone)) || String(patch.alternatePhone).trim();
    }
    const updated = await MerchantAddressBook.findOneAndUpdate(
      { _id: addressId, merchantId, deletedAt: null },
      { $set: patch },
      { returnDocument: 'after', runValidators: true },
    ).lean();
    if (!updated) throw new NotFoundError('Address book entry not found');
    return { ...updated, id: (updated as any)._id };
  }

  async deleteAddressBookEntry(merchantId: string, addressId: string) {
    const existing = await MerchantAddressBook.findOne({ _id: addressId, merchantId, deletedAt: null }).lean();
    if (!existing) throw new NotFoundError('Address book entry not found');
    await MerchantAddressBook.updateOne(
      { _id: addressId, merchantId },
      { $set: { isActive: false, isDefault: false, deletedAt: new Date() } },
    );
  }

  async setDefaultAddressBookEntry(merchantId: string, addressId: string) {
    const exists = await MerchantAddressBook.findOne({ _id: addressId, merchantId, isActive: true, deletedAt: null }).lean();
    if (!exists) throw new NotFoundError('Address book entry not found');
    await MerchantAddressBook.updateMany({ merchantId }, { $set: { isDefault: false } });
    await MerchantAddressBook.updateOne({ _id: addressId }, { $set: { isDefault: true } });
  }

  async markAddressBookEntryUsed(merchantId: string, addressId: string) {
    const updated = await MerchantAddressBook.findOneAndUpdate(
      { _id: addressId, merchantId, isActive: true, deletedAt: null },
      { $inc: { usageCount: 1 }, $set: { lastUsedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) throw new NotFoundError('Address book entry not found');
    return { ...updated, id: (updated as any)._id };
  }

  // ===== End-of-day handover manifest =====
  private dhakaDayRange(date?: string): { date: string; start: Date; end: Date } {
    const now = new Date();
    const dhakaNow = new Date(now.getTime() + 6 * 60 * 60 * 1000);
    let year = dhakaNow.getUTCFullYear();
    let month = dhakaNow.getUTCMonth();
    let day = dhakaNow.getUTCDate();
    if (date) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date).trim());
      if (!match) throw new BadRequestError('date must be YYYY-MM-DD');
      year = Number(match[1]);
      month = Number(match[2]) - 1;
      day = Number(match[3]);
      const check = new Date(Date.UTC(year, month, day));
      if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month || check.getUTCDate() !== day) {
        throw new BadRequestError('date must be a valid calendar day');
      }
    }
    const start = new Date(Date.UTC(year, month, day, -6, 0, 0, 0));
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    const label = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { date: label, start, end };
  }

  async getEndOfDayManifest(merchantId: string, query: Record<string, any>) {
    const range = this.dhakaDayRange(query.date);
    const filter: Record<string, any> = {
      merchantId,
      createdAt: { $gte: range.start, $lt: range.end },
    };
    if (query.storeId) filter.storeId = String(query.storeId);
    if (query.status) filter.status = String(query.status).toUpperCase();
    const parcels = await Parcel.find(filter)
      .select(
        'trackingNumber merchantOrderId recipientName recipientPhone recipientAddress recipientCity '
        + 'recipientDistrict weight codAmount totalCharge deliveryCharge paymentMethod status storeId '
        + 'createdAt expectedDelivery pickupRequestedAt',
      )
      .sort({ createdAt: 1 })
      .limit(2000)
      .lean();

    const byStatus: Record<string, number> = {};
    let codTotal = 0;
    let chargeTotal = 0;
    let weightTotal = 0;
    for (const parcel of parcels) {
      const status = String((parcel as any).status || 'UNKNOWN');
      byStatus[status] = (byStatus[status] || 0) + 1;
      codTotal += Number((parcel as any).codAmount || 0);
      chargeTotal += Number((parcel as any).totalCharge ?? (parcel as any).deliveryCharge ?? 0);
      weightTotal += Number((parcel as any).weight || 0);
    }

    const storeIds = [...new Set(parcels.map((parcel: any) => String(parcel.storeId || '')).filter(Boolean))];
    const stores = storeIds.length
      ? await MerchantStore.find({ _id: { $in: storeIds }, merchantId }).select('name code').lean()
      : [];
    const storeMap = new Map(stores.map((store: any) => [String(store._id), store]));

    return {
      date: range.date,
      periodStart: range.start.toISOString(),
      periodEnd: range.end.toISOString(),
      storeId: query.storeId ? String(query.storeId) : null,
      summary: {
        totalParcels: parcels.length,
        codTotal: Math.round(codTotal * 100) / 100,
        chargeTotal: Math.round(chargeTotal * 100) / 100,
        weightTotal: Math.round(weightTotal * 1000) / 1000,
      },
      byStatus: Object.entries(byStatus).map(([status, count]) => ({ status, count })),
      parcels: parcels.map((parcel: any) => ({
        ...parcel,
        id: parcel._id,
        storeName: storeMap.get(String(parcel.storeId || ''))?.name ?? null,
      })),
    };
  }

  // ===== Stores (pickup / sender locations) =====
  async listStores(merchantId: string) {
    const data = await MerchantStore.find({ merchantId, isActive: true, deletedAt: null })
      .sort({ isDefault: -1, createdAt: -1 })
      .lean();
    return data.map((d: any) => ({ ...d, id: d._id }));
  }

  async createStore(merchantId: string, data: any) {
    if (!data?.name?.trim()) throw new BadRequestError('Store name is required');
    const existingCount = await MerchantStore.countDocuments({ merchantId, isActive: true, deletedAt: null });
    const makeDefault = data.isDefault === true || existingCount === 0;
    if (makeDefault) {
      await MerchantStore.updateMany({ merchantId }, { $set: { isDefault: false } });
    }
    const doc = await MerchantStore.create({
      merchantId,
      name: data.name,
      contactName: data.contactName,
      phone: data.phone,
      alternatePhone: data.alternatePhone,
      address: data.address,
      city: data.city,
      district: data.district,
      division: data.division,
      postalCode: data.postalCode,
      latitude: data.latitude,
      longitude: data.longitude,
      googleMapsLink: data.googleMapsLink,
      deliveryArea: data.deliveryArea,
      isDefault: makeDefault,
      isActive: true,
    });
    return { ...(doc as any).toObject(), id: (doc as any)._id };
  }

  async updateStore(merchantId: string, storeId: string, data: any) {
    const store = await MerchantStore.findOne({ _id: storeId, merchantId, deletedAt: null }).lean();
    if (!store) throw new NotFoundError('Store not found');
    if (data.isDefault === true) {
      await MerchantStore.updateMany({ merchantId, _id: { $ne: storeId } }, { $set: { isDefault: false } });
    }
    const patch: Record<string, any> = {};
    for (const field of [
      'name', 'contactName', 'phone', 'alternatePhone', 'address', 'city',
      'district', 'division', 'postalCode', 'latitude', 'longitude',
      'googleMapsLink', 'deliveryArea', 'isDefault',
    ]) {
      if (data[field] !== undefined) patch[field] = data[field];
    }
    const updated = await MerchantStore.findOneAndUpdate(
      { _id: storeId, merchantId },
      { $set: patch },
      { returnDocument: 'after', runValidators: true },
    ).lean();
    if (!updated) throw new NotFoundError('Store not found');
    return { ...updated, id: (updated as any)._id };
  }

  async deleteStore(merchantId: string, storeId: string) {
    const store = await MerchantStore.findOne({ _id: storeId, merchantId, deletedAt: null }).lean();
    if (!store) throw new NotFoundError('Store not found');
    const wasDefault = (store as any).isDefault;
    await MerchantStore.findByIdAndUpdate(storeId, { $set: { isActive: false, isDefault: false, deletedAt: new Date() } });
    if (wasDefault) {
      const next = await MerchantStore.findOne({ merchantId, isActive: true, deletedAt: null }).sort({ createdAt: 1 }).lean();
      if (next) await MerchantStore.findByIdAndUpdate((next as any)._id, { $set: { isDefault: true } });
    }
  }

  async setDefaultStore(merchantId: string, storeId: string) {
    const store = await MerchantStore.findOne({ _id: storeId, merchantId, isActive: true, deletedAt: null }).lean();
    if (!store) throw new NotFoundError('Store not found');
    await MerchantStore.updateMany({ merchantId }, { $set: { isDefault: false } });
    await MerchantStore.updateOne({ _id: storeId }, { $set: { isDefault: true } });
  }

  // ===== Merchant staff (sub-accounts under the merchant) =====
  private merchantStaffPermissions(): string[] {
    return ROLE_PERMISSIONS[UserRole.MERCHANT_STAFF] || [];
  }

  private sanitizeStaff(user: any, permissions: string[] = []) {
    return {
      id: user._id,
      fullName: user.fullName,
      phone: user.phone,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      isVerified: user.isVerified,
      lastLoginAt: user.lastLoginAt,
      createdAt: user.createdAt,
      permissions,
    };
  }

  private validateStaffPermissions(permissions?: string[]): string[] {
    if (permissions === undefined) return this.merchantStaffPermissions();
    const allowed = new Set(this.merchantStaffPermissions());
    const invalid = permissions.filter((p) => !allowed.has(p));
    if (invalid.length > 0) {
      throw new BadRequestError(`Invalid staff permission(s): ${invalid.join(', ')}`);
    }
    return [...new Set(permissions)];
  }

  async listStaff(merchantId: string) {
    const users = await User.find({ merchantId, role: UserRole.MERCHANT_STAFF })
      .select('fullName phone email role isActive isVerified lastLoginAt createdAt')
      .sort({ createdAt: -1 })
      .lean();

    const permissionRows = users.length
      ? await UserPermission.find({ userId: { $in: users.map((u: any) => u._id) } }).lean()
      : [];
    const permissionMap: Record<string, string[]> = {};
    for (const row of permissionRows) {
      const key = String((row as any).userId);
      if (!permissionMap[key]) permissionMap[key] = [];
      permissionMap[key].push((row as any).permission);
    }

    return users.map((u: any) => this.sanitizeStaff(u, permissionMap[String(u._id)] || []));
  }

  async createStaff(
    merchantId: string,
    data: { fullName: string; phone: string; email?: string; password: string; permissions?: string[] },
    actor: AuthUser,
  ) {
    if (!data?.fullName?.trim()) throw new BadRequestError('Full name is required');
    if (!data?.phone) throw new BadRequestError('Phone is required');
    if (!data?.password || data.password.length < 8) {
      throw new BadRequestError('Password must be at least 8 characters');
    }

    const phone = normalizeBdPhone(data.phone);
    const existing = await User.findOne({ phone }).lean();
    if (existing) throw new BadRequestError('Phone already in use by another account');

    const permissions = this.validateStaffPermissions(data.permissions);
    const passwordHash = await hashPassword(data.password);

    const doc = await User.create({
      fullName: data.fullName.trim(),
      phone,
      email: data.email || undefined,
      passwordHash,
      role: UserRole.MERCHANT_STAFF,
      merchantId,
      isActive: true,
    });
    const user: any = (doc as any).toObject();

    if (permissions.length > 0) {
      await UserPermission.insertMany(permissions.map((permission) => ({ userId: user._id, permission })));
    }

    await auditService.record({
      action: AuditAction.USER_CREATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'merchant_staff',
      resourceId: String(user._id),
      details: { merchantId, role: UserRole.MERCHANT_STAFF, permissions },
    });

    return this.sanitizeStaff(user, permissions);
  }

  async updateStaff(
    merchantId: string,
    staffId: string,
    data: { fullName?: string; email?: string; password?: string; isActive?: boolean; permissions?: string[] },
    actor: AuthUser,
  ) {
    const user: any = await User.findOne({ _id: staffId, merchantId, role: UserRole.MERCHANT_STAFF }).lean();
    if (!user) throw new NotFoundError('Staff member not found');

    const patch: Record<string, any> = {};
    if (data.fullName !== undefined) {
      if (!String(data.fullName).trim()) throw new BadRequestError('Full name cannot be empty');
      patch.fullName = String(data.fullName).trim();
    }
    if (data.email !== undefined) patch.email = data.email || undefined;
    if (data.isActive !== undefined) patch.isActive = Boolean(data.isActive);
    if (data.password !== undefined) {
      if (!data.password || data.password.length < 8) {
        throw new BadRequestError('Password must be at least 8 characters');
      }
      patch.passwordHash = await hashPassword(data.password);
      patch.loginAttempts = 0;
      patch.lockedUntil = null;
    }

    if (Object.keys(patch).length > 0) {
      await User.findByIdAndUpdate(staffId, { $set: patch }, { runValidators: true });
    }
    if (data.password || data.isActive === false) {
      await Session.updateMany({ userId: staffId, isActive: true }, { $set: { isActive: false } });
    }

    let permissions: string[] | undefined;
    if (data.permissions !== undefined) {
      permissions = this.validateStaffPermissions(data.permissions);
      await UserPermission.deleteMany({ userId: staffId });
      if (permissions.length > 0) {
        await UserPermission.insertMany(permissions.map((permission) => ({ userId: staffId, permission })));
      }
    }

    const updated: any = await User.findById(staffId).lean();
    if (permissions === undefined) {
      const rows = await UserPermission.find({ userId: staffId }).lean();
      permissions = rows.map((r: any) => r.permission);
    }

    await auditService.record({
      action: AuditAction.USER_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'merchant_staff',
      resourceId: staffId,
      details: { merchantId, changed: Object.keys(patch), permissions },
    });

    return this.sanitizeStaff(updated, permissions);
  }

  async deleteStaff(merchantId: string, staffId: string, actor: AuthUser) {
    const user = await User.findOne({ _id: staffId, merchantId, role: UserRole.MERCHANT_STAFF }).lean();
    if (!user) throw new NotFoundError('Staff member not found');

    await User.findByIdAndUpdate(staffId, { $set: { isActive: false } });
    await Session.updateMany({ userId: staffId, isActive: true }, { $set: { isActive: false } });
    await UserPermission.deleteMany({ userId: staffId });

    await auditService.record({
      action: AuditAction.USER_DELETED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'merchant_staff',
      resourceId: staffId,
      details: { merchantId },
    });
  }

  async deleteWebhook(id: string, webhookId: string) {
    const deleted = await Webhook.findOneAndDelete({ _id: webhookId, merchantId: id }).lean();
    if (!deleted) throw new NotFoundError('Webhook not found');
    await WebhookDelivery.deleteMany({ webhookId });
  }

  /**
   * Replay a historical delivery as a brand-new delivery record. The original
   * record is preserved for auditability; the new record is dispatched through
   * the normal webhook queue.
   */
  async replayWebhookDelivery(id: string, webhookId: string, deliveryId: string) {
    const webhook = await Webhook.findOne({ _id: webhookId, merchantId: id }).lean();
    if (!webhook) throw new NotFoundError('Webhook not found');
    if ((webhook as any).isActive === false) throw new BadRequestError('Webhook is disabled');

    const original = await WebhookDelivery.findOne({ _id: deliveryId, webhookId }).lean();
    if (!original) throw new NotFoundError('Webhook delivery not found');

    const replay = await WebhookDelivery.create({
      webhookId,
      event: (original as any).event,
      payload: (original as any).payload,
      status: 'PENDING',
      attempt: 0,
    });

    await enqueue(QueueName.WEBHOOK_DELIVERY, { deliveryId: String((replay as any)._id) });

    return {
      ...(replay as any).toObject(),
      id: (replay as any)._id,
      replayedFrom: deliveryId,
    };
  }

  async getWebhookDeliveries(id: string, webhookId: string, query: Record<string, any>) {
    const webhook = await Webhook.findOne({ _id: webhookId, merchantId: id }).lean();
    if (!webhook) throw new NotFoundError('Webhook not found');

    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { webhookId };
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      WebhookDelivery.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      WebhookDelivery.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }
}
