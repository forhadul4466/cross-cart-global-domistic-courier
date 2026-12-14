'use client';

import { useState } from 'react';
import { useMyStaff, useCreateStaff, useUpdateStaff, useRemoveStaff } from '@crosscart/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { toast, ConfirmDialog } from '@crosscart/ui';
import { Users, Plus, Pencil, Loader2, UserCheck, UserX, ShieldCheck } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@crosscart/utils';

const emptyForm = {
  fullName: '',
  phone: '',
  email: '',
  password: '',
  permissions: [] as string[],
};

/** The backend allows exactly these permissions for MERCHANT_STAFF. */
const STAFF_PERMISSIONS: Array<{ value: string; label: string }> = [
  { value: 'parcels:create', label: 'Create parcels' },
  { value: 'parcels:read', label: 'View parcels' },
  { value: 'parcels:update', label: 'Update parcels' },
  { value: 'parcels:cancel', label: 'Cancel parcels' },
  { value: 'parcels:bulk_create', label: 'Bulk import' },
  { value: 'merchants:read', label: 'View merchant profile' },
  { value: 'finance:read', label: 'View wallet & invoices' },
  { value: 'finance:wallet', label: 'Use merchant wallet' },
  { value: 'reports:view', label: 'View reports' },
  { value: 'reports:export', label: 'Export reports' },
];

