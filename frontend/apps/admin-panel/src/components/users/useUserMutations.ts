import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from '@crosscart/ui';
import { usersApi } from '@crosscart/api-client';
import { getApiErrorMessage } from '../permissions';

/**
 * Every write to a user goes through here so the list, stats, detail and
 * activity caches are refreshed together and errors surface as readable
 * messages (the backend already explains each refusal in plain language).
 */
export function useUserMutations() {
  const queryClient = useQueryClient();

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['users'] });

  const fail = (title: string) => (err: unknown) =>
    toast({ title, description: getApiErrorMessage(err, 'Something went wrong. Please try again.'), type: 'error' });

  const create = useMutation({
    mutationFn: (data: Record<string, unknown>) => usersApi.create(data),
    onSuccess: () => {
      toast({ title: 'User invited', description: 'The account is ready to sign in.', type: 'success' });
      refresh();
    },
    onError: fail('Could not invite user'),
  });

  const update = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Record<string, unknown> }) => usersApi.update(id, data),
    onSuccess: () => {
      toast({ title: 'Changes saved', type: 'success' });
      refresh();
    },
    onError: fail('Could not save changes'),
  });

  const resetPassword = useMutation({
    mutationFn: ({ id, password }: { id: string; password: string }) => usersApi.update(id, { password }),
    onSuccess: () => {
      toast({ title: 'Password reset', description: 'All active sessions for this user were signed out.', type: 'success' });
      refresh();
    },
    onError: fail('Could not reset password'),
  });

  const setActive = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) => usersApi.update(id, { isActive }),
    onSuccess: (_data, vars) => {
      toast({ title: vars.isActive ? 'User activated' : 'User deactivated', type: 'success' });
      refresh();
    },
    onError: fail('Could not update account status'),
  });

  const changeRole = useMutation({
    mutationFn: ({ id, role, hubId, pickupShopId }: { id: string; role: string; hubId?: string; pickupShopId?: string }) =>
      usersApi.assignRole(id, role, hubId, pickupShopId),
    onSuccess: () => {
      toast({ title: 'Role updated', description: 'The user must sign in again to use the new role.', type: 'success' });
      refresh();
    },
    onError: fail('Could not change role'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => usersApi.delete(id),
    onSuccess: () => {
      toast({ title: 'User deleted', type: 'success' });
      refresh();
    },
    onError: fail('Could not delete user'),
  });

  return { create, update, resetPassword, setActive, changeRole, remove };
}

/**
 * UI gate mirroring the API policy. The API enforces it again on every call;
 * this only decides which controls are shown as available.
 */
export function canManageUser(
  actor: { id?: string; role?: string } | null | undefined,
  target: { id?: string; role?: string } | null | undefined,
) {
  if (!actor || !target) return { manage: false, self: false, reason: undefined as string | undefined };
  const self = String(actor.id) === String(target.id);
  const isSuper = actor.role === 'SUPER_ADMIN';
  const manage = isSuper || target.role !== 'SUPER_ADMIN';
  return {
    manage,
    self,
    reason: !manage
      ? 'Only a super admin can change a super admin account'
      : undefined,
  };
}
