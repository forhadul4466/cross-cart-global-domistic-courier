'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { merchantsApi, mapsApi } from '@crosscart/api-client';
import { toast, LocationMap, RecipientAddressInput, ConfirmDialog } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { normalizeBdPhone, getCurrentPosition, hasCoordinates } from '@crosscart/utils';
import { Store, Plus, Pencil, Trash2, Loader2, LocateFixed, Star, MapPin } from 'lucide-react';

const emptyForm = {
  name: '',
  contactName: '',
  phone: '',
  address: '',
  city: '',
  district: '',
  division: '',
  postalCode: '',
  latitude: undefined as number | undefined,
  longitude: undefined as number | undefined,
  googleMapsLink: '',
  isDefault: false,
};

export default function StoresPage() {
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<any | null>(null);

  // Stores are used as the sender / pickup address, so always read them fresh
  // when the page opens instead of showing a stale cached list.
  const { data: stores, isLoading, isError, refetch } = useQuery({
    queryKey: ['merchant-stores'],
    queryFn: () => merchantsApi.getMyStores(),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['merchant-stores'] });

  const createMutation = useMutation({
    mutationFn: (data: any) => merchantsApi.createStore(data),
    onSuccess: (created: any) => {
      // Show the new store immediately, even before the refetch completes.
      if (created?.id) {
        queryClient.setQueryData(['merchant-stores'], (old: any) => {
          const list = Array.isArray(old) ? old : [];
          return [...list.filter((s: any) => s.id !== created.id), created];
        });
      }
      invalidate();
      resetForm();
      toast.success('Store added', 'You can now use it as a pickup location.');
    },
    onError: (err: any) => toast.error('Could not add store', err?.response?.data?.message || err.message),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => merchantsApi.updateStore(id, data),
    onSuccess: () => { invalidate(); resetForm(); toast.success('Store updated'); },
    onError: (err: any) => toast.error('Could not update store', err?.response?.data?.message || err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => merchantsApi.deleteStore(id),
    onSuccess: () => { invalidate(); setDeleteTarget(null); toast.success('Store removed'); },
    onError: (err: any) => toast.error('Could not remove store', err?.response?.data?.message || err.message),
  });

  const defaultMutation = useMutation({
    mutationFn: (id: string) => merchantsApi.setDefaultStore(id),
    onSuccess: () => { invalidate(); toast.success('Default store updated'); },
    onError: (err: any) => toast.error('Could not update default store', err?.response?.data?.message || err.message),
  });

  const resetForm = () => {
    setShowForm(false);
    setEditId(null);
    setForm({ ...emptyForm });
    setAddressSelection(null);
    setLocationError('');
    setAccuracy(null);
  };

  const handleEdit = (s: any) => {
    setEditId(s.id);
    setForm({
      name: s.name || '',
      contactName: s.contactName || '',
      phone: s.phone || '',
      address: s.address || '',
      city: s.city || '',
      district: s.district || '',
      division: s.division || '',
      postalCode: s.postalCode || '',
      latitude: typeof s.latitude === 'number' ? s.latitude : undefined,
      longitude: typeof s.longitude === 'number' ? s.longitude : undefined,
      googleMapsLink: s.googleMapsLink || '',
      isDefault: !!s.isDefault,
    });
    setLocationError('');
    setAccuracy(null);
    setAddressSelection(s.deliveryArea ?? null);
    setShowForm(true);
  };

  const handleUseCurrentLocation = async () => {
    setLocating(true);
    setLocationError('');
    try {
      const pos = await getCurrentPosition();
      setAccuracy(pos.accuracy);
      setForm((f) => ({
        ...f,
        latitude: pos.latitude,
        longitude: pos.longitude,
        googleMapsLink: `https://www.google.com/maps?q=${pos.latitude},${pos.longitude}`,
      }));
      try {
        const geo = await mapsApi.reverse(pos.latitude, pos.longitude);
        setForm((f) => ({
          ...f,
          latitude: pos.latitude,
          longitude: pos.longitude,
          address: f.address || geo.address || '',
          city: f.city || geo.upazila || '',
          district: f.district || geo.district || '',
          division: f.division || geo.division || '',
        }));
      } catch {
        // Best-effort: coordinates are already captured.
      }
    } catch (err: any) {
      setLocationError(err.message || 'Could not get your location');
    } finally {
      setLocating(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!normalizeBdPhone(form.phone)) {
      toast.error('Invalid phone number', 'Use 017XXXXXXXX or +8801XXXXXXXXX');
      return;
    }
    const payload = {
      ...form,
      phone: normalizeBdPhone(form.phone),
      contactName: form.contactName || form.name,
      postalCode: form.postalCode || '',
      googleMapsLink: form.googleMapsLink || '',
      deliveryArea: addressSelection ?? undefined,
    };
    if (editId) updateMutation.mutate({ id: editId, data: payload });
    else createMutation.mutate({ ...payload, isDefault: form.isDefault || !stores?.length });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Account</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">My Stores</h1>
          <p className="mt-1 text-sm text-ink-500">
            Store addresses become the sender address and pickup location for your parcels.
          </p>
        </div>
        {!showForm && (
          <button onClick={() => { resetForm(); setShowForm(true); }} className="mp-btn-primary">
            <Plus className="h-4 w-4" /> Add Store
          </button>
        )}
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="mp-card space-y-5 p-6">
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={locating}
            className="mp-btn-secondary"
          >
            {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
            {locating ? 'Getting your location...' : 'Use my current location'}
          </button>

          {locationError && <p className="text-xs text-red-600">{locationError}</p>}
          {hasCoordinates(form.latitude, form.longitude) && (
            <p className="text-xs text-ink-500">
              Location captured{accuracy ? ` (accurate within ~${accuracy}m)` : ''}. Riders will be geo-fenced to this point.
            </p>
          )}

          <LocationMap
            latitude={form.latitude}
            longitude={form.longitude}
            label="Store location"
            description={form.district || undefined}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mp-label">Store name <span className="text-red-500">*</span></label>
              <input className="mp-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Main Outlet, Warehouse" required />
            </div>
            <div>
              <label className="mp-label">Contact person</label>
              <input className="mp-input" value={form.contactName} onChange={(e) => setForm({ ...form, contactName: e.target.value })} placeholder="Person the rider should ask for" />
            </div>
            <div>
              <label className="mp-label">Phone <span className="text-red-500">*</span></label>
              <input className="mp-input" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="01XXXXXXXXX" required />
            </div>
            <div>
              <label className="mp-label">District <span className="text-red-500">*</span></label>
              <input className="mp-input" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} placeholder="District" required />
            </div>
            <div className="sm:col-span-2">
              <RecipientAddressInput
                label="Store Address"
                required
                value={form.address}
                onValueChange={(value) => setForm((f) => ({ ...f, address: value }))}
                selection={addressSelection}
                onSelectionChange={(selection) => {
                  setAddressSelection(selection);
                  if (!selection) return;
                  setForm((f) => ({
                    ...f,
                    division: selection.divisionName ?? f.division,
                    district: selection.districtName ?? f.district,
                    city: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? f.city,
                    postalCode: selection.postalCode ?? f.postalCode,
                    latitude: selection.latitude ?? f.latitude,
                    longitude: selection.longitude ?? f.longitude,
                  }));
                }}
                helperText="Type the full store address. We will detect the division, district, thana, area and postal code for you."
              />
            </div>
            <div>
              <label className="mp-label">City / Thana <span className="text-red-500">*</span></label>
              <input className="mp-input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="e.g. Gulshan" required />
            </div>
            <div>
              <label className="mp-label">Division <span className="text-red-500">*</span></label>
              <input className="mp-input" value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })} placeholder="Division" required />
            </div>
            <div>
              <label className="mp-label">Postal code</label>
              <input className="mp-input" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} placeholder="e.g. 1212" />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm text-ink-700">
                <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} className="h-4 w-4 rounded border-ink-300" />
                Use as default store
              </label>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={resetForm} className="mp-btn-secondary">Cancel</button>
            <button type="submit" disabled={createMutation.isPending || updateMutation.isPending} className="mp-btn-primary">
              {(createMutation.isPending || updateMutation.isPending) && <Loader2 className="h-4 w-4 animate-spin" />}
              {editId ? 'Update store' : 'Save store'}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="mp-card flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin text-brand-600" /></div>
      ) : isError ? (
        <div className="mp-card p-12 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-red-50">
            <Store className="h-6 w-6 text-red-500" />
          </div>
          <h3 className="text-base font-semibold text-ink-900">Could not load your stores</h3>
          <p className="mt-1 text-sm text-ink-500">Check your connection and try again.</p>
          <button onClick={() => refetch()} className="mp-btn-secondary mt-5">Try again</button>
        </div>
      ) : !stores?.length ? (
        !showForm && (
          <div className="mp-card p-12 text-center">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-ink-50">
              <Store className="h-6 w-6 text-ink-400" />
            </div>
            <h3 className="text-base font-semibold text-ink-900">No stores yet</h3>
            <p className="mt-1 text-sm text-ink-500">
              Add your first store so parcels use the right pickup address.
            </p>
            <button onClick={() => { resetForm(); setShowForm(true); }} className="mp-btn-primary mt-5">
              <Plus className="h-4 w-4" /> Add Store
            </button>
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {stores.map((s: any) => (
            <div key={s.id} className="mp-card overflow-hidden">
              <div className="flex items-start justify-between gap-3 p-5 pb-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate text-base font-semibold text-ink-900">{s.name}</h3>
                    {s.isDefault && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        <Star className="h-3 w-3" /> Default
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-ink-600">{s.address}</p>
                  <p className="mt-0.5 text-xs text-ink-400">
                    {s.city}, {s.district}, {s.division}
                  </p>
                  <p className="mt-1 text-xs text-ink-500">{s.contactName || s.name} · {s.phone}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {!s.isDefault && (
                    <button
                      onClick={() => defaultMutation.mutate(s.id)}
                      className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-50 hover:text-amber-600"
                      title="Set as default"
                    >
                      <Star className="h-4 w-4" />
                    </button>
                  )}
                  <button onClick={() => handleEdit(s)} className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-50 hover:text-ink-700" title="Edit">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => setDeleteTarget(s)}
                    className="rounded-lg p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-600"
                    title="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {hasCoordinates(s.latitude, s.longitude) ? (
                <LocationMap latitude={s.latitude} longitude={s.longitude} height={150} className="rounded-none border-0 border-t" />
              ) : (
                <div className="flex items-center gap-2 border-t border-ink-100 bg-amber-50/60 px-5 py-3 text-xs text-amber-700">
                  <MapPin className="h-3.5 w-3.5" />
                  No location pinned — edit and use “Use my current location”.
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        title="Remove store?"
        message={`“${deleteTarget?.name ?? 'This store'}” will no longer be available as a pickup location. Existing parcels are not affected.`}
        confirmLabel="Remove Store"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