export default function StaffPage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [removeTarget, setRemoveTarget] = useState<any | null>(null);

  const { data: staff, isLoading } = useMyStaff();
  const createStaff = useCreateStaff();
  const updateStaff = useUpdateStaff();
  const removeStaff = useRemoveStaff();

  const list: any[] = Array.isArray(staff) ? staff : (staff as any)?.data ?? [];

  const resetForm = () => {
    setForm({ ...emptyForm });
    setEditId(null);
    setShowForm(false);
  };

  const beginEdit = (member: any) => {
    setForm({
      fullName: member.fullName || '',
      phone: member.phone || '',
      email: member.email || '',
      password: '',
      permissions: member.permissions ?? [],
    });
    setEditId(member.id);
    setShowForm(true);
  };

  const togglePermission = (permission: string) => {
    setForm((f) => ({
      ...f,
      permissions: f.permissions.includes(permission)
        ? f.permissions.filter((p) => p !== permission)
        : [...f.permissions, permission],
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password && form.password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }
    if (editId) {
      updateStaff.mutate(
        {
          staffId: editId,
          data: {
            fullName: form.fullName,
            email: form.email || undefined,
            ...(form.password ? { password: form.password } : {}),
            permissions: form.permissions,
          },
        },
        {
          onSuccess: () => { resetForm(); toast.success('Staff member updated'); },
          onError: (err: any) => toast.error('Could not update staff', err?.response?.data?.message || err.message),
        },
      );
    } else {
      createStaff.mutate(
        {
          fullName: form.fullName,
          phone: form.phone,
          email: form.email || undefined,
          password: form.password,
          permissions: form.permissions,
        },
        {
          onSuccess: () => { resetForm(); toast.success('Staff account created', 'They can log in with this phone and password.'); },
          onError: (err: any) => toast.error('Could not create staff', err?.response?.data?.message || err.message),
        },
      );
    }
  };

  const handleToggleActive = (member: any) => {
    updateStaff.mutate(
      { staffId: member.id, data: { isActive: !member.isActive } },
      {
        onSuccess: () => toast.success(member.isActive ? 'Staff member deactivated' : 'Staff member re-activated'),
        onError: (err: any) => toast.error('Could not update staff', err?.response?.data?.message || err.message),
      },
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Account</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Staff Accounts</h1>
          <p className="mt-1 text-sm text-ink-500">
            Sub-accounts for your team. Each member logs in with their own phone and can only do what you allow.
          </p>
        </div>
        {!showForm && (
          <button onClick={() => { resetForm(); setShowForm(true); }} className="mp-btn-primary">
            <Plus className="h-4 w-4" /> Add Staff
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="mp-card space-y-5 p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mp-label">Full name <span className="text-red-500">*</span></label>
              <input className="mp-input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="e.g. Rashidul Karim" required />
            </div>
            <div>
              <label className="mp-label">
                Phone {!editId && <span className="text-red-500">*</span>}
              </label>
              <input
                className="mp-input"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="01XXXXXXXXX"
                disabled={!!editId}
                required={!editId}
              />
              {editId && <p className="mt-1 text-xs text-ink-400">Phone cannot be changed after creation.</p>}
            </div>
            <div>
              <label className="mp-label">Email</label>
              <input className="mp-input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="optional" />
            </div>
            <div>
              <label className="mp-label">
                Password {editId ? <span className="text-ink-400">(leave blank to keep)</span> : <span className="text-red-500">*</span>}
              </label>
              <input
                className="mp-input"
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder={editId ? 'optional' : 'minimum 8 characters'}
                required={!editId}
              />
            </div>
          </div>

          <div>
            <p className="mp-label mb-2">
              <ShieldCheck className="mr-1 inline h-4 w-4 text-brand-600" />
              Permissions {form.permissions.length === 0 && !editId && (
                <span className="font-normal text-ink-400">(blank = all permissions)</span>
              )}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {STAFF_PERMISSIONS.map((p) => (
                <label
                  key={p.value}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors',
                    form.permissions.includes(p.value)
                      ? 'border-brand-200 bg-brand-50 text-brand-700'
                      : 'border-ink-100 text-ink-600 hover:bg-ink-25',
                  )}
                >
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-ink-200 text-brand-600 focus:ring-brand-500"
                    checked={form.permissions.includes(p.value)}
                    onChange={() => togglePermission(p.value)}
                  />
                  {p.label}
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button type="button" onClick={resetForm} className="mp-btn-secondary">Cancel</button>
            <button type="submit" className="mp-btn-primary" disabled={createStaff.isPending || updateStaff.isPending}>
              {(createStaff.isPending || updateStaff.isPending) ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {editId ? 'Save Changes' : 'Create Staff Account'}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
        </div>
      ) : list.length === 0 ? (
        <div className="mp-card p-10 text-center">
          <Users className="mx-auto mb-3 h-10 w-10 text-ink-300" />
          <p className="text-sm text-ink-400">No staff accounts yet. Add your team members so they can manage parcels for you.</p>
        </div>
      ) : (
        <div className="mp-card divide-y divide-ink-100 overflow-hidden">
          {list.map((member: any) => (
            <div key={member.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <div className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-xl',
                  member.isActive ? 'bg-brand-50 text-brand-600' : 'bg-ink-100 text-ink-400',
                )}>
                  <span className="text-sm font-semibold">
                    {(member.fullName?.[0] || 'U').toUpperCase()}
                  </span>
                </div>
                <div>
                  <p className="text-sm font-semibold text-ink-900">{member.fullName}</p>
                  <p className="text-xs text-ink-400">
                    {member.phone}{member.email ? ` · ${member.email}` : ''}
                    {member.lastLoginAt ? ` · last login ${format(new Date(member.lastLoginAt), 'MMM d')}` : ' · never logged in'}
                  </p>
                  {member.permissions?.length > 0 && (
                    <p className="mt-0.5 text-xs text-ink-400">
                      {member.permissions.length} permission{member.permissions.length > 1 ? 's' : ''}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className={cn(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium',
                  member.isActive ? 'bg-green-50 text-green-700' : 'bg-ink-100 text-ink-500',
                )}>
                  {member.isActive ? <UserCheck className="h-3 w-3" /> : <UserX className="h-3 w-3" />}
                  {member.isActive ? 'Active' : 'Inactive'}
                </span>
                <button onClick={() => beginEdit(member)} className="mp-btn-secondary !px-3 !py-1.5 text-xs">
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button onClick={() => handleToggleActive(member)} className="mp-btn-secondary !px-3 !py-1.5 text-xs">
                  {member.isActive ? 'Deactivate' : 'Activate'}
                </button>
                {member.isActive && (
                  <button
                    onClick={() => setRemoveTarget(member)}
                    className="mp-btn-secondary !px-3 !py-1.5 text-xs !text-red-600"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!removeTarget}
        onClose={() => setRemoveTarget(null)}
        onConfirm={() => {
          if (!removeTarget) return;
          removeStaff.mutate(removeTarget.id, {
            onSuccess: () => { setRemoveTarget(null); toast.success('Staff member removed'); },
            onError: (err: any) => toast.error('Could not remove staff', err?.response?.data?.message || err.message),
          });
        }}
        title="Remove staff member"
        message={`Deactivate ${removeTarget?.fullName || 'this staff member'}? Their sessions and permissions are revoked immediately. They can be re-activated later.`}
        variant="danger"
        confirmLabel="Remove"
        isLoading={removeStaff.isPending}
      />
    </div>
  );
}
