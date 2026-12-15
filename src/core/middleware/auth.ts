import crypto from 'node:crypto';
import { FastifyRequest, FastifyReply } from 'fastify';
import { JwtPayload, AuthUser, UserRole } from '@core/types/index.js';
import { UnauthorizedError, ForbiddenError } from '@core/errors/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { AuditAction } from '@core/types/index.js';
import { isUserAccessRevoked } from '@core/security/revoked-users.js';
import { ApiKey } from '@dbmodels/models/index.js';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    user: AuthUser;
  }
}

/** sha256 hex digest — the stored form of API keys (never store plaintext). */
export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

// NOTE: the legacy API-key hash backfill now lives in
// @infra/database/migrations.ts (runBootMigrations) — it needs the index
// surgery around it (the old non-sparse `key_1` index must be replaced
// before the plaintext column can be dropped safely).

export async function authenticate(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const apiKeyHeader = request.headers['x-api-key'];
  const bearerToken = request.headers.authorization?.replace('Bearer ', '');
  const credential = (typeof apiKeyHeader === 'string' && apiKeyHeader) || bearerToken;

  if (!credential) {
    throw new UnauthorizedError('No token provided');
  }

  // API key authentication (issued via merchant portal: Settings → API Keys).
  // Keys are stored hashed: look up by sha256 of the presented credential,
  // never by plaintext.
  if (credential.startsWith('cc_')) {
    const apiKeyDoc = await ApiKey.findOne({ keyHash: sha256Hex(credential), isActive: true }).lean();
    if (!apiKeyDoc) {
      throw new UnauthorizedError('Invalid or revoked API key');
    }
    if (apiKeyDoc.expiresAt && new Date(apiKeyDoc.expiresAt).getTime() < Date.now()) {
      throw new UnauthorizedError('API key expired');
    }
    await ApiKey.updateOne({ _id: apiKeyDoc._id }, { $set: { lastUsedAt: new Date() } });
    request.user = {
      id: apiKeyDoc._id,
      role: UserRole.MERCHANT,
      merchantId: apiKeyDoc.merchantId,
      permissions: apiKeyDoc.permissions || [],
    };
    return;
  }

  // JWT authentication
  try {
    const payload = await request.jwtVerify<JwtPayload>();
    if (await isUserAccessRevoked(payload.sub)) {
      throw new UnauthorizedError('Account is no longer active');
    }
    request.user = {
      id: payload.sub,
      role: payload.role,
      merchantId: payload.merchantId,
      hubId: payload.hubId,
      pickupShopId: payload.pickupShopId,
      organizationId: payload.organizationId,
      franchiseId: payload.franchiseId,
      branchId: payload.branchId,
      scope: payload.scope,
      permissions: payload.permissions,
    };
  } catch (error) {
    throw new UnauthorizedError('Invalid or expired token');
  }
}

export function authorize(...allowedRoles: UserRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.user) {
      throw new UnauthorizedError();
    }

    // Only the super admin has an implicit bypass. Regular admins must be
    // listed explicitly on every route they are allowed to call.
    if (request.user.role === UserRole.SUPER_ADMIN) {
      return;
    }

    if (!allowedRoles.includes(request.user.role)) {
      // Note: the AuditAction enum has no dedicated AUTH_SECURITY/OTHER member.
      // USER_UPDATED is the closest existing generic value; details.reason
      // carries the actual deny reason ('insufficient_role').
      await auditService.record({
        action: AuditAction.USER_UPDATED,
        actorId: request.user.id,
        actorRole: request.user.role,
        resourceType: 'authorization',
        resourceId: request.url,
        details: { reason: 'insufficient_role', required: allowedRoles, actual: request.user.role, requestId: request.id },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
        correlationId: request.id,
      });
      throw new ForbiddenError('Insufficient permissions');
    }
  };
}

export function requirePermission(...permissions: string[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.user) {
      throw new UnauthorizedError();
    }

    // Only the super admin bypasses granular permissions.
    if (request.user.role === UserRole.SUPER_ADMIN) {
      return;
    }

    const hasAll = permissions.every((p) => request.user!.permissions.includes(p));
    if (!hasAll) {
      // Same enum constraint as above: USER_UPDATED with details.reason
      // ('insufficient_permission') stands in for a missing security action.
      await auditService.record({
        action: AuditAction.USER_UPDATED,
        actorId: request.user.id,
        actorRole: request.user.role,
        resourceType: 'authorization',
        resourceId: request.url,
        details: { reason: 'insufficient_permission', required: permissions, actual: request.user!.permissions, requestId: request.id },
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
        correlationId: request.id,
      });
      throw new ForbiddenError(`Required permissions: ${permissions.join(', ')}`);
    }
  };
}
