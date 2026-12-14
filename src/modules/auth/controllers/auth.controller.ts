import { FastifyRequest, FastifyReply } from 'fastify';
import { AuthService } from '../services/auth.service.js';
import { claimSystemInitialization, releaseSystemInitializationClaim } from '../services/auth.service.js';
import { TwoFactorService } from '../services/auth-2fa.service.js';
import { sendSuccess, sendCreated } from '@core/utils/response.js';
import { BadRequestError } from '@core/errors/index.js';

const authService = new AuthService();
const twoFactorService = new TwoFactorService();

export class AuthController {
  async login(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await authService.login(request.body as any, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    });
    sendSuccess(reply, data, 'Login successful');
  }

  async register(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await authService.register(request.body as any);
    sendCreated(reply, data, 'Registration successful');
  }

  async refresh(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { refreshToken } = request.body as { refreshToken: string };
    if (!refreshToken) throw new BadRequestError('Refresh token is required');
    const data = await authService.refresh(refreshToken);
    sendSuccess(reply, data, 'Token refreshed');
  }

  async logout(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const token = request.headers.authorization?.replace('Bearer ', '');
    if (!token) throw new BadRequestError('Authorization token is required');
    await authService.logout(request.user!.id, request.user!.role, token);
    sendSuccess(reply, null, 'Logged out successfully');
  }

  /** DELETE /auth/account — self-service account closure with PII anonymization. */
  async deleteAccount(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    await authService.deleteAccount(request.user!.id, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    });
    sendSuccess(reply, null, 'Account deleted');
  }

  async sendOtp(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { identifier, purpose } = request.body as { identifier: string; purpose: string };
    if (!identifier || !purpose) throw new BadRequestError('Identifier and purpose are required');
    await authService.sendOtp(identifier, purpose);
    sendSuccess(reply, null, 'OTP sent successfully');
  }

  async verifyOtp(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await authService.verifyOtp(request.body as any);
    sendSuccess(reply, data, 'OTP verified');
  }

  async forgotPassword(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { identifier } = request.body as { identifier: string };
    if (!identifier) throw new BadRequestError('Identifier is required');
    await authService.forgotPassword(identifier);
    sendSuccess(reply, null, 'Reset link sent if the account exists');
  }

  async resetPassword(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { token, password } = request.body as { token: string; password: string };
    if (!token || !password) throw new BadRequestError('Token and password are required');
    await authService.resetPassword(token, password);
    sendSuccess(reply, null, 'Password reset successfully');
  }

  async verifyEmail(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { token } = request.body as { token: string };
    if (!token) throw new BadRequestError('Verification token is required');
    const data = await authService.verifyEmail(token);
    sendSuccess(reply, data, 'Email verified successfully');
  }

  async resendVerification(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { identifier } = request.body as { identifier: string };
    if (!identifier) throw new BadRequestError('Identifier is required');
    const data = await authService.resendVerification(identifier);
    if (data.reason === 'ALREADY_VERIFIED') {
      reply.code(400).send({ success: false, message: 'Email is already verified', code: 'ALREADY_VERIFIED', timestamp: new Date().toISOString(), requestId: reply.getHeader('X-Request-Id') as string });
      return;
    }
    sendSuccess(reply, data, 'Verification email sent');
  }

  async me(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const user = await authService.getProfile(request.user!.id);
    sendSuccess(reply, user);
  }

  async updateMe(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const user = await authService.updateMyProfile(request.user!.id, request.body as any, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    });
    sendSuccess(reply, user, 'Profile updated');
  }

  async changePassword(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { currentPassword, newPassword } = request.body as {
      currentPassword: string;
      newPassword: string;
    };
    const token = request.headers.authorization?.replace('Bearer ', '');
    await authService.changePassword(request.user!.id, currentPassword, newPassword, token, {
      ip: request.ip,
      userAgent: request.headers['user-agent'],
    });
    sendSuccess(reply, null, 'Password changed');
  }

  async sessions(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const sessions = await authService.getSessions(request.user!.id);
    sendSuccess(reply, sessions);
  }

  /** GET /auth/2fa/status */
  async twoFactorStatus(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await twoFactorService.status(request.user!.id);
    sendSuccess(reply, data);
  }

  /** POST /auth/2fa/setup — generate secret + otpauth URL (2FA not active yet) */
  async twoFactorSetup(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await twoFactorService.setup(request.user!.id);
    sendSuccess(reply, data, 'Scan the otpauth URL with your authenticator app, then verify');
  }

  /** POST /auth/2fa/verify { token } — confirm setup and enable 2FA */
  async twoFactorVerify(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { token } = request.body as { token: string };
    const data = await twoFactorService.verify(request.user!.id, token);
    sendSuccess(reply, data, 'Two-factor authentication enabled');
  }

  /** POST /auth/2fa/disable { token } — turn 2FA off with a valid TOTP code */
  async twoFactorDisable(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { token } = request.body as { token: string };
    const data = await twoFactorService.disable(request.user!.id, token);
    sendSuccess(reply, data, 'Two-factor authentication disabled');
  }

  /** POST /auth/2fa/recovery-codes { token } — regenerate one-time recovery codes */
  async twoFactorRegenerateRecoveryCodes(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { token } = request.body as { token: string };
    const data = await twoFactorService.regenerateRecoveryCodes(request.user!.id, token);
    sendSuccess(reply, data, 'Recovery codes regenerated — store them securely');
  }

  async revokeSession(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { id } = request.params as { id: string };
    if (!id) throw new BadRequestError('Session ID is required');
    await authService.revokeSession(request.user!.id, id);
    sendSuccess(reply, null, 'Session revoked');
  }

  async setup(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { fullName, phone: rawPhone, password } = request.body as {
      fullName: string;
      phone: string;
      password: string;
    };

    if (!fullName || !rawPhone || !password) {
      throw new BadRequestError('Full name, phone, and password are required');
    }

    // Atomic one-time claim: the conditional update closes the TOCTOU window
    // between the isInitialized() check and the flag write — concurrent setup
    // requests cannot both create a super admin.
    const claimed = await claimSystemInitialization(fullName);
    if (!claimed) {
      reply.code(400).send({ success: false, message: 'System is already initialized. Use login instead.', code: 'ALREADY_INITIALIZED', timestamp: new Date().toISOString(), requestId: reply.getHeader('X-Request-Id') as string });
      return;
    }

    try {
      const user = await authService.setupSuperAdmin({ fullName, phone: rawPhone, password });
      sendCreated(reply, { user, initialized: true }, 'System initialized successfully');
    } catch (error) {
      // Setup failed after the gate was claimed — release it so the operator
      // can retry instead of being locked out of a half-initialized system.
      await releaseSystemInitializationClaim();
      throw error;
    }
  }
}
