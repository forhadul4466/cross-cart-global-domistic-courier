import {
  User,
  Session,
  LoginHistory,
  Otp,
  UserPermission,
  UserDevice,
  Merchant,
  MerchantWallet,
  MerchantStaff,
  MerchantStore,
  CustomerAddress,
  Notification,
  UploadedFile,
  Rider,
  SystemConfig,
} from '@dbmodels/models/index.js';
import { config } from '@config/index.js';
import { getRedis } from '@infra/cache/redis.js';
import { BadRequestError, UnauthorizedError, NotFoundError, AppError } from '@core/errors/index.js';
import { hashPassword, verifyPassword, generateOtp } from '@core/security/encryption.js';
import { revokeUserAccess } from '@core/security/revoked-users.js';
import { auditService } from '@core/audit/audit.service.js';
import { removeStoredFile } from '@infra/storage/file-storage.js';
import { AuditAction, UserRole, JwtPayload } from '@core/types/index.js';
import { baseRolePermissions, getRoleAssignmentPermissions } from '@core/utils/effective-access.js';
import { phoneSearchVariants, normalizeBdPhone } from '@core/utils/helpers.js';
import { TwoFactorService } from './auth-2fa.service.js';
import { DeviceToken } from '@modules/sms/models/device-token.model.js';
import { FastifyInstance } from 'fastify';
import { v4 as uuid } from 'uuid';
/**
 * Explicit public projection of a user document. Never spread a raw user
 * document into a response: it carries passwordHash, 2FA secrets and
 * recovery-code hashes.
 */
