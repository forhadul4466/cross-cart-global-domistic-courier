'use client';

import { useForm, FormProvider } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FormInput, FormSelect, FormTextarea, toast, LocationMap } from '@crosscart/ui';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { useMyStores } from '@crosscart/hooks';
import { Calendar, Clock, MapPin, Package, ArrowLeft, Truck, ShieldAlert, Store } from 'lucide-react';
import { useMerchantVerification } from '@/components/useMerchantVerification';
import { PendingApprovalBanner } from '@/components/PendingApprovalBanner';

const pickupSchema = z.object({
  storeId: z.string().min(1, 'Select a store for this pickup'),
  pickupDate: z.string().min(1, 'Pickup date is required'),
  pickupTime: z.string().min(1, 'Pickup time is required'),
  address: z.string().min(5, 'Address is required'),
  city: z.string().min(1, 'City is required'),
  district: z.string().min(1, 'District is required'),
  division: z.string().min(1, 'Division is required'),
  parcelCount: z.string().refine((v) => !isNaN(Number(v)) && Number(v) > 0, 'Must be at least 1'),
  specialInstructions: z.string().optional(),
});

type PickupForm = z.infer<typeof pickupSchema>;

export default function SchedulePickupPage() {
  const router = useRouter();
  const { isVerified, status } = useMerchantVerification();
  const { data: stores = [], isLoading: storesLoading, isError: storesError, refetch: refetchStores } = useMyStores();
  // Local (not UTC) date so "today" matches the merchant's calendar.
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const methods = useForm<PickupForm>({
    resolver: zodResolver(pickupSchema),
    defaultValues: {
      storeId: '',
      pickupDate: today,
      parcelCount: '1',
    },
  });

  const storeId = methods.watch('storeId');
  const selectedStore = (stores as any[]).find((s) => s.id === storeId);

  // Default to the merchant's default store as soon as stores load.
  useEffect(() => {
    if (!stores?.length || methods.getValues('storeId')) return;
    const preferred = (stores as any[]).find((s) => s.isDefault) || stores[0];
    if (preferred) methods.setValue('storeId', preferred.id);
  }, [stores, methods]);

  // The store supplies the pickup address and geolocation.
  useEffect(() => {
    if (!selectedStore) return;
    methods.setValue('address', selectedStore.address || '');
    methods.setValue('city', selectedStore.city || '');
    methods.setValue('district', selectedStore.district || '');
    methods.setValue('division', selectedStore.division || '');
  }, [selectedStore, methods]);

  const onSubmit = async (data: PickupForm) => {
    try {
      const { pickupsApi } = await import('@crosscart/api-client');
      await pickupsApi.create({
        storeId: data.storeId,
        pickupDate: `${data.pickupDate}T${data.pickupTime}:00`,
        pickupTimeSlot: data.pickupTime,
        address: data.address,
        city: data.city,
        district: data.district,
        latitude: selectedStore?.latitude,
        longitude: selectedStore?.longitude,
        instructions: data.specialInstructions || '',
        totalParcels: Number(data.parcelCount),
      });
      toast.success('Pickup scheduled!', 'A rider will be assigned to collect your parcels.');
      router.push('/pickups');
    } catch (err: any) {
      toast.error('Failed to schedule pickup', err?.response?.data?.message || 'Please try again');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-600">Pickups</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Schedule Pickup</h1>
        <p className="mt-1 text-sm text-ink-500">
          Request a rider to collect your parcels from one of your stores.
        </p>
      </div>

      <PendingApprovalBanner status={status} />

      {!isVerified && (
        <div className="mp-card flex items-start gap-3 p-6">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-ink-900">Pickup scheduling is locked</h3>
            <p className="mt-1 text-sm text-ink-500">
              You&apos;ll be able to schedule pickups once your account is approved by an admin.
            </p>
          </div>
        </div>
      )}

      {isVerified && (
        <>
          <FormProvider {...methods}>
        <form onSubmit={methods.handleSubmit(onSubmit)} className="space-y-6">
          <div className="mp-card p-6">
            <div className="mb-5 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <Truck className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-ink-900">Pickup Schedule</h3>
                <p className="text-xs text-ink-500">Choose when a rider should collect your parcels</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormInput name="pickupDate" label="Pickup Date" type="date" min={today} required icon={<Calendar className="h-4 w-4" />} />
              <FormInput name="pickupTime" label="Pickup Time" type="time" required icon={<Clock className="h-4 w-4" />} />
            </div>
            <div className="mt-4">
              <FormInput name="parcelCount" label="Number of Parcels" type="number" required min="1" icon={<Package className="h-4 w-4" />} />
            </div>
          </div>

          <div className="mp-card p-6">
            <div className="mb-5 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <Store className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-ink-900">Pickup Store</h3>
                <p className="text-xs text-ink-500">Where should the rider collect from?</p>
              </div>
            </div>

            {storesLoading ? (
              <div className="h-24 animate-pulse rounded-xl bg-ink-50" />
            ) : storesError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                Could not load your stores.
                <button type="button" onClick={() => refetchStores()} className="ml-2 font-semibold underline">
                  Try again
                </button>
              </div>
            ) : stores.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                Add a store first — pickups are requested at a store address.
                <button type="button" onClick={() => router.push('/stores')} className="ml-2 font-semibold underline">
                  Add store
                </button>
              </div>
            ) : (
              <>
                <FormSelect
                  name="storeId"
                  label="Select Store"
                  required
                  placeholder="Select a store"
                  options={(stores as any[]).map((s) => ({
                    value: s.id,
                    label: `${s.name}${s.isDefault ? ' (Default)' : ''} — ${s.city || s.district}`,
                  }))}
                />
                {selectedStore && (
                  <LocationMap
                    latitude={selectedStore.latitude}
                    longitude={selectedStore.longitude}
                    height={170}
                    label="Pickup location"
                    description={selectedStore.name}
                    className="mt-4"
                  />
                )}
              </>
            )}

            <div className="mt-4">
              <FormTextarea name="address" label="Address" required placeholder="Auto-filled from the selected store" disabled />
            </div>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <FormInput name="city" label="City / Thana" required placeholder="City" icon={<MapPin className="h-4 w-4" />} disabled />
              <FormInput name="district" label="District" required placeholder="District" disabled />
              <FormInput name="division" label="Division" required placeholder="Division" disabled />
            </div>
            <div className="mt-4">
              <FormTextarea name="specialInstructions" label="Special Instructions (optional)" placeholder="Gate code, landmark, etc." />
            </div>
          </div>

          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => router.back()} className="mp-btn-secondary">
              <ArrowLeft className="h-4 w-4" /> Cancel
            </button>
            <button type="submit" className="mp-btn-primary">Schedule Pickup</button>
          </div>
        </form>
        </FormProvider>
        </>
      )}
    </div>
  );
}
