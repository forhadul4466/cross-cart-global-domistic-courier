'use client';

import { Suspense, useEffect, useState } from 'react';
import { useForm, FormProvider, Controller, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FormInput, FormSelect, FormTextarea, toast, EmptyState, LocationMap, LockerPicker, RecipientAddressInput, ReceiverHistoryCard } from '@crosscart/ui';
import type { AvailableLocker, RecipientAddressSelection } from '@crosscart/ui';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useCreateParcel, useMyStores } from '@crosscart/hooks';
import { useAuth } from '@crosscart/auth';
import { useQuery } from '@tanstack/react-query';
import { merchantsApi } from '@crosscart/api-client';
import { PACKAGE_TYPES, DELIVERY_PRIORITIES } from '@crosscart/constants';
import { Save, MapPin, Package, ArrowLeft, Clock, Store, Truck, DollarSign, Loader2 } from 'lucide-react';
import { useMerchantVerification } from '@/components/useMerchantVerification';
import { formatCurrency } from '@crosscart/utils';

const parcelSchema = z.object({
  storeId: z.string().min(1, 'Select the store this parcel ships from'),
  merchantOrderId: z.string().max(100).optional(),
  senderName: z.string().min(2, 'Sender name is required'),
  senderPhone: z.string().min(11, 'Valid phone number is required'),
  senderAddress: z.string().optional(),
  recipientName: z.string().min(2, 'Recipient name is required'),
  recipientPhone: z.string().min(11, 'Valid phone number is required'),
  recipientAddress: z.string().min(5, 'Address is required'),
  recipientCity: z.string().min(1, 'City is required'),
  recipientDistrict: z.string().min(1, 'District is required'),
  recipientDivision: z.string().min(1, 'Division is required'),
  recipientPostalCode: z.string().optional(),
  /** Stable delivery-area ids emitted by the smart address input. */
  recipientAreaId: z.string().min(1, 'Select a verified delivery area'),
  recipientThanaId: z.string().optional(),
  recipientUpazilaId: z.string().optional(),
  recipientDistrictId: z.string().optional(),
  recipientDivisionId: z.string().optional(),
  recipientThana: z.string().optional(),
  recipientUpazila: z.string().optional(),
  recipientArea: z.string().optional(),
  packageType: z.string().min(1, 'Package type is required'),
  weight: z.string().refine((v) => !isNaN(Number(v)) && Number(v) > 0, 'Weight must be a positive number'),
  codAmount: z.string().refine((v) => !isNaN(Number(v)) && Number(v) >= 0, 'COD amount must be a valid number'),
  priority: z.string().min(1, 'Delivery priority is required'),
  paymentMethod: z.enum(['COD', 'WALLET']).default('COD'),
  deliveryNote: z.string().optional(),
  lockerMode: z.enum(['NONE', 'ORIGIN_ONLY', 'DESTINATION_ONLY', 'BOTH']).default('NONE'),
  originLockerId: z.string().optional(),
  destinationLockerId: z.string().optional(),
  lockerSize: z.enum(['SMALL', 'MEDIUM', 'LARGE', 'XLARGE']).default('MEDIUM'),
  lockerFeePayer: z.enum(['SENDER', 'RECEIVER']).default('SENDER'),
  promotionCode: z.string().max(32).optional(),
});

type ParcelForm = z.infer<typeof parcelSchema>;

const FIELD_LABELS: Record<string, string> = {
  storeId: 'Store',
  senderName: 'Sender name',
  senderPhone: 'Sender phone',
  senderAddress: 'Sender address',
  recipientName: 'Recipient name',
  recipientPhone: 'Recipient phone',
  recipientAddress: 'Recipient address',
  recipientCity: 'City',
  originLockerId: 'Origin locker',
  destinationLockerId: 'Destination locker',
  recipientDistrict: 'District',
  recipientDivision: 'Division',
  recipientPostalCode: 'Postal code',
  recipientAreaId: 'Delivery area',
  packageType: 'Package type',
  weight: 'Weight',
  codAmount: 'COD amount',
  priority: 'Delivery priority',
  paymentMethod: 'Payment method',
  deliveryNote: 'Delivery note',
};

function CreateParcelInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qWeight = searchParams.get('weight');
  const qCod = searchParams.get('codAmount');
  const createParcel = useCreateParcel();
  const user = useAuth((s) => s.user);
  const merchantId = user?.merchantId || '';
  const { data: stores = [], isLoading: storesLoading, isError: storesError, refetch: refetchStores } = useMyStores();
  const { isVerified, status, isLoading: verifying } = useMerchantVerification();
  const { data: addressBookData } = useQuery({
    queryKey: ['merchant-address-book', 'create'],
    queryFn: () => merchantsApi.getAddressBook({ limit: 100 }),
    staleTime: 60_000,
  });
  const addressBook: any[] = Array.isArray(addressBookData) ? addressBookData : (addressBookData as any)?.data ?? [];
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);
  const [addressBookId, setAddressBookId] = useState('');
  const [originLocker, setOriginLocker] = useState<AvailableLocker | null>(null);
  const [destinationLocker, setDestinationLocker] = useState<AvailableLocker | null>(null);

  const methods = useForm<ParcelForm>({
    resolver: zodResolver(parcelSchema) as any,
    defaultValues: {
      storeId: '',
      priority: 'STANDARD',
      packageType: 'SMALL_BOX',
      codAmount: qCod || '0',
      weight: qWeight || '0.5',
      paymentMethod: 'COD',
      senderName: '',
      senderPhone: '',
      senderAddress: '',
      recipientAddress: '',
      recipientAreaId: '',
      lockerMode: 'NONE',
      lockerSize: 'MEDIUM',
      lockerFeePayer: 'SENDER',
      originLockerId: '',
      destinationLockerId: '',
      promotionCode: '',
    },
  });

  // Promotion code is applied explicitly so typos never silently change the
  // quote: the preview and the booking both use the confirmed code.
  const [promotionInput, setPromotionInput] = useState('');
  const [promotionCode, setPromotionCode] = useState('');

  const storeId = methods.watch('storeId');
  const selectedStore = (stores as any[]).find((s) => s.id === storeId);
  const recipientCity = methods.watch('recipientCity');
  const recipientDistrict = methods.watch('recipientDistrict');
  const weight = methods.watch('weight');
  const codAmount = methods.watch('codAmount');
  const priority = methods.watch('priority');
  const packageType = methods.watch('packageType');
  const paymentMethod = methods.watch('paymentMethod');
  const lockerMode = methods.watch('lockerMode');
  const lockerSize = methods.watch('lockerSize');
  const lockerFeePayer = methods.watch('lockerFeePayer');
  const needsOriginLocker = lockerMode === 'ORIGIN_ONLY' || lockerMode === 'BOTH';
  const needsDestinationLocker = lockerMode === 'DESTINATION_ONLY' || lockerMode === 'BOTH';
  const lockerFeeTotal = (originLocker?.lockerFee || 0) + (destinationLocker?.lockerFee || 0);
  const senderName = methods.watch('senderName');
  const senderPhone = methods.watch('senderPhone');
  const recipientName = methods.watch('recipientName');
  const recipientPhone = methods.watch('recipientPhone');
  const [receiverConfirmed, setReceiverConfirmed] = useState(false);

  useEffect(() => {
    setReceiverConfirmed(false);
  }, [recipientPhone]);
  const recipientAddress = methods.watch('recipientAddress');
  const bookingSteps = [
    { label: 'Store & sender', done: Boolean(storeId && senderName && senderPhone) },
    { label: 'Recipient', done: Boolean(recipientName && recipientPhone && recipientAddress) },
    { label: 'Parcel & payment', done: Boolean(weight && packageType && codAmount !== undefined && codAmount !== '') },
  ];

  // Merchant wallet balance for WALLET payment option
  const { data: merchantWallet } = useQuery({
    queryKey: ['merchant-wallet-me'],
    queryFn: () => merchantsApi.myWallet(),
  });
  const walletBalance = Number(merchantWallet?.balance ?? 0);

  // Pick the default store as soon as stores are available.
  useEffect(() => {
    if (!stores?.length || methods.getValues('storeId')) return;
    const preferred = (stores as any[]).find((s) => s.isDefault) || stores[0];
    if (preferred) methods.setValue('storeId', preferred.id);
  }, [stores, methods]);

  // The selected store supplies the sender details and pickup address.
  useEffect(() => {
    if (!selectedStore) return;
    methods.setValue('senderName', selectedStore.contactName || selectedStore.name || '');
    methods.setValue('senderPhone', selectedStore.phone || '');
    methods.setValue('senderAddress', [selectedStore.address, selectedStore.city, selectedStore.district].filter(Boolean).join(', '));
  }, [selectedStore, methods]);

  // Live price preview. The real charge uses the merchant's own audience
  // rules, so the preview must call the merchant-specific quote endpoint —
  // otherwise the label lies about "your merchant pricing rules".
  const weightNum = parseFloat(weight) || 0;
  const codNum = parseFloat(codAmount) || 0;

  const { data: quoteData, isFetching: quoteFetching } = useQuery({
    queryKey: ['merchant-quote', merchantId, weightNum, codNum, addressSelection?.areaId, addressSelection?.zoneCode, priority, packageType, promotionCode],
    queryFn: () => merchantsApi.getQuote(merchantId, {
      weight: weightNum,
      distance: 0,
      codAmount: codNum,
      declaredValue: 0,
      zone: addressSelection?.zoneCode || recipientDistrict,
      serviceType: priority === 'SCHEDULED' ? 'STANDARD' : priority,
      packageType,
      promotionCode: promotionCode || undefined,
    }),
    enabled: !!merchantId && weightNum > 0 && !!addressSelection?.areaId,
  });

  const handleAddressSelection = (next: RecipientAddressSelection | null) => {
    setAddressSelection(next);
    const set = (name: keyof ParcelForm, value: string) =>
      methods.setValue(name, value, { shouldValidate: true, shouldDirty: true });

    // The hierarchy can be partially configured (no district/division rows),
    // in which case the resolver only knows the thana/upazila/area names.
    // Fall back to the closest known level instead of leaving the hidden
    // required fields empty - that used to block submit with no visible error.
    const cityName = next ? (next.thanaName || next.upazilaName || next.areaName || '') : '';
    const districtName = next ? (next.districtName || next.thanaName || next.upazilaName || next.areaName || '') : '';
    const divisionName = next
      ? (next.divisionName || next.districtName || next.thanaName || next.upazilaName || next.areaName || '')
      : '';

    set('recipientAreaId', next?.areaId || '');
    set('recipientThanaId', next?.thanaId || '');
    set('recipientUpazilaId', next?.upazilaId || '');
    set('recipientDistrictId', next?.districtId || '');
    set('recipientDivisionId', next?.divisionId || '');
    set('recipientThana', next?.thanaName || '');
    set('recipientUpazila', next?.upazilaName || '');
    set('recipientArea', next?.areaName || '');
    set('recipientPostalCode', next?.postalCode || '');
    set('recipientCity', cityName);
    set('recipientDistrict', districtName);
    set('recipientDivision', divisionName);
  };

  const applyAddressBookEntry = (id: string) => {
    setAddressBookId(id);
    const entry = addressBook.find((row) => String(row.id) === id);
    if (!entry) return;
    methods.setValue('recipientName', entry.fullName || '', { shouldValidate: true, shouldDirty: true });
    methods.setValue('recipientPhone', entry.phone || '', { shouldValidate: true, shouldDirty: true });
    methods.setValue('recipientAddress', entry.address || '', { shouldValidate: true, shouldDirty: true });
    methods.setValue('recipientPostalCode', entry.postalCode || '', { shouldDirty: true });
    handleAddressSelection(entry.deliveryArea ?? null);
  };

  // Surface validation failures instead of silently doing nothing: required
  // fields like the delivery area are set programmatically and have no visible
  // input, so a plain `handleSubmit(onSubmit)` gave no feedback at all.
  const onInvalid = (errors: FieldErrors<ParcelForm>) => {
    const entry = (Object.entries(errors) as [string, any][])
      .find(([, error]) => error?.message);
    if (!entry) {
      toast.error('Could not submit', 'Please check the form and try again.');
      return;
    }
    const [name, error] = entry;
    toast.error('Please complete the form', `${FIELD_LABELS[name] || name}: ${error.message}`);
    document.querySelector(`[name="${name}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const applyPromotion = () => {
    const next = promotionInput.trim().toUpperCase();
    setPromotionCode(next);
  };

  const onSubmit = async (data: ParcelForm) => {
    if (!merchantId) {
      toast.error('No merchant account linked', 'Please re-login to continue.');
      return;
    }
    if (!receiverConfirmed) {
      toast.error('Confirm receiver identity', 'Review the receiver history and confirm the receiver’s identity before booking.');
      return;
    }
    if (!addressSelection?.areaId || !data.recipientAreaId) {
      toast.error('Select a delivery area', 'Choose a verified area from the address suggestions.');
      return;
    }
    if (!addressSelection.deliveryAvailable) {
      toast.error('Delivery unavailable', 'The selected area is not currently served. Choose another area.');
      return;
    }
    if (needsOriginLocker && !originLocker) {
      toast.error('Select an origin locker', 'Choose an origin locker or disable locker booking.');
      return;
    }
    if (needsDestinationLocker && !destinationLocker) {
      toast.error('Select a destination locker', 'Choose a destination locker or disable locker booking.');
      return;
    }
    if (promotionCode && quoteData?.promotionError) {
      toast.error('Promotion not applied', quoteData.promotionError);
      return;
    }
    if (data.paymentMethod === 'WALLET' && quoteData && walletBalance < (quoteData.totalCharge ?? 0)) {
      toast.error('Insufficient wallet balance', 'Top up your wallet or choose another payment method.');
      return;
    }
    try {
      const result: any = await createParcel.mutateAsync({
        merchantId,
        storeId: data.storeId,
        merchantOrderId: data.merchantOrderId || undefined,
        senderName: data.senderName,
        senderPhone: data.senderPhone,
        senderAddress: data.senderAddress || '',
        recipientName: data.recipientName,
        recipientPhone: data.recipientPhone,
        recipientAddress: data.recipientAddress,
        recipientCity: data.recipientCity,
        recipientDistrict: data.recipientDistrict,
        recipientDivision: data.recipientDivision,
        recipientPostalCode: data.recipientPostalCode || undefined,
        recipientAreaId: data.recipientAreaId,
        recipientThanaId: data.recipientThanaId || undefined,
        recipientUpazilaId: data.recipientUpazilaId || undefined,
        recipientDistrictId: data.recipientDistrictId || undefined,
        recipientDivisionId: data.recipientDivisionId || undefined,
        recipientThana: data.recipientThana || undefined,
        recipientUpazila: data.recipientUpazila || undefined,
        recipientArea: data.recipientArea || undefined,
        recipientZoneId: addressSelection.zoneId || undefined,
        recipientLatitude: addressSelection.latitude ?? undefined,
        recipientLongitude: addressSelection.longitude ?? undefined,
        receiverConfirmed,
        packageType: data.packageType,
        weight: Number(data.weight),
        codAmount: Number(data.codAmount),
        priority: data.priority,
        paymentMethod: data.paymentMethod,
        deliveryChargePaymentMethod: data.paymentMethod === 'WALLET' ? 'WALLET' : 'CASH',
        deliveryNote: data.deliveryNote || '',
        promotionCode: promotionCode || undefined,
        ...(lockerMode !== 'NONE'
          ? {
              originLockerId: needsOriginLocker ? originLocker?.id : undefined,
              destinationLockerId: needsDestinationLocker ? destinationLocker?.id : undefined,
              lockerSize,
              lockerFeePayer,
            }
          : {}),
      });
      if (addressBookId) {
        void merchantsApi.markAddressBookEntryUsed(addressBookId).catch(() => undefined);
      }
      toast.success(
        'Parcel created!',
        result?.pickupRequest
          ? 'A pickup request was created for your store.'
          : 'Your parcel has been registered successfully.',
      );
      router.push('/parcels');
    } catch (err: any) {
      toast.error('Failed to create parcel', err?.response?.data?.message || 'Please try again');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-600">Parcels</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Create Parcel</h1>
        <p className="mt-1 text-sm text-ink-500">Fill in the details to create a new shipment.</p>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {bookingSteps.map((step, index) => (
          <div key={step.label} className="flex items-center gap-2 rounded-xl border border-ink-100 bg-white px-3 py-2">
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${step.done ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-500'}`}>
              {step.done ? '✓' : index + 1}
            </span>
            <span className={`truncate text-xs font-medium ${step.done ? 'text-ink-900' : 'text-ink-500'}`}>{step.label}</span>
          </div>
        ))}
      </div>

      {!verifying && !isVerified && (
        <EmptyState
          title={status === 'REJECTED' || status === 'SUSPENDED' ? 'Account not approved' : 'Account pending approval'}
          description={
            status === 'REJECTED' || status === 'SUSPENDED'
              ? 'Your merchant account is not approved yet. Contact support for help.'
              : 'You can start creating parcels as soon as an admin approves your account.'
          }
          icon={<Clock className="h-6 w-6 text-amber-500" />}
          action={
            <button onClick={() => router.push('/support')} className="mp-btn-primary">
              Contact Support
            </button>
          }
        />
      )}

      {isVerified && (
        <>
          <FormProvider {...methods}>
          <form onSubmit={methods.handleSubmit(onSubmit, onInvalid)} className="space-y-6">
            <div className="mp-card p-6">
              <div className="mb-5 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Store className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ink-900">Sender Store</h3>
                  <p className="text-xs text-ink-500">Pickup will be requested at the selected store address.</p>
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
                  Add a store first — it becomes your sender / pickup address.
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
                    <div className="mt-4 space-y-3">
                      <div className="rounded-xl border border-ink-200 bg-ink-50/60 p-4">
                        <p className="text-sm font-semibold text-ink-900">
                          {selectedStore.contactName || selectedStore.name} · {selectedStore.phone}
                        </p>
                        <p className="mt-1 text-sm text-ink-600">
                          {[selectedStore.address, selectedStore.city, selectedStore.district, selectedStore.division]
                            .filter(Boolean)
                            .join(', ')}
                        </p>
                        <p className="mt-1 text-xs text-ink-500">
                          This address is used as the sender address and pickup location.
                        </p>
                      </div>
                      <LocationMap
                        latitude={selectedStore.latitude}
                        longitude={selectedStore.longitude}
                        height={170}
                        label="Pickup location"
                        description={selectedStore.name}
                      />
                    </div>
                  )}
                </>
              )}

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormInput name="senderName" label="Sender Name" required placeholder="Store contact name" disabled />
                <FormInput name="senderPhone" label="Sender Phone" required placeholder="01XXXXXXXXX" disabled />
              </div>
              <div className="mt-4">
                <FormInput name="senderAddress" label="Sender Address" placeholder="Auto-filled from the selected store" disabled />
              </div>
              <div className="mt-4">
                <FormInput
                  name="merchantOrderId"
                  label="Your Order ID (optional)"
                  placeholder="ORD-1001"
                  helperText="Use your own order number so duplicate bookings are detected automatically."
                />
              </div>
            </div>

            <div className="mp-card p-6">
              <div className="mb-5 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <MapPin className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ink-900">Delivery Address</h3>
                  <p className="text-xs text-ink-500">Where should we deliver the parcel?</p>
                </div>
              </div>
              <div className="mb-4">
                <label className="mp-label">Choose from address book</label>
                <select
                  className="mp-input"
                  value={addressBookId}
                  onChange={(e) => applyAddressBookEntry(e.target.value)}
                >
                  <option value="">Enter a new recipient</option>
                  {addressBook.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {[entry.label, entry.fullName, entry.phone].filter(Boolean).join(' — ')}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-ink-400">
                  Saved recipients fill the name, phone and verified area automatically.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormInput name="recipientName" label="Recipient Name" required placeholder="Full name" />
                <FormInput name="recipientPhone" label="Recipient Phone" required placeholder="01XXXXXXXXX" />
              </div>
              <div className="mt-4">
                <ReceiverHistoryCard
                  phone={recipientPhone}
                  name={recipientName}
                  confirmed={receiverConfirmed}
                  onConfirmedChange={setReceiverConfirmed}
                />
              </div>
              <div className="mt-4">
                <Controller
                  control={methods.control}
                  name="recipientAddress"
                  render={({ field, fieldState }) => (
                    <RecipientAddressInput
                      value={field.value || ''}
                      onValueChange={field.onChange}
                      selection={addressSelection}
                      onSelectionChange={handleAddressSelection}
                      label="Recipient Address"
                      required
                      error={fieldState.error?.message}
                      helperText="Type the full address in Bangla or English. We will detect the delivery city, thana, area and postal code."
                    />
                  )}
                />
              </div>

              {methods.formState.errors.recipientAreaId?.message && (
                <p className="mt-2 text-sm font-medium text-destructive">
                  {methods.formState.errors.recipientAreaId.message}
                </p>
              )}

              {addressSelection && (
                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-ink-200 bg-ink-50/60 p-4 text-xs sm:grid-cols-4">
                  <div>
                    <dt className="font-medium text-ink-500">City</dt>
                    <dd className="mt-0.5 font-semibold text-ink-900">{recipientCity || '—'}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-ink-500">Zone / Thana</dt>
                    <dd className="mt-0.5 font-semibold text-ink-900">{addressSelection.thanaName || '—'}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-ink-500">Area</dt>
                    <dd className="mt-0.5 font-semibold text-ink-900">{addressSelection.areaName || '—'}</dd>
                  </div>
                  <div>
                    <dt className="font-medium text-ink-500">Postal code</dt>
                    <dd className="mt-0.5 font-semibold text-ink-900">{addressSelection.postalCode || '—'}</dd>
                  </div>
                </dl>
              )}
            </div>

            <div className="mp-card p-6">
              <div className="mb-5 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Truck className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ink-900">Locker Booking (optional)</h3>
                  <p className="text-xs text-ink-500">Sender drop-off and/or recipient locker pickup</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mp-label">Locker option</label>
                  <select
                    value={lockerMode}
                    onChange={(e) => {
                      const next = e.target.value as ParcelForm['lockerMode'];
                      methods.setValue('lockerMode', next, { shouldValidate: true });
                      if (next === 'NONE' || next === 'DESTINATION_ONLY') {
                        setOriginLocker(null);
                        methods.setValue('originLockerId', '');
                      }
                      if (next === 'NONE' || next === 'ORIGIN_ONLY') {
                        setDestinationLocker(null);
                        methods.setValue('destinationLockerId', '');
                      }
                    }}
                    className="mp-input"
                  >
                    <option value="NONE">Normal pickup / delivery</option>
                    <option value="ORIGIN_ONLY">Sender drops at origin locker</option>
                    <option value="DESTINATION_ONLY">Recipient collects from locker</option>
                    <option value="BOTH">Both origin and destination lockers</option>
                  </select>
                </div>
                <div>
                  <label className="mp-label">Compartment size</label>
                  <select
                    value={lockerSize}
                    onChange={(e) => methods.setValue('lockerSize', e.target.value as any, { shouldValidate: true })}
                    className="mp-input"
                    disabled={lockerMode === 'NONE'}
                  >
                    <option value="SMALL">Small</option>
                    <option value="MEDIUM">Medium</option>
                    <option value="LARGE">Large</option>
                    <option value="XLARGE">Extra large</option>
                  </select>
                </div>
                <div>
                  <label className="mp-label">Locker fee payer</label>
                  <select
                    value={lockerFeePayer}
                    onChange={(e) => methods.setValue('lockerFeePayer', e.target.value as any, { shouldValidate: true })}
                    className="mp-input"
                    disabled={lockerMode === 'NONE'}
                  >
                    <option value="SENDER">Sender pays</option>
                    <option value="RECEIVER">Receiver pays</option>
                  </select>
                </div>
              </div>

              {lockerMode !== 'NONE' ? (
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {needsOriginLocker ? (
                    <LockerPicker
                      label="Origin locker (your store drops here)"
                      value={originLocker?.id || ''}
                      onChange={(locker) => {
                        setOriginLocker(locker);
                        methods.setValue('originLockerId', locker?.id || '', { shouldValidate: true });
                      }}
                      district={selectedStore?.district}
                      city={selectedStore?.city}
                      size={lockerSize}
                      required
                    />
                  ) : null}
                  {needsDestinationLocker ? (
                    <LockerPicker
                      label="Destination locker (recipient pickup)"
                      value={destinationLocker?.id || ''}
                      onChange={(locker) => {
                        setDestinationLocker(locker);
                        methods.setValue('destinationLockerId', locker?.id || '', { shouldValidate: true });
                      }}
                      district={recipientDistrict}
                      city={recipientCity}
                      areaId={addressSelection?.areaId}
                      size={lockerSize}
                      required
                    />
                  ) : null}
                </div>
              ) : null}

              {lockerMode !== 'NONE' ? (
                <div className="mt-4 rounded-xl border border-ink-200 bg-ink-50/60 p-4 text-sm">
                  <div className="flex justify-between">
                    <span className="text-ink-600">Locker fee</span>
                    <span className="font-bold text-brand-700">{formatCurrency(lockerFeeTotal)}</span>
                  </div>
                  <p className="mt-1 text-xs text-ink-500">
                    {lockerFeePayer === 'RECEIVER' ? 'The receiver pays from the payment link.' : 'The sender pays at booking.'} Origin holds the compartment 3 days; destination holds it 7 days in transit, then the recipient has 3 days to collect.
                  </p>
                </div>
              ) : null}
            </div>

            <div className="mp-card p-6">
              <div className="mb-5 flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Package className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ink-900">Package Details</h3>
                  <p className="text-xs text-ink-500">Size, weight and delivery options</p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormSelect
                  name="packageType"
                  label="Package Type"
                  required
                  options={PACKAGE_TYPES.map((p) => ({ value: p.value, label: p.label }))}
                />
                <FormInput name="weight" label="Weight (kg)" required type="number" step="0.1" min="0.1" />
              </div>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormInput name="codAmount" label="COD Amount (৳)" required type="number" min="0" />
                <FormSelect
                  name="priority"
                  label="Delivery Priority"
                  required
                  options={DELIVERY_PRIORITIES.map((p) => ({ value: p.value, label: p.label }))}
                />
              </div>
              <div className="mt-4">
                <FormTextarea name="deliveryNote" label="Notes (optional)" placeholder="Any special instructions" />
              </div>
            </div>

            {/* Payment Method */}
            <div className="mp-card p-6">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <DollarSign className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ink-900">Delivery Charge Payment</h3>
                  <p className="text-xs text-ink-500">How you pay the delivery charge for this shipment</p>
                </div>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Controller
                  control={methods.control}
                  name="paymentMethod"
                  render={({ field }) => (
                    <>
                      <button
                        type="button"
                        onClick={() => field.onChange('COD')}
                        className={`p-4 rounded-xl border text-left transition-colors ${
                          field.value === 'COD' ? 'border-brand-600 bg-brand-50' : 'border-ink-200 hover:bg-ink-50'
                        }`}
                      >
                        <p className="text-sm font-semibold text-ink-900">Cash to pickup rider</p>
                        <p className="text-xs text-ink-500 mt-0.5">Pay when the parcel is picked up (default)</p>
                      </button>
                      <button
                        type="button"
                        onClick={() => field.onChange('WALLET')}
                        className={`p-4 rounded-xl border text-left transition-colors ${
                          field.value === 'WALLET' ? 'border-brand-600 bg-brand-50' : 'border-ink-200 hover:bg-ink-50'
                        }`}
                      >
                        <p className="text-sm font-semibold text-ink-900">Pay with Wallet</p>
                        <p className="text-xs text-ink-500 mt-0.5">
                          Balance: {formatCurrency(walletBalance)} — deducted instantly at creation
                        </p>
                      </button>
                    </>
                  )}
                />
              </div>
              {paymentMethod === 'WALLET' && quoteData && walletBalance < (quoteData.totalCharge ?? 0) && (
                <div className="mt-3 rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-700">
                  Insufficient wallet balance ({formatCurrency(walletBalance)}). <Link href="/wallet" className="font-semibold underline">Add money</Link> or choose another payment method.
                </div>
              )}
            </div>

            {/* Price Preview Card */}
            <div className="mp-card p-6 border-l-4 border-brand-500">
              <div className="mb-4 flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <DollarSign className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-ink-900">Estimated Price</h3>
                  <p className="text-xs text-ink-500">Calculated based on your merchant pricing rules</p>
                </div>
              </div>

              {quoteData ? (
                <div className="space-y-3 text-sm">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex justify-between">
                      <span className="text-ink-600"><Truck className="h-4 w-4 mr-1 inline" /> Delivery Charge</span>
                      <span className="font-medium text-ink-900">{formatCurrency(quoteData.deliveryCharge ?? 0)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-600">COD Fee</span>
                      <span className="font-medium text-ink-900">{formatCurrency(quoteData.codFee ?? 0)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-ink-600">VAT (5%)</span>
                      <span className="font-medium text-ink-900">{formatCurrency(quoteData.vatAmount ?? 0)}</span>
                    </div>
                    {typeof quoteData.discountAmount === 'number' && quoteData.discountAmount > 0 && (
                      <div className="flex justify-between">
                        <span className="text-ink-600">Promotion discount</span>
                        <span className="font-medium text-brand-700">-{formatCurrency(quoteData.discountAmount)}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-ink-600">Total</span>
                      <span className="font-bold text-brand-700">{formatCurrency(quoteData.totalCharge ?? 0)}</span>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-ink-200 space-y-2">
                    <label className="mp-label" htmlFor="promotionCode">Promotion code</label>
                    <div className="flex gap-2">
                      <input
                        id="promotionCode"
                        className="mp-input flex-1"
                        value={promotionInput}
                        onChange={(e) => setPromotionInput(e.target.value.toUpperCase())}
                        placeholder="e.g. SAVE20"
                      />
                      <button type="button" className="mp-btn-secondary" onClick={applyPromotion}>
                        Apply
                      </button>
                    </div>
                    {promotionCode && quoteData?.promotion && (
                      <p className="text-xs text-brand-700">
                        {promotionCode} applied — you save {formatCurrency(quoteData.discountAmount ?? 0)}.
                      </p>
                    )}
                    {promotionCode && quoteData?.promotionError && (
                      <p className="text-xs text-red-600">{quoteData.promotionError}</p>
                    )}
                  </div>
                  <div className="pt-2 border-t border-ink-200">
                    <p className="text-xs text-ink-500">
                      <span className="font-medium">Note:</span> Final charges will be calculated based on actual distance and zone at pickup.
                    </p>
                  </div>
                </div>
              ) : weightNum <= 0 ? (
                <p className="text-sm text-ink-500">Enter weight to see the estimated price.</p>
              ) : !addressSelection?.areaId ? (
                <p className="text-sm text-ink-500">
                  Select a verified delivery area above to see the estimated price.
                </p>
              ) : quoteFetching ? (
                <div className="flex items-center gap-2 text-sm text-ink-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Calculating price...
                </div>
              ) : (
                <p className="text-sm text-ink-500">
                  No price available for this combination. Try another area, weight or package type.
                </p>
              )}
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => router.back()} className="mp-btn-secondary">
                <ArrowLeft className="h-4 w-4" /> Cancel
              </button>
              <button type="submit" disabled={createParcel.isPending} className="mp-btn-primary">
                {createParcel.isPending ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Create Parcel
              </button>
            </div>
          </form>
          </FormProvider>
        </>
      )}
    </div>
  );
}

export default function CreateParcelPage() {
  return (
    <Suspense fallback={<div className="mp-card p-10 text-center text-sm text-ink-500">Loading...</div>}>
      <CreateParcelInner />
    </Suspense>
  );
}