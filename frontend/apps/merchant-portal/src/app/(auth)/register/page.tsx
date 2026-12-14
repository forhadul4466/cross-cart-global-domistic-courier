'use client';

import { useForm, type FieldErrors } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { Input, Select, RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { toast } from '@crosscart/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, UserRound, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react';
import { BANGLADESH_DIVISIONS, BANGLADESH_DISTRICTS } from '@crosscart/constants';
import { normalizeBdPhone } from '@crosscart/utils';

const registerSchema = z.object({
  companyName: z.string().trim().min(2, 'Company name is required'),
  tradeName: z.string().optional(),
  fullName: z.string().trim().min(2, 'Full name is required'),
  phone: z
    .string()
    .trim()
    .min(1, 'Phone number is required')
    .refine((value) => normalizeBdPhone(value) !== '', 'Enter a valid Bangladeshi mobile number (e.g. 01712345678)'),
  email: z.string().trim().email('Valid email is required').optional().or(z.literal('')),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  confirmPassword: z.string(),
  division: z.string().min(1, 'Division is required'),
  district: z.string().min(1, 'District is required'),
  city: z.string().trim().min(1, 'City is required'),
  postalCode: z.string().trim().optional(),
  address: z.string().trim().min(5, 'Address is required'),
}).refine((data) => data.password === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

type RegisterForm = z.infer<typeof registerSchema>;

const stepOneFields: (keyof RegisterForm)[] = [
  'companyName', 'tradeName', 'fullName', 'phone', 'email', 'password', 'confirmPassword',
];

/** Backend accepts 11–14 chars; send the local `01XXXXXXXXX` form so login stays consistent. */
function toLocalPhone(value: string): string {
  const canonical = normalizeBdPhone(value);
  return canonical ? `0${canonical.slice(4)}` : value.trim();
}

export default function RegisterPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [created, setCreated] = useState(false);
  const [createdPhone, setCreatedPhone] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);

  const { register, handleSubmit, trigger, setValue, watch, formState: { errors, isSubmitting } } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
  });

  const addressValue = watch('address');

  const onInvalid = (formErrors: FieldErrors<RegisterForm>) => {
    const firstKey = Object.keys(formErrors)[0] as keyof RegisterForm | undefined;
    if (firstKey && stepOneFields.includes(firstKey)) {
      setStep(1);
    }
    const message = firstKey ? (formErrors[firstKey]?.message as string | undefined) : undefined;
    toast.error('Please check the form', message || 'Some required fields are missing or invalid.');
  };

  const goToNextStep = async () => {
    setSubmitError(null);
    const valid = await trigger(stepOneFields);
    if (!valid) {
      toast.error('Please complete Business Info', 'Fix the highlighted fields before continuing.');
      return;
    }
    setStep(2);
  };

  const onSubmit = async (data: RegisterForm) => {
    setSubmitError(null);
    setAlreadyRegistered(false);
    const phone = toLocalPhone(data.phone);

    try {
      const { authApi } = await import('@crosscart/api-client');
      await authApi.register({
        fullName: data.fullName.trim(),
        phone,
        email: data.email?.trim() || undefined,
        password: data.password,
        role: 'MERCHANT',
        metadata: {
          companyName: data.companyName.trim(),
          tradeName: data.tradeName?.trim() || undefined,
          division: data.division,
          district: data.district,
          city: data.city.trim(),
          address: data.address.trim(),
          postalCode: data.postalCode?.trim() || addressSelection?.postalCode,
          deliveryArea: addressSelection ?? undefined,
        },
      });

      setCreatedPhone(phone);
      setCreated(true);
      toast.success('Registration submitted!', 'Your account is pending admin approval.');
    } catch (err: any) {
      const message: string = err?.response?.data?.message || err?.message || 'Please try again';
      setSubmitError(message);
      setAlreadyRegistered(/already registered/i.test(message));
      toast.error('Registration failed', message);
    }
  };

  if (created) {
    return (
      <div className="text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-50">
          <CheckCircle2 className="h-8 w-8 text-green-600" />
        </div>
        <h1 className="mt-5 text-2xl font-bold text-ink-900">Account created successfully</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-500">
          Your merchant account{createdPhone ? ` (${createdPhone})` : ''} has been created and is
          waiting for admin approval. You can sign in now, but creating parcels and scheduling
          pickups will be enabled once an admin approves your account.
        </p>
        <div className="mt-6 space-y-3">
          <button type="button" onClick={() => router.push('/login')} className="mp-btn-primary w-full">
            Go to Sign In
          </button>
          <Link href="/login" className="block text-sm font-medium text-brand-600 hover:text-brand-700">
            Sign in with your phone and password
          </Link>
        </div>
      </div>
    );
  }

  const steps = [
    { num: 1, label: 'Business Info', icon: Building2 },
    { num: 2, label: 'Contact & Address', icon: UserRound },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink-900">Create your account</h1>
      <p className="mt-1.5 text-sm text-ink-500">Start shipping with Cross Cart in minutes.</p>

      <div className="mt-6 flex items-center gap-2">
        {steps.map((s, i) => (
          <div key={s.num} className="flex flex-1 items-center gap-2">
            <div className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${step >= s.num ? 'bg-brand-50 text-brand-700' : 'text-ink-400'}`}>
              <s.icon className="h-4 w-4" />
              <span className="hidden sm:inline">{s.label}</span>
            </div>
            {i < steps.length - 1 && <div className={`h-px flex-1 ${step > s.num ? 'bg-brand-400' : 'bg-ink-200'}`} />}
          </div>
        ))}
      </div>

      <div className="mt-6 rounded-2xl border border-ink-200 bg-white p-6 shadow-sm sm:p-8">
        <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-5">
          {submitError && (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div className="text-sm text-red-700">
                <p>{submitError}</p>
                {alreadyRegistered && (
                  <p className="mt-1">
                    <Link href="/login" className="font-medium underline">
                      Sign in instead
                    </Link>
                  </p>
                )}
              </div>
            </div>
          )}

          {step === 1 && (
            <>
              <div>
                <label className="mp-label">Company Name <span className="text-red-500">*</span></label>
                <Input placeholder="Your business name" error={errors.companyName?.message} autoComplete="organization" {...register('companyName')} />
              </div>
              <div>
                <label className="mp-label">Trade Name (optional)</label>
                <Input placeholder="DBA name if different" {...register('tradeName')} />
              </div>
              <div>
                <label className="mp-label">Full Name <span className="text-red-500">*</span></label>
                <Input placeholder="Your full name" error={errors.fullName?.message} autoComplete="name" {...register('fullName')} />
              </div>
              <div>
                <label className="mp-label">Phone Number <span className="text-red-500">*</span></label>
                <Input
                  type="tel"
                  placeholder="01XXXXXXXXX"
                  error={errors.phone?.message}
                  autoComplete="tel"
                  {...register('phone')}
                />
              </div>
              <div>
                <label className="mp-label">Email (optional)</label>
                <Input type="email" placeholder="your@email.com" error={errors.email?.message} autoComplete="email" {...register('email')} />
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label className="mp-label">Password <span className="text-red-500">*</span></label>
                  <Input type="password" placeholder="Min 8 characters" error={errors.password?.message} autoComplete="new-password" {...register('password')} />
                </div>
                <div>
                  <label className="mp-label">Confirm Password <span className="text-red-500">*</span></label>
                  <Input type="password" placeholder="Repeat password" error={errors.confirmPassword?.message} autoComplete="new-password" {...register('confirmPassword')} />
                </div>
              </div>
              <div className="flex justify-end pt-1">
                <button type="button" onClick={goToNextStep} className="mp-btn-primary">
                  Next Step <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label className="mp-label">Division <span className="text-red-500">*</span></label>
                  <Select
                    placeholder="Select division"
                    options={BANGLADESH_DIVISIONS.map((d) => ({ value: d, label: d }))}
                    error={errors.division?.message}
                    {...register('division')}
                  />
                </div>
                <div>
                  <label className="mp-label">District <span className="text-red-500">*</span></label>
                  <Select
                    placeholder="Select district"
                    options={BANGLADESH_DISTRICTS.map((d) => ({ value: d, label: d }))}
                    error={errors.district?.message}
                    {...register('district')}
                  />
                </div>
              </div>
              <RecipientAddressInput
                label="Store Address"
                required
                value={addressValue || ''}
                onValueChange={(value) => setValue('address', value, { shouldValidate: true })}
                selection={addressSelection}
                onSelectionChange={(selection) => {
                  setAddressSelection(selection);
                  if (!selection) return;
                  if (selection.divisionName) setValue('division', selection.divisionName, { shouldValidate: true });
                  if (selection.districtName) setValue('district', selection.districtName, { shouldValidate: true });
                  const city = selection.thanaName ?? selection.upazilaName ?? selection.areaName;
                  if (city) setValue('city', city, { shouldValidate: true });
                  if (selection.postalCode) setValue('postalCode', selection.postalCode);
                }}
                error={errors.address?.message}
                helperText="Type your full business address in Bangla or English. We will detect the division, district, thana and area for you."
              />
              <div>
                <label className="mp-label">City/Thana <span className="text-red-500">*</span></label>
                <Input placeholder="e.g. Gulshan, Mirpur" error={errors.city?.message} {...register('city')} />
              </div>
              <div>
                <label className="mp-label">Postal Code (optional)</label>
                <Input
                  type="tel"
                  placeholder="e.g. 1212"
                  maxLength={4}
                  error={errors.postalCode?.message}
                  {...register('postalCode')}
                />
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-brand-100 bg-brand-50 p-3.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
                <p className="text-xs leading-relaxed text-brand-800">
                  Your account will be reviewed before activation. You&apos;ll be notified once approved.
                </p>
              </div>

              <div className="flex justify-between pt-1">
                <button type="button" onClick={() => { setSubmitError(null); setStep(1); }} className="mp-btn-secondary">
                  <ArrowLeft className="h-4 w-4" /> Back
                </button>
                <button type="submit" disabled={isSubmitting} className="mp-btn-primary">
                  {isSubmitting ? (
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  ) : null}
                  {isSubmitting ? 'Creating account...' : 'Create Account'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>

      <p className="mt-6 text-center text-sm text-ink-500">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-brand-600 hover:text-brand-700">
          Sign In
        </Link>
      </p>
    </div>
  );
}
