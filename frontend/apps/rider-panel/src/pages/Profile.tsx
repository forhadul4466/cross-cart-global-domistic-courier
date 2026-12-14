import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '@crosscart/auth';
import { useRiderPerformance, useRiderEarnings, useRiderMe, useRiderWallet, useUpdateRiderProfile, useUploadRiderDocument, useUploadRiderPhoto } from '@crosscart/hooks';
import { useForm, FormProvider, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { PageHeader, Card, CardHeader, CardContent, Button, FormInput, FormSelect, Avatar, Badge, Tabs, TabList, Tab, TabPanel, Spinner, StatCard, toast, RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { Save, User, Shield, Star, Truck, Package, DollarSign, Banknote, MapPin, Settings2, CheckCircle2, FileText, Upload } from 'lucide-react';

const personalSchema = z.object({
  fullName: z.string().min(1, 'Name is required'),
  phone: z.string().min(1, 'Phone is required'),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  gender: z.string().optional(),
  bloodGroup: z.string().optional(),
  division: z.string().optional(),
  district: z.string().optional(),
  thana: z.string().optional(),
  area: z.string().optional(),
  permanentAddress: z.string().optional(),
  emergencyContact: z.string().optional(),
  alternatePhone: z.string().optional(),
  dateOfBirth: z.string().optional(),
});

const vehicleSchema = z.object({
  vehicleType: z.string().optional(),
  vehicleBrand: z.string().optional(),
  vehicleModel: z.string().optional(),
  vehicleColor: z.string().optional(),
  vehicleRegNo: z.string().optional(),
  drivingLicense: z.string().optional(),
  licenseExpiry: z.string().optional(),
  vehicleInsuranceExpiry: z.string().optional(),
});

const payoutSchema = z.object({
  preferredPayoutMethod: z.string().optional(),
  bKashNumber: z.string().optional(),
  nagadNumber: z.string().optional(),
  bankAccountHolder: z.string().optional(),
  bankName: z.string().optional(),
  bankAccountNo: z.string().optional(),
  bankBranch: z.string().optional(),
  bankRoutingNo: z.string().optional(),
  payoutDay: z.string().optional(),
});

const workSchema = z.object({
  shift: z.string().optional(),
  serviceDistricts: z.string().optional(),
  preferredHubIds: z.string().optional(),
  maxDailyDeliveries: z.string().optional(),
  deliveryRadiusKm: z.string().optional(),
});

const docsSchema = z.object({
  nidNumber: z.string().optional(),
  nidExpiry: z.string().optional(),
});

type PersonalData = z.infer<typeof personalSchema>;
type VehicleData = z.infer<typeof vehicleSchema>;
type PayoutData = z.infer<typeof payoutSchema>;
type WorkData = z.infer<typeof workSchema>;
type DocsData = z.infer<typeof docsSchema>;

const GENDER_OPTIONS = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'OTHER', label: 'Other' },
];

const BLOOD_GROUP_OPTIONS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => ({ value: b, label: b }));

const VEHICLE_TYPE_OPTIONS = [
  { value: 'Motorcycle', label: 'Motorcycle' },
  { value: 'Bicycle', label: 'Bicycle' },
  { value: 'Van', label: 'Van' },
  { value: 'Car', label: 'Car' },
];

const PAYOUT_METHOD_OPTIONS = [
  { value: 'BKASH', label: 'bKash' },
  { value: 'NAGAD', label: 'Nagad' },
  { value: 'BANK', label: 'Bank' },
];

const SHIFT_OPTIONS = [
  { value: 'FULL_TIME', label: 'Full Time' },
  { value: 'PART_TIME', label: 'Part Time' },
  { value: 'FLEXIBLE', label: 'Flexible' },
];

