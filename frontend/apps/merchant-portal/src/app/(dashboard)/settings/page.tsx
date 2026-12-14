'use client';

import { useEffect, useState } from 'react';
import { useForm, FormProvider, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Input, FormInput, FormSelect, Tabs, TabList, Tab, TabPanel, Badge, Modal, Select, ConfirmDialog, toast, Skeleton, RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { useAuth } from '@crosscart/auth';
import { merchantsApi, authApi } from '@crosscart/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { useMerchant, useMerchantProfile, useUpdateMerchant, useMerchantAddresses, useCreateAddress, useUpdateAddress, useDeleteAddress, useSetDefaultAddress, useMerchantApiKeys, useCreateApiKey, useRevokeApiKey, useMerchantWebhooks, useCreateWebhook, useUpdateWebhook, useDeleteWebhook, useUploadDocument, useUploadFile, useWebhookDeliveries as useWebhookDeliveriesHook } from '@crosscart/hooks';
import { BANGLADESH_DIVISIONS, BANGLADESH_DISTRICTS } from '@crosscart/constants';
import { Save, Copy, Eye, EyeOff, Plus, Trash2, Webhook, MapPin, Pencil, Star, FileUp, Loader2, Upload } from 'lucide-react';
import { formatDate } from '@crosscart/utils';
import { TwoFactorCard } from './two-factor-card';

const profileSchema = z.object({
  fullName: z.string().min(2, 'Name is required'),
  email: z.string().email().optional().or(z.literal('')),
  phone: z.string().min(11, 'Valid phone is required'),
});

const businessSchema = z.object({
  companyName: z.string().min(2, 'Company name is required'),
  tradeName: z.string().optional(),
  division: z.string().min(1, 'Division is required'),
  district: z.string().min(1, 'District is required'),
  city: z.string().min(1, 'City is required'),
  address: z.string().min(5, 'Address is required'),
  postalCode: z.string().optional(),
});

const addressSchema = z.object({
  label: z.string().optional(),
  fullName: z.string().min(2, 'Contact name is required'),
  phone: z.string().min(11, 'Valid phone is required'),
  alternatePhone: z.string().optional(),
  address: z.string().min(5, 'Address is required'),
  city: z.string().min(1, 'City is required'),
  district: z.string().min(1, 'District is required'),
  division: z.string().min(1, 'Division is required'),
  postalCode: z.string().optional(),
  isDefault: z.boolean().optional(),
});

type ProfileForm = z.infer<typeof profileSchema>;
type BusinessForm = z.infer<typeof businessSchema>;
type AddressForm = z.infer<typeof addressSchema>;

const WEBHOOK_EVENTS = [
  'parcel.created',
  'parcel.pickup_scheduled',
  'parcel.picked_up',
  'parcel.in_transit',
  'parcel.delivered',
  'parcel.failed',
  'parcel.returned',
  'parcel.cancelled',
];

const API_PERMISSIONS = [
  'parcels:create',
  'parcels:read',
  'parcels:update',
  'parcels:cancel',
  'parcels:bulk_create',
  'parcels:generate_label',
  'merchants:read',
  'finance:read',
];

const DOCUMENT_TYPES = [
  { value: 'TIN', label: 'TIN Certificate' },
  { value: 'TRADE_LICENSE', label: 'Trade License' },
  { value: 'BANK_ACCOUNT', label: 'Bank Account' },
  { value: 'NID', label: 'NID' },
  { value: 'OTHERS', label: 'Others' },
];

const resizeImage = (file: File, maxSize = 800): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas not supported'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => reject(new Error('Could not read image'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });

const dataUrlToFile = (dataUrl: string, filename: string): File => {
  const [head, b64] = dataUrl.split(',');
  const mime = head.match(/data:([^;]+)/)?.[1] || 'image/jpeg';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new File([bytes], filename, { type: mime });
};

export default function SettingsPage() {
  const user = useAuth((s) => s.user);
  const loadUser = useAuth((s) => s.loadUser);
  const merchantId = user?.merchantId;
  const { data: merchant } = useMerchant(merchantId || '');
  const profile = useMerchantProfile();
  const merchantInfo = merchant || profile?.data || {};

  // Addresses
  const { data: addresses } = useMerchantAddresses(merchantId || '');
  const createAddress = useCreateAddress();
  const updateAddress = useUpdateAddress();
  const deleteAddress = useDeleteAddress();
  const setDefaultAddress = useSetDefaultAddress();
  const [addressModal, setAddressModal] = useState<{ open: boolean; editing: any | null }>({ open: false, editing: null });
  const [confirmAction, setConfirmAction] = useState<{ kind: 'address' | 'apikey'; id: string; label: string } | null>(null);
  const [businessSelection, setBusinessSelection] = useState<RecipientAddressSelection | null>(null);
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);

  // API keys
  const { data: apiKeys } = useMerchantApiKeys(merchantId || '');
  const createKey = useCreateApiKey();
  const revokeKey = useRevokeApiKey();
  const [showKey, setShowKey] = useState<Record<string, boolean>>({});
  const [keyModal, setKeyModal] = useState(false);
  const [keyLabel, setKeyLabel] = useState('');
  const [keyPerms, setKeyPerms] = useState<string[]>([]);

  // Webhooks
  const { data: webhooks } = useMerchantWebhooks(merchantId || '');
  const createWebhook = useCreateWebhook();
  const updateWebhook = useUpdateWebhook();
  const deleteWebhook = useDeleteWebhook();
  const [webhookModal, setWebhookModal] = useState<{ open: boolean; editing: any | null }>({ open: false, editing: null });
  const [webhookUrl, setWebhookUrl] = useState('');
  const [webhookEvents, setWebhookEvents] = useState<string[]>(['parcel.created']);
  const [webhookActive, setWebhookActive] = useState(true);
  const [deleteWebhookTarget, setDeleteWebhookTarget] = useState<any | null>(null);
  const [activeDeliveries, setActiveDeliveries] = useState<string | null>(null);

  // Documents
  const uploadDoc = useUploadDocument();
  const uploadLogo = useUploadFile();
  const [docModal, setDocModal] = useState(false);
  const [docType, setDocType] = useState('TIN');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [logoUploading, setLogoUploading] = useState(false);

  const [labelDesign, setLabelDesign] = useState<Record<string, any>>({});
  const [savingLabelDesign, setSavingLabelDesign] = useState(false);

  const updateMerchant = useUpdateMerchant();

  useEffect(() => {
    if (merchantId && !labelDesign.loaded) {
      import('@crosscart/api-client').then(({ merchantsApi }) => {
        merchantsApi.getLabelDesign(merchantId).then((res: any) => {
          const design = (res?.labelDesign ?? res ?? {}) as Record<string, any>;
          setLabelDesign({ ...design, loaded: true });
        }).catch(() => setLabelDesign({ loaded: true }));
      });
    }
  }, [merchantId, labelDesign.loaded]);

  const profileMethods = useForm<ProfileForm>({
    resolver: zodResolver(profileSchema),
    defaultValues: { fullName: user?.fullName || '', email: user?.email || '', phone: user?.phone || '' },
  });

  const businessMethods = useForm<BusinessForm>({
    resolver: zodResolver(businessSchema),
  });

  const addressMethods = useForm<AddressForm>({
    resolver: zodResolver(addressSchema),
    defaultValues: { isDefault: false },
  });


  useEffect(() => {
    if (merchantInfo) {
      businessMethods.reset({
        companyName: merchantInfo.companyName || '',
        tradeName: merchantInfo.tradeName || '',
        division: merchantInfo.division || '',
        district: merchantInfo.district || '',
        city: merchantInfo.city || '',
        address: merchantInfo.address || '',
        postalCode: merchantInfo.postalCode || '',
      });
      setBusinessSelection(merchantInfo.deliveryArea ?? null);
    }
  }, [merchantInfo?.companyName, merchantInfo?.address, merchantInfo?.deliveryArea]);

  const handleProfileSave = async (data: ProfileForm) => {
    try {
      // Self-service endpoint: the admin-only `PUT /users/:id` would 403 for
      // a merchant owner.
      await authApi.updateMe(data);
      await loadUser();
      toast.success('Profile updated successfully');
    } catch (err: any) {
      toast.error('Update failed', err?.response?.data?.message);
    }
  };

  const handleBusinessSave = async (data: BusinessForm) => {
    try {
      if (merchantId) {
        await updateMerchant.mutateAsync({ id: merchantId, data: { ...data, deliveryArea: businessSelection ?? undefined } });
      }
      toast.success('Business info updated successfully');
    } catch (err: any) {
      toast.error('Update failed', err?.response?.data?.message);
    }
  };

  // Address handlers
  const openCreateAddress = () => {
    addressMethods.reset({ isDefault: false, division: 'Dhaka' });
    setAddressSelection(null);
    setAddressModal({ open: true, editing: null });
  };

  const openEditAddress = (addr: any) => {
    setAddressSelection(addr.deliveryArea ?? null);
    addressMethods.reset({
      label: addr.label || '',
      fullName: addr.fullName || '',
      phone: addr.phone || '',
      alternatePhone: addr.alternatePhone || '',
      address: addr.address || '',
      city: addr.city || '',
      district: addr.district || '',
      division: addr.division || '',
      postalCode: addr.postalCode || '',
      isDefault: !!addr.isDefault,
    });
    setAddressModal({ open: true, editing: addr });
  };

  const handleAddressSubmit = async (data: AddressForm) => {
    if (!merchantId) return;
    try {
      if (addressModal.editing) {
        await updateAddress.mutateAsync({ merchantId, addressId: addressModal.editing.id, data: { ...data, deliveryArea: addressSelection ?? undefined } });
      } else {
        await createAddress.mutateAsync({ merchantId, data: { ...data, deliveryArea: addressSelection ?? undefined } });
      }
      toast.success(addressModal.editing ? 'Address updated' : 'Address added');
      setAddressModal({ open: false, editing: null });
    } catch (err: any) {
      toast.error('Failed to save address', err?.response?.data?.message);
    }
  };

  const runConfirmAction = async () => {
    if (!merchantId || !confirmAction) return;
    try {
      if (confirmAction.kind === 'address') {
        await deleteAddress.mutateAsync({ merchantId, addressId: confirmAction.id });
        toast.success('Address deleted');
      } else {
        await revokeKey.mutateAsync({ merchantId, keyId: confirmAction.id });
        toast.success('API key revoked');
      }
      setConfirmAction(null);
    } catch (err: any) {
      toast.error(
        confirmAction.kind === 'address' ? 'Failed to delete address' : 'Failed to revoke key',
        err?.response?.data?.message,
      );
    }
  };

  const handleSetDefault = async (addressId: string) => {
    if (!merchantId) return;
    try {
      await setDefaultAddress.mutateAsync({ merchantId, addressId });
      toast.success('Default address updated');
    } catch (err: any) {
      toast.error('Failed to set default', err?.response?.data?.message);
    }
  };

  // API key handlers
  const handleCreateKey = async () => {
    if (!merchantId || !keyLabel.trim()) { toast.error('Enter a key name'); return; }
    try {
      await createKey.mutateAsync({ merchantId, data: { label: keyLabel.trim(), permissions: keyPerms } });
      toast.success('API key created');
      setKeyModal(false);
      setKeyLabel('');
      setKeyPerms([]);
    } catch (err: any) {
      toast.error('Failed to create key', err?.response?.data?.message);
    }
  };

  // Webhook handlers
  const openCreateWebhook = () => {
    setWebhookUrl('');
    setWebhookEvents(['parcel.created']);
    setWebhookActive(true);
    setWebhookModal({ open: true, editing: null });
  };

  const openEditWebhook = (hook: any) => {
    setWebhookUrl(hook.url);
    setWebhookEvents(hook.events || []);
    setWebhookActive(hook.isActive !== false);
    setWebhookModal({ open: true, editing: hook });
  };

  const handleWebhookSubmit = async () => {
    if (!merchantId || !webhookUrl.trim()) { toast.error('Enter a webhook URL'); return; }
    if (!webhookEvents.length) { toast.error('Select at least one event'); return; }
    try {
      if (webhookModal.editing) {
        await updateWebhook.mutateAsync({
          merchantId,
          webhookId: webhookModal.editing.id,
          data: { url: webhookUrl.trim(), events: webhookEvents, isActive: webhookActive },
        });
      } else {
        await createWebhook.mutateAsync({
          merchantId,
          data: { url: webhookUrl.trim(), events: webhookEvents, isActive: webhookActive },
        });
      }
      toast.success(webhookModal.editing ? 'Webhook updated' : 'Webhook added');
      setWebhookModal({ open: false, editing: null });
    } catch (err: any) {
      toast.error('Failed to save webhook', err?.response?.data?.message);
    }
  };

  const handleToggleWebhook = async (hook: any) => {
    if (!merchantId) return;
    try {
      await updateWebhook.mutateAsync({
        merchantId,
        webhookId: hook.id,
        data: { isActive: !(hook.isActive !== false) },
      });
      toast.success(hook.isActive !== false ? 'Webhook paused' : 'Webhook enabled');
    } catch (err: any) {
      toast.error('Failed to update webhook', err?.response?.data?.message);
    }
  };

  const handleDeleteWebhook = async () => {
    if (!merchantId || !deleteWebhookTarget) return;
    try {
      await deleteWebhook.mutateAsync({ merchantId, webhookId: deleteWebhookTarget.id });
      toast.success('Webhook deleted');
      setDeleteWebhookTarget(null);
    } catch (err: any) {
      toast.error('Failed to delete webhook', err?.response?.data?.message);
    }
  };

  const toggleWebhookEvent = (ev: string) => {
    setWebhookEvents((prev) => prev.includes(ev) ? prev.filter((e) => e !== ev) : [...prev, ev]);
  };

  // Document handlers
  const handleUploadDoc = async () => {
    if (!merchantId || !docFile) { toast.error('Choose a document file to upload'); return; }
    setUploadingDoc(true);
    try {
      await uploadDoc.mutateAsync({ merchantId, documentType: docType, file: docFile });
      toast.success('Document uploaded');
      setDocModal(false);
      setDocFile(null);
    } catch (err: any) {
      toast.error('Upload failed', err?.response?.data?.message);
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoUploading(true);
    try {
      const dataUrl = await resizeImage(file);
      const resized = dataUrlToFile(dataUrl, file.name.replace(/\.[^.]+$/, '.jpg'));
      const res = await uploadLogo.mutateAsync({ purpose: 'LOGO', file: resized });
      updateLabelDesignField('logoUrl', res.url);
      toast.success('Logo uploaded');
    } catch (err: any) {
      toast.error('Logo upload failed', err?.response?.data?.message);
    } finally {
      setLogoUploading(false);
      e.target.value = '';
    }
  };

  // Label design
  const updateLabelDesignField = (key: string, value: any) => {
    setLabelDesign((prev) => ({ ...prev, [key]: value }));
  };

  const handleLabelDesignSave = async () => {
    if (!merchantId) return;
    setSavingLabelDesign(true);
    try {
      const { merchantsApi } = await import('@crosscart/api-client');
      await merchantsApi.updateLabelDesign(merchantId, {
        widthCm: Number(labelDesign.widthCm) || 4,
        heightCm: Number(labelDesign.heightCm) || 8,
        fontSize: Number(labelDesign.fontSize) || 11,
        logoUrl: labelDesign.logoUrl || '',
        headerText: labelDesign.headerText || 'Cross Cart Bangladesh',
        footerText: labelDesign.footerText || '',
        showMerchantName: labelDesign.showMerchantName ?? true,
        showTrackingNumber: labelDesign.showTrackingNumber ?? true,
        showBarcode: labelDesign.showBarcode ?? true,
        showQrCode: labelDesign.showQrCode ?? true,
        showRecipientName: labelDesign.showRecipientName ?? true,
        showRecipientPhone: labelDesign.showRecipientPhone ?? true,
        showRecipientAddress: labelDesign.showRecipientAddress ?? true,
        showSenderName: labelDesign.showSenderName ?? false,
        showWeight: labelDesign.showWeight ?? true,
        showCodAmount: labelDesign.showCodAmount ?? true,
        showPackageType: labelDesign.showPackageType ?? true,
      });
      toast.success('Label design saved successfully');
    } catch (err: any) {
      toast.error('Failed to save label design', err?.response?.data?.message);
    } finally {
      setSavingLabelDesign(false);
    }
  };

  const docs = merchantInfo.merchantDocuments || [];

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-600">Settings</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Settings</h1>
        <p className="mt-1 text-sm text-ink-500">Manage your account, business, addresses and integrations.</p>
      </div>

      <Tabs defaultValue="profile">
        <TabList>
          <Tab value="profile">Profile</Tab>
          <Tab value="business">Business Info</Tab>
          <Tab value="addresses">Saved Addresses</Tab>
          <Tab value="api">API Keys</Tab>
          <Tab value="webhooks">Webhooks</Tab>
          <Tab value="label">Label Design</Tab>
          <Tab value="documents">Documents</Tab>
        </TabList>

        <TabPanel value="profile">
          <div className="mp-card p-6">
            <h3 className="text-base font-semibold text-ink-900">Profile Information</h3>
            <p className="mt-1 text-xs text-ink-500">Update your personal details.</p>
            <FormProvider {...profileMethods}>
              <form onSubmit={profileMethods.handleSubmit(handleProfileSave)} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormInput name="fullName" label="Full Name" required placeholder="Your name" />
                  <FormInput name="phone" label="Phone" required placeholder="01XXXXXXXXX" disabled />
                </div>
                <FormInput name="email" label="Email" type="email" placeholder="your@email.com" />
                <div className="flex justify-end">
                  <button type="submit" disabled={profileMethods.formState.isSubmitting} className="mp-btn-primary">
                    <Save className="h-4 w-4" /> Save Changes
                  </button>
                </div>
              </form>
            </FormProvider>
          </div>
          <div className="mt-6">
            <TwoFactorCard />
          </div>
        </TabPanel>

        <TabPanel value="business">
          <div className="mp-card p-6">
            <h3 className="text-base font-semibold text-ink-900">Business Information</h3>
            <p className="mt-1 text-xs text-ink-500">Your registered business details.</p>
            <FormProvider {...businessMethods}>
              <form onSubmit={businessMethods.handleSubmit(handleBusinessSave)} className="mt-5 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormInput name="companyName" label="Company Name" required />
                  <FormInput name="tradeName" label="Trade Name (optional)" />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormSelect name="division" label="Division" required placeholder="Select" options={BANGLADESH_DIVISIONS.map((d) => ({ value: d, label: d }))} />
                  <FormSelect name="district" label="District" required placeholder="Select" options={BANGLADESH_DISTRICTS.map((d) => ({ value: d, label: d }))} />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormInput name="city" label="City/Thana" required />
                  <FormInput name="postalCode" label="Postal Code" />
                </div>
                <Controller
                  control={businessMethods.control}
                  name="address"
                  render={({ field, fieldState }) => (
                    <RecipientAddressInput
                      label="Business Address"
                      required
                      value={field.value || ''}
                      onValueChange={field.onChange}
                      selection={businessSelection}
                      onSelectionChange={(selection) => {
                        setBusinessSelection(selection);
                        if (!selection) return;
                        if (selection.divisionName) businessMethods.setValue('division', selection.divisionName, { shouldValidate: true });
                        if (selection.districtName) businessMethods.setValue('district', selection.districtName, { shouldValidate: true });
                        const city = selection.thanaName ?? selection.upazilaName ?? selection.areaName;
                        if (city) businessMethods.setValue('city', city, { shouldValidate: true });
                        if (selection.postalCode) businessMethods.setValue('postalCode', selection.postalCode);
                      }}
                      error={fieldState.error?.message}
                      helperText="Type the full business address. We will detect the division, district, thana, area and postal code for you."
                    />
                  )}
                />
                <div className="flex justify-end">
                  <button type="submit" disabled={businessMethods.formState.isSubmitting} className="mp-btn-primary">
                    <Save className="h-4 w-4" /> Save Changes
                  </button>
                </div>
              </form>
            </FormProvider>
          </div>
        </TabPanel>

        <TabPanel value="addresses">
          <div className="mp-card overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-ink-100 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-semibold text-ink-900">Saved Addresses</h3>
                <p className="text-xs text-ink-500">Return / pickup addresses used when creating parcels.</p>
              </div>
              <button onClick={openCreateAddress} className="mp-btn-primary">
                <Plus className="h-4 w-4" /> Add Address
              </button>
            </div>
            <div className="divide-y divide-ink-100">
              {!addresses ? (
                <div className="space-y-3 p-5"><Skeleton className="h-16 w-full rounded-xl" /><Skeleton className="h-16 w-full rounded-xl" /></div>
              ) : addresses.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-14 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50">
                    <MapPin className="h-6 w-6 text-brand-500" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-ink-900">No saved addresses</p>
                  <p className="mt-1 text-sm text-ink-500">Add a return or pickup address to reuse it when creating parcels.</p>
                </div>
              ) : (
                addresses.map((addr: any) => (
                  <div key={addr.id} className="flex items-start justify-between gap-3 p-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-ink-900">{addr.fullName}</p>
                          {addr.label && <Badge variant="default">{addr.label}</Badge>}
                          {addr.isDefault && <Badge variant="blue">Default</Badge>}
                        </div>
                        <p className="mt-0.5 text-xs text-ink-500">{addr.phone} · {addr.address}, {addr.city}, {addr.district}, {addr.division}</p>
                        <p className="text-xs text-ink-400">Added {formatDate(addr.createdAt)}</p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {!addr.isDefault && (
                        <button onClick={() => handleSetDefault(addr.id)} className="mp-icon-btn" title="Set as default">
                          <Star className="h-4 w-4 text-ink-400" />
                        </button>
                      )}
                      <button onClick={() => openEditAddress(addr)} className="mp-icon-btn" title="Edit">
                        <Pencil className="h-4 w-4 text-ink-400" />
                      </button>
                      <button onClick={() => setConfirmAction({ kind: 'address', id: addr.id, label: addr.fullName || addr.label || 'this address' })} className="mp-icon-btn text-red-500 hover:bg-red-50" title="Delete">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <Modal
            open={addressModal.open}
            onClose={() => setAddressModal({ open: false, editing: null })}
            title={addressModal.editing ? 'Edit Address' : 'Add Address'}
            description="This address can be used as a return or pickup location."
            size="lg"
            footer={
              <div className="flex justify-end gap-3">
                <button onClick={() => setAddressModal({ open: false, editing: null })} className="mp-btn-secondary">Cancel</button>
                <button onClick={addressMethods.handleSubmit(handleAddressSubmit)} className="mp-btn-primary">
                  <Save className="h-4 w-4" /> Save Address
                </button>
              </div>
            }
          >
            <FormProvider {...addressMethods}>
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormInput name="label" label="Label" placeholder="e.g. Office, Warehouse" />
                  <FormInput name="fullName" label="Contact Name" required />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormInput name="phone" label="Phone" required />
                  <FormInput name="alternatePhone" label="Alternate Phone" />
                </div>
                <Controller
                  control={addressMethods.control}
                  name="address"
                  render={({ field, fieldState }) => (
                    <RecipientAddressInput
                      label="Address"
                      required
                      value={field.value || ''}
                      onValueChange={field.onChange}
                      selection={addressSelection}
                      onSelectionChange={(selection) => {
                        setAddressSelection(selection);
                        if (!selection) return;
                        if (selection.divisionName) addressMethods.setValue('division', selection.divisionName, { shouldValidate: true });
                        if (selection.districtName) addressMethods.setValue('district', selection.districtName, { shouldValidate: true });
                        const city = selection.thanaName ?? selection.upazilaName ?? selection.areaName;
                        if (city) addressMethods.setValue('city', city, { shouldValidate: true });
                        if (selection.postalCode) addressMethods.setValue('postalCode', selection.postalCode);
                      }}
                      error={fieldState.error?.message}
                      helperText="Type the full address. We will detect the division, district, thana, area and postal code for you."
                    />
                  )}
                />
                <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-700">
                  <input type="checkbox" {...addressMethods.register('isDefault')} className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500" />
                  Set as default return address
                </label>
              </div>
            </FormProvider>
          </Modal>
        </TabPanel>

        <TabPanel value="api">
          <div className="space-y-4">
            <div className="mp-card p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-ink-900">API Keys</h3>
                  <p className="text-xs text-ink-500">Integrate with the Cross Cart API using a secure key.</p>
                </div>
                <button onClick={() => { setKeyLabel(''); setKeyPerms([]); setKeyModal(true); }} className="mp-btn-secondary">
                  <Plus className="h-4 w-4" /> Generate New Key
                </button>
              </div>
              <div className="mt-5 space-y-3">
                {!apiKeys ? (
                  <div className="space-y-3"><Skeleton className="h-16 w-full rounded-xl" /><Skeleton className="h-16 w-full rounded-xl" /></div>
                ) : apiKeys.length === 0 ? (
                  <p className="text-sm text-ink-500">No API keys yet. Generate one to integrate with the Cross Cart API.</p>
                ) : (
                  apiKeys.map((apiKey) => (
                    <div key={apiKey.id} className="flex flex-col gap-3 rounded-xl border border-ink-200 bg-ink-50/50 p-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-ink-900">{apiKey.label}</p>
                          {!apiKey.isActive && <Badge variant="gray">Revoked</Badge>}
                        </div>
                        <div className="mt-1 flex items-center gap-2">
                          <code className="truncate rounded bg-ink-100 px-2 py-0.5 font-mono text-xs">
                            {showKey[apiKey.id] ? apiKey.key : `${(apiKey.key || '').slice(0, 14)}...`}
                          </code>
                          <button onClick={() => setShowKey({ ...showKey, [apiKey.id]: !showKey[apiKey.id] })} className="text-ink-400 transition-colors hover:text-ink-700">
                            {showKey[apiKey.id] ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                          <button onClick={() => { navigator.clipboard.writeText(apiKey.key); toast.success('Copied to clipboard'); }} className="text-ink-400 transition-colors hover:text-ink-700">
                            <Copy className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <p className="mt-1 text-xs text-ink-500">
                          {apiKey.permissions?.length ? apiKey.permissions.join(', ') : 'No permissions set'}
                          {apiKey.createdAt ? ` · Created ${formatDate(apiKey.createdAt)}` : ''}
                        </p>
                      </div>
                      {apiKey.isActive && (
                        <button onClick={() => setConfirmAction({ kind: 'apikey', id: apiKey.id, label: apiKey.label || 'this API key' })} className="mp-icon-btn text-red-500 hover:bg-red-50" title="Revoke key">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <Modal
            open={keyModal}
            onClose={() => setKeyModal(false)}
            title="Generate API Key"
            description="Choose a name and permissions for the new key."
            footer={
              <div className="flex justify-end gap-3">
                <button onClick={() => setKeyModal(false)} className="mp-btn-secondary">Cancel</button>
                <button onClick={handleCreateKey} disabled={createKey.isPending} className="mp-btn-primary">
                  {createKey.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Generate
                </button>
              </div>
            }
          >
            <div className="space-y-4">
              <Input label="Key Name" placeholder="e.g. Production" value={keyLabel} onChange={(e) => setKeyLabel(e.target.value)} />
              <div>
                <p className="mb-2 text-sm font-medium text-ink-700">Permissions</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {API_PERMISSIONS.map((p) => (
                    <label key={p} className="flex cursor-pointer items-center gap-2 rounded-lg border border-ink-200 px-3 py-2 text-xs text-ink-700 hover:border-brand-300">
                      <input
                        type="checkbox"
                        checked={keyPerms.includes(p)}
                        onChange={(e) => setKeyPerms((prev) => e.target.checked ? [...prev, p] : prev.filter((x) => x !== p))}
                        className="h-3.5 w-3.5 rounded border-ink-300 text-brand-600"
                      />
                      <span className="font-mono">{p}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </Modal>
        </TabPanel>

        <TabPanel value="webhooks">
          <div className="space-y-4">
            <div className="mp-card p-6">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-base font-semibold text-ink-900">Webhooks</h3>
                  <p className="text-xs text-ink-500">Receive real-time parcel status updates to your endpoint.</p>
                </div>
                <button onClick={openCreateWebhook} className="mp-btn-secondary">
                  <Plus className="h-4 w-4" /> Add Webhook
                </button>
              </div>
              <div className="mt-5 space-y-3">
                {!webhooks ? (
                  <div className="space-y-3"><Skeleton className="h-16 w-full rounded-xl" /><Skeleton className="h-16 w-full rounded-xl" /></div>
                ) : webhooks.length === 0 ? (
                  <p className="text-sm text-ink-500">No webhooks yet. Add one to receive status updates automatically.</p>
                ) : (
                  webhooks.map((hook) => (
                    <div key={hook.id} className="rounded-xl border border-ink-200 bg-ink-50/50 p-4">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2">
                          <Webhook className="h-4 w-4 shrink-0 text-ink-400" />
                          <code className="truncate font-mono text-xs">{hook.url}</code>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {hook.isActive === false && <Badge variant="gray">Inactive</Badge>}
                          <button
                            onClick={() => handleToggleWebhook(hook)}
                            disabled={updateWebhook.isPending}
                            className="mp-btn-ghost !px-2.5 !py-1 text-xs"
                            title={hook.isActive === false ? 'Enable webhook' : 'Pause webhook'}
                          >
                            {hook.isActive === false ? 'Enable' : 'Pause'}
                          </button>
                          <button onClick={() => openEditWebhook(hook)} className="mp-icon-btn" title="Edit">
                            <Pencil className="h-4 w-4 text-ink-400" />
                          </button>
                          <button onClick={() => setDeleteWebhookTarget(hook)} className="mp-icon-btn text-red-500 hover:bg-red-50" title="Delete">
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {(hook.events || []).map((ev: string) => (
                          <span key={ev} className="rounded-full bg-brand-50 px-2 py-0.5 font-mono text-[10px] text-brand-700">{ev}</span>
                        ))}
                      </div>
                      <button
                        onClick={() => setActiveDeliveries(activeDeliveries === hook.id ? null : hook.id)}
                        className="mt-2 text-xs font-medium text-brand-600 hover:text-brand-700"
                      >
                        {activeDeliveries === hook.id ? 'Hide delivery log' : 'View delivery log'}
                      </button>
                      {activeDeliveries === hook.id && <WebhookDeliveries merchantId={merchantId || ''} webhookId={hook.id} />}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <Modal
            open={webhookModal.open}
            onClose={() => setWebhookModal({ open: false, editing: null })}
            title={webhookModal.editing ? 'Edit Webhook' : 'Add Webhook'}
            description="We will POST event payloads to this URL."
            size="lg"
            footer={
              <div className="flex justify-end gap-3">
                <button onClick={() => setWebhookModal({ open: false, editing: null })} className="mp-btn-secondary">Cancel</button>
                <button onClick={handleWebhookSubmit} className="mp-btn-primary">
                  <Save className="h-4 w-4" /> Save Webhook
                </button>
              </div>
            }
          >
            <div className="space-y-4">
              <Input label="Webhook URL" type="url" placeholder="https://your-domain.com/webhook/crosscart" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} />
              <div>
                <p className="mb-2 text-sm font-medium text-ink-700">Events</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {WEBHOOK_EVENTS.map((ev) => (
                    <label key={ev} className="flex cursor-pointer items-center gap-2 rounded-lg border border-ink-200 px-3 py-2 text-xs text-ink-700 hover:border-brand-300">
                      <input
                        type="checkbox"
                        checked={webhookEvents.includes(ev)}
                        onChange={() => toggleWebhookEvent(ev)}
                        className="h-3.5 w-3.5 rounded border-ink-300 text-brand-600"
                      />
                      <span className="font-mono">{ev}</span>
                    </label>
                  ))}
                </div>
              </div>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-700">
                <input
                  type="checkbox"
                  checked={webhookActive}
                  onChange={(e) => setWebhookActive(e.target.checked)}
                  className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
                />
                Webhook is active (deliver events immediately)
              </label>
            </div>
          </Modal>

          <ConfirmDialog
            open={!!deleteWebhookTarget}
            onClose={() => setDeleteWebhookTarget(null)}
            onConfirm={handleDeleteWebhook}
            title="Delete webhook?"
            message="The endpoint will stop receiving events and its delivery history will be removed."
            confirmLabel="Delete Webhook"
            isLoading={deleteWebhook.isPending}
          />
        </TabPanel>

        <TabPanel value="label">
          <div className="mp-card p-6">
            <h3 className="text-base font-semibold text-ink-900">Label Design</h3>
            <p className="mt-1 text-xs text-ink-500">Customize the thermal shipping label (4x8cm) used when printing parcels.</p>
            <div className="mt-5 space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input label="Width (cm)" type="number" step="0.1" value={labelDesign.widthCm ?? ''} onChange={(e) => updateLabelDesignField('widthCm', e.target.value)} />
                <Input label="Height (cm)" type="number" step="0.1" value={labelDesign.heightCm ?? ''} onChange={(e) => updateLabelDesignField('heightCm', e.target.value)} />
                <Input label="Font Size" type="number" value={labelDesign.fontSize ?? ''} onChange={(e) => updateLabelDesignField('fontSize', e.target.value)} />
              </div>
              <div>
                <p className="mb-1 text-sm font-medium text-ink-700">Logo</p>
                <div className="flex flex-wrap items-center gap-3">
                  {labelDesign.logoUrl && (
                    <img src={labelDesign.logoUrl} alt="Logo" className="h-10 w-10 rounded-lg border border-ink-200 bg-white object-contain" />
                  )}
                  <label className="mp-btn-secondary inline-flex cursor-pointer items-center gap-2">
                    {logoUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    Upload Logo
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleLogoUpload} />
                  </label>
                </div>
                <Input label="Logo URL (optional override)" placeholder="https://..." value={labelDesign.logoUrl ?? ''} onChange={(e) => updateLabelDesignField('logoUrl', e.target.value)} className="mt-2" />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input label="Header Text" placeholder="Company / brand header" value={labelDesign.headerText ?? ''} onChange={(e) => updateLabelDesignField('headerText', e.target.value)} />
                <Input label="Footer Text" placeholder="Optional footer note" value={labelDesign.footerText ?? ''} onChange={(e) => updateLabelDesignField('footerText', e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  { key: 'showMerchantName', label: 'Merchant Name' },
                  { key: 'showTrackingNumber', label: 'Tracking Number' },
                  { key: 'showBarcode', label: 'Barcode' },
                  { key: 'showQrCode', label: 'QR Code' },
                  { key: 'showRecipientName', label: 'Recipient Name' },
                  { key: 'showRecipientPhone', label: 'Recipient Phone' },
                  { key: 'showRecipientAddress', label: 'Recipient Address' },
                  { key: 'showSenderName', label: 'Sender Name' },
                  { key: 'showWeight', label: 'Weight' },
                  { key: 'showCodAmount', label: 'COD Amount' },
                  { key: 'showPackageType', label: 'Package Type' },
                ].map((item) => (
                  <label key={item.key} className="flex cursor-pointer items-center gap-3 rounded-xl border border-ink-200 p-3 transition-colors hover:border-brand-300 hover:bg-brand-50/40">
                    <input
                      type="checkbox"
                      checked={labelDesign[item.key] ?? true}
                      onChange={(e) => updateLabelDesignField(item.key, e.target.checked)}
                      className="h-4 w-4 rounded border-ink-300 text-brand-600 focus:ring-brand-500"
                    />
                    <span className="text-sm font-medium text-ink-700">{item.label}</span>
                  </label>
                ))}
              </div>
              <div className="flex justify-end">
                <button onClick={handleLabelDesignSave} disabled={savingLabelDesign || !labelDesign.loaded} className="mp-btn-primary">
                  {savingLabelDesign ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save Label Design
                </button>
              </div>
            </div>
          </div>
        </TabPanel>

        <TabPanel value="documents">
          <div className="mp-card overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-ink-100 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-base font-semibold text-ink-900">Verification Documents</h3>
                <p className="text-xs text-ink-500">Uploaded documents are reviewed to verify your account.</p>
              </div>
              <button onClick={() => { setDocType('TIN'); setDocFile(null); setDocModal(true); }} className="mp-btn-primary">
                <FileUp className="h-4 w-4" /> Upload Document
              </button>
            </div>
            <div className="divide-y divide-ink-100">
              {docs.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-14 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50">
                    <FileUp className="h-6 w-6 text-brand-500" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-ink-900">No documents yet</p>
                  <p className="mt-1 text-sm text-ink-500">Upload your TIN or Trade License to speed up verification.</p>
                </div>
              ) : (
                docs.map((doc: any) => (
                  <div key={doc.id} className="flex items-center justify-between gap-3 p-4">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                        <FileUp className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink-900">{doc.documentType}</p>
                        <p className="truncate text-xs text-ink-500">{doc.documentUrl}</p>
                      </div>
                    </div>
                    <Badge variant={doc.verifiedAt ? 'green' : 'gray'}>{doc.verifiedAt ? 'Verified' : 'Pending review'}</Badge>
                  </div>
                ))
              )}
            </div>
          </div>

          <Modal
            open={docModal}
            onClose={() => setDocModal(false)}
            title="Upload Document"
            description="Choose the document image or PDF to upload."
            footer={
              <div className="flex justify-end gap-3">
                <button onClick={() => setDocModal(false)} className="mp-btn-secondary">Cancel</button>
                <button onClick={handleUploadDoc} disabled={uploadingDoc || !docFile} className="mp-btn-primary">
                  {uploadingDoc ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                  Upload
                </button>
              </div>
            }
          >
            <div className="space-y-4">
              <Select label="Document Type" value={docType} onChange={(e) => setDocType(e.target.value)} options={DOCUMENT_TYPES} />
              <div>
                <p className="mb-2 text-sm font-medium text-ink-700">Document File</p>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-ink-200 px-4 py-6 text-sm text-ink-500 hover:border-brand-300 hover:text-brand-600 transition-colors">
                  {docFile ? <FileUp className="h-4 w-4" /> : <Upload className="h-4 w-4" />}
                  {docFile ? docFile.name : 'Click to choose JPG, PNG, WEBP or PDF'}
                  <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="hidden" onChange={(e) => setDocFile(e.target.files?.[0] ?? null)} />
                </label>
              </div>
            </div>
          </Modal>
        </TabPanel>
      </Tabs>

      <ConfirmDialog
        open={!!confirmAction}
        onClose={() => setConfirmAction(null)}
        onConfirm={runConfirmAction}
        title={confirmAction?.kind === 'apikey' ? 'Revoke API key?' : 'Delete address?'}
        message={
          confirmAction?.kind === 'apikey'
            ? `“${confirmAction?.label ?? 'This key'}” will stop working immediately. Integrations using it will fail.`
            : `“${confirmAction?.label ?? 'This address'}” will be removed from your saved addresses.`
        }
        confirmLabel={confirmAction?.kind === 'apikey' ? 'Revoke Key' : 'Delete Address'}
        isLoading={deleteAddress.isPending || revokeKey.isPending}
      />
    </div>
  );
}

function WebhookDeliveries({ merchantId, webhookId }: { merchantId: string; webhookId: string }) {
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const { data } = useWebhookDeliveriesHook(merchantId, webhookId, { page, limit: 10 });

  // Failed deliveries can be replayed: the backend re-signs and re-sends
  // the original payload.
  const replayMutation = useMutation({
    mutationFn: (deliveryId: string) => merchantsApi.replayWebhookDelivery(merchantId, webhookId, deliveryId),
    onSuccess: () => {
      toast.success('Delivery replayed');
      queryClient.invalidateQueries({ queryKey: ['merchants', merchantId, 'webhooks'] });
    },
    onError: (err: any) => toast.error('Could not replay delivery', err?.response?.data?.message || err.message),
  });

  return (
    <div className="mt-3 space-y-2">
      {!data ? (
        <div className="space-y-2"><Skeleton className="h-10 w-full rounded-lg" /><Skeleton className="h-10 w-full rounded-lg" /></div>
      ) : (data?.data || []).length === 0 ? (
        <p className="text-xs text-ink-500">No delivery attempts yet.</p>
      ) : (
        <>
          {data!.data.map((d: any) => (
            <div key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-ink-200 bg-white px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs text-ink-900">{d.event}</p>
                <p className="text-[11px] text-ink-500">Attempt {d.attempt} · {formatDate(d.createdAt)}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {d.status !== 'DELIVERED' && (
                  <button
                    onClick={() => replayMutation.mutate(d.id)}
                    disabled={replayMutation.isPending}
                    className="mp-btn-ghost !px-2.5 !py-1 text-xs"
                    title="Re-send this event to your endpoint"
                  >
                    <RotateCcw className="h-3 w-3" /> Replay
                  </button>
                )}
                <Badge variant={d.status === 'DELIVERED' ? 'green' : 'gray'}>{d.status}</Badge>
              </div>
            </div>
          ))}
          {(data?.meta?.totalPages || 1) > 1 && (
            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-ink-500">Page {page} of {data!.meta.totalPages}</span>
              <div className="flex gap-1">
                <button disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="mp-btn-ghost !px-2.5 !py-1 text-xs">Prev</button>
                <button disabled={page >= (data!.meta.totalPages || 1)} onClick={() => setPage((p) => p + 1)} className="mp-btn-ghost !px-2.5 !py-1 text-xs">Next</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

