import React, { useState } from 'react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { usersApi } from '@crosscart/api-client';
import { Card, CardHeader, CardContent, Button, Badge, Modal, Select, ConfirmDialog, EmptyState, toast } from '@crosscart/ui';
import { Plus, X, ShieldCheck, UserCircle2 } from 'lucide-react';
import { usePermissionsCatalog, getApiErrorMessage } from './permissions';

interface PermUser {
  id: string;
  fullName?: string;
  phone?: string;
  email?: string;
  role?: string;
  isActive?: boolean;
  permissions?: string[];
}

interface PermissionsManagerProps {
  users: PermUser[];
  onChanged?: () => void;
}

const ROLE_LABELS: Record<string, string> = {
  MERCHANT: 'Merchant',
  MERCHANT_STAFF: 'Merchant Staff',
  RIDER: 'Rider',
  HUB_MANAGER: 'Hub Manager',
  HUB_OPERATOR: 'Hub Operator',
};

export default function PermissionsManager({ users, onChanged }: PermissionsManagerProps) {
  const queryClient = useQueryClient();
  const { data: catalog } = usePermissionsCatalog();
  const [addFor, setAddFor] = useState<string | null>(null);
  const [selectedPerm, setSelectedPerm] = useState('');
  const [removeTarget, setRemoveTarget] = useState<{ userId: string; perm: string } | null>(null);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['users'] });
    queryClient.invalidateQueries({ queryKey: ['merchants'] });
    queryClient.invalidateQueries({ queryKey: ['rider-detail'] });
    queryClient.invalidateQueries({ queryKey: ['hub-detail'] });
    onChanged?.();
  };

  const assignMutation = useMutation({
    mutationFn: ({ userId, permission }: { userId: string; permission: string }) => usersApi.assignPermission(userId, permission),
    onSuccess: () => {
      toast({ title: 'Permission added', type: 'success' });
      setSelectedPerm('');
      setAddFor(null);
      invalidate();
    },
    onError: (err) => toast({ title: 'Failed to add permission', description: getApiErrorMessage(err, 'Could not add the permission.'), type: 'error' }),
  });

  const removeMutation = useMutation({
    mutationFn: ({ userId, permission }: { userId: string; permission: string }) => usersApi.removePermission(userId, permission),
    onSuccess: () => {
      toast({ title: 'Permission removed', type: 'success' });
      setRemoveTarget(null);
      invalidate();
    },
    onError: (err) => toast({ title: 'Failed to remove permission', description: getApiErrorMessage(err, 'Could not remove the permission.'), type: 'error' }),
  });

  const current = users.find((u) => u.id === addFor);
  const currentPerms = current?.permissions ?? [];

  if (users.length === 0) {
    return (
      <Card>
        <EmptyState
          title="No linked account"
          description="No login account is linked to this entity yet. Permissions are managed per login account."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {users.map((user) => (
        <Card key={user.id}>
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-muted flex items-center justify-center text-primary font-semibold text-sm">
                {user.fullName?.charAt(0) || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium text-foreground truncate">{user.fullName || 'Unknown'}</p>
                <p className="text-xs text-muted-foreground">{user.phone}{user.email ? ` · ${user.email}` : ''}</p>
              </div>
              <Badge variant="blue">{ROLE_LABELS[user.role || ''] || user.role || '—'}</Badge>
              <Badge variant={user.isActive === false ? 'gray' : 'green'}>{user.isActive === false ? 'Inactive' : 'Active'}</Badge>
              <Button size="sm" variant="primary" icon={<Plus className="h-3 w-3" />} onClick={() => setAddFor(user.id)}>
                Add
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {user.permissions && user.permissions.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {user.permissions.map((perm) => (
                  <div key={perm} className="flex items-center gap-1 bg-muted text-primary rounded-full px-3 py-1 text-xs font-medium">
                    <ShieldCheck className="h-3 w-3" />
                    <span>{perm}</span>
                    <button onClick={() => setRemoveTarget({ userId: user.id, perm })} className="ml-1 hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No specific permissions assigned.</p>
            )}
          </CardContent>
        </Card>
      ))}

      <Modal open={!!addFor} onClose={() => setAddFor(null)} title="Add Permission" size="sm">
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <UserCircle2 className="h-4 w-4" />
            <span className="font-medium">{current?.fullName}</span>
          </div>
          <Select
            label="Select Permission"
            placeholder="Select a permission"
            value={selectedPerm}
            onChange={(e) => setSelectedPerm(e.target.value)}
            options={(catalog?.systemPermissions ?? []).filter((p) => !currentPerms.includes(p)).map((p) => ({ value: p, label: p }))}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setAddFor(null)}>Cancel</Button>
            <Button
              variant="primary"
              icon={<Plus className="h-4 w-4" />}
              isLoading={assignMutation.isPending}
              isDisabled={!selectedPerm}
              onClick={() => assignMutation.mutate({ userId: addFor!, permission: selectedPerm })}
            >
              Add
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        onConfirm={() => removeTarget && removeMutation.mutate({ userId: removeTarget.userId, permission: removeTarget.perm })}
        title="Remove Permission"
        message={`Remove permission "${removeTarget?.perm}" from this account?`}
        variant="danger"
        confirmLabel="Remove"
        isLoading={removeMutation.isPending}
      />
    </div>
  );
}