const toDateInput = (v?: string) => (v ? String(v).slice(0, 10) : '');
const toList = (v?: string) =>
  (v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const errMsg = (e: any) => e?.response?.data?.message || e?.response?.data?.error || 'Failed to update profile';

const resizeImage = (file: File, maxSize = 1200): Promise<string> =>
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
        resolve(canvas.toDataURL('image/jpeg', 0.75));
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

export default function Profile() {
  const authUser = useAuth((s) => s.user);
  const { data: rider } = useRiderMe();
  const updateProfile = useUpdateRiderProfile();
  const uploadDoc = useUploadRiderDocument();
  const uploadPhoto = useUploadRiderPhoto();
  const [saving, setSaving] = useState<string | null>(null);
  const [uploading, setUploading] = useState<'NID' | 'LICENSE' | null>(null);
  const [photoUploading, setPhotoUploading] = useState(false);
  const nidInputRef = useRef<HTMLInputElement>(null);
  const licenseInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const { data: performance } = useRiderPerformance(rider?.id ?? '');
  const { data: earningsData } = useRiderEarnings(rider?.id ?? '', { limit: 100 });
  const { data: wallet } = useRiderWallet();

  const user = rider?.user ?? authUser;

  const personalForm = useForm<PersonalData>({
    resolver: zodResolver(personalSchema),
    values: {
      fullName: user?.fullName || '',
      phone: user?.phone || '',
      email: user?.email || '',
      gender: rider?.gender || '',
      bloodGroup: rider?.bloodGroup || '',
      division: rider?.division || '',
      district: rider?.district || '',
      thana: rider?.thana || '',
      area: rider?.area || '',
      permanentAddress: rider?.permanentAddress || '',
      emergencyContact: rider?.emergencyContact || '',
      alternatePhone: rider?.alternatePhone || '',
      dateOfBirth: toDateInput(rider?.dateOfBirth),
    },
  });

  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);

  useEffect(() => {
    setAddressSelection((rider as any)?.deliveryArea ?? null);
  }, [(rider as any)?.deliveryArea]);

  const vehicleForm = useForm<VehicleData>({
    resolver: zodResolver(vehicleSchema),
    values: {
      vehicleType: rider?.vehicleType || '',
      vehicleBrand: rider?.vehicleBrand || '',
      vehicleModel: rider?.vehicleModel || '',
      vehicleColor: rider?.vehicleColor || '',
      vehicleRegNo: rider?.vehicleRegNo || '',
      drivingLicense: rider?.drivingLicense || '',
      licenseExpiry: toDateInput(rider?.licenseExpiry),
      vehicleInsuranceExpiry: toDateInput(rider?.vehicleInsuranceExpiry),
    },
  });

  const payoutForm = useForm<PayoutData>({
    resolver: zodResolver(payoutSchema),
    values: {
      preferredPayoutMethod: rider?.preferredPayoutMethod || 'BKASH',
      bKashNumber: rider?.bKashNumber || '',
      nagadNumber: rider?.nagadNumber || '',
      bankAccountHolder: rider?.bankAccountHolder || '',
      bankName: rider?.bankName || '',
      bankAccountNo: rider?.bankAccountNo || '',
      bankBranch: rider?.bankBranch || '',
      bankRoutingNo: rider?.bankRoutingNo || '',
      payoutDay: rider?.payoutDay || '',
    },
  });

  const workForm = useForm<WorkData>({
    resolver: zodResolver(workSchema),
    values: {
      shift: rider?.shift || 'FULL_TIME',
      serviceDistricts: (rider?.serviceDistricts ?? []).join(', '),
      preferredHubIds: (rider?.preferredHubIds ?? []).join(', '),
      maxDailyDeliveries: rider?.maxDailyDeliveries != null ? String(rider.maxDailyDeliveries) : '',
      deliveryRadiusKm: rider?.deliveryRadiusKm != null ? String(rider.deliveryRadiusKm) : '',
    },
  });

  const docsForm = useForm<DocsData>({
    resolver: zodResolver(docsSchema),
    values: {
      nidNumber: rider?.nidNumber || '',
      nidExpiry: toDateInput(rider?.nidExpiry),
    },
  });

  const handleDocUpload = async (documentType: 'NID' | 'LICENSE', file?: File) => {
    if (!file) return;
    setUploading(documentType);
    try {
      const dataUrl = await resizeImage(file);
      const uploadFile = dataUrlToFile(dataUrl, file.name.replace(/\.[^.]+$/, '.jpg'));
      await uploadDoc.mutateAsync({ documentType, file: uploadFile });
      toast.success(`${documentType} photo uploaded successfully`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setUploading(null);
      if (nidInputRef.current) nidInputRef.current.value = '';
      if (licenseInputRef.current) licenseInputRef.current.value = '';
    }
  };

  const handlePhotoUpload = async (file?: File) => {
    if (!file) return;
    setPhotoUploading(true);
    try {
      const dataUrl = await resizeImage(file, 800);
      const uploadFile = dataUrlToFile(dataUrl, file.name.replace(/\.[^.]+$/, '.jpg'));
      await uploadPhoto.mutateAsync(uploadFile);
      toast.success('Profile photo updated successfully');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPhotoUploading(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const save = async (section: string, payload: Record<string, any>) => {
    setSaving(section);
    try {
      await updateProfile.mutateAsync(payload);
      toast.success('Profile updated successfully');
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(null);
    }
  };

  const savePersonal = async (data: PersonalData) => {
    const payload: Record<string, any> = { fullName: data.fullName, phone: data.phone, email: data.email };
    for (const k of ['gender', 'bloodGroup', 'division', 'district', 'thana', 'area', 'permanentAddress', 'emergencyContact', 'alternatePhone', 'dateOfBirth'] as const) {
      if (data[k]) payload[k] = data[k];
    }
    if (addressSelection) payload.deliveryArea = addressSelection;
    await save('personal', payload);
  };

  const saveVehicle = async (data: VehicleData) => {
    const payload: Record<string, any> = {};
    for (const k of Object.keys(data) as (keyof VehicleData)[]) {
      if (data[k]) payload[k] = data[k];
    }
    await save('vehicle', payload);
  };

  const savePayout = async (data: PayoutData) => {
    const payload: Record<string, any> = { preferredPayoutMethod: data.preferredPayoutMethod || 'BKASH' };
    for (const k of ['bKashNumber', 'nagadNumber', 'bankAccountHolder', 'bankName', 'bankAccountNo', 'bankBranch', 'bankRoutingNo', 'payoutDay'] as const) {
      if (data[k]) payload[k] = data[k];
    }
    await save('payout', payload);
  };

  const saveWork = async (data: WorkData) => {
    const payload: Record<string, any> = { shift: data.shift || 'FULL_TIME' };
    const districts = toList(data.serviceDistricts);
    const hubs = toList(data.preferredHubIds);
    if (districts.length > 0) payload.serviceDistricts = districts;
    if (hubs.length > 0) payload.preferredHubIds = hubs;
    if (data.maxDailyDeliveries) payload.maxDailyDeliveries = Number(data.maxDailyDeliveries);
    if (data.deliveryRadiusKm) payload.deliveryRadiusKm = Number(data.deliveryRadiusKm);
    await save('work', payload);
  };

  const saveDocs = async (data: DocsData) => {
    const payload: Record<string, any> = {};
    for (const k of Object.keys(data) as (keyof DocsData)[]) {
      if (data[k]) payload[k] = data[k];
    }
    await save('docs', payload);
  };

  if (!user || !rider) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  const kycBadge: Record<string, 'green' | 'yellow' | 'red' | 'gray'> = {
    VERIFIED: 'green',
    PENDING: 'yellow',
    SUBMITTED: 'yellow',
    REJECTED: 'red',
  };

  return (
    <div className="space-y-4">
      <PageHeader title="My Profile" subtitle="Rider account information" />

      <Card>
        <div className="flex flex-col items-center py-2 text-center sm:py-6">
          <Avatar src={rider?.profilePhoto || user?.avatarUrl} fallback={user.fullName} size="xl" />
          <input
            ref={photoInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => handlePhotoUpload(e.target.files?.[0])}
          />
          <div className="mt-3">
            <Button variant="outline" size="sm" icon={<Upload className="h-4 w-4" />} loading={photoUploading} onClick={() => photoInputRef.current?.click()}>Change Photo</Button>
          </div>
          <h2 className="mt-3 text-xl font-semibold text-foreground">{user.fullName}</h2>
          <p className="text-sm text-muted-foreground">{user.phone}</p>
          <div className="flex items-center justify-center gap-2 mt-3">
            <Badge variant="purple">Rider</Badge>
            <Badge variant={rider.isVerified ? 'green' : 'yellow'}>{rider.isVerified ? 'Verified' : 'Unverified'}</Badge>
            <Badge variant={rider.kycStatus === 'VERIFIED' ? 'green' : 'yellow'}>{rider.kycStatus || 'KYC Pending'}</Badge>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Rating" value={performance?.rating != null ? Number(performance.rating).toFixed(1) : '—'} icon={<Star className="h-5 w-5" />} />
        <StatCard label="Deliveries" value={performance?.totalDeliveries ?? 0} icon={<Package className="h-5 w-5" />} />
        <StatCard label="Success Rate" value={performance?.successRate != null ? `${performance.successRate}%` : '—'} icon={<Truck className="h-5 w-5" />} />
        <StatCard
          label="Total Earned"
          value={`৳${Number(wallet?.totalEarned ?? earningsData?.data?.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0) ?? 0).toLocaleString()}`}
          icon={<DollarSign className="h-5 w-5" />}
        />
      </div>

      <Tabs defaultValue="personal">
        <TabList>
          <Tab value="personal"><User className="h-4 w-4" /> Personal</Tab>
          <Tab value="vehicle"><Truck className="h-4 w-4" /> Vehicle</Tab>
          <Tab value="payout"><Banknote className="h-4 w-4" /> Payout</Tab>
          <Tab value="work"><MapPin className="h-4 w-4" /> Work</Tab>
          <Tab value="verification"><Shield className="h-4 w-4" /> Verification</Tab>
        </TabList>

        <TabPanel value="personal">
          <FormProvider {...personalForm}>
            <form onSubmit={personalForm.handleSubmit(savePersonal)}>
              <Card>
                <CardHeader>
                  <h3 className="text-lg font-semibold">Personal Information</h3>
                  <p className="text-sm text-muted-foreground">Basic details and address</p>
                </CardHeader>
                <CardContent className="space-y-4 max-w-lg">
                  <FormInput name="fullName" label="Full Name" required />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormInput name="phone" label="Phone (login)" disabled />
                    <FormInput name="email" label="Email" type="email" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormSelect name="gender" label="Gender" options={GENDER_OPTIONS} placeholder="Select gender" />
                    <FormSelect name="bloodGroup" label="Blood Group" options={BLOOD_GROUP_OPTIONS} placeholder="Select blood group" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormInput name="dateOfBirth" label="Date of Birth" type="date" />
                    <FormInput name="emergencyContact" label="Emergency Contact" />
                  </div>
                  <Controller
                    control={personalForm.control}
                    name="permanentAddress"
                    render={({ field, fieldState }) => (
                      <RecipientAddressInput
                        label="Permanent Address"
                        value={field.value || ''}
                        onValueChange={field.onChange}
                        selection={addressSelection}
                        onSelectionChange={(selection) => {
                          setAddressSelection(selection);
                          if (!selection) return;
                          if (selection.divisionName) personalForm.setValue('division', selection.divisionName);
                          if (selection.districtName) personalForm.setValue('district', selection.districtName);
                          const thana = selection.thanaName ?? selection.upazilaName;
                          if (thana) personalForm.setValue('thana', thana);
                          if (selection.areaName) personalForm.setValue('area', selection.areaName);
                        }}
                        error={fieldState.error?.message}
                        helperText="Type your full address in Bangla or English. We will detect the division, district, thana and area for you."
                      />
                    )}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormInput name="alternatePhone" label="Alternate Phone" />
                    <FormInput name="division" label="Division" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <FormInput name="district" label="District" />
                    <FormInput name="thana" label="Thana" />
                    <FormInput name="area" label="Area" />
                  </div>
                </CardContent>
                <div className="flex justify-end pt-2">
                  <Button type="submit" icon={<Save className="h-4 w-4" />} loading={saving === 'personal'}>Save Changes</Button>
                </div>
              </Card>
            </form>
          </FormProvider>
        </TabPanel>

        <TabPanel value="vehicle">
          <FormProvider {...vehicleForm}>
            <form onSubmit={vehicleForm.handleSubmit(saveVehicle)}>
              <Card>
                <CardHeader>
                  <h3 className="text-lg font-semibold">Vehicle Information</h3>
                  <p className="text-sm text-muted-foreground">Vehicle and license details</p>
                </CardHeader>
                <CardContent className="space-y-4 max-w-lg">
                  <FormSelect name="vehicleType" label="Vehicle Type" options={VEHICLE_TYPE_OPTIONS} placeholder="Select vehicle type" />
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <FormInput name="vehicleBrand" label="Brand" />
                    <FormInput name="vehicleModel" label="Model" />
                    <FormInput name="vehicleColor" label="Color" />
                  </div>
                  <FormInput name="vehicleRegNo" label="Registration Number" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormInput name="drivingLicense" label="Driving License No" />
                    <FormInput name="licenseExpiry" label="License Expiry" type="date" />
                  </div>
                  <FormInput name="vehicleInsuranceExpiry" label="Insurance Expiry" type="date" />
                </CardContent>
                <div className="flex justify-end pt-2">
                  <Button type="submit" icon={<Save className="h-4 w-4" />} loading={saving === 'vehicle'}>Save Changes</Button>
                </div>
              </Card>
            </form>
          </FormProvider>
        </TabPanel>

        <TabPanel value="payout">
          <FormProvider {...payoutForm}>
            <form onSubmit={payoutForm.handleSubmit(savePayout)}>
              <Card>
                <CardHeader>
                  <h3 className="text-lg font-semibold">Payout Information</h3>
                  <p className="text-sm text-muted-foreground">Where your earnings will be paid</p>
                </CardHeader>
                <CardContent className="space-y-4 max-w-lg">
                  <FormSelect name="preferredPayoutMethod" label="Preferred Payout Method" options={PAYOUT_METHOD_OPTIONS} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormInput name="bKashNumber" label="bKash Number" />
                    <FormInput name="nagadNumber" label="Nagad Number" />
                  </div>
                  <div className="border-t border-border pt-4">
                    <p className="text-sm font-medium text-foreground mb-3">Bank Account</p>
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormInput name="bankAccountHolder" label="Account Holder" />
                        <FormInput name="bankName" label="Bank Name" />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <FormInput name="bankAccountNo" label="Account Number" />
                        <FormInput name="bankBranch" label="Branch" />
                        <FormInput name="bankRoutingNo" label="Routing Number" />
                      </div>
                    </div>
                  </div>
                  <FormInput name="payoutDay" label="Preferred Payout Day" placeholder="e.g. Sunday" />
                </CardContent>
                <div className="flex justify-end pt-2">
                  <Button type="submit" icon={<Save className="h-4 w-4" />} loading={saving === 'payout'}>Save Changes</Button>
                </div>
              </Card>
            </form>
          </FormProvider>
        </TabPanel>

        <TabPanel value="work">
          <FormProvider {...workForm}>
            <form onSubmit={workForm.handleSubmit(saveWork)}>
              <Card>
                <CardHeader>
                  <h3 className="text-lg font-semibold">Work Preferences</h3>
                  <p className="text-sm text-muted-foreground">Availability and service areas</p>
                </CardHeader>
                <CardContent className="space-y-4 max-w-lg">
                  <FormSelect name="shift" label="Shift" options={SHIFT_OPTIONS} />
                  <FormInput name="serviceDistricts" label="Service Districts" placeholder="e.g. Dhaka, Chattogram (comma separated)" />
                  <FormInput name="preferredHubIds" label="Preferred Hub IDs" placeholder="Comma separated hub IDs" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormInput name="maxDailyDeliveries" label="Max Daily Deliveries" type="number" min={1} />
                    <FormInput name="deliveryRadiusKm" label="Delivery Radius (km)" type="number" min={0} step={1} />
                  </div>
                </CardContent>
                <div className="flex justify-end pt-2">
                  <Button type="submit" icon={<Save className="h-4 w-4" />} loading={saving === 'work'}>Save Changes</Button>
                </div>
              </Card>
            </form>
          </FormProvider>
        </TabPanel>

        <TabPanel value="verification">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold">Verification Status</h3>
              <p className="text-sm text-muted-foreground">KYC and background check progress</p>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 flex-shrink-0 text-green-500" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">Identity (KYC) Status</p>
                    <p className="text-xs text-muted-foreground">{rider.kycRejectedReason ? `Reason: ${rider.kycRejectedReason}` : rider.kycSubmittedAt ? `Submitted on ${new Date(rider.kycSubmittedAt).toLocaleDateString()}` : 'Not submitted yet'}</p>
                  </div>
                </div>
                <Badge variant={kycBadge[rider.kycStatus || 'PENDING'] || 'yellow'}>{rider.kycStatus || 'PENDING'}</Badge>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Shield className="h-5 w-5 flex-shrink-0 text-green-500" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">Background Check</p>
                  </div>
                </div>
                <Badge variant={kycBadge[rider.backgroundCheckStatus || 'PENDING'] || 'yellow'}>{rider.backgroundCheckStatus || 'PENDING'}</Badge>
              </div>
              <div className="flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Settings2 className="h-5 w-5 flex-shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">Onboarding</p>
                    <p className="text-xs text-muted-foreground">{rider.onboardingDate ? new Date(rider.onboardingDate).toLocaleDateString() : 'Not onboarded'}</p>
                  </div>
                </div>
                <Badge variant={rider.contractAccepted ? 'green' : 'yellow'}>{rider.contractAccepted ? 'Contract Accepted' : 'Contract Pending'}</Badge>
              </div>
            </CardContent>
          </Card>

          <FormProvider {...docsForm}>
            <form onSubmit={docsForm.handleSubmit(saveDocs)}>
              <Card>
                <CardHeader>
                  <h3 className="text-lg font-semibold">Documents</h3>
                  <p className="text-sm text-muted-foreground">NID details and document photos</p>
                </CardHeader>
                <CardContent className="space-y-4 max-w-lg">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormInput name="nidNumber" label="NID Number" />
                    <FormInput name="nidExpiry" label="NID Expiry" type="date" />
                  </div>
                  <div className="border-t border-border pt-4 space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-foreground">NID Photo</p>
                        {rider?.nidPhoto ? (
                          <img src={rider.nidPhoto} alt="NID" className="mt-2 h-24 w-40 object-cover rounded-lg border border-border" />
                        ) : (
                          <p className="text-xs text-muted-foreground mt-1">No photo uploaded yet</p>
                        )}
                      </div>
                      <input
                        ref={nidInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => handleDocUpload('NID', e.target.files?.[0])}
                      />
                      <Button variant="outline" icon={<Upload className="h-4 w-4" />} loading={uploading === 'NID'} onClick={() => nidInputRef.current?.click()}>Upload</Button>
                    </div>
                    <div className="flex items-center justify-between gap-4">
                      <div>
                        <p className="text-sm font-medium text-foreground">License Photo</p>
                        {rider?.licensePhoto ? (
                          <img src={rider.licensePhoto} alt="License" className="mt-2 h-24 w-40 object-cover rounded-lg border border-border" />
                        ) : (
                          <p className="text-xs text-muted-foreground mt-1">No photo uploaded yet</p>
                        )}
                      </div>
                      <input
                        ref={licenseInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => handleDocUpload('LICENSE', e.target.files?.[0])}
                      />
                      <Button variant="outline" icon={<Upload className="h-4 w-4" />} loading={uploading === 'LICENSE'} onClick={() => licenseInputRef.current?.click()}>Upload</Button>
                    </div>
                  </div>
                </CardContent>
                <div className="flex justify-end pt-2">
                  <Button type="submit" icon={<FileText className="h-4 w-4" />} loading={saving === 'docs'}>Save Documents</Button>
                </div>
              </Card>
            </form>
          </FormProvider>
        </TabPanel>
      </Tabs>
    </div>
  );
}
