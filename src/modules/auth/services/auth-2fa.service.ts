import { authenticator } from 'otplib';
import crypto from 'crypto';
import { User } from '@dbmodels/models/index.js';
import { BadRequestError, NotFoundError } from '@core/errors/index.js';

const RECOVERY_CODE_COUNT = 10;

function normalizeRecoveryCode(code: string): string {
  return String(code || '').replace(/[^a-f0-9]/gi, '').toLowerCase();
}

function hashRecoveryCode(code: string): string {
  return crypto.createHash('sha256').update(normalizeRecoveryCode(code)).digest('hex');
}

function generateRecoveryCodes(): string[] {
  const codes: string[] = [];
  for (let i = 0; i < RECOVERY_CODE_COUNT; i += 1) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return codes;
}

/**
 * TOTP (RFC 6238) two-factor authentication service.
 *
 * Flow: setup() stores a pending secret → user scans the otpauth URL into an
 * authenticator app → verify() enables 2FA and returns one-time recovery
 * codes. The secret stays on the user so it can be checked at every subsequent
 * login (see AuthService.login); recovery codes are stored as SHA-256 hashes.
 */
export class TwoFactorService {
  /**
   * Generate a TOTP secret for the user (does NOT enable 2FA yet).
   * Returns the raw secret and the otpauth:// provisioning URL for the QR code.
   */
  async setup(userId: string): Promise<{ secret: string; otpauthUrl: string }> {
    const user = await User.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found');
    if (user.twoFactorEnabled) throw new BadRequestError('2FA already enabled');

    const secret = authenticator.generateSecret();

    // Persist the pending secret; twoFactorEnabled stays false until verified.
    await User.findByIdAndUpdate(userId, { $set: { twoFactorSecret: secret } });

    const label = user.email || user.phone || String(user._id);
    const otpauthUrl = authenticator.keyuri(label, 'Cross Cart BD', secret);

    return { secret, otpauthUrl };
  }

  /**
   * Confirm setup with a token produced by the authenticator app.
   * Enables 2FA, keeps the secret and issues one-time recovery codes.
   */
  async verify(userId: string, token: string): Promise<{ enabled: boolean; recoveryCodes: string[] }> {
    if (!token) throw new BadRequestError('Verification code is required');

    const user = await User.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found');

    if (user.twoFactorEnabled) throw new BadRequestError('2FA already enabled');
    if (!user.twoFactorSecret) throw new BadRequestError('2FA setup has not been started');

    const valid = authenticator.check(String(token), String(user.twoFactorSecret));
    if (!valid) throw new BadRequestError('Invalid verification code');

    const recoveryCodes = generateRecoveryCodes();
    await User.findByIdAndUpdate(userId, {
      $set: {
        twoFactorEnabled: true,
        twoFactorRecoveryCodes: recoveryCodes.map((code) => ({ hash: hashRecoveryCode(code) })),
      },
    });

    return { enabled: true, recoveryCodes };
  }

  /**
   * Turn 2FA off. Requires a valid TOTP token (or a recovery code) against the
   * current credentials. Clears the secret and all recovery codes.
   */
  async disable(userId: string, token: string): Promise<{ enabled: boolean }> {
    if (!token) throw new BadRequestError('Verification code is required');

    const user = await User.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found');

    if (!user.twoFactorEnabled) throw new BadRequestError('2FA is not enabled');

    const totpValid = authenticator.check(String(token), String(user.twoFactorSecret || ''));
    const recoveryValid = !totpValid && (await this.consumeRecoveryCode(userId, token));
    if (!totpValid && !recoveryValid) throw new BadRequestError('Invalid 2FA code');

    await User.findByIdAndUpdate(userId, {
      $set: { twoFactorEnabled: false },
      $unset: { twoFactorSecret: '', twoFactorRecoveryCodes: '' },
    });

    return { enabled: false };
  }

  /**
   * Regenerate recovery codes. Requires the account password confirmation via
   * a valid TOTP token, and invalidates every previously issued code.
   */
  async regenerateRecoveryCodes(userId: string, token: string): Promise<{ recoveryCodes: string[] }> {
    if (!token) throw new BadRequestError('Verification code is required');

    const user = await User.findById(userId).lean();
    if (!user) throw new NotFoundError('User not found');
    if (!user.twoFactorEnabled) throw new BadRequestError('2FA is not enabled');
    if (!authenticator.check(String(token), String(user.twoFactorSecret || ''))) {
      throw new BadRequestError('Invalid 2FA code');
    }

    const recoveryCodes = generateRecoveryCodes();
    await User.findByIdAndUpdate(userId, {
      $set: { twoFactorRecoveryCodes: recoveryCodes.map((code) => ({ hash: hashRecoveryCode(code) })) },
    });

    return { recoveryCodes };
  }

  /**
   * Consume one recovery code atomically. Returns true only when the code
   * existed and had not been used before.
   */
  async consumeRecoveryCode(userId: string, code: string): Promise<boolean> {
    const hash = hashRecoveryCode(code);
    if (!hash || normalizeRecoveryCode(code).length < 8) return false;

    const result = await User.updateOne(
      { _id: userId, 'twoFactorRecoveryCodes.hash': hash, 'twoFactorRecoveryCodes.usedAt': { $exists: false } },
      { $set: { 'twoFactorRecoveryCodes.$.usedAt': new Date() } },
    );

    return result.modifiedCount > 0;
  }

  /**
   * Whether 2FA is currently active for the user.
   */
  async status(userId: string): Promise<{ enabled: boolean; recoveryCodesRemaining: number }> {
    const user: any = await User.findById(userId).select('twoFactorEnabled twoFactorRecoveryCodes').lean();
    if (!user) throw new NotFoundError('User not found');
    const remaining = (user.twoFactorRecoveryCodes || []).filter((entry: any) => !entry.usedAt).length;
    return { enabled: !!user.twoFactorEnabled, recoveryCodesRemaining: remaining };
  }

  /**
   * Validate a TOTP token against a user's stored secret.
   * Used by AuthService.login when the account has 2FA enabled.
   */
  checkToken(user: { twoFactorSecret?: string | null }, token: string): boolean {
    if (!user.twoFactorSecret) return false;
    return authenticator.check(String(token), String(user.twoFactorSecret));
  }
}
