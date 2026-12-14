/**
 * Automation management service.
 *
 * The automation definitions live in `@core/automation` (registry + defaults);
 * live values are stored as SystemConfig rows under the `automation` group.
 * This service merges both into the admin-facing shape, writes updates back
 * (with audit) and tracks/retries executions recorded in `AutomationRun`.
 */
import crypto from 'node:crypto';
import { AUTOMATIONS, AutomationDefinition, getAutomationConfig } from '@core/automation/index.js';
import { finishRun, startRun, retryRun as startRetryRun } from '@core/automation/runs.js';
import { AutomationRun, SystemConfig } from '@dbmodels/models/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '@core/errors/index.js';
import { AuditAction, AuthUser } from '@core/types/index.js';
import { auditService } from '@core/audit/audit.service.js';
import { parsePagination } from '@core/utils/helpers.js';

export interface MergedAutomation {
  key: string;
  label: string;
  description: string;
  defaultEnabled: boolean;
  /** Live on/off state: stored value if present, else the registry default. */
  enabled: boolean;
  /** Resolved settings values (stored value if present, else the default). */
  settings: Record<string, any>;
  /** Runner key that executes this automation, when one is registered. */
  runnerKey?: string | null;
  /** True when the automation has a registered runner (manual run / retry). */
  runnable?: boolean;
  /** Most recent execution, when one exists. */
  lastRun?: any;
}

/**
 * Validate a proposed setting value against the registry default's type.
 * Numbers must be finite and non-negative; booleans must be booleans;
 * strings must be non-empty. Exported for unit tests.
 */
export function validateSettingValue(
  key: string,
  value: any,
  fallback: number | string | boolean,
): number | string | boolean {
  if (typeof fallback === 'boolean') {
    if (typeof value !== 'boolean') {
      throw new BadRequestError(`Setting '${key}' must be a boolean`);
    }
    return value;
  }
  if (typeof fallback === 'number') {
    const n = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(n) || n < 0) {
      throw new BadRequestError(`Setting '${key}' must be a non-negative number`);
    }
    return n;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestError(`Setting '${key}' must be a non-empty string`);
  }
  return value.trim();
}

/**
 * Pure merge of the registry definitions with stored SystemConfig values.
 * Exported for unit testing — the DB read lives in `getAutomationConfig()`.
 */
export function mergeAutomationConfig(
  definitions: AutomationDefinition[],
  stored: Record<string, any>,
): MergedAutomation[] {
  return definitions.map((def) => {
    const enabled = stored[def.key] === undefined ? def.defaultEnabled : stored[def.key] === true;
    const settings: Record<string, any> = {};
    for (const [k, v] of Object.entries(def.settings)) {
      settings[k] = stored[k] !== undefined ? stored[k] : v;
    }
    return {
      key: def.key,
      label: def.label,
      description: def.description,
      defaultEnabled: def.defaultEnabled,
      enabled,
      settings,
    };
  });
}

/**
 * Runner registry for automations that are actually wired to code. The
 * entrypoint registers the real jobs at startup via `registerAutomationRunner`.
 * Only registered automations can be run manually or retried — everything
 * else is configuration-only.
 */
export const AUTOMATION_RUNNERS: Map<string, () => Promise<any>> = new Map();

export function registerAutomationRunner(key: string, fn: () => Promise<any>): void {
  AUTOMATION_RUNNERS.set(key, fn);
}

/**
 * Registry key → runner key.
 *
 * The admin registry uses `automation.*` keys, but the sweeps record their
 * execution history with the short runner keys ('sla.monitor',
 * 'pickup.autoAssignSweep', ...). This map joins the two worlds so the UI can
 * show runnable state, last-run status and execution history per registry
 * entry, and so "Run now" / "Retry" resolve the right job.
 */
const RUNNER_KEY_BY_AUTOMATION: Record<string, string> = {
  'automation.autoAssignPickupRiders': 'pickup.autoAssignSweep',
  'automation.autoCreateDeliveryTasks': 'delivery.autoAssignSweep',
  'automation.autoAssignDeliveryRiders': 'delivery.autoAssignSweep',
  'automation.autoReassignUnacceptedTasks': 'delivery.autoAssignSweep',
  'automation.autoCreateHubTransfers': 'hub.transferSweep',
  'automation.customerFeedback': 'feedback.requests',
  'automation.slaMonitoring': 'sla.monitor',
  'automation.dailyReports': 'reports.daily',
  'automation.settlementCycles': 'settlement.cycle',
  'automation.codDepositReminders': 'cod.depositReminders',
  'automation.stalePickupCancellation': 'pickup.staleCancel',
};

export function runnerKeyOf(automationKey: string): string {
  return RUNNER_KEY_BY_AUTOMATION[automationKey] ?? automationKey;
}

/** True when the automation has a registered runner (manual run / retry). */
export function isAutomationRunnable(automationKey: string): boolean {
  return AUTOMATION_RUNNERS.has(runnerKeyOf(automationKey));
}

