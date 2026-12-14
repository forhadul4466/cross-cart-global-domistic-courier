import { Rider, RiderWallet, RiderPerformance, RiderEarning, RiderAttendance, RiderWithdrawal, RiderWalletTransaction, RiderStatus, User, UserPermission, DeliveryAssignment, Hub, Parcel } from '@dbmodels/models/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { AuditAction, AuthUser, UserRole } from '@core/types/index.js';
import { NotFoundError, BadRequestError } from '@core/errors/index.js';
import { hashPassword } from '@core/security/encryption.js';
import { parsePagination, escapeRegex } from '@core/utils/helpers.js';
import { summarizeAttendance } from '@core/utils/attendance.js';
import { getRedis } from '@infra/cache/redis.js';
import { eventBus } from '@infra/event-bus/event-bus.js';
import { uploadFile, isCloudinaryConfigured } from '@infra/storage/cloudinary.js';
import mongoose from 'mongoose';

export class RiderService {
  async list(query: Record<string, any>, actor?: AuthUser) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { deletedAt: null };
    if (query.status) filter.status = query.status;
    // Hub actors are always pinned to their own hub; ADMIN/SUPER_ADMIN may filter freely.
    const isHubActor = !!actor && [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    if (isHubActor) {
      filter.hubId = actor!.hubId ?? '__none__';
    } else if (query.hubId) {
      filter.hubId = query.hubId;
    }
    if (query.isVerified !== undefined) filter.isVerified = query.isVerified === 'true';
    if (query.isActive !== undefined) filter.isActive = query.isActive === 'true';

    // District filter: matches the rider's home city, verified delivery area
    // or any serviced district, so ops can see all riders of a zone.
    if (query.district) {
      const term = escapeRegex(String(query.district).trim());
      filter.$or = [
        { district: { $regex: `^${term}$`, $options: 'i' } },
        { 'deliveryArea.districtName': { $regex: `^${term}$`, $options: 'i' } },
        { serviceDistricts: String(query.district).trim() },
      ];
    }

    if (query.search) {
      const term = escapeRegex(String(query.search));
      // Search by the linked user's name/email as well — the raw userId is
      // useless in a panel search box.
      const matchedUsers = await User.find({
        $or: [
          { fullName: { $regex: term, $options: 'i' } },
          { email: { $regex: term, $options: 'i' } },
          { phone: { $regex: term } },
        ],
      }).select('_id').lean();
      const userIds = (matchedUsers as any[]).map((u) => String(u._id));
      filter.$and = [
        {
          $or: [
            { phone: { $regex: term } },
            { userId: { $in: userIds } },
            { vehicleRegNo: { $regex: term, $options: 'i' } },
            { district: { $regex: term, $options: 'i' } },
          ],
        },
      ];
    }

    const [data, total] = await Promise.all([
      Rider.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).populate('userId', 'fullName phone email avatarUrl isActive').populate('hubId', 'name code').lean(),
      Rider.countDocuments(filter),
    ]);

