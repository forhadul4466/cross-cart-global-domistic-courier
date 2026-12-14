import React from 'react';
import { useHubs, useCurrentUser } from '@crosscart/hooks';
import { Card, CardContent, Select } from '@crosscart/ui';
import { Warehouse } from 'lucide-react';
import { isAdminRole, getStoredHubId, setStoredHubId } from '../hooks/useActiveHub';

/**
 * Shown when the panel has no hub context:
 * - Hub staff without an assignment: blocked, they must ask an admin.
 * - Admins: they pick which hub they want to operate right now.
 */
export default function HubScopeRequired() {
  const user = useCurrentUser();
  const { data: hubsData } = useHubs({ limit: 200 });
  const admin = isAdminRole(user);
  const stored = getStoredHubId();

  return (
    <div className="max-w-xl mx-auto py-12">
      <Card>
        <CardContent className="py-8 text-center space-y-4">
          <div className="flex h-12 w-12 rounded-full bg-muted items-center justify-center mx-auto">
            <Warehouse className="h-6 w-6 text-primary" />
          </div>
          {admin ? (
            <>
              <h3 className="text-lg font-semibold text-foreground">Choose a hub</h3>
              <p className="text-sm text-muted-foreground">
                This account has no single hub of its own. Pick the hub you want to work on right now.
              </p>
              <div className="max-w-xs mx-auto">
                <Select
                  value={stored}
                  onChange={(e) => setStoredHubId(e.target.value)}
                  options={[
                    { value: '', label: 'Select a hub…' },
                    ...(hubsData?.data ?? []).map((h: any) => ({
                      value: h.id,
                      label: `${h.name}${h.district ? ` — ${h.district}` : ''}`,
                    })),
                  ]}
                />
              </div>
              <p className="text-xs text-muted-foreground">A page refresh is needed after switching hubs.</p>
            </>
          ) : (
            <>
              <h3 className="text-lg font-semibold text-foreground">No hub assigned</h3>
              <p className="text-sm text-muted-foreground">
                Your account is not attached to any hub yet. Ask an admin or super admin to assign you to
                a hub (role + hub) — after that you can access everything in the hub panel.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
