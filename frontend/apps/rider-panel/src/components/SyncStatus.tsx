import React, { useCallback, useEffect, useState } from 'react';
import { CloudOff, RefreshCw, Wifi } from 'lucide-react';
import { toast } from '@crosscart/ui';
import { flushQueue, getPendingCount, OFFLINE_QUEUE_EVENT } from '../lib/offline-queue';

export function SyncStatus() {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(() => setPending(getPendingCount()), []);

  const sync = useCallback(async () => {
    if (syncing) return;
    setSyncing(true);
    const result = await flushQueue();
    setSyncing(false);
    refresh();
    if (result.error) toast.error('Some actions could not sync', result.error);
    else if (result.synced > 0) toast.success(`${result.synced} offline action(s) synced`);
  }, [refresh, syncing]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void sync();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener(OFFLINE_QUEUE_EVENT, refresh);
    refresh();
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener(OFFLINE_QUEUE_EVENT, refresh);
    };
  }, [refresh, sync]);

  if (online && pending === 0) {
    return (
      <div className="flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
        <Wifi className="h-3.5 w-3.5" /> Online
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void sync()}
      disabled={syncing}
      className="flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 disabled:opacity-70"
    >
      {online ? <RefreshCw className={syncing ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} /> : <CloudOff className="h-3.5 w-3.5" />}
      {syncing ? 'Syncing…' : online ? `${pending} pending · Sync` : `${pending} offline`}
    </button>
  );
}
