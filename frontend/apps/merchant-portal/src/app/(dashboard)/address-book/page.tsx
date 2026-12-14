'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { merchantsApi } from '@crosscart/api-client';
import { toast, ConfirmDialog, RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { normalizeBdPhone } from '@crosscart/utils';
import { BookUser, Plus, Pencil, Trash2, Star, Search, Loader2, MapPin, Phone } from 'lucide-react';

const emptyForm = {
  label: '',
  fullName: '',
  phone: '',
  alternatePhone: '',
  address: '',
  city: '',
  district: '',
  division: '',
  postalCode: '',
  isDefault: false,
};

export default function AddressBookPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [selection, setSelection] = useState<RecipientAddressSelection | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['merchant-address-book', search],
    queryFn: () => merchantsApi.getAddressBook({ search: search.trim() || undefined, limit: 100 }),
    staleTime: 15_000,
  });

  const entries: any[] = useMemo(() => {
    const value: any = data;
    return Array.isArray(value) ? value : value?.data ?? [];
  }, [data]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['merchant-address-book'] });

  const createMutation = useMutation({
    mutationFn: (payload: any) => merchantsApi.createAddressBookEntry(payload),
    onSuccess: () => { invalidate(); resetForm(); toast.success('Recipient saved', 'You can pick this address when creating a parcel.'); },
    onError: (err: any) => toast.error('Could not save recipient', err?.response?.data?.message || err.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: any }) => merchantsApi.updateAddressBookEntry(id, payload),
    onSuccess: () => { invalidate(); resetForm(); toast.success('Recipient updated'); },
    onError: (err: any) => toast.error('Could not update recipient', err?.response?.data?.message || err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => merchantsApi.deleteAddressBookEntry(id),
    onSuccess: () => { invalidate(); setDeleteTarget(null); toast.success('Recipient removed'); },
    onError: (err: any) => toast.error('Could not remove recipient', err?.response?.data?.message || err.message),
  });

  const defaultMutation = useMutation({
    mutationFn: (id: string) => merchantsApi.setDefaultAddressBookEntry(id),
    onSuccess: () => { invalidate(); toast.success('Default recipient updated'); },
    onError: (err: any) => toast.error('Could not update default', err?.response?.data?.message || err.message),
  });

  const resetForm = () => {
    setShowForm(false);
    setEditId(null);
    setForm({ ...emptyForm });
    setSelection(null);
  };

  const beginEdit = (entry: any) => {
    setEditId(entry.id);
    setForm({
      label: entry.label || '',
      fullName: entry.fullName || '',
      phone: entry.phone || '',
      alternatePhone: entry.alternatePhone || '',
      address: entry.address || '',
      city: entry.city || '',
      district: entry.district || '',
      division: entry.division || '',
      postalCode: entry.postalCode || '',
      isDefault: !!entry.isDefault,
    });
    setSelection(entry.deliveryArea ?? null);
    setShowForm(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const phone = normalizeBdPhone(form.phone);
    if (!phone?.startsWith('+880')) {
      toast.error('Invalid phone number', 'Use 017XXXXXXXX or +8801XXXXXXXXX');
      return;
    }
    const payload = {
      ...form,
      phone,
      alternatePhone: form.alternatePhone ? normalizeBdPhone(form.alternatePhone) || form.alternatePhone : '',
      postalCode: form.postalCode || '',
      deliveryArea: selection ?? undefined,
      latitude: selection?.latitude ?? undefined,
      longitude: selection?.longitude ?? undefined,
    };
    if (editId) updateMutation.mutate({ id: editId, payload });
    else createMutation.mutate(payload);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Shipment</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Recipient Address Book</h1>
          <p className="mt-1 text-sm text-ink-500">
            Save regular recipients once, then reuse the verified address when booking parcels.
          </p>
        </div>
        {!showForm && (
          <button onClick={() => { resetForm(); setShowForm(true); }} className="mp-btn-primary">
            <Plus className="h-4 w-4" /> Add Recipient
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="mp-card space-y-5 p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink-900">{editId ? 'Edit recipient' : 'New recipient'}</h2>
            <button type="button" onClick={resetForm} className="text-sm font-medium text-ink-500 hover:text-ink-700">
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mp-label">Label</label>
              <input className="mp-input" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="e.g. Home, Office, Regular customer" />
            </div>
            <div>
              <label className="mp-label">Recipient name <span className="text-red-500">*</span></label>
              <input className="mp-input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Full name" required />
            </div>
            <div>
              <label className="mp-label">Phone <span className="text-red-500">*</span></label>
              <input className="mp-input" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="01XXXXXXXXX" required />
            </div>
            <div>
              <label className="mp-label">Alternate phone</label>
              <input className="mp-input" type="tel" value={form.alternatePhone} onChange={(e) => setForm({ ...form, alternatePhone: e.target.value })} placeholder="Optional" />
            </div>
            <div className="sm:col-span-2">
              <RecipientAddressInput
                value={form.address}
                onValueChange={(value) => setForm((f) => ({ ...f, address: value }))}
                selection={selection}
                onSelectionChange={(next) => {
                  setSelection(next);
                  if (!next) return;
                  setForm((f) => ({
                    ...f,
                    division: next.divisionName ?? f.division,
                    district: next.districtName ?? f.district,
                    city: next.thanaName ?? next.upazilaName ?? next.areaName ?? f.city,
                    postalCode: next.postalCode ?? f.postalCode,
                  }));
                }}
                label="Recipient address"
                required
              />
            </div>
            <div>
              <label className="mp-label">City / thana <span className="text-red-500">*</span></label>
              <input className="mp-input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required />
            </div>
            <div>
              <label className="mp-label">District <span className="text-red-500">*</span></label>
              <input className="mp-input" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} required />
            </div>
            <div>
              <label className="mp-label">Division <span className="text-red-500">*</span></label>
              <input className="mp-input" value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })} required />
            </div>
            <div>
              <label className="mp-label">Postal code</label>
              <input className="mp-input" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-ink-600">
            <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
            Use as the default recipient for new parcels
          </label>

          <div className="flex justify-end gap-3">
            <button type="button" onClick={resetForm} className="mp-btn-secondary">Cancel</button>
            <button type="submit" disabled={createMutation.isPending || updateMutation.isPending} className="mp-btn-primary">
              {(createMutation.isPending || updateMutation.isPending) && <Loader2 className="h-4 w-4 animate-spin" />}
              {editId ? 'Save changes' : 'Save recipient'}
            </button>
          </div>
        </form>
      )}

      <div className="mp-card p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            className="mp-input pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, phone, label or address"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="mp-card flex items-center justify-center gap-2 p-10 text-sm text-ink-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading address book...
        </div>
      ) : isError ? (
        <div className="mp-card p-6 text-sm text-red-600">
          Could not load the address book. <button onClick={() => refetch()} className="font-semibold underline">Retry</button>
        </div>
      ) : entries.length === 0 ? (
        <div className="mp-card flex flex-col items-center gap-3 p-12 text-center">
          <BookUser className="h-10 w-10 text-ink-300" />
          <div>
            <p className="font-semibold text-ink-900">{search ? 'No matching recipients' : 'Your address book is empty'}</p>
            <p className="mt-1 text-sm text-ink-500">
              {search ? 'Try a different name, phone or area.' : 'Add regular recipients to book parcels in a few clicks.'}
            </p>
          </div>
          {!search && (
            <button onClick={() => { resetForm(); setShowForm(true); }} className="mp-btn-primary">
              <Plus className="h-4 w-4" /> Add Recipient
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {entries.map((entry) => (
            <div key={entry.id} className="mp-card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold text-ink-900">{entry.fullName}</p>
                    {entry.isDefault && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                        <Star className="h-3 w-3" /> Default
                      </span>
                    )}
                    {entry.label && <span className="rounded-full bg-ink-100 px-2 py-0.5 text-[11px] font-medium text-ink-600">{entry.label}</span>}
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-500">
                    <Phone className="h-3.5 w-3.5" /> {entry.phone}
                    {entry.alternatePhone ? <span className="text-ink-400">· {entry.alternatePhone}</span> : null}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {!entry.isDefault && (
                    <button
                      onClick={() => defaultMutation.mutate(entry.id)}
                      disabled={defaultMutation.isPending}
                      className="rounded-lg p-2 text-ink-400 hover:bg-ink-50 hover:text-brand-600"
                      title="Set as default"
                    >
                      <Star className="h-4 w-4" />
                    </button>
                  )}
                  <button onClick={() => beginEdit(entry)} className="rounded-lg p-2 text-ink-400 hover:bg-ink-50 hover:text-ink-700" title="Edit">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button onClick={() => setDeleteTarget(entry)} className="rounded-lg p-2 text-ink-400 hover:bg-red-50 hover:text-red-600" title="Remove">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <p className="mt-3 flex items-start gap-1.5 text-sm text-ink-600">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
                <span>{[entry.address, entry.city, entry.district].filter(Boolean).join(', ')}</span>
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-ink-400">
                <span>{entry.usageCount || 0} booking{entry.usageCount === 1 ? '' : 's'}</span>
                {entry.lastUsedAt ? <span>Last used {new Date(entry.lastUsedAt).toLocaleDateString()}</span> : null}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        title="Remove recipient?"
        message={`"${deleteTarget?.fullName ?? 'This recipient'}" will be removed from the address book. Existing parcels are not affected.`}
        confirmLabel="Remove Recipient"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
