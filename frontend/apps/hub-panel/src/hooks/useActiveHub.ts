import { useSyncExternalStore } from 'react';
import { useCurrentUser } from '@crosscart/hooks';

/**
 * The hub the panel is currently operating on.
 *
 * - HUB_MANAGER / HUB_OPERATOR: always their own assigned hub.
 * - SUPER_ADMIN / ADMIN: they have no personal hub, so the header picker lets
 *   them choose which hub they are working on. The choice is persisted in
 *   localStorage and is reactive, so every page updates immediately without a
 *   refresh.
 */
const KEY = 'cc-hub-panel-active-hub';

const listeners = new Set<() => void>();
let cache: string | null = null;

function read(): string {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function isAdminRole(user?: { role?: string } | null): boolean {
  return user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
}

export function getStoredHubId(): string {
  if (cache === null) cache = read();
  return cache;
}

export function setStoredHubId(id: string): void {
  cache = id || '';
  try {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  listeners.forEach((listener) => listener());
}

export function useActiveHubId(): string {
  const user = useCurrentUser();
  const stored = useSyncExternalStore(subscribe, getStoredHubId, () => '');
  if (user?.hubId) return user.hubId;
  if (isAdminRole(user)) return stored;
  return '';
}