    return {
      data: data.map((r: any) => ({
        ...r,
        id: r._id,
        user: r.userId ? { ...r.userId, id: (r.userId as any)._id } : null,
        hub: r.hubId ? { ...r.hubId, id: (r.hubId as any)._id } : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getById(id: string) {
    const rider = await Rider.findById(id)
      .populate('userId', 'fullName phone email avatarUrl isActive role')
      .populate('hubId', 'name code')
      .lean();
    if (!rider) throw new NotFoundError('Rider not found');

    const [performance, wallet, userPermissions] = await Promise.all([
      RiderPerformance.findOne({ riderId: id }).lean(),
      RiderWallet.findOne({ riderId: id }).lean(),
      (rider as any).userId
        ? UserPermission.find({ userId: (rider as any).userId }).select('permission').lean()
        : Promise.resolve([]),
    ]);

    return {
      ...rider,
      id: (rider as any)._id,
      user: (rider as any).userId
        ? {
            ...(rider as any).userId,
            id: ((rider as any).userId as any)._id,
            permissions: userPermissions.map((p: any) => p.permission),
          }
        : null,
      hub: (rider as any).hubId ? { ...(rider as any).hubId, id: ((rider as any).hubId as any)._id } : null,
      performance: performance ? { ...performance, id: (performance as any)._id } : null,
      wallet: wallet ? { ...wallet, id: (wallet as any)._id } : null,
    };
  }

  async create(data: any, actor: AuthUser) {
    const existing = await Rider.findOne({ phone: data.phone }).lean();
    if (existing) throw new BadRequestError('Phone already registered as rider');

    // Hub managers create riders under their OWN hub — a hub actor can never
    // register a rider into a different hub. Admins may pick any valid hub.
    const isHubActor = [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    if (isHubActor) {
      if (!actor.hubId) throw new BadRequestError('You are not assigned to a hub yet — ask an admin to assign you first');
      data.hubId = actor.hubId;
    }
    if (data.hubId) {
      const hub = await Hub.findById(data.hubId).lean();
      if (!hub) throw new BadRequestError('Selected hub does not exist');
    }

    const session = await mongoose.startSession();
    let rider: any;
    try {
      session.startTransaction();

      let userId = data.userId;
      if (data.user) {
        const phone = data.phone;
        const existingUser = await User.findOne({ phone }).lean();
        if (existingUser) throw new BadRequestError('Phone already in use by another account');
        const passwordHash = await hashPassword(data.user.password);
        const userDoc = await User.create([{
          fullName: data.user.fullName, phone, email: data.user.email || undefined,
          passwordHash, role: UserRole.RIDER,
        }], { session });
        userId = (userDoc[0] as any)._id;
      }
      if (!userId) throw new BadRequestError('userId or user credentials are required');

      const doc = await Rider.create([{
        userId,
        hubId: data.hubId,
        phone: data.phone,
        alternatePhone: data.alternatePhone,
        vehicleType: data.vehicleType,
        vehicleRegNo: data.vehicleRegNo,
        drivingLicense: data.drivingLicense,
        nidNumber: data.nidNumber,
        emergencyContact: data.emergencyContact,
        // Service area — drives city/zipcode based auto-assignment.
        division: data.division,
        district: data.district,
        thana: data.thana,
        area: data.area,
        deliveryArea: data.deliveryArea,
        serviceDistricts: data.serviceDistricts,
        preferredHubIds: data.preferredHubIds,
        shift: data.shift,
        maxDailyDeliveries: data.maxDailyDeliveries,
        deliveryRadiusKm: data.deliveryRadiusKm,
      }], { session });
      rider = (doc[0] as any).toObject();
      await RiderWallet.create([{ riderId: rider._id }], { session });
      await RiderPerformance.create([{
        riderId: rider._id,
        periodStart: new Date(),
        periodEnd: new Date(Date.now() + 30 * 24 * 3600 * 1000),
      }], { session });

      await session.commitTransaction();
    } finally {
      session.endSession();
    }

    return { ...rider, id: rider._id };
  }

  async update(id: string, data: any, actor?: AuthUser) {
    const rider = await Rider.findById(id).lean();
    if (!rider) throw new NotFoundError('Rider not found');
    // Sensitive fields such as isVerified / kycStatus / userId / rating /
    // earnings are managed by dedicated workflows, never by generic update.
    // Hub actors can never move a rider out of their own hub.
    const isHubActor = !!actor && [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    if (isHubActor) {
      if (!actor.hubId) throw new BadRequestError('You are not assigned to a hub yet — ask an admin to assign you first');
      data.hubId = actor.hubId;
    } else if (data.hubId !== undefined) {
      const hub = await Hub.findById(data.hubId).lean();
      if (!hub) throw new BadRequestError('Selected hub does not exist');
    }
    const allowed = [
      'hubId', 'alternatePhone', 'vehicleType', 'vehicleRegNo', 'drivingLicense',
      'emergencyContact', 'isActive', 'shift', 'maxDailyDeliveries',
      'deliveryRadiusKm', 'serviceDistricts', 'preferredHubIds', 'preferredPayoutMethod',
      'payoutDay', 'bKashNumber', 'nagadNumber', 'bankAccountHolder', 'bankName',
      'bankAccountNo', 'bankBranch', 'bankRoutingNo', 'deliveryArea',
      'division', 'district', 'thana', 'area',
    ];
    const patch: Record<string, any> = {};
    for (const field of allowed) {
      if (data[field] !== undefined) patch[field] = data[field];
    }
    const updated = await Rider.findByIdAndUpdate(id, { $set: patch }, { returnDocument: 'after', runValidators: true }).lean();
    return { ...updated, id: (updated as any)._id };
  }

  async remove(id: string) {
    const rider = await Rider.findById(id).lean();
    if (!rider) throw new NotFoundError('Rider not found');
    await Rider.findByIdAndUpdate(id, { $set: { isActive: false, deletedAt: new Date() } });
    if ((rider as any).userId) {
      await User.findByIdAndUpdate((rider as any).userId, { $set: { isActive: false, deletedAt: new Date() } }).lean();
    }
    return { id };
  }

  // ===== Rider self-service =====
  private async ensureRider(userId: string): Promise<any> {
    const user = await User.findById(userId).select('phone fullName').lean();
    if (!user) throw new NotFoundError('User account not found');

    const rider = await Rider.findOneAndUpdate(
      { userId },
      {
        $setOnInsert: {
          userId,
          phone: (user as any).phone,
          status: RiderStatus.OFFLINE,
          isVerified: false,
        },
      },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    return rider;
  }

  async resolveRiderId(userId: string) {
    const rider = await this.ensureRider(userId);
    return (rider as any)._id;
  }

  async getMe(userId: string) {
    await this.ensureRider(userId);
    const rider = await Rider.findOne({ userId })
      .populate('userId', 'fullName phone email avatarUrl isActive')
      .populate('hubId', 'name code')
      .lean();
    if (!rider) throw new NotFoundError('Rider profile not found for this account');

    const riderId = (rider as any)._id;
    const [performance, wallet] = await Promise.all([
      RiderPerformance.findOne({ riderId }).lean(),
      RiderWallet.findOne({ riderId }).lean(),
    ]);

    return {
      ...rider,
      id: riderId,
      user: (rider as any).userId ? { ...(rider as any).userId, id: ((rider as any).userId as any)._id } : null,
      hub: (rider as any).hubId ? { ...(rider as any).hubId, id: ((rider as any).hubId as any)._id } : null,
      performance: performance ? { ...performance, id: (performance as any)._id } : null,
      wallet: wallet ? { ...wallet, id: (wallet as any)._id } : null,
    };
  }

  async updateStatus(userId: string, status: string) {
    const allowed = Object.values(RiderStatus);
    if (!allowed.includes(status as any)) {
      throw new BadRequestError(`Invalid status. Allowed: ${allowed.join(', ')}`);
    }
    await this.ensureRider(userId);
    const rider = await Rider.findOneAndUpdate(
      { userId },
      { $set: { status } },
      { returnDocument: 'after' },
    ).lean();
    return { ...rider, id: (rider as any)._id };
  }

  async updateMe(userId: string, data: any) {
    const allowed = [
      'alternatePhone', 'vehicleType', 'vehicleRegNo', 'drivingLicense', 'nidNumber', 'dateOfBirth', 'emergencyContact',
      'profilePhoto', 'gender', 'bloodGroup', 'division', 'district', 'thana', 'area', 'permanentAddress',
      'deliveryArea',
      'nidPhoto', 'nidExpiry', 'licensePhoto', 'licenseExpiry',
      'vehicleBrand', 'vehicleModel', 'vehicleColor', 'vehiclePhoto', 'vehicleInsuranceExpiry',
      'helmetProvided', 'deliveryBagProvided',
      'bKashNumber', 'nagadNumber', 'bankAccountHolder', 'bankName', 'bankAccountNo', 'bankBranch', 'bankRoutingNo',
      'preferredPayoutMethod', 'payoutDay',
      'serviceDistricts', 'preferredHubIds',
      'shift', 'maxDailyDeliveries', 'deliveryRadiusKm',
    ];
    const update: Record<string, any> = {};
    for (const key of allowed) {
      if (data[key] !== undefined) update[key] = data[key];
    }
    await this.ensureRider(userId);

    const userUpdate: Record<string, any> = {};
    if (data.fullName !== undefined) userUpdate.fullName = data.fullName;
    if (data.email !== undefined) userUpdate.email = data.email;
    if (data.phone !== undefined) {
      userUpdate.phone = String(data.phone);
      // Keep the rider record in sync — the rider phone is used for
      // dispatch/SMS and must never lag behind the login number.
      update.phone = String(data.phone);
    }
    if (Object.keys(userUpdate).length > 0) {
      const user = await User.findById(userId).lean();
      if (!user) throw new NotFoundError('User account not found');
      if (userUpdate.phone && String(userUpdate.phone) !== String((user as any).phone)) {
        const conflict = await User.findOne({ phone: userUpdate.phone, _id: { $ne: (user as any)._id } }).lean();
        if (conflict) throw new BadRequestError('Phone already in use by another account');
      }
      await User.findByIdAndUpdate((user as any)._id, { $set: userUpdate });
    }

    if (Object.keys(update).length > 0) {
      await Rider.findOneAndUpdate({ userId }, { $set: update }).lean();
    }
    return this.getMe(userId);
  }

  async uploadDocument(
    userId: string,
    file: { buffer: Buffer; mimetype: string; originalname: string },
    documentType: string,
  ) {
    await this.ensureRider(userId);
    if (!isCloudinaryConfigured()) {
      throw new BadRequestError('File storage is not configured. Set CLOUDINARY_* env vars.');
    }
    if (documentType !== 'NID' && documentType !== 'LICENSE') {
      throw new BadRequestError('documentType must be NID or LICENSE');
    }
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedMimes.includes(file.mimetype)) {
      throw new BadRequestError('Only JPG, PNG or WEBP images are allowed');
    }
    const rider = await Rider.findOne({ userId }).lean();
    if (!rider) throw new NotFoundError('Rider profile not found for this account');

    const field = documentType === 'NID' ? 'nidPhoto' : 'licensePhoto';
    const publicId = `${(rider as any)._id}_${documentType.toLowerCase()}_${Date.now()}`;
    const { secureUrl } = await uploadFile(file.buffer, { folder: 'rider-documents', publicId });

    const update: Record<string, any> = { [field]: secureUrl, kycSubmittedAt: new Date() };
    if ((rider as any).kycStatus !== 'VERIFIED') update.kycStatus = 'SUBMITTED';
    await Rider.findOneAndUpdate({ userId }, { $set: update }).lean();
    return this.getMe(userId);
  }

  async uploadPhoto(
    userId: string,
    file: { buffer: Buffer; mimetype: string; originalname: string },
  ) {
    await this.ensureRider(userId);
    if (!isCloudinaryConfigured()) {
      throw new BadRequestError('File storage is not configured. Set CLOUDINARY_* env vars.');
    }
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedMimes.includes(file.mimetype)) {
      throw new BadRequestError('Only JPG, PNG or WEBP images are allowed');
    }
    const rider = await Rider.findOne({ userId }).lean();
    if (!rider) throw new NotFoundError('Rider profile not found for this account');

    const publicId = `${(rider as any)._id}_photo_${Date.now()}`;
    const { secureUrl } = await uploadFile(file.buffer, { folder: 'rider-photos', publicId });

    await Rider.findOneAndUpdate({ userId }, { $set: { profilePhoto: secureUrl } }).lean();
    await User.findByIdAndUpdate((rider as any).userId, { $set: { avatarUrl: secureUrl } }).lean();
    return this.getMe(userId);
  }

  async updateSettings(userId: string, settings: Record<string, any>) {
    await this.ensureRider(userId);
    const allowed = ['push', 'sound', 'vibrate', 'navigation', 'language', 'darkMode'];
    const update: Record<string, any> = {};
    for (const key of allowed) {
      if (settings[key] !== undefined) update[`settings.${key}`] = settings[key];
    }
    if (Object.keys(update).length === 0) throw new BadRequestError('No valid settings provided');

    const rider = await Rider.findOneAndUpdate({ userId }, { $set: update }, { returnDocument: 'after' }).lean();
    return { ...(rider as any).settings, id: (rider as any)._id };
  }

  async getWallet(userId: string) {
    const riderId = await this.resolveRiderId(userId);
    let wallet = await RiderWallet.findOne({ riderId }).lean();
    if (!wallet) {
      wallet = await RiderWallet.create({ riderId });
    }
    return { ...(wallet as any), id: (wallet as any)._id };
  }

  async withdraw(userId: string, data: { amount: number; method: string; account: string }) {
    const riderId = await this.resolveRiderId(userId);

    const amount = Number(data.amount);
    if (!amount || amount <= 0) throw new BadRequestError('Amount must be greater than 0');
    if (!data.method || !data.account) throw new BadRequestError('Withdrawal method and account are required');

    const wallet = await RiderWallet.findOne({ riderId }).lean();
    const balance = Number((wallet as any)?.balance ?? 0);

    // Reserve funds for pending requests so a rider cannot submit multiple
    // withdrawals that together exceed the wallet balance.
    const pending = await RiderWithdrawal.aggregate([
      { $match: { riderId, status: 'PENDING' } },
      { $group: { _id: null, total: { $sum: '$amount' } } },
    ]);
    const pendingTotal = Number(pending[0]?.total ?? 0);
    const availableToWithdraw = Math.max(0, balance - pendingTotal);
    if (amount > availableToWithdraw) {
      throw new BadRequestError(
        `Insufficient available balance. Available: ${availableToWithdraw}${pendingTotal > 0 ? ` (${pendingTotal} already pending)` : ''}`,
      );
    }

    const doc = await RiderWithdrawal.create({
      riderId,
      amount,
      method: String(data.method).toUpperCase(),
      account: data.account,
      status: 'PENDING',
    });
    const withdrawal = (doc as any).toObject();

    if (wallet) {
      await RiderWalletTransaction.create({
        walletId: (wallet as any)._id,
        type: 'WITHDRAWAL_PENDING',
        amount: -amount,
        balanceAfter: balance,
        reference: (withdrawal as any)._id,
        description: `Withdrawal request via ${data.method}`,
        status: 'PENDING',
      });
    }

    return { ...withdrawal, id: (withdrawal as any)._id };
  }

  async getWithdrawals(userId: string, query: Record<string, any>) {
    const riderId = await this.resolveRiderId(userId);
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { riderId };
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      RiderWithdrawal.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      RiderWithdrawal.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async listAllWithdrawals(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      RiderWithdrawal.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      RiderWithdrawal.countDocuments(filter),
    ]);

    const riderIds = [...new Set(data.map((d: any) => d.riderId))];
    const riders = await Rider.find({ _id: { $in: riderIds } }).select('userId phone').lean();
    const userIds = riders.map((r: any) => r.userId);
    const users = await User.find({ _id: { $in: userIds } }).select('fullName phone').lean();
    const userMap: Record<string, any> = {};
    for (const u of users) userMap[(u as any)._id] = u;
    const riderMap: Record<string, any> = {};
    for (const r of riders) {
      riderMap[(r as any)._id] = {
        id: (r as any)._id,
        name: userMap[r.userId] ? (userMap[r.userId] as any).fullName : (r as any).phone,
        phone: (r as any).phone,
      };
    }

    return {
      data: data.map((d: any) => ({
        ...d,
        id: d._id,
        rider: riderMap[d.riderId] ? { id: (riderMap[d.riderId] as any)._id, name: (riderMap[d.riderId] as any).name, phone: (riderMap[d.riderId] as any).phone } : null,
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getWithdrawalById(id: string) {
    const doc = await RiderWithdrawal.findById(id).lean();
    if (!doc) throw new NotFoundError('Withdrawal not found');

    const rider = await Rider.findById((doc as any).riderId).select('userId phone hubId').lean();
    let riderInfo: any = null;
    if (rider) {
      const user = await User.findById((rider as any).userId).select('fullName phone').lean();
      riderInfo = {
        id: (rider as any)._id,
        name: user ? (user as any).fullName : (rider as any).phone,
        phone: (rider as any).phone,
      };
    }

    return { ...doc, id: (doc as any)._id, rider: riderInfo };
  }

  async approveWithdrawal(id: string, actor: AuthUser) {
    // ONE transaction: atomically claim the PENDING withdrawal, debit the
    // rider wallet with a balance guard, and update the ledger. A crash or a
    // concurrent approver can never double-debit: the claim, the debit and
    // the status flip all commit together or not at all.
    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      // 1. Claim first: only a PENDING row can be approved.
      const claimed = await RiderWithdrawal.findOneAndUpdate(
        { _id: id, status: 'PENDING' },
        { $set: { status: 'APPROVED', processedBy: actor.id, processedAt: new Date() } },
        { returnDocument: 'after', session },
      ).lean();
      if (!claimed) {
        const exists = await RiderWithdrawal.findById(id).session(session).lean();
        if (!exists) throw new NotFoundError('Withdrawal not found');
        throw new BadRequestError('Only pending withdrawals can be approved');
      }

      const riderId = String((claimed as any).riderId);
      const amount = Number((claimed as any).amount) || 0;

      // 2. Guarded atomic debit ($inc, never $set balances): the balance
      // filter makes an overdraft impossible even under concurrency.
      // No upsert here: a missing wallet has no funds to debit, so it must
      // fail (upserting would seed the new wallet with a negative balance).
      const wallet = await RiderWallet.findOneAndUpdate(
        { riderId, balance: { $gte: amount } },
        {
          $inc: { balance: -amount, totalWithdrawn: amount },
          $set: { lastTransactionAt: new Date() },
        },
        { session, returnDocument: 'after' },
      ).lean();
      if (!wallet) {
        const current = await RiderWallet.findOne({ riderId }).session(session).lean();
        const available = Number((current as any)?.balance || 0);
        throw new BadRequestError(`Insufficient rider balance. Available: ${available}`);
      }

      // 3. Flip the pending ledger rows to APPROVED with the real balance.
      const ledgerUpdate = await RiderWalletTransaction.updateMany(
        { reference: String((claimed as any)._id), type: 'WITHDRAWAL_PENDING' },
        { $set: { status: 'APPROVED', balanceAfter: Number((wallet as any).balance) } },
        { session },
      );

      // Legacy withdrawals created before the pending-ledger flow carry no
      // WITHDRAWAL_PENDING row — write the debit row now so the wallet ledger
      // always reconciles with the debit above.
      if (ledgerUpdate.modifiedCount === 0) {
        await RiderWalletTransaction.create([{
          walletId: (wallet as any)._id,
          type: 'WITHDRAWAL',
          amount: -amount,
          balanceAfter: Number((wallet as any).balance),
          reference: String((claimed as any)._id),
          description: 'Withdrawal approved (ledger row backfilled)',
          status: 'COMPLETED',
        }], { session });
      }

      await session.commitTransaction();

      await auditService.record({
        action: AuditAction.PAYOUT_APPROVED, actorId: actor.id, actorRole: actor.role,
        resourceType: 'rider_withdrawal', resourceId: id,
        details: { amount, balanceAfter: Number((wallet as any).balance) },
      });

      return { ...(claimed as any), id: (claimed as any)._id };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      await session.endSession();
    }
  }

  async rejectWithdrawal(id: string, data: { note?: string }, actor: AuthUser) {
    // Conditioned claim: only a PENDING row can be rejected, and the ledger
    // rows are only touched after the claim succeeds.
    const session = await mongoose.startSession();
    try {
      session.startTransaction();

      const updated = await RiderWithdrawal.findOneAndUpdate(
        { _id: id, status: 'PENDING' },
        { $set: { status: 'REJECTED', note: data.note, processedBy: actor.id, processedAt: new Date() } },
        { returnDocument: 'after', session },
      ).lean();
      if (!updated) {
        const exists = await RiderWithdrawal.findById(id).session(session).lean();
        if (!exists) throw new NotFoundError('Withdrawal not found');
        throw new BadRequestError('Only pending withdrawals can be rejected');
      }

      await RiderWalletTransaction.updateMany(
        { reference: String((updated as any)._id), type: 'WITHDRAWAL_PENDING' },
        { $set: { status: 'REJECTED' } },
        { session },
      );

      await session.commitTransaction();

      await auditService.record({
        action: AuditAction.PAYOUT_REJECTED, actorId: actor.id, actorRole: actor.role,
        resourceType: 'rider_withdrawal', resourceId: id,
        details: { note: data.note ?? null },
      });

      return { ...updated, id: (updated as any)._id };
    } catch (error) {
      await session.abortTransaction().catch(() => undefined);
      throw error;
    } finally {
      await session.endSession();
    }
  }

  async processWithdrawal(id: string, actor: AuthUser) {
    // Conditioned claim: only an APPROVED row can be processed, exactly once.
    const updated = await RiderWithdrawal.findOneAndUpdate(
      { _id: id, status: 'APPROVED' },
      { $set: { status: 'PROCESSED', processedBy: actor.id, processedAt: new Date() } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) {
      const exists = await RiderWithdrawal.findById(id).lean();
      if (!exists) throw new NotFoundError('Withdrawal not found');
      throw new BadRequestError('Only approved withdrawals can be processed');
    }

    await auditService.record({
      action: AuditAction.PAYOUT_PROCESSED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'rider_withdrawal', resourceId: id,
    });

    return { ...updated, id: (updated as any)._id };
  }

  async verify(id: string, actor: AuthUser) {
    const rider = await Rider.findById(id).lean();
    if (!rider) throw new NotFoundError('Rider not found');

    const updated = await Rider.findByIdAndUpdate(id, {
      $set: { isVerified: true, verifiedAt: new Date(), kycStatus: 'VERIFIED', backgroundCheckStatus: 'CLEARED' },
    }, { returnDocument: 'after' }).lean();

    await auditService.record({
      action: AuditAction.RIDER_VERIFIED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'rider', resourceId: id,
    });

    return { ...updated, id: (updated as any)._id };
  }

  async reject(id: string, data: { reason?: string }, actor: AuthUser) {
    const rider = await Rider.findById(id).lean();
    if (!rider) throw new NotFoundError('Rider not found');
    if (rider.isVerified) throw new BadRequestError('Verified riders cannot be rejected');

    const updated = await Rider.findByIdAndUpdate(id, {
      $set: { isVerified: false, kycStatus: 'REJECTED', kycRejectedReason: data.reason },
    }, { returnDocument: 'after' }).lean();

    await auditService.record({
      action: AuditAction.RIDER_REJECTED, actorId: actor.id, actorRole: actor.role,
      resourceType: 'rider', resourceId: id,
      details: { reason: data.reason },
    });

    return { ...updated, id: (updated as any)._id };
  }

  async getPerformance(id: string) {
    const perf = await RiderPerformance.findOne({ riderId: id }).lean();
    if (perf) {
      const successRate = Number((perf as any).totalDeliveries) > 0
        ? Math.round((Number((perf as any).successfulDeliveries || 0) / Number((perf as any).totalDeliveries)) * 100)
        : 0;
      return { ...perf, id: (perf as any)._id, successRate };
    }

    // Older riders may not have a performance row yet. Derive the counters
    // from their delivery assignments instead of failing the dashboard.
    const [rider, totalDeliveries, successfulDeliveries, failedDeliveries] = await Promise.all([
      Rider.findById(id).select('rating').lean(),
      DeliveryAssignment.countDocuments({ riderId: id }),
      DeliveryAssignment.countDocuments({ riderId: id, status: 'DELIVERED' }),
      DeliveryAssignment.countDocuments({ riderId: id, status: { $in: ['FAILED', 'FAILED_DELIVERY'] } }),
    ]);
    const successRate = totalDeliveries > 0 ? Math.round((successfulDeliveries / totalDeliveries) * 100) : 0;
    return {
      riderId: id,
      totalDeliveries,
      successfulDeliveries,
      failedDeliveries,
      onTimeRate: successRate,
      successRate,
      avgDeliveryTimeMin: 0,
      rating: Number((rider as any)?.rating ?? 0),
      totalDistance: 0,
      totalEarnings: 0,
    };
  }

  async getEarnings(id: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { riderId: id };
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      RiderEarning.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).lean(),
      RiderEarning.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async updateLocation(id: string, data: { latitude: number; longitude: number }) {
    const now = new Date();
    const rider: any = await Rider.findByIdAndUpdate(
      id,
      { $set: { currentLatitude: data.latitude, currentLongitude: data.longitude, lastLocationUpdate: now } },
      { returnDocument: 'after' },
    ).lean();

    const key = `rider:location:${id}`;
    await getRedis().setex(key, 30, JSON.stringify({ latitude: data.latitude, longitude: data.longitude, updatedAt: now }));

    // Broadcast to the parcel room (live customer/merchant map) and hub room
    // (dispatch fleet map) without waiting for the next socket poll.
    try {
      const assignment: any = await DeliveryAssignment.findOne({
        riderId: id,
        status: { $in: ['ASSIGNED', 'IN_TRANSIT'] },
      })
        .select('parcelId')
        .lean();
      const parcel: any = assignment?.parcelId
        ? await Parcel.findById(assignment.parcelId).select('trackingNumber merchantId currentHubId').lean()
        : null;
      eventBus.publish({
        eventName: 'rider.location.updated',
        aggregateId: id,
        aggregateType: 'rider',
        payload: {
          riderId: id,
          riderName: rider?.name ?? null,
          riderPhone: rider?.phone ?? null,
          latitude: data.latitude,
          longitude: data.longitude,
          updatedAt: now,
          hubId: parcel?.currentHubId ?? rider?.hubId ?? null,
          merchantId: parcel?.merchantId ?? null,
          trackingNumber: parcel?.trackingNumber ?? null,
        },
        occurredAt: now,
      });
    } catch {
      // location persistence must never fail because a socket broadcast failed
    }

    return { latitude: data.latitude, longitude: data.longitude };
  }

  async getHeatmap(query: Record<string, any>, actor?: AuthUser) {
    const filter: Record<string, any> = { status: { $ne: 'OFFLINE' } };
    const isHubActor = !!actor && [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR].includes(actor.role);
    // Hub actors are always pinned to their own hub — never another hub's riders.
    if (isHubActor) {
      filter.hubId = actor!.hubId ?? '__none__';
    } else if (query.hubId) {
      filter.hubId = query.hubId;
    }
    if (query.district) filter['deliveryArea.district'] = query.district;

    const riders = await Rider.find(filter)
      .select('userId phone status currentLatitude currentLongitude lastLocationUpdate')
      .populate({ path: 'userId', select: 'fullName avatarUrl' })
      .lean();

    return riders
      .filter((r: any) => Number.isFinite(Number(r.currentLatitude)) && Number.isFinite(Number(r.currentLongitude)))
      .map((r: any) => {
        const user = r.userId && typeof r.userId === 'object' ? r.userId : null;
        return {
          id: r._id,
          riderId: r._id,
          name: user?.fullName ?? null,
          avatarUrl: user?.avatarUrl ?? null,
          phone: r.phone ?? null,
          status: r.status,
          latitude: Number(r.currentLatitude),
          longitude: Number(r.currentLongitude),
          updatedAt: r.lastLocationUpdate ?? null,
        };
      });
  }

  private attendanceDay(input?: string | Date): Date {
    const day = input ? new Date(input) : new Date();
    if (Number.isNaN(day.getTime())) throw new BadRequestError('Invalid attendance date');
    day.setHours(0, 0, 0, 0);
    return day;
  }

  async checkIn(userId: string, data: { date?: string; location?: string; notes?: string }) {
    const riderId = await this.resolveRiderId(userId);
    const date = this.attendanceDay(data?.date);

    const existing = await RiderAttendance.findOne({ riderId, date }).lean();
    if (existing && (existing as any).checkIn) {
      throw new BadRequestError('Already checked in for this date');
    }

    try {
      const doc = await RiderAttendance.findOneAndUpdate(
        { riderId, date },
        {
          $set: {
            checkIn: new Date(),
            status: 'PRESENT',
            locationCheckIn: data?.location,
            ...(data?.notes !== undefined ? { notes: data.notes } : {}),
          },
          $setOnInsert: { riderId, date },
        },
        { upsert: true, returnDocument: 'after', runValidators: true },
      ).lean();
      return { ...(doc as any), id: (doc as any)._id };
    } catch (error: any) {
      if (error?.code === 11000) throw new BadRequestError('Already checked in for this date');
      throw error;
    }
  }

  async checkOut(userId: string, data: { date?: string; location?: string; notes?: string }) {
    const riderId = await this.resolveRiderId(userId);
    const date = this.attendanceDay(data?.date);

    const record: any = await RiderAttendance.findOne({ riderId, date }).lean();
    if (!record || !record.checkIn) throw new BadRequestError('No check-in found for this date');
    if (record.checkOut) throw new BadRequestError('Already checked out for this date');

    const checkOut = new Date();
    const doc: any = await RiderAttendance.findOneAndUpdate(
      { _id: record._id, checkOut: { $exists: false } },
      {
        $set: {
          checkOut,
          status: 'PRESENT',
          ...(data?.location !== undefined ? { locationCheckOut: data.location } : {}),
          ...(data?.notes !== undefined ? { notes: data.notes } : {}),
        },
      },
      { returnDocument: 'after' },
    ).lean();
    if (!doc) throw new BadRequestError('Attendance was already updated');

    const workedMinutes = Math.max(0, Math.round((checkOut.getTime() - new Date(doc.checkIn).getTime()) / 60000));
    return { ...doc, id: doc._id, workedMinutes };
  }

  async getMyAttendance(userId: string, query: Record<string, any>) {
    const riderId = await this.resolveRiderId(userId);
    return this.getAttendance(riderId, query);
  }

  async getMyAttendanceSummary(userId: string, query: Record<string, any>) {
    const riderId = await this.resolveRiderId(userId);
    const now = new Date();
    const from = query.fromDate ? new Date(query.fromDate) : new Date(now.getFullYear(), now.getMonth(), 1);
    const to = query.toDate ? new Date(query.toDate) : now;
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new BadRequestError('Invalid date range');
    }

    const records = (await RiderAttendance.find({
      riderId,
      date: { $gte: from, $lte: to },
    }).sort({ date: 1 }).lean()) as any[];

    return { riderId, from, to, ...summarizeAttendance(records, from, to) };
  }

  async getAttendance(id: string, query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = { riderId: id };
    if (query.fromDate) filter.date = { $gte: new Date(query.fromDate) };
    if (query.toDate) filter.date = { ...filter.date, $lte: new Date(query.toDate) };

    const [data, total] = await Promise.all([
      RiderAttendance.find(filter).skip(skip).limit(limit).sort({ date: -1 }).lean(),
      RiderAttendance.countDocuments(filter),
    ]);

    return {
      data: data.map((d: any) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }
}
