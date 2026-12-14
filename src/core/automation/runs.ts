/**
 * Automation run recorder — wraps an automation execution so every run is
 * auditable: execution history, failed tasks and retry chains.
 */
import { AutomationRun } from '@dbmodels/models/index.js';
import { metrics } from '@core/monitoring/metrics.js';

export interface RunContext {
  automation: string;
  triggeredBy?: string;
  input?: any;
  /** Retry chain source (previous failed run id). */
  retryOf?: string;
}

export interface RunHandle {
  runId: string;
}

/** Start a run row before the work begins (so RUNNING state is visible). */
export async function startRun(ctx: RunContext): Promise<string> {
  const run = await AutomationRun.create({
    automation: ctx.automation,
    status: 'RUNNING',
    triggeredBy: ctx.triggeredBy,
    input: ctx.input ?? null,
    startedAt: new Date(),
    retryOf: ctx.retryOf,
    retryCount: ctx.retryOf ? 1 : 0,
  });
  return run._id as string;
}

/** Finalize a run row with the outcome. */
export async function finishRun(
  runId: string,
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED',
  output?: any,
  error?: string,
): Promise<void> {
  const finishedAt = new Date();
  const started = await AutomationRun.findById(runId).select('startedAt automation').lean();
  const durationMs = started ? finishedAt.getTime() - new Date((started as any).startedAt).getTime() : undefined;
  await AutomationRun.updateOne(
    { _id: runId },
    { $set: { status, output: output ?? null, error: error ?? null, finishedAt, durationMs } },
  );
  metrics.increment('automation_runs_total', { automation: (started as any)?.automation || 'unknown', status });
  if (typeof durationMs === 'number') {
    metrics.timing('automation_run_duration_ms', durationMs, { automation: (started as any)?.automation || 'unknown' });
  }
}

/**
 * Record a full run around an async job:
 *   const result = await recordRun({ automation: 'sla.monitor' }, async () => { ... });
 * Failures are captured in the run row and rethrown for the caller (scheduler).
 */
export async function recordRun<T>(ctx: RunContext, fn: () => Promise<T>): Promise<T> {
  const runId = await startRun(ctx);
  try {
    const result = await fn();
    await finishRun(runId, 'SUCCESS', result === undefined ? null : safe(result));
    return result;
  } catch (err: any) {
    await finishRun(runId, 'FAILED', null, err?.message ?? String(err));
    throw err;
  }
}

/** Retry a previously failed run. */
export async function retryRun(runId: string, triggeredBy?: string): Promise<string> {
  const prev = await AutomationRun.findById(runId).lean();
  if (!prev) throw new Error('Automation run not found');
  return startRun({ automation: (prev as any).automation, triggeredBy, input: (prev as any).input, retryOf: runId });
}

function safe(value: any): any {
  if (value === null || value === undefined) return null;
  try {
    JSON.stringify(value);
    return value;
  } catch {
    return String(value);
  }
}