export class AutomationService {
  /** Registry definitions merged with the live config. */
  async listAutomations(): Promise<{ automations: MergedAutomation[] }> {
    const config = await getAutomationConfig();
    const merged = mergeAutomationConfig(AUTOMATIONS, config);

    // Execution history is recorded with the RUNNER keys ('sla.monitor', ...)
    // while the registry uses 'automation.*' keys — join via the mapping.
    const runnerKeys = [
      ...new Set(AUTOMATIONS.map((a) => RUNNER_KEY_BY_AUTOMATION[a.key] ?? a.key)),
    ];

    // Latest execution per runner, for at-a-glance status in the admin UI.
    const latest = await AutomationRun.aggregate([
      { $match: { automation: { $in: runnerKeys } } },
      { $sort: { startedAt: -1 } },
      { $group: { _id: '$automation', doc: { $first: '$$ROOT' } } },
    ]).exec();
    const lastByRunnerKey = new Map<string, any>(
      (latest as any[]).map((row) => [row._id, { ...row.doc, id: row.doc._id }]),
    );

    return {
      automations: merged.map((a) => {
        const runnerKey = RUNNER_KEY_BY_AUTOMATION[a.key] ?? null;
        return {
          ...a,
          // Exposed so the execution-history filter can translate run rows.
          runnerKey,
          runnable: runnerKey ? AUTOMATION_RUNNERS.has(runnerKey) : false,
          lastRun: runnerKey ? (lastByRunnerKey.get(runnerKey) ?? null) : null,
        };
      }),
    };
  }

  /**
   * At-a-glance automation health: last run, 7-day success rate, failures and
   * average duration. Used by the admin command center and the automation page.
   */
  async health(): Promise<{
    summary: { total: number; enabled: number; failing: number; runnable: number };
    automations: Array<Record<string, any>>;
  }> {
    const since = new Date(Date.now() - 7 * 86_400_000);
    // Runs are recorded under RUNNER keys ('sla.monitor', ...), not the
    // registry keys ('automation.slaMonitoring') — filter by the runner
    // keys or the health view would always find zero history.
    const runnerKeys = [...new Set(AUTOMATIONS.map((a) => runnerKeyOf(a.key)))];
    const [merged, runs] = await Promise.all([
      this.listAutomations(),
      AutomationRun.find({ automation: { $in: runnerKeys }, startedAt: { $gte: since } })
        .select('automation status durationMs startedAt finishedAt error')
        .sort({ startedAt: -1 })
        .limit(2000)
        .lean(),
    ]);

    const byKey = new Map<string, any[]>();
    for (const run of runs as any[]) {
      const list = byKey.get(run.automation) ?? [];
      list.push(run);
      byKey.set(run.automation, list);
    }

    const automations = merged.automations.map((automation) => {
      // Runs are recorded with runner keys; translate for the lookup.
      const history = byKey.get(runnerKeyOf(automation.key)) ?? [];
      const finished = history.filter((r) => r.status === 'SUCCESS' || r.status === 'FAILED');
      const successes = finished.filter((r) => r.status === 'SUCCESS').length;
      const failures = finished.filter((r) => r.status === 'FAILED').length;
      const durations = finished.map((r) => Number(r.durationMs || 0)).filter((n) => n > 0);
      const lastFailure = history.find((r) => r.status === 'FAILED') ?? null;
      const successRate = finished.length > 0 ? Math.round((successes / finished.length) * 100) : null;
      const failing = Boolean(
        lastFailure && (!automation.lastRun || new Date(lastFailure.startedAt).getTime() >= new Date(automation.lastRun.startedAt).getTime()),
      );
      return {
        key: automation.key,
        label: automation.label,
        enabled: automation.enabled,
        runnable: automation.runnable,
        lastRun: automation.lastRun,
        lastFailure,
        runs7d: history.length,
        successRate,
        failures7d: failures,
        avgDurationMs: durations.length > 0 ? Math.round(durations.reduce((s, n) => s + n, 0) / durations.length) : null,
        failing,
      };
    });

    return {
      summary: {
        total: automations.length,
        enabled: automations.filter((a) => a.enabled).length,
        runnable: automations.filter((a) => a.runnable).length,
        failing: automations.filter((a) => a.failing).length,
      },
      automations,
    };
  }

  /**
   * Enable/disable an automation and/or tune its settings. Each value is
   * upserted as its own SystemConfig row (group `automation`) so the
   * `@core/automation` read helpers see it directly.
   */
  async updateAutomation(
    key: string,
    data: { enabled?: boolean; settings?: Record<string, any> },
    actor: AuthUser,
  ): Promise<MergedAutomation> {
    const def = AUTOMATIONS.find((a) => a.key === key);
    if (!def) throw new NotFoundError(`Automation '${key}' not found`);

    const updates: Array<{ key: string; value: any }> = [];
    if (data.enabled !== undefined) {
      updates.push({ key, value: data.enabled === true });
    }
    if (data.settings !== undefined) {
      const allowed = new Set(Object.keys(def.settings));
      for (const [sub, value] of Object.entries(data.settings)) {
        if (!allowed.has(sub)) {
          throw new BadRequestError(`Unknown setting '${sub}' for automation '${key}'`);
        }
        updates.push({ key: sub, value: validateSettingValue(sub, value, def.settings[sub]) });
      }
    }
    if (updates.length === 0) {
      throw new BadRequestError('Nothing to update: provide enabled or settings');
    }

    await SystemConfig.bulkWrite(
      updates.map(({ key: k, value }) => ({
        updateOne: {
          filter: { key: k },
          update: { $set: { value, group: 'automation' }, $setOnInsert: { _id: crypto.randomUUID() } },
          upsert: true,
        },
      })),
    );

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'automation',
      resourceId: key,
      details: { enabled: data.enabled ?? null, settings: data.settings ?? null },
    });

    const config = await getAutomationConfig();
    const merged = mergeAutomationConfig(AUTOMATIONS, config).find((a) => a.key === key)!;
    return {
      ...merged,
      runnerKey: RUNNER_KEY_BY_AUTOMATION[key] ?? null,
      runnable: isAutomationRunnable(key),
    };
  }

  /** Paginated execution history, newest first. */
  async listRuns(query: Record<string, any>) {
    const { page, limit, skip } = parsePagination(query);
    const filter: Record<string, any> = {};
    // The UI filters by registry key ('automation.slaMonitoring'); the run
    // rows store the runner key ('sla.monitor'). Translate so both work.
    if (query.automation) filter.automation = runnerKeyOf(String(query.automation));
    if (query.status) filter.status = query.status;

    const [data, total] = await Promise.all([
      AutomationRun.find(filter).sort({ startedAt: -1 }).skip(skip).limit(limit).lean(),
      AutomationRun.countDocuments(filter),
    ]);

    return {
      data: (data as any[]).map((d) => ({ ...d, id: d._id })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit), hasNext: page * limit < total, hasPrev: page > 1 },
    };
  }

  async getRun(id: string) {
    const run = await AutomationRun.findById(id).lean();
    if (!run) throw new NotFoundError('Automation run not found');
    return { ...(run as any), id: (run as any)._id };
  }

  /**
   * Manual "run now". Explicit admin action, so it also works while the
   * scheduled automation is disabled. A RUNNING row for the same runner
   * blocks a second concurrent execution.
   */
  async runAutomation(key: string, actor: AuthUser) {
    const def = AUTOMATIONS.find((a) => a.key === key);
    if (!def) throw new NotFoundError(`Automation '${key}' not found`);

    const runnerKey = runnerKeyOf(key);
    const runner = AUTOMATION_RUNNERS.get(runnerKey);
    if (!runner) throw new BadRequestError('Automation is not runnable');

    // History rows carry the runner key, so the concurrency guard and the new
    // run row must use the same value scheduled runs use.
    const running = await AutomationRun.findOne({ automation: runnerKey, status: 'RUNNING' }).select('_id').lean();
    if (running) throw new ConflictError('Automation is already running');

    const runId = await startRun({ automation: runnerKey, triggeredBy: actor.id, input: { manual: true, automationKey: key } });
    try {
      const output = await runner();
      await finishRun(runId, 'SUCCESS', output === undefined ? null : output);
    } catch (error: any) {
      await finishRun(runId, 'FAILED', null, error?.message ?? String(error));
      throw error;
    }

    await auditService.record({
      action: AuditAction.SETTINGS_UPDATED,
      actorId: actor.id,
      actorRole: actor.role,
      resourceType: 'automation',
      resourceId: key,
      details: { manualRun: true, runId },
    });

    return this.getRun(runId);
  }

  /**
   * Retry a failed run: starts a new AutomationRun chained via `retryOf`, then
   * executes the registered job and finalizes the new row — the same record
   * semantics `recordRun` applies to scheduled executions.
   */
  async retryRun(id: string, actor: AuthUser) {
    const run = (await AutomationRun.findById(id).lean()) as any;
    if (!run) throw new NotFoundError('Automation run not found');
    if (run.status !== 'FAILED') throw new BadRequestError('Only failed runs can be retried');

    const runner = AUTOMATION_RUNNERS.get(run.automation);
    if (!runner) throw new BadRequestError('Automation is not retryable');

    // Start the chained run (retryOf → the failed run), execute, finalize.
    const runId = await startRetryRun(id, actor.id);
    try {
      const output = await runner();
      await finishRun(runId, 'SUCCESS', output === undefined ? null : output);
      return await this.getRun(runId);
    } catch (error: any) {
      await finishRun(runId, 'FAILED', null, error?.message ?? String(error));
      throw error;
    }
  }
}
