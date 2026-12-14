import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, ConfirmDialog, Input, Modal, Select } from '@crosscart/ui';
import { useHubs } from '@crosscart/hooks';
import { pickupShopsApi } from '@crosscart/api-client';
import { useAuth } from '@crosscart/auth';
import { UserRole } from '@crosscart/types';
import { AlertTriangle, KeyRound, Shield, UserPlus, Pencil } from 'lucide-react';
import { UserAction } from './UserRowMenu';
import { useUserMutations } from './useUserMutations';
import { isHubStaffRole, isPickupShopRole, formatRole } from './user-utils';
import { usePermissionsCatalog, ROLE_LABELS } from '../permissions';

export interface DialogTarget {
  id: string;
  fullName: string;
  phone: string;
  email?: string | null;
  role: string;
  isActive: boolean;
  hubId?: string | null;
  pickupShopId?: string | null;
}

const PHONE_RE = /^\+?[0-9]{11,14}$/;

function useHubOptions() {
  const { data } = useHubs({ limit: 200 });
  return useMemo(
    () => (data?.data ?? []).map((h: any) => ({ value: h.id, label: h.district ? `${h.name} — ${h.district}` : h.name })),
    [data],
  );
}

function usePickupShopOptions() {
  const { data } = useQuery({
    queryKey: ['pickup-shops', 'options'],
    queryFn: () => pickupShopsApi.list({ limit: 200 }),
    staleTime: 60_000,
  });
  return useMemo(
    () => (data?.data ?? []).map((shop: any) => ({
      value: shop.id,
      label: shop.district ? `${shop.name} — ${shop.district}` : shop.name,
    })),
    [data],
  );
}

/* -------------------------------------------------------------------------- */
/*  Edit details                                                               */
/* -------------------------------------------------------------------------- */

interface DialogProps {
  target: DialogTarget;
  /** Cancel / dismiss. */
  onClose: () => void;
  /** Called only after the change was saved. */
  onDone: () => void;
}

