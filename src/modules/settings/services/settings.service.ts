import crypto from 'node:crypto';
import { SystemConfig } from '@dbmodels/models/index.js';
import { NotFoundError, BadRequestError } from '@core/errors/index.js';
import { AuthUser, AuditAction } from '@core/types/index.js';
import { auditService } from '@core/audit/audit.service.js';

export class SettingsService {
  async getAll() {
    const configs = await SystemConfig.find().lean();
    const result: Record<string, any> = {};
    for (const c of configs as any[]) {
      result[c.key] = c.value;
    }
    return result;
  }

  async get(key: string) {
    const doc = await SystemConfig.findOne({ key }).lean();
    if (!doc) throw new NotFoundError(`Setting '${key}' not found`);
    return { key: (doc as any).key, value: (doc as any).value, group: (doc as any).group, isPublic: !!(doc as any).isPublic, isEncrypted: !!(doc as any).isEncrypted };
  }

  /** Settings explicitly flagged public, safe for unauthenticated clients. */
  async getPublicSettings() {
    const configs = await SystemConfig.find({ isPublic: true }).select('key value group').lean();
    const result: Record<string, any> = {};
    for (const c of configs as any[]) result[c.key] = c.value;
    return result;
  }

  async getPublic(key: string) {
    const doc = await SystemConfig.findOne({ key, isPublic: true }).select('key value group').lean();
    if (!doc) throw new NotFoundError(`Public setting '${key}' not found`);
    return { key: (doc as any).key, value: (doc as any).value, group: (doc as any).group };
  }

  async upsert(key: string, data: { value: any; group?: string; isPublic?: boolean; description?: string }, actor: AuthUser) {
    if (data.value === undefined) throw new BadRequestError('value is required');
    const patch: Record<string, any> = { value: data.value };
    if (data.group !== undefined) patch.group = data.group;
    if (data.isPublic !== undefined) patch.isPublic = data.isPublic === true;
    if (data.description !== undefined) patch.description = data.description;

    const doc = await SystemConfig.findOneAndUpdate(
      { key },
      { $set: patch },
      { upsert: true, returnDocument: 'after' },
    ).lean();

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'settings',
      resourceId: key,
      details: { key, previousValue: null, isPublic: patch.isPublic },
    });

    return { key, value: data.value, group: (doc as any)?.group, isPublic: !!(doc as any)?.isPublic };
  }

  async updateMany(settings: Record<string, any>, actor: AuthUser) {
    const ops = Object.entries(settings).map(([key, value]) => ({
      updateOne: { filter: { key }, update: { $set: { value }, $setOnInsert: { _id: crypto.randomUUID() } }, upsert: true },
    }));
    await SystemConfig.bulkWrite(ops);

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'settings',
      resourceId: 'bulk',
      details: { keys: Object.keys(settings) },
    });

    return { updated: Object.keys(settings).length };
  }

  /**
   * Initialize the system by setting the systemInitialized flag.
   * Only works if system is not already initialized.
   */
  async initializeSystem(data: { fullName: string }) {
    const existing = await SystemConfig.findOne({ key: 'systemInitialized' }).lean();
    if (existing && (existing as any).value === true) {
      throw new BadRequestError('System is already initialized. Use login instead.');
    }
    await SystemConfig.findOneAndUpdate(
      { key: 'systemInitialized' },
      { $set: { value: true, updatedBy: 'system' } },
      { upsert: true, new: true }
    );
    await SystemConfig.findOneAndUpdate(
      { key: 'systemSetupBy' },
      { $set: { value: data.fullName, updatedBy: 'system' } },
      { upsert: true, new: true }
    );
    return { initialized: true };
  }

  async isInitialized(): Promise<boolean> {
    const doc = await SystemConfig.findOne({ key: 'systemInitialized' }).lean();
    return !!doc && (doc as any).value === true;
  }
}