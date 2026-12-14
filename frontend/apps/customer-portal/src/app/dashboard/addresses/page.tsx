'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customerApi, mapsApi } from '@/lib/api';
import { MapPin, Plus, Pencil, Trash2, Loader2, LocateFixed, CheckCircle2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LocationMap, RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { getCurrentPosition, hasCoordinates } from '@crosscart/utils';

const emptyForm = {
  label: '',
  fullName: '',
  phone: '',
  address: '',
  city: '',
  district: '',
  division: '',
  alternatePhone: '',
  postalCode: '',
  latitude: undefined as number | undefined,
  longitude: undefined as number | undefined,
  googleMapsLink: '',
  isDefault: false,
};

export default function AddressesPage() {
  const queryClient = useQueryClient();
  const router = useRouter();

  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const [accuracy, setAccuracy] = useState<number | null>(null);

  const { data: addresses, isLoading } = useQuery({
    queryKey: ['customer-addresses'],
    queryFn: () => customerApi.getAddresses(),
  });

  // First-time users land here without any saved address: open the form.
  const isOnboarding = !isLoading && (addresses?.length ?? 0) === 0;

  useEffect(() => {
    if (isOnboarding && !editId) setShowForm(true);
  }, [isOnboarding, editId]);

  const afterSave = async () => {
    await queryClient.invalidateQueries({ queryKey: ['customer-addresses'] });
    resetForm();
    if (isOnboarding) router.replace('/dashboard');
  };

  const createMutation = useMutation({
    mutationFn: (data: any) => customerApi.createAddress(data),
    onSuccess: afterSave,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => customerApi.updateAddress(id, data),
    onSuccess: afterSave,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => customerApi.deleteAddress(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['customer-addresses'] }),
  });

  const resetForm = () => {
    setShowForm(false);
    setEditId(null);
    setForm({ ...emptyForm });
    setAddressSelection(null);
    setLocationError('');
    setAccuracy(null);
  };

  const handleEdit = (a: any) => {
    setEditId(a.id);
    setForm({
      label: a.label || '',
      fullName: a.fullName || '',
      phone: a.phone || '',
      address: a.address || '',
      city: a.city || '',
      district: a.district || '',
      division: a.division || '',
      alternatePhone: a.alternatePhone || '',
      postalCode: a.postalCode || '',
      latitude: typeof a.latitude === 'number' ? a.latitude : undefined,
      longitude: typeof a.longitude === 'number' ? a.longitude : undefined,
      googleMapsLink: a.googleMapsLink || '',
      isDefault: a.isDefault || false,
    });
    setLocationError('');
    setAccuracy(null);
    setAddressSelection(a.deliveryArea ?? null);
    setShowForm(true);
  };

  /** Capture the browser geolocation and reverse-geocode it into the form. */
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
        // Reverse geocoding is best-effort; coordinates are already saved.
      }
    } catch (err: any) {
      setLocationError(err.message || 'Could not get your location');
    } finally {
      setLocating(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      alternatePhone: form.alternatePhone || '',
      postalCode: form.postalCode || '',
      googleMapsLink: form.googleMapsLink || '',
      latitude: form.latitude,
      longitude: form.longitude,
      deliveryArea: addressSelection ?? undefined,
    };

    if (editId) {
      updateMutation.mutate({ id: editId, data: payload });
    } else {
      createMutation.mutate({ ...payload, isDefault: form.isDefault || !addresses?.length });
    }
  };

  const mutationError = (createMutation.error || updateMutation.error) as Error | null;

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-warm-900 tracking-tight">
            {isOnboarding ? 'Add your delivery address' : 'Saved Addresses'}
          </h1>
          <p className="text-sm text-warm-400 mt-1">
            {isOnboarding
              ? 'Set up an address before sending your first parcel. We will pin it on the map.'
              : 'Manage your frequently used addresses.'}
          </p>
        </div>
        {!isOnboarding && (
          <button onClick={() => { resetForm(); setShowForm(true); }} className="pn-btn-primary">
            <Plus className="h-4 w-4" /> Add Address
          </button>
        )}
      </div>

      {isOnboarding && (
        <div className="rounded-xl border border-pn-200 bg-pn-50 p-4 flex items-start gap-3">
          <CheckCircle2 className="h-5 w-5 text-pn-600 shrink-0 mt-0.5" />
          <p className="text-sm text-pn-800">
            Your address is used as the sender / pickup address for parcels you send.
          </p>
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="pn-card p-6 space-y-4">
          {mutationError && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">
              {mutationError.message || 'Failed to save address'}
            </div>
          )}

          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={locating}
            className="pn-btn-secondary w-full sm:w-auto"
          >
            {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
            {locating ? 'Getting your location...' : 'Use my current location'}
          </button>

          {locationError && <p className="text-xs text-red-600">{locationError}</p>}
          {hasCoordinates(form.latitude, form.longitude) && (
            <p className="text-xs text-warm-500">
              Location captured{accuracy ? ` (accurate within ~${accuracy}m)` : ''}.
            </p>
          )}

          <LocationMap
            latitude={form.latitude}
            longitude={form.longitude}
            label="Address location"
            description={form.district || undefined}
          />

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="pn-label">Full Name</label>
              <input type="text" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Full Name" required className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Phone Number</label>
              <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="01XXXXXXXXX" required className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Label</label>
              <input type="text" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="e.g. Home, Office" className="pn-input" />
            </div>
            <div>
              <label className="pn-label">District</label>
              <input type="text" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} placeholder="District" required className="pn-input" />
            </div>
            <div className="sm:col-span-2">
              <RecipientAddressInput
                label="Address"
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
                helperText="Type the full address in Bangla or English. We will detect the division, district, thana, area and postal code for you."
              />
            </div>
            <div>
              <label className="pn-label">City / Thana</label>
              <input type="text" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="City" required className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Division</label>
              <input type="text" value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })} placeholder="Division" required className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Postal Code</label>
              <input type="text" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} placeholder="e.g. 1212" className="pn-input" />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 text-sm text-warm-700">
                <input
                  type="checkbox"
                  checked={form.isDefault}
                  onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                  className="h-4 w-4 rounded border-warm-300"
                />
                Set as default address
              </label>
            </div>
          </div>

          <div className="flex items-center gap-3 justify-end">
            {!isOnboarding && <button type="button" onClick={resetForm} className="pn-btn-ghost">Cancel</button>}
            <button type="submit" disabled={createMutation.isPending || updateMutation.isPending} className="pn-btn-primary">
              {(createMutation.isPending || updateMutation.isPending) && <Loader2 className="h-4 w-4 animate-spin" />}
              {editId ? 'Update' : 'Save address'}
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-pn-600" /></div>
      ) : addresses?.length === 0 ? (
        !showForm && (
          <div className="text-center py-16 pn-card">
            <div className="w-14 h-14 rounded-2xl bg-warm-100 flex items-center justify-center mx-auto mb-4">
              <MapPin className="h-7 w-7 text-warm-300" />
            </div>
            <p className="text-warm-400 text-sm">No saved addresses.</p>
          </div>
        )
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {addresses?.map((a: any) => (
            <div key={a.id} className="pn-card p-5">
              <div className="flex items-start justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="inline-flex rounded-full bg-pn-50 text-pn-700 text-xs font-medium px-2.5 py-0.5">{a.label || 'Address'}</span>
                  {a.isDefault && (
                    <span className="inline-flex rounded-full bg-green-50 text-green-700 text-xs font-medium px-2.5 py-0.5">Default</span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <button onClick={() => handleEdit(a)} className="p-1 rounded text-warm-400 hover:text-warm-600"><Pencil className="h-4 w-4" /></button>
                  <button onClick={() => { if (confirm('Delete this address?')) deleteMutation.mutate(a.id); }} className="p-1 rounded text-warm-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <p className="text-sm text-warm-700">{a.address}</p>
              <p className="text-xs text-warm-400 mt-1">{a.city ? `${a.city}, ` : ''}{a.district}</p>
              {hasCoordinates(a.latitude, a.longitude) && (
                <LocationMap
                  latitude={a.latitude}
                  longitude={a.longitude}
                  height={140}
                  showLink
                  className="mt-3"
                />
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