function EditUserDialog({ target, onClose, onDone }: DialogProps) {
  const { update } = useUserMutations();
  const hubOptions = useHubOptions();
  const pickupShopOptions = usePickupShopOptions();
  const [form, setForm] = useState({
    fullName: target.fullName,
    email: target.email || '',
    phone: target.phone,
    hubId: target.hubId || '',
    pickupShopId: target.pickupShopId || '',
  });
  const hubRole = isHubStaffRole(target.role);
  const shopRole = isPickupShopRole(target.role);
  const valid = form.fullName.trim().length >= 2
    && PHONE_RE.test(form.phone.trim())
    && (!hubRole || !!form.hubId)
    && (!shopRole || !!form.pickupShopId);

  const save = async () => {
    await update.mutateAsync({
      id: target.id,
      data: {
        fullName: form.fullName.trim(),
        // An empty string clears the email instead of failing validation.
        email: form.email.trim(),
        phone: form.phone.trim(),
        ...(hubRole ? { hubId: form.hubId } : {}),
        ...(shopRole ? { pickupShopId: form.pickupShopId } : {}),
      },
    });
    onDone();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit user"
      description={`Update the contact details for ${target.fullName}.`}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={<Pencil className="h-4 w-4" />} isLoading={update.isPending} isDisabled={!valid} onClick={save}>
            Save changes
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Input label="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
        <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+8801XXXXXXXXX" />
        {form.phone && !PHONE_RE.test(form.phone.trim()) && (
          <p className="text-xs text-destructive">Enter a valid phone number (11–14 digits).</p>
        )}
        <Input label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Leave empty to clear" />
        {hubRole && (
          <Select placeholder="" label="Assigned hub"
            value={form.hubId}
            onChange={(e) => setForm({ ...form, hubId: e.target.value })}
            options={[{ value: '', label: 'Select a hub' }, ...hubOptions]}
            required
          />
        )}
        {shopRole && (
          <Select placeholder="" label="Assigned pickup shop"
            value={form.pickupShopId}
            onChange={(e) => setForm({ ...form, pickupShopId: e.target.value })}
            options={[{ value: '', label: 'Select a pickup shop' }, ...pickupShopOptions]}
            required
          />
        )}
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*  Reset password                                                             */
/* -------------------------------------------------------------------------- */

function ResetPasswordDialog({ target, onClose, onDone }: DialogProps) {
  const { resetPassword } = useUserMutations();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const mismatch = confirm.length > 0 && password !== confirm;
  const valid = password.length >= 8 && password === confirm && acknowledged;

  const submit = async () => {
    await resetPassword.mutateAsync({ id: target.id, password });
    onDone();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Reset password"
      description={`Set a new password for ${target.fullName}.`}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="danger" icon={<KeyRound className="h-4 w-4" />} isLoading={resetPassword.isPending} isDisabled={!valid} onClick={submit}>
            Reset password
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Input label="New password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" />
        <Input label="Confirm password" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" error={mismatch ? 'Passwords do not match' : undefined} />
        <div className="flex gap-3 rounded-xl bg-destructive/10 p-3 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <p>The user will be signed out of every device and must use the new password. Share it securely.</p>
        </div>
        <label className="flex items-start gap-2 text-sm text-foreground">
          <input type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
          <span>I understand this signs the user out everywhere and changes their password immediately.</span>
        </label>
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*  Change role (two steps: choose, then confirm)                              */
/* -------------------------------------------------------------------------- */

function ChangeRoleDialog({ target, onClose, onDone }: DialogProps) {
  const { changeRole } = useUserMutations();
  const actor = useAuth((s) => s.user);
  const actorIsSuper = actor?.role === UserRole.SUPER_ADMIN;
  const { data: catalog } = usePermissionsCatalog();
  const hubOptions = useHubOptions();
  const pickupShopOptions = usePickupShopOptions();
  const [role, setRole] = useState(target.role);
  const [hubId, setHubId] = useState(target.hubId || '');
  const [pickupShopId, setPickupShopId] = useState(target.pickupShopId || '');
  const [confirming, setConfirming] = useState(false);

  const roleOptions = useMemo(() => {
    const roles = Object.keys(catalog?.rolePermissions ?? {}).filter((r) => actorIsSuper || r !== UserRole.SUPER_ADMIN);
    const list = roles.length ? roles : [target.role];
    return list.map((r) => ({ value: r, label: ROLE_LABELS[r] || formatRole(r) }));
  }, [catalog, actorIsSuper, target.role]);

  const hubRole = isHubStaffRole(role);
  const shopRole = isPickupShopRole(role);
  const unchanged = role === target.role
    && (!hubRole || hubId === (target.hubId || ''))
    && (!shopRole || pickupShopId === (target.pickupShopId || ''));
  const valid = !unchanged && (!hubRole || !!hubId) && (!shopRole || !!pickupShopId);

  const submit = async () => {
    await changeRole.mutateAsync({
      id: target.id,
      role,
      hubId: hubRole ? hubId : undefined,
      pickupShopId: shopRole ? pickupShopId : undefined,
    });
    onDone();
  };

  if (confirming) {
    return (
      <ConfirmDialog
        open
        onClose={() => setConfirming(false)}
        onConfirm={submit}
        title="Confirm role change"
        message={`Change ${target.fullName} from ${formatRole(target.role)} to ${formatRole(role)}? Their active sessions will be signed out and the new permissions apply on next sign-in.`}
        variant="warning"
        confirmLabel="Change role"
        isLoading={changeRole.isPending}
      />
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Change role"
      description={`Current role: ${formatRole(target.role)}`}
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={<Shield className="h-4 w-4" />} isDisabled={!valid} onClick={() => setConfirming(true)}>
            Continue
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Select label="New role" value={role} onChange={(e) => setRole(e.target.value)} options={roleOptions} />
        {hubRole && (
          <Select placeholder="" label="Assigned hub"
            value={hubId}
            onChange={(e) => setHubId(e.target.value)}
            options={[{ value: '', label: 'Select a hub' }, ...hubOptions]}
            required
          />
        )}
        {shopRole && (
          <Select placeholder="" label="Assigned pickup shop"
            value={pickupShopId}
            onChange={(e) => setPickupShopId(e.target.value)}
            options={[{ value: '', label: 'Select a pickup shop' }, ...pickupShopOptions]}
            required
          />
        )}
        {!actorIsSuper && (
          <p className="text-xs text-muted-foreground">Only a super admin can grant or change the super admin role.</p>
        )}
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*  Activate / deactivate                                                      */
/* -------------------------------------------------------------------------- */

function ToggleStatusDialog({ target, onClose, onDone }: DialogProps) {
  const { setActive } = useUserMutations();
  const next = !target.isActive;
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={async () => {
        await setActive.mutateAsync({ id: target.id, isActive: next });
        onDone();
      }}
      title={next ? 'Activate account' : 'Deactivate account'}
      message={
        next
          ? `${target.fullName} will be able to sign in again.`
          : `${target.fullName} will be signed out immediately and cannot sign in until the account is reactivated.`
      }
      variant={next ? 'info' : 'danger'}
      confirmLabel={next ? 'Activate' : 'Deactivate'}
      isLoading={setActive.isPending}
    />
  );
}

/* -------------------------------------------------------------------------- */
/*  Delete (type the phone number to confirm)                                  */
/* -------------------------------------------------------------------------- */

function DeleteUserDialog({ target, onClose, onDone }: DialogProps) {
  const { remove } = useUserMutations();
  const [typed, setTyped] = useState('');
  const valid = typed.trim() === target.phone;

  return (
    <Modal
      open
      onClose={onClose}
      title="Delete user"
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            variant="danger"
            isLoading={remove.isPending}
            isDisabled={!valid}
            onClick={async () => {
              await remove.mutateAsync(target.id);
              onDone();
            }}
          >
            Delete permanently
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-3 rounded-xl bg-destructive/10 p-3 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <p>
            {target.fullName} will be removed from every list and signed out. Their history stays in the audit log.
          </p>
        </div>
        <Input
          label={`Type ${target.phone} to confirm`}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={target.phone}
          autoComplete="off"
        />
      </div>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/*  Dispatcher                                                                 */
/* -------------------------------------------------------------------------- */

export function UserActionDialogs({
  target,
  action,
  onClose,
  onDone,
}: {
  target: DialogTarget | null;
  action: UserAction | null;
  /** Dismissed without saving. */
  onClose: () => void;
  /** Saved successfully (defaults to onClose). */
  onDone?: () => void;
}) {
  if (!target || !action) return null;
  const props: DialogProps = { target, onClose, onDone: onDone ?? onClose };
  switch (action) {
    case 'edit':
      return <EditUserDialog {...props} />;
    case 'reset':
      return <ResetPasswordDialog {...props} />;
    case 'role':
      return <ChangeRoleDialog {...props} />;
    case 'toggle':
      return <ToggleStatusDialog {...props} />;
    case 'delete':
      return <DeleteUserDialog {...props} />;
    default:
      return null;
  }
}

/* -------------------------------------------------------------------------- */
/*  Invite                                                                     */
/* -------------------------------------------------------------------------- */

export function InviteUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { create } = useUserMutations();
  const actor = useAuth((s) => s.user);
  const actorIsSuper = actor?.role === UserRole.SUPER_ADMIN;
  const { data: catalog } = usePermissionsCatalog();
  const hubOptions = useHubOptions();
  const pickupShopOptions = usePickupShopOptions();
  const empty = {
    fullName: '', phone: '', email: '', password: '',
    role: UserRole.ADMIN as string, hubId: '', pickupShopId: '',
  };
  const [form, setForm] = useState(empty);

  useEffect(() => {
    if (!open) setForm(empty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const roleOptions = useMemo(() => {
    const roles = Object.keys(catalog?.rolePermissions ?? {}).filter((r) => actorIsSuper || r !== UserRole.SUPER_ADMIN);
    return roles.map((r) => ({ value: r, label: ROLE_LABELS[r] || formatRole(r) }));
  }, [catalog, actorIsSuper]);

  const hubRole = isHubStaffRole(form.role);
  const shopRole = isPickupShopRole(form.role);
  const valid = form.fullName.trim().length >= 2
    && PHONE_RE.test(form.phone.trim())
    && form.password.length >= 8
    && !!form.role
    && (!hubRole || !!form.hubId)
    && (!shopRole || !!form.pickupShopId);

  const submit = async () => {
    await create.mutateAsync({
      fullName: form.fullName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim() || undefined,
      password: form.password,
      role: form.role,
      hubId: hubRole ? form.hubId : undefined,
      pickupShopId: shopRole ? form.pickupShopId : undefined,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Invite user"
      description="Create an account with a role. The user signs in with this phone number and password."
      size="md"
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={<UserPlus className="h-4 w-4" />} isLoading={create.isPending} isDisabled={!valid} onClick={submit}>
            Invite user
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <Input label="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="e.g. Rahul Ahmed" />
        <Input label="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+8801XXXXXXXXX" />
        <Input label="Email (optional)" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="user@example.com" />
        <Input label="Temporary password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters" autoComplete="new-password" />
        <Select label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, hubId: '', pickupShopId: '' })} options={roleOptions} />
        {hubRole && (
          <Select placeholder="" label="Assigned hub"
            value={form.hubId}
            onChange={(e) => setForm({ ...form, hubId: e.target.value })}
            options={[{ value: '', label: 'Select a hub' }, ...hubOptions]}
            required
          />
        )}
        {shopRole && (
          <Select placeholder="" label="Assigned pickup shop"
            value={form.pickupShopId}
            onChange={(e) => setForm({ ...form, pickupShopId: e.target.value })}
            options={[{ value: '', label: 'Select a pickup shop' }, ...pickupShopOptions]}
            required
          />
        )}
      </div>
    </Modal>
  );
}
