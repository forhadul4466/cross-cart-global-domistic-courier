import { deliveriesApi } from '@crosscart/api-client';

export type QueuedAction =
  | { id: string; type: 'assign'; payload: { parcelIds: string[]; riderId?: string }; createdAt: string }
  | { id: string; type: 'start'; payload: { assignmentId: string }; createdAt: string }
  | { id: string; type: 'scan'; payload: Record<string, any>; createdAt: string }
  | { id: string; type: 'confirm'; payload: Record<string, any>; createdAt: string }
  | { id: string; type: 'fail'; payload: { assignmentId: string; data: Record<string, any> }; createdAt: string };

const STORAGE_KEY = 'crosscart:rider-offline-queue';
const EVENT = 'crosscart:rider-queue-changed';

function read(): QueuedAction[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as QueuedAction[]) : [];
  } catch {
    return [];
  }
}

function write(queue: QueuedAction[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function getQueuedActions(): QueuedAction[] {
  return read();
}

export function getPendingCount(): number {
  return read().length;
}

type WithoutMeta<T> = T extends any ? Omit<T, 'id' | 'createdAt'> : never;

export function enqueueAction(action: WithoutMeta<QueuedAction>): QueuedAction {
  const queued = {
    ...action,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  } as QueuedAction;
  write([...read(), queued]);
  return queued;
}

async function run(action: QueuedAction): Promise<void> {
  switch (action.type) {
    case 'assign':
      await deliveriesApi.assign(action.payload);
      return;
    case 'start':
      await deliveriesApi.start(action.payload.assignmentId);
      return;
    case 'scan':
      await deliveriesApi.scan(action.payload);
      return;
    case 'confirm':
      await deliveriesApi.scan({ ...action.payload, confirm: true });
      return;
    case 'fail':
      await deliveriesApi.fail(action.payload.assignmentId, action.payload.data);
      return;
  }
}

/** Retry queued actions in order. Stops at the first failure so the UI can prompt. */
export async function flushQueue(): Promise<{ synced: number; remaining: number; error?: string }> {
  const queue = read();
  let synced = 0;
  for (const action of queue) {
    try {
      await run(action);
      synced += 1;
      write(read().filter((item) => item.id !== action.id));
    } catch (error: any) {
      return {
        synced,
        remaining: read().length,
        error: error?.response?.data?.message || error?.message || 'Sync failed',
      };
    }
  }
  return { synced, remaining: 0 };
}

export const OFFLINE_QUEUE_EVENT = EVENT;