function publicUserFields(user: any) {
  if (!user) return null;
  return {
    id: user._id,
    fullName: user.fullName,
    phone: user.phone,
    email: user.email ?? null,
    role: user.role,
    isActive: user.isActive,
    isVerified: user.isVerified,
    merchantId: user.merchantId ?? null,
    hubId: user.hubId ?? null,
    pickupShopId: user.pickupShopId ?? null,
    organizationId: user.organizationId ?? null,
    franchiseId: user.franchiseId ?? null,
    branchId: user.branchId ?? null,
    scope: user.scope ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

const twoFactorService = new TwoFactorService();

export class AuthService {
  private get jwt() {
    return (globalThis as any).__fastify?.jwt;
  }

  private async permissionsForUser(user: any): Promise<string[]> {
    const permissions = baseRolePermissions(user.role);
    for (const permission of await getRoleAssignmentPermissions(user._id)) {
      if (!permissions.includes(permission)) permissions.push(permission);
    }
    // Direct per-user grants preserve legacy merchant-staff scopes.
    const userPerms = await UserPermission.find({ userId: user._id }).lean();
    for (const p of userPerms as any[]) {
      if (!permissions.includes(p.permission)) permissions.push(p.permission);
    }
    return permissions;
  }

  async login(
    data: { phone: string; password: string; totpCode?: string; recoveryCode?: string; deviceInfo?: string; geoLocation?: string },
    meta: { ip: string; userAgent?: string },
  ) {
    const identifier = (data.phone || '').trim();
    const user = await User.findOne({
      $or: [{ phone: { $in: phoneSearchVariants(identifier) } }, { email: identifier }],
    }).lean();
    if (!user) {
      throw new UnauthorizedError('Invalid credentials');
    }

    if (!user.isActive) {
      throw new UnauthorizedError('Account is deactivated');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedError('Account is locked. Try again later');
    }

    if (user.loginAttempts >= 5) {
      await User.findByIdAndUpdate(user._id, {
        $set: { lockedUntil: new Date(Date.now() + 30 * 60 * 1000), loginAttempts: 0 },
      });
      throw new UnauthorizedError('Account locked due to too many attempts');
    }

    const valid = await verifyPassword(data.password, user.passwordHash!);
    if (!valid) {
      await User.findByIdAndUpdate(user._id, { $inc: { loginAttempts: 1 } });
      await auditService.record({
        action: AuditAction.LOGIN,
        actorId: user._id,
        actorRole: user.role as unknown as UserRole,
        resourceType: 'auth',
        resourceId: user._id,
        details: { status: 'failed', reason: 'invalid_password' },
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
      });
      throw new UnauthorizedError('Invalid credentials');
    }

    // TOTP two-factor challenge: only for accounts that enabled 2FA.
    // Users without 2FA are completely unaffected (backward compatible).
    let usedRecoveryCode = false;
    if (user.twoFactorEnabled === true) {
      const totpCode = data.totpCode?.trim();
      const recoveryCode = data.recoveryCode?.trim();
      if (!totpCode && !recoveryCode) {
        // 428 Precondition Required signals the client that a TOTP code is
        // required to complete this login.
        throw new AppError('TWO_FACTOR_REQUIRED', 428, 'TWO_FACTOR_REQUIRED');
      }
      if (totpCode) {
        if (!twoFactorService.checkToken(user, totpCode)) {
          throw new BadRequestError('Invalid 2FA code');
        }
      } else {
        usedRecoveryCode = await twoFactorService.consumeRecoveryCode(String(user._id), recoveryCode as string);
        if (!usedRecoveryCode) {
          throw new BadRequestError('Invalid 2FA recovery code');
        }
      }
    }

    await User.findByIdAndUpdate(user._id, {
      $set: { loginAttempts: 0, lastLoginAt: new Date() },
    });

    const result = await this.issueTokens(user, { deviceInfo: data.deviceInfo, ip: meta.ip, userAgent: meta.userAgent, geoLocation: data.geoLocation });

    await auditService.record({
      action: AuditAction.LOGIN,
      actorId: user._id,
      actorRole: user.role as unknown as UserRole,
      resourceType: 'auth',
      resourceId: user._id,
      details: { status: 'success', ...(usedRecoveryCode ? { recoveryCodeUsed: true } : {}) },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });

    return result;
  }

  async register(data: {
    fullName: string;
    phone: string;
    email?: string;
    password: string;
    role?: UserRole;
    metadata?: Record<string, any>;
  }) {
    // Store the canonical BD form (+8801XXXXXXXXX) so `01712345678` and
    // `+8801712345678` can never become two separate accounts.
    const phone = normalizeBdPhone(data.phone);

    // Duplicate check must cover every spelling of the same number — the
    // login lookup searches by variants, registration has to match that.
    const existing = await User.findOne({ phone: { $in: phoneSearchVariants(phone) } }).lean();
    if (existing) {
      throw new BadRequestError('Phone number already registered');
    }

    if (data.email) {
      const emailExists = await User.findOne({ email: data.email }).lean();
      if (emailExists) {
        throw new BadRequestError('Email already registered');
      }
    }

    const passwordHash = await hashPassword(data.password);
    const role = data.role || UserRole.CUSTOMER;

    const doc = await User.create({
      fullName: data.fullName,
      phone,
      email: data.email,
      passwordHash,
      role,
    });
    const user = (doc as any).toObject();

    let merchantId: string | undefined;
    if (role === UserRole.MERCHANT) {
      try {
        const md = data.metadata || {};
        const merchant = await Merchant.create({
          companyName: md.companyName || `${data.fullName}'s Store`,
          tradeName: md.tradeName,
          businessType: md.businessType,
          email: data.email || md.email,
          phone,
          address: md.address,
          city: md.city || 'Dhaka',
          district: md.district || 'Dhaka',
          division: md.division || 'Dhaka',
          postalCode: md.postalCode,
          deliveryArea: md.deliveryArea,
          registrationNumber: `MR-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        });

        const m = (merchant as any).toObject();
        merchantId = m._id;
        await MerchantWallet.create({ merchantId });
        await User.findByIdAndUpdate(user._id, { $set: { merchantId } });
        user.merchantId = merchantId;
      } catch (err: any) {
        await User.findByIdAndDelete(user._id).catch(() => {});
        throw err;
      }
    }

    await auditService.record({
      action: AuditAction.USER_CREATED,
      actorId: user._id,
      actorRole: user.role as unknown as UserRole,
      resourceType: 'user',
      resourceId: user._id,
    });

    // Kick off email verification when an address was provided.
    if (user.email) {
      try {
        await this.sendVerificationEmail(user._id);
      } catch (err: any) {
        // Non-fatal: the account is created; verification can be re-sent later.
        console.warn('Verification email dispatch failed:', err?.message);
      }
    }

    return { id: user._id, fullName: user.fullName, phone: user.phone, role: user.role, merchantId };
  }

  // ============================================
  // EMAIL VERIFICATION
  // ============================================

  /**
   * Generate a single-use verification token and email the confirmation link.
   * The token expires after 24 hours.
   */
  async sendVerificationEmail(userId: string): Promise<{ sent: boolean; reason?: string }> {
    const user = await User.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found');
    if (!user.email) throw new BadRequestError('User has no email address');
    if (user.emailVerifiedAt) return { sent: false, reason: 'ALREADY_VERIFIED' };

    const token = uuid().replace(/-/g, '');
    const expires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h

    await User.updateOne(
      { _id: userId },
      { $set: { emailVerificationToken: token, emailVerificationExpires: expires } },
    );

    const base = config.publicBaseUrl;
    const link = `${base}/verify-email?token=${token}`;

    const { sendEmail, buildEmailHtml } = await import('@infra/mail/email.js');
    const html = buildEmailHtml(
      'Verify your email address',
      `
        <h2>Verify your email</h2>
        <p>Hi ${user.fullName || 'there'},</p>
        <p>Confirm your email address for Cross Cart Local Courier by clicking the button below.</p>
        <p style="text-align:center; margin: 28px 0;">
          <a href="${link}" style="background:#2563eb; color:#fff; padding:12px 24px; border-radius:6px; text-decoration:none;">Verify email</a>
        </p>
        <p>Or copy this link: <br><code>${link}</code></p>
        <p>This link expires in 24 hours. If you didn't create this account, you can safely ignore this email.</p>
      `,
    );

    const result = await sendEmail({
      to: user.email,
      subject: 'Verify your email — Cross Cart Local Courier',
      html,
    });

    return result;
  }

  /**
   * Confirm an email address from the emailed token.
   */
  async verifyEmail(token: string): Promise<{ verified: boolean }> {
    if (!token) throw new BadRequestError('Verification token is required');

    const user = await User.findOne({ emailVerificationToken: token }).lean();
    if (!user) throw new BadRequestError('Invalid or expired verification token');

    if (user.emailVerificationExpires && user.emailVerificationExpires.getTime() < Date.now()) {
      throw new BadRequestError('Verification token has expired. Request a new one.');
    }

    await User.updateOne(
      { _id: user._id },
      {
        $set: { isVerified: true, emailVerifiedAt: new Date() },
        $unset: { emailVerificationToken: '', emailVerificationExpires: '' },
      },
    );

    return { verified: true };
  }

  /**
   * Re-send a verification email to the given identifier (email or phone).
   */
  async resendVerification(identifier: string): Promise<{ sent: boolean; reason?: string }> {
    const user = await User.findOne({
      $or: [{ email: identifier }, { phone: identifier }],
    }).lean();
    if (!user) throw new NotFoundError('User not found');

    return this.sendVerificationEmail(user._id);
  }

  async refresh(refreshToken: string) {
    const session = await Session.findOne({ refreshToken, isActive: true }).populate('userId').lean();
    if (!session || session.expiresAt < new Date()) {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    const user = (session as any).userId;
    if (!user || user.isActive === false) {
      throw new UnauthorizedError('Account is inactive');
    }
    const permissions = await this.permissionsForUser(user);
    const sessionRole = user.role as unknown as UserRole;
    const payload: JwtPayload = {
      sub: user._id,
      role: sessionRole,
      merchantId: user.merchantId || undefined,
      hubId: user.hubId || undefined,
      pickupShopId: user.pickupShopId || undefined,
      organizationId: user.organizationId || undefined,
      franchiseId: user.franchiseId || undefined,
      branchId: user.branchId || undefined,
      scope: user.scope || undefined,
      permissions,
    };

    const newAccessToken = await this.signAccessToken(payload);
    const newRefreshToken = uuid();

    await Session.findByIdAndUpdate(session._id, {
      $set: {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        lastActivity: new Date(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
  }

  async logout(userId: string, role: string, token: string): Promise<void> {
    await Session.updateMany(
      { userId, accessToken: token },
      { $set: { isActive: false } },
    );

    await auditService.record({
      action: AuditAction.LOGOUT,
      actorId: userId,
      actorRole: role || 'UNKNOWN',
      resourceType: 'auth',
      resourceId: userId,
    });
  }

  /**
   * Delete the user's stored profile/KYC uploads before marking their metadata
   * deleted. Storage failures are logged and do not block the closure: the
   * login is already unusable at this point and the file names are unguessable,
   * but they should not keep a live PII copy.
   */
  private async purgeUploadedFiles(userId: string): Promise<void> {
    // Profile and KYC documents belong to the person. Delivery proofs and
    // support attachments are transaction records and are retained with the
    // parcel/ticket, like the financial records.
    const purposes = ['AVATAR', 'LOGO', 'PROFILE_PHOTO', 'VEHICLE_PHOTO', 'DOCUMENT'];
    const files = (await UploadedFile.find({
      ownerId: userId,
      status: { $ne: 'DELETED' },
      purpose: { $in: purposes },
    })
      .select('storage publicId resourceType')
      .lean()) as any[];
    if (files.length === 0) return;

    await Promise.all(
      files.map(async (file) => {
        try {
          await removeStoredFile({
            storage: file.storage === 'LOCAL' ? 'LOCAL' : 'CLOUDINARY',
            publicId: file.publicId,
            resourceType: file.resourceType || 'image',
          });
        } catch (error: any) {
          // eslint-disable-next-line no-console
          console.warn('[auth] Uploaded file purge failed during account deletion:', error?.message);
        }
      }),
    );

    await UploadedFile.updateMany(
      { ownerId: userId, purpose: { $in: purposes } },
      { $set: { status: 'DELETED', deletedAt: new Date(), deletedById: userId } },
    );
  }

  /**
   * Scrub the personal profile attached to a deleted login. Rider KYC/bank
   * details and merchant business details live outside the User document, so
   * anonymizing only the login would leave the NID, licence, photos and payout
   * accounts behind. Parcels, wallets, settlements and audit records keep their
   * immutable references; only the identifying profile fields are removed.
   */
  private async scrubProfiles(user: { id: string; role?: string; merchantId?: string }): Promise<void> {
    const now = new Date();
    const deletedPhone = `deleted-${user.id}`;

    const rider = (await Rider.findOne({ userId: user.id }).select('_id').lean()) as any;
    if (rider) {
      await Rider.updateOne(
        { _id: rider._id },
        {
          $set: {
            phone: deletedPhone,
            isActive: false,
            status: 'OFFLINE',
            isVerified: false,
            deletedAt: now,
          },
          $unset: {
            alternatePhone: 1,
            drivingLicense: 1,
            nidNumber: 1,
            dateOfBirth: 1,
            emergencyContact: 1,
            currentLatitude: 1,
            currentLongitude: 1,
            lastLocationUpdate: 1,
            profilePhoto: 1,
            gender: 1,
            bloodGroup: 1,
            permanentAddress: 1,
            division: 1,
            district: 1,
            thana: 1,
            area: 1,
            deliveryArea: 1,
            nidPhoto: 1,
            nidExpiry: 1,
            licensePhoto: 1,
            licenseExpiry: 1,
            vehicleRegNo: 1,
            vehiclePhoto: 1,
            vehicleBrand: 1,
            vehicleModel: 1,
            vehicleColor: 1,
            bKashNumber: 1,
            nagadNumber: 1,
            bankAccountHolder: 1,
            bankName: 1,
            bankAccountNo: 1,
            bankBranch: 1,
            bankRoutingNo: 1,
            preferredPayoutMethod: 1,
            payoutDay: 1,
            serviceDistricts: 1,
            preferredHubIds: 1,
          },
        },
      );
    }

    // Only the merchant owner's login owns the business profile. A
    // MERCHANT_STAFF login also carries merchantId but must not scrub the
    // merchant's details or stores when that staff member closes their account.
    if (user.role !== UserRole.MERCHANT || !user.merchantId) return;

    await Merchant.updateOne(
      { _id: user.merchantId },
      {
        $set: {
          companyName: 'Deleted merchant',
          registrationNumber: `deleted-${user.merchantId}`,
          phone: deletedPhone,
          city: 'N/A',
          district: 'N/A',
          division: 'N/A',
          isActive: false,
          deletedAt: now,
        },
        $unset: {
          tradeName: 1,
          businessType: 1,
          taxId: 1,
          website: 1,
          email: 1,
          alternatePhone: 1,
          logo: 1,
          address: 1,
          postalCode: 1,
          googleMapsLink: 1,
          latitude: 1,
          longitude: 1,
          deliveryArea: 1,
        },
      },
    );

    await MerchantStore.updateMany(
      { merchantId: user.merchantId },
      {
        $set: {
          name: 'Deleted store',
          phone: deletedPhone,
          address: 'N/A',
          city: 'N/A',
          district: 'N/A',
          division: 'N/A',
          isActive: false,
          isDefault: false,
          deletedAt: now,
        },
        $unset: {
          contactName: 1,
          alternatePhone: 1,
          postalCode: 1,
          latitude: 1,
          longitude: 1,
          googleMapsLink: 1,
          deliveryArea: 1,
        },
      },
    );
  }

  /**
   * Self-service account closure (app-store requirement). The login is
   * deactivated immediately, every session and push token is revoked, the
   * attached rider/merchant/customer profiles are scrubbed, and uploaded KYC
   * and avatar files are removed. Financial, parcel and audit records keep
   * their immutable `userId` reference but no personal data remains.
   */
  async deleteAccount(userId: string, context: { ip?: string; userAgent?: string } = {}): Promise<void> {
    const user = (await User.findById(userId).select('phone email role deletedAt merchantId').lean()) as any;
    if (!user) throw new NotFoundError('User not found');
    if (user.deletedAt) {
      await revokeUserAccess(userId);
      return; // Idempotent: a retried request succeeds.
    }

    const deletedPhone = `deleted-${userId}`;
    await revokeUserAccess(userId);

    await Promise.all([
      Session.updateMany({ userId }, { $set: { isActive: false } }),
      DeviceToken.deleteMany({ userId }),
      UserDevice.deleteMany({ userId }),
      UserPermission.deleteMany({ userId }),
      CustomerAddress.deleteMany({ userId }),
      Notification.deleteMany({ userId }),
      MerchantStaff.updateMany({ userId }, { $set: { isActive: false, permissions: [] } }),
      Otp.deleteMany({ identifier: { $in: [user.phone, user.email].filter(Boolean) } }),
      this.scrubProfiles({ id: userId, role: user.role, merchantId: user.merchantId }),
      this.purgeUploadedFiles(userId),
    ]);

    await User.updateOne(
      { _id: userId },
      {
        $set: {
          isActive: false,
          deletedAt: new Date(),
          fullName: 'Deleted account',
          phone: deletedPhone,
          twoFactorEnabled: false,
          twoFactorRecoveryCodes: [],
          notificationPreferences: { email: false, sms: false, push: false, whatsapp: false },
        },
        $unset: {
          email: 1,
          avatarUrl: 1,
          passwordHash: 1,
          twoFactorSecret: 1,
          emailVerificationToken: 1,
          emailVerificationExpires: 1,
        },
      },
    );

    await auditService.record({
      action: AuditAction.USER_DELETED,
      actorId: userId,
      actorRole: user.role || 'UNKNOWN',
      resourceType: 'user',
      resourceId: userId,
      details: { selfService: true },
      ipAddress: context.ip,
      userAgent: context.userAgent,
    });
  }

  async sendOtp(identifier: string, purpose: string): Promise<void> {
    const otp = generateOtp(config.otp.length);
    const ttlSeconds = config.otp.expirySeconds;
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    await getRedis().setex(`otp:${identifier}:${purpose}`, ttlSeconds, otp);

    await Otp.create({
      identifier,
      otp,
      purpose,
      attempts: 0,
      maxAttempts: config.otp.maxAttempts,
      expiresAt,
    });

    // Deliver the code: email when the identifier is an address, SMS otherwise.
    // Both channels console-fallback until provider credentials are configured.
    try {
      if (identifier.includes('@')) {
        const { sendEmail, buildEmailHtml } = await import('@infra/mail/email.js');
        const minutes = Math.round(ttlSeconds / 60);
        await sendEmail({
          to: identifier,
          subject: `Your verification code — Cross Cart Local Courier`,
          html: buildEmailHtml(
            'Your verification code',
            `<p>Use <strong>${otp}</strong> to complete ${purpose.toLowerCase()} on Cross Cart Local Courier.</p>
             <p>The code expires in ${minutes} minutes. If you didn't request it, you can safely ignore this message.</p>`,
          ),
        });
      } else {
        const { enqueue, QueueName } = await import('@infra/queue/job-queue.js');
        const minutes = Math.round(ttlSeconds / 60);
        await enqueue(QueueName.SMS, {
          to: identifier,
          message: `Cross Cart: your verification code is ${otp}. It expires in ${minutes} minutes.`,
        });
      }
    } catch (error: any) {
      // Delivery failures must never leak whether the identifier exists; the
      // code itself remains valid and can be re-requested.
      // eslint-disable-next-line no-console
      console.warn('[auth] OTP delivery failed:', error?.message);
    }
  }

  async verifyOtp(data: { identifier: string; otp: string; purpose: string }) {
    // Latest active OTP for this identifier + purpose. The DB is the source of
    // truth so verification keeps working when Redis is unavailable.
    const dbOtp = await Otp.findOne({
      identifier: data.identifier,
      purpose: data.purpose,
      isUsed: false,
      expiresAt: { $gte: new Date() },
    }).sort({ createdAt: -1 }).lean();

    if (!dbOtp) {
      throw new BadRequestError('Invalid or expired OTP');
    }

    // Brute-force protection: cap failed attempts per OTP.
    const maxAttempts = (dbOtp as any).maxAttempts || config.otp.maxAttempts;
    const attempts = (dbOtp as any).attempts || 0;
    if (attempts >= maxAttempts) {
      await Otp.updateOne({ _id: (dbOtp as any)._id }, { $set: { isUsed: true, usedAt: new Date() } });
      throw new BadRequestError('OTP attempt limit exceeded, please request a new code');
    }

    if (String((dbOtp as any).otp) !== String(data.otp)) {
      await Otp.updateOne({ _id: (dbOtp as any)._id }, { $inc: { attempts: 1 } });
      throw new BadRequestError('Invalid or expired OTP');
    }

    await Otp.findByIdAndUpdate((dbOtp as any)._id, { $set: { isUsed: true, usedAt: new Date() } });

    await getRedis().del(`otp:${data.identifier}:${data.purpose}`);

    if (data.purpose === 'LOGIN') {
      const user = await User.findOne({
        $or: [{ phone: data.identifier }, { email: data.identifier }],
      }).lean();
      if (!user) throw new NotFoundError('User not found');
      if (!user.isActive) throw new UnauthorizedError('Account is deactivated');

      // OTP login must never bypass TOTP two-factor: an attacker who
      // intercepts the SMS code would otherwise skip the second factor.
      // 2FA accounts have to log in with password + authenticator code.
      if (user.twoFactorEnabled === true) {
        throw new UnauthorizedError(
          'This account has two-factor authentication enabled. Please log in with your password and authenticator code.',
        );
      }

      await User.findByIdAndUpdate(user._id, {
        $set: { loginAttempts: 0, lastLoginAt: new Date() },
      });

      const result = await this.issueTokens(user, {});
      await auditService.record({
        action: AuditAction.LOGIN,
        actorId: user._id,
        actorRole: user.role as unknown as UserRole,
        resourceType: 'auth',
        resourceId: user._id,
        details: { status: 'success', via: 'otp' },
      });

      return { verified: true, ...result };
    }

    if (data.purpose === 'PASSWORD_RESET') {
      const user = await User.findOne({
        $or: [{ phone: data.identifier }, { email: data.identifier }],
      }).lean();

      if (!user) throw new NotFoundError('User not found');

      const resetToken = uuid();
      await getRedis().setex(`reset:${resetToken}`, 600, user._id);

      return { verified: true, resetToken };
    }

    return { verified: true };
  }

  private async issueTokens(
    user: any,
    meta: { deviceInfo?: string; ip?: string; userAgent?: string; geoLocation?: string } = {},
  ) {
    const permissions = await this.permissionsForUser(user);

    const payload: JwtPayload = {
      sub: user._id,
      role: user.role as unknown as UserRole,
      merchantId: user.merchantId || undefined,
      hubId: user.hubId || undefined,
      pickupShopId: user.pickupShopId || undefined,
      organizationId: user.organizationId || undefined,
      franchiseId: user.franchiseId || undefined,
      branchId: user.branchId || undefined,
      scope: user.scope || undefined,
      permissions,
    };

    const accessToken = await this.signAccessToken(payload);
    const refreshToken = uuid();

    await Session.create({
      userId: user._id,
      refreshToken,
      accessToken,
      deviceInfo: meta.deviceInfo,
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
      geoLocation: meta.geoLocation,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    if (meta.ip) {
      await LoginHistory.create({
        userId: user._id,
        ipAddress: meta.ip,
        userAgent: meta.userAgent,
        geoLocation: meta.geoLocation,
        deviceInfo: meta.deviceInfo,
        status: 'SUCCESS',
      });
    }

    return {
      user: {
        id: user._id,
        fullName: user.fullName,
        phone: user.phone,
        email: user.email,
        role: user.role as unknown as UserRole,
        avatarUrl: user.avatarUrl,
        merchantId: user.merchantId,
        hubId: user.hubId,
        pickupShopId: user.pickupShopId,
      },
      accessToken,
      refreshToken,
      permissions,
    };
  }

  async forgotPassword(identifier: string): Promise<void> {
    const user = await User.findOne({
      $or: [{ phone: identifier }, { email: identifier }],
    }).lean();

    if (!user) {
      // Same behaviour as before, but never reveals whether the account exists.
      return;
    }

    // Issue and DELIVER a one-time code (email when the identifier is an
    // address, SMS otherwise). Verification happens through
    // verifyOtp(PASSWORD_RESET), which returns a short-lived reset token that
    // resetPassword() consumes.
    await this.sendOtp(identifier, 'PASSWORD_RESET');
  }

  async resetPassword(token: string, password: string): Promise<void> {
    const userId = await getRedis().get(`reset:${token}`);
    if (!userId) {
      throw new BadRequestError('Invalid or expired reset token');
    }

    const passwordHash = await hashPassword(password);
    await User.findByIdAndUpdate(userId, {
      $set: { passwordHash, loginAttempts: 0, lockedUntil: null },
    });

    // The old password may have been compromised — revoke every active
    // session so stolen refresh tokens stop working immediately (same
    // pattern as the user-service deactivation flow).
    await Session.updateMany(
      { userId, isActive: true },
      { $set: { isActive: false } },
    );

    await getRedis().del(`reset:${token}`);
  }

  async getProfile(userId: string) {
    const user = await User.findById(userId)
      .select('fullName phone email role avatarUrl address city district division postalCode isActive isVerified twoFactorEnabled merchantId hubId pickupShopId lastLoginAt createdAt')
      .lean();

    if (!user) throw new NotFoundError('User not found');

    const merchant = user.merchantId
      ? await Merchant.findById(user.merchantId).select('companyName verificationStatus').lean()
      : null;

    return { ...user, id: user._id, merchant, hub: null, riderProfile: null };
  }

  /**
   * Self-service profile update for every authenticated role.
   *
   * Only contact / address fields are accepted. Role, isActive, verification,
   * merchant/hub links and credentials are deliberately excluded so this
   * endpoint cannot be used for privilege escalation; those stay on the
   * admin-only user endpoint (or the dedicated password-change flow).
   */
  async updateMyProfile(
    userId: string,
    data: {
      fullName?: string;
      phone?: string;
      email?: string;
      avatarUrl?: string;
      address?: string;
      city?: string;
      district?: string;
      division?: string;
      postalCode?: string;
    },
    meta: { ip?: string; userAgent?: string } = {},
  ) {
    const user = await User.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found');

    const patch: Record<string, any> = {};
    const optionalText = ['address', 'city', 'district', 'division', 'postalCode'] as const;

    if (data.fullName !== undefined) patch.fullName = data.fullName.trim();

    let emailChanged = false;
    if (data.email !== undefined) {
      const email = data.email.trim().toLowerCase();
      if (email) {
        const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const existing = await User.findOne({
          email: { $regex: `^${escaped}$`, $options: 'i' },
          _id: { $ne: userId },
        }).lean();
        if (existing) throw new BadRequestError('Email already registered');
        if (email !== String(user.email ?? '').toLowerCase()) emailChanged = true;
        patch.email = email;
      } else {
        patch.email = null;
        if (user.email) emailChanged = true;
      }
    }

    let phoneChanged = false;
    if (data.phone !== undefined) {
      const phone = normalizeBdPhone(data.phone);
      if (phone !== user.phone) {
        const existing = await User.findOne({
          phone: { $in: phoneSearchVariants(phone) },
          _id: { $ne: userId },
        }).lean();
        if (existing) throw new BadRequestError('Phone number already registered');
        patch.phone = phone;
        phoneChanged = true;
      }
    }

    if (data.avatarUrl !== undefined) patch.avatarUrl = data.avatarUrl.trim() || null;
    for (const field of optionalText) {
      if (data[field] !== undefined) patch[field] = data[field].trim() || null;
    }

    // A new address starts unverified; the user can re-send the verification
    // link from the profile screen. Clearing the pending token prevents an
    // old link from verifying the new address.
    if (emailChanged) {
      patch.isVerified = false;
      patch.emailVerifiedAt = null;
      patch.emailVerificationToken = null;
      patch.emailVerificationExpires = null;
    }

    if (Object.keys(patch).length === 0) return this.getProfile(userId);

    await User.findByIdAndUpdate(userId, { $set: patch }, { runValidators: true });

    await auditService.record({
      action: AuditAction.USER_UPDATED,
      actorId: userId,
      actorRole: user.role,
      resourceType: 'user',
      resourceId: userId,
      details: { changedFields: Object.keys(patch), selfService: true },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });

    if (emailChanged && patch.email) {
      try {
        await this.sendVerificationEmail(userId);
      } catch {
        // The update is saved; the user can resend verification later.
      }
    }

    return this.getProfile(userId);
  }

  /**
   * Change the authenticated user's password after proving knowledge of the
   * current one. Every other session is revoked; the caller's current token
   * can be kept so they are not signed out mid-request.
   */
  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
    currentAccessToken?: string,
    meta: { ip?: string; userAgent?: string } = {},
  ): Promise<void> {
    const user = await User.findById(userId).select('passwordHash role').lean();
    if (!user) throw new NotFoundError('User not found');
    // OTP-only accounts have no password to verify; they must use the reset
    // flow to set one.
    if (!user.passwordHash) throw new BadRequestError('This account has no password set. Use password reset instead.');

    const valid = await verifyPassword(currentPassword, user.passwordHash);
    if (!valid) throw new BadRequestError('Current password is incorrect');
    if (currentPassword === newPassword) throw new BadRequestError('New password must be different');

    const passwordHash = await hashPassword(newPassword);
    await User.findByIdAndUpdate(userId, {
      $set: { passwordHash, loginAttempts: 0, lockedUntil: null },
    });

    const sessionFilter: Record<string, any> = { userId, isActive: true };
    if (currentAccessToken) sessionFilter.accessToken = { $ne: currentAccessToken };
    await Session.updateMany(sessionFilter, { $set: { isActive: false } });

    await auditService.record({
      action: AuditAction.USER_UPDATED,
      actorId: userId,
      actorRole: user.role,
      resourceType: 'user',
      resourceId: userId,
      details: { passwordChanged: true, selfService: true },
      ipAddress: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  async getSessions(userId: string) {
    const data = await Session.find({ userId, isActive: true })
      .select('deviceInfo ipAddress geoLocation lastActivity createdAt expiresAt')
      .sort({ lastActivity: -1 })
      .lean();
    return data.map((d: any) => ({ ...d, id: d._id }));
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const session = await Session.findOne({ _id: sessionId, userId }).lean();
    if (!session) throw new NotFoundError('Session not found');

    await Session.findByIdAndUpdate(sessionId, { $set: { isActive: false } });
  }

  /**
   * Create (or promote) the first super admin. Used by the one-time setup flow
   * on both `POST /auth/setup` and `POST /settings/initialize`; callers must
   * first claim the gate via `claimSystemInitialization()`.
   */
  async setupSuperAdmin(data: { fullName: string; phone: string; password: string }) {
    const phone = normalizeBdPhone(data.phone);
    const passwordHash = await hashPassword(data.password);

    const existing = await User.findOne({ phone: { $in: phoneSearchVariants(phone) } });
    if (existing) {
      await User.updateOne(
        { _id: existing._id },
        { $set: { fullName: data.fullName, role: UserRole.SUPER_ADMIN, passwordHash, isActive: true, isVerified: true } },
      );
      return publicUserFields(await User.findById(existing._id).lean());
    }

    const doc = await User.create({
      phone,
      fullName: data.fullName,
      role: UserRole.SUPER_ADMIN,
      passwordHash,
      isActive: true,
      isVerified: true,
    });
    return publicUserFields(doc.toObject());
  }

  private async signAccessToken(payload: JwtPayload): Promise<string> {
    const app = (globalThis as any).__fastify;
    if (!app) {
      throw new Error('Fastify instance not available for JWT signing');
    }
    return app.jwt.sign(payload);
  }
}

/**
 * Atomically claim the one-time system-initialization gate.
 *
 * The conditional update only matches a `systemInitialized` row whose value is
 * absent or false, closing the check-then-act (TOCTOU) window between
 * `isInitialized()` and `initializeSystem()` — two concurrent setup requests
 * can no longer both create a super admin. The loser of the race collides on
 * the unique `key` index and is told the system is already initialized.
 *
 * Returns true when this caller flipped the flag to true (and recorded
 * `systemSetupBy`), false when someone else had already claimed it.
 */
export async function claimSystemInitialization(setupBy: string): Promise<boolean> {
  try {
    const claimed = await SystemConfig.findOneAndUpdate(
      { key: 'systemInitialized', value: { $ne: true } },
      { $set: { value: true, group: 'system' }, $setOnInsert: { _id: uuid() } },
      { upsert: true, returnDocument: 'after' },
    );

    if (claimed) {
      await SystemConfig.findOneAndUpdate(
        { key: 'systemSetupBy' },
        { $set: { value: setupBy, group: 'system' }, $setOnInsert: { _id: uuid() } },
        { upsert: true },
      );
    }
    return Boolean(claimed);
  } catch (error: any) {
    // A concurrent claimer already inserted the `systemInitialized` row, so
    // the losing upsert violates the unique `key` index — report it as
    // "already initialized" instead of surfacing a driver error.
    if (error?.code === 11000 || error?.codeName === 'DuplicateKey') return false;
    throw error;
  }
}

/**
 * Release a failed setup claim so initialization can be retried. Best-effort:
 * a failed release keeps the gate closed, which fails safe.
 */
export async function releaseSystemInitializationClaim(): Promise<void> {
  await SystemConfig.updateOne(
    { key: 'systemInitialized' },
    { $set: { value: false } },
  ).catch(() => undefined);
}
