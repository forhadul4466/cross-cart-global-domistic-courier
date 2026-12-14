import { FastifyRequest, FastifyReply } from 'fastify';
import { SettingsService } from '../services/settings.service.js';
import { AuthService, claimSystemInitialization, releaseSystemInitializationClaim } from '@modules/auth/services/auth.service.js';
import { sendSuccess, sendCreated } from '@core/utils/response.js';
import { BadRequestError } from '@core/errors/index.js';
import { UserRole } from '@core/types/index.js';

const settingsService = new SettingsService();
const authService = new AuthService();

export class SettingsController {
  async getAll(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await settingsService.getAll();
    sendSuccess(reply, data);
  }

  async getByKey(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { key } = request.params as { key: string };
    const data = await settingsService.get(key);
    sendSuccess(reply, data);
  }

  async upsert(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { key } = request.params as { key: string };
    const data = await settingsService.upsert(key, request.body as any, request.user!);
    sendSuccess(reply, data, 'Setting saved');
  }

  async getPublicSettings(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await settingsService.getPublicSettings();
    sendSuccess(reply, data);
  }

  async getPublicByKey(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { key } = request.params as { key: string };
    const data = await settingsService.getPublic(key);
    sendSuccess(reply, data);
  }

  async updateMany(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { settings } = request.body as { settings: Record<string, any> };
    const data = await settingsService.updateMany(settings, request.user!);
    sendSuccess(reply, data, 'Settings saved');
  }

  async initializeSystem(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const { fullName, phone, password } = request.body as {
      fullName: string; phone: string; password: string;
    };
    if (!fullName || !phone || !password) {
      throw new BadRequestError('Full name, phone, and password are required');
    }
    // Atomic one-time claim: the conditional update only matches a
    // not-yet-true flag, so concurrent initialize requests cannot both
    // create a super admin (the loser is told the system is initialized).
    const claimed = await claimSystemInitialization(fullName);
    if (!claimed) {
      throw new BadRequestError('System is already initialized. Use login instead.');
    }
    try {
      const user = await authService.setupSuperAdmin({ fullName, phone, password });
      sendCreated(reply, { user, initialized: true, role: UserRole.SUPER_ADMIN }, 'System initialized successfully');
    } catch (error) {
      // Setup failed after the gate was claimed — release it so the operator
      // can retry instead of being locked out of a half-initialized system.
      await releaseSystemInitializationClaim();
      throw error;
    }
  }

  async isInitialized(_request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const data = await settingsService.isInitialized();
    sendSuccess(reply, { initialized: data });
  }
}