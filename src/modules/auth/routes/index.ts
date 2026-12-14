import { FastifyInstance } from 'fastify';
import { authenticate } from '@core/middleware/auth.js';
import { AuthController } from '../controllers/auth.controller.js';
import { loginSchema, registerSchema, refreshTokenSchema, otpSchema, otpVerifySchema, resetPasswordSchema, totpTokenSchema, twoFactorProofSchema, updateMyProfileSchema, changePasswordSchema } from '../validators/auth.validator.js';
import { z } from 'zod';
import { ok, created, str, int } from '@core/utils/swagger.js';

const controller = new AuthController();

const convertSchema = (schema: any) => z.toJSONSchema(schema, { target: 'draft-7', io: 'input' });

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // Aggressive per-route limits for credential endpoints. These are stricter
  // than the global limit to slow down brute-force / credential-stuffing.
  const authLimit = { rateLimit: { max: 10, timeWindow: 60_000 } }; // 10/min per key
  const otpLimit = { rateLimit: { max: 5, timeWindow: 60_000 } }; // 5/min per key

  app.post('/login', {
    config: authLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Login',
      description: 'Authenticate with phone + password and receive access & refresh tokens. Rate limited to 10 requests/minute.',
      body: convertSchema(loginSchema),
      response: ok({
        user: { type: 'object', additionalProperties: true },
        accessToken: str('JWT access token'),
        refreshToken: str('JWT refresh token'),
        permissions: { type: 'array', items: str('Granted permission keys') },
      }),
    },
  }, controller.login.bind(controller));

  app.post('/register', {
    config: authLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Register',
      description: 'Create a new CUSTOMER or MERCHANT account',
      body: convertSchema(registerSchema),
      response: created({
        id: str('User ID'),
        fullName: str(),
        phone: str('Canonical phone number (+8801XXXXXXXXX)'),
        role: str('CUSTOMER or MERCHANT'),
        merchantId: str('Merchant ID (present for MERCHANT accounts)'),
      }),
    },
  }, controller.register.bind(controller));

  app.post('/refresh', {
    schema: {
      tags: ['Auth'],
      summary: 'Refresh tokens',
      description: 'Exchange a valid refresh token for a new access token',
      body: convertSchema(refreshTokenSchema),
      response: ok({
        accessToken: str('New JWT access token'),
        refreshToken: str('New JWT refresh token'),
      }),
    },
  }, controller.refresh.bind(controller));

  app.post('/logout', {
    schema: {
      tags: ['Auth'],
      summary: 'Logout',
      description: 'Invalidate the current session / refresh token (authenticated)',
      response: ok(),
    },
    preHandler: [authenticate],
  }, controller.logout.bind(controller));

  app.post('/otp/send', {
    config: otpLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Send OTP',
      description: 'Send a one-time password to the given identifier (SMS/email). Rate limited to 5 requests/minute.',
      body: convertSchema(otpSchema),
      response: ok({
        expiresIn: int('OTP lifetime in seconds'),
        resendAfter: int('Seconds to wait before requesting another OTP'),
      }),
    },
  }, controller.sendOtp.bind(controller));

  app.post('/otp/verify', {
    config: otpLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Verify OTP',
      description: 'Verify a one-time password and receive tokens (login via OTP)',
      body: convertSchema(otpVerifySchema),
      response: ok({
        verified: { type: 'boolean' },
        accessToken: str('JWT access token'),
        refreshToken: str('JWT refresh token'),
      }),
    },
  }, controller.verifyOtp.bind(controller));

  app.post('/password/forgot', {
    config: otpLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Forgot password',
      description: 'Request a password reset token for the given identifier. Rate limited to 5 requests/minute.',
      body: { type: 'object', required: ['identifier'], properties: { identifier: str('Phone number or email') } },
      response: ok({ message: str('Reset instruction result') }),
    },
  }, controller.forgotPassword.bind(controller));

  app.post('/password/reset', {
    config: otpLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Reset password',
      description: 'Reset the password using a token received from the forgot-password flow',
      body: convertSchema(resetPasswordSchema),
      response: ok(),
    },
  }, controller.resetPassword.bind(controller));

  app.post('/password/change', {
    config: authLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Change password',
      description:
        'Change the authenticated user\'s password by proving the current one. Other sessions are revoked; the current session stays signed in. Rate limited to 10 requests/minute.',
      body: convertSchema(changePasswordSchema),
      response: ok(),
    },
    preHandler: [authenticate],
  }, controller.changePassword.bind(controller));

  /**
   * Email Verification — completes the auth system.
   */
  app.post('/email/verify', {
    config: otpLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Verify email',
      description: 'Confirm an email address using the single-use token sent to the inbox. Rate limited to 5 requests/minute.',
      body: {
        type: 'object',
        required: ['token'],
        properties: { token: str('Verification token from the email link') },
      },
      response: ok({ verified: { type: 'boolean' } }),
    },
  }, controller.verifyEmail.bind(controller));

  app.post('/email/resend', {
    config: otpLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Resend verification email',
      description: 'Re-send the email verification link to the given email or phone. Rate limited to 5 requests/minute.',
      body: {
        type: 'object',
        required: ['identifier'],
        properties: { identifier: str('Email address or phone number') },
      },
      response: ok({ sent: { type: 'boolean' }, reason: str('Skip reason, if any') }),
    },
  }, controller.resendVerification.bind(controller));

  app.get('/me', {
    schema: {
      tags: ['Auth'],
      summary: 'Current user',
      description: 'Return the authenticated user profile (authenticated)',
      response: ok({ user: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authenticate],
  }, controller.me.bind(controller));

  app.put('/me', {
    schema: {
      tags: ['Auth'],
      summary: 'Update my profile',
      description:
        'Update the authenticated user\'s own name, phone, email, avatar and address. Available to every role; role, status and verification fields are not editable here.',
      body: convertSchema(updateMyProfileSchema),
      response: ok({ user: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authenticate],
  }, controller.updateMe.bind(controller));

  app.get('/sessions', {
    schema: {
      tags: ['Auth'],
      summary: 'List sessions',
      description: 'List active sessions for the authenticated user (authenticated)',
      response: ok({ type: 'array', items: { type: 'object', additionalProperties: true } }),
    },
    preHandler: [authenticate],
  }, controller.sessions.bind(controller));

  app.delete('/account', {
    config: authLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Delete my account',
      description:
        'Close the authenticated account: revoke all sessions and push tokens, deactivate the login, and anonymize personal data. Parcel, financial and audit records are retained with their immutable user reference. Rate limited to 10 requests/minute.',
      response: ok(),
    },
    preHandler: [authenticate],
  }, controller.deleteAccount.bind(controller));

  app.delete('/sessions/:id', {
    schema: {
      tags: ['Auth'],
      summary: 'Revoke session',
      description: 'Revoke / logout a specific session by id (authenticated)',
      params: { type: 'object', properties: { id: str('Session ID') }, required: ['id'] },
      response: ok(),
    },
    preHandler: [authenticate],
  }, controller.revokeSession.bind(controller));

  /**
   * Two-Factor Authentication (TOTP) — setup, verify, status, disable.
   */
  app.get('/2fa/status', {
    schema: {
      tags: ['Auth'],
      summary: '2FA status',
      description: 'Whether two-factor authentication is enabled for the current user (authenticated)',
      response: ok({ enabled: { type: 'boolean' } }),
    },
    preHandler: [authenticate],
  }, controller.twoFactorStatus.bind(controller));

  app.post('/2fa/setup', {
    config: authLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Start 2FA setup',
      description: 'Generate a TOTP secret and otpauth:// URL for the authenticator app. 2FA is not active until verify succeeds (authenticated). Rate limited to 10 requests/minute.',
      response: ok({
        secret: str('TOTP secret (store for manual entry)'),
        otpauthUrl: str('otpauth:// provisioning URL to render as a QR code'),
      }),
    },
    preHandler: [authenticate],
  }, controller.twoFactorSetup.bind(controller));

  app.post('/2fa/verify', {
    config: authLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Confirm 2FA setup',
      description: 'Enable 2FA by confirming a 6-digit code from the authenticator app (authenticated). Rate limited to 10 requests/minute.',
      body: convertSchema(totpTokenSchema),
      response: ok({
        enabled: { type: 'boolean' },
        recoveryCodes: {
          type: 'array',
          items: { type: 'string' },
          description: 'One-time recovery codes — shown only once, store them securely',
        },
      }),
    },
    preHandler: [authenticate],
  }, controller.twoFactorVerify.bind(controller));

  app.post('/2fa/disable', {
    config: authLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Disable 2FA',
      description: 'Turn two-factor authentication off; requires a valid TOTP code or one-time recovery code (authenticated). Rate limited to 10 requests/minute.',
      body: convertSchema(twoFactorProofSchema),
      response: ok({ enabled: { type: 'boolean' } }),
    },
    preHandler: [authenticate],
  }, controller.twoFactorDisable.bind(controller));

  app.post('/2fa/recovery-codes', {
    config: authLimit,
    schema: {
      tags: ['Auth'],
      summary: 'Regenerate 2FA recovery codes',
      description: 'Invalidate all previous recovery codes and issue 10 new one-time codes; requires a valid TOTP code (authenticated). Rate limited to 10 requests/minute.',
      body: convertSchema(totpTokenSchema),
      response: ok({ recoveryCodes: { type: 'array', items: { type: 'string' } } }),
    },
    preHandler: [authenticate],
  }, controller.twoFactorRegenerateRecoveryCodes.bind(controller));

  /**
   * System Setup — Initialize the platform with the first super admin.
   * No authentication required — only works once.
   */
  app.post('/setup', {
    config: authLimit,
    schema: {
      tags: ['Auth'],
      summary: 'System Setup',
      description: 'Initialize the platform with the first super admin. Only works if system is not initialized.',
      body: {
        type: 'object',
        required: ['fullName', 'phone', 'password'],
        properties: {
          fullName: { type: 'string', description: 'Full name of the super admin' },
          phone: { type: 'string', description: 'Phone number (Bangladesh format)' },
          password: { type: 'string', description: 'Password for the super admin account' },
        },
      },
      response: ok({ user: { type: 'object', additionalProperties: true }, initialized: { type: 'boolean' } }),
    },
  }, controller.setup.bind(controller));
}
