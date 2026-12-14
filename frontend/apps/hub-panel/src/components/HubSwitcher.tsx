import React from 'react';
import { useHubs, useCurrentUser } from '@crosscart/hooks';
import { Select } from '@crosscart/ui';
import { Warehouse } from 'lucide-react';
import { isAdminRole, useActiveHubId, setStoredHubId } from '../hooks/useActiveHub';

/**
 * Header-level hub picker for admins. Hub staff are pinned to their own hub,
 * so the switcher is only rendered for SUPER_ADMIN / ADMIN.
 *
 * Switching is instant: `useActiveHubId` is backed by a reactive store, so
 * every page re-queries for the newly selected hub without a refresh.
 */
export default function HubSwitcher() {
  const user = useCurrentUser();
  const activeHubId = useActiveHubId();
  const { data } = useHubs({ limit: 200 });
  const hubs = data?.data ?? [];

  if (!isAdminRole(user)) return null;

  return (
    <div className="mb-4 flex flex-col gap-2 rounded-2xl border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Warehouse className="h-4 w-4 text-primary" />
        <span className="font-medium text-foreground">Operating hub</span>
        {!activeHubId && <span className="text-amber-600">— select a hub to load hub data</span>}
      </div>
      <Select
        value={activeHubId}
        onChange={(e) => setStoredHubId(e.target.value)}
        className="w-full sm:w-72"
        aria-label="Operating hub"
      >
        <option value="">Select hub…</option>
        {hubs.map((hub: any) => (
          <option key={hub.id} value={hub.id}>
            {hub.name} — {hub.district || hub.city}
          </option>
        ))}
      </Select>
    </div>
  );
}
