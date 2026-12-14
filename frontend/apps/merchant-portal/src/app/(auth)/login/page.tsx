'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Link from 'next/link';
import { Input } from '@crosscart/ui';
import { useAuth } from '@crosscart/auth';
import { toast } from '@crosscart/ui';
import { useRouter } from 'next/navigation';
import { Smartphone, KeyRound, LogIn, ArrowLeft } from 'lucide-react';

const loginSchema = z.object({
  identifier: z.string().min(1, 'Phone or email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

type LoginForm = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const [otpMode, setOtpMode] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [otpValue, setOtpValue] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);
  const [totpValue, setTotpValue] = useState('');
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const router = useRouter();
  const login = useAuth((s) => s.login);
  const loginWithOtp = useAuth((s) => s.loginWithOtp);

  const { register, handleSubmit, formState: { errors, isSubmitting }, watch } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const identifier = watch('identifier');

  // `router.push` can take a long time (or silently stall) on a cold Next.js
  // dev server while the dashboard route compiles. Fall back to a full page
  // load so a successful login never leaves the user stuck on this page.
  const goToDashboard = () => {
    router.push('/');
    window.setTimeout(() => {
      if (window.location.pathname === '/login') {
        window.location.replace('/');
      }
    }, 1500);
  };

  const onPasswordLogin = async (data: LoginForm) => {
    try {
      await login(data.identifier, data.password, totpValue || undefined);
      toast.success('Welcome back!', 'You have been logged in successfully.');
      goToDashboard();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || '';
      if (msg.includes('TWO_FACTOR_REQUIRED')) {
        setNeeds2fa(true);
        toast.info('2FA required', 'Enter the 6-digit code from your authenticator app.');
      } else if (needs2fa) {
        toast.error('Invalid 2FA code', 'Check the code in your authenticator app and try again.');
      } else {
        toast.error('Login failed', msg || 'Invalid credentials');
      }
    }
  };

  const handleSendOtp = async () => {
    const target = (identifier || '').trim();
    if (!target) {
      toast.error('Enter your phone or email', 'We need a phone number or email to send the code.');
      return;
    }
    setOtpSending(true);
    try {
      const { authApi } = await import('@crosscart/api-client');
      await authApi.sendOtp(target, 'LOGIN');
      setOtpSent(true);
      toast.success('OTP sent', `A verification code has been sent to ${target}`);
    } catch (err: any) {
      toast.error('Failed to send OTP', err?.response?.data?.message || 'Please try again');
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otpValue.trim().length < 4) {
      toast.error('Enter the OTP', 'Type the verification code you received.');
      return;
    }
    setOtpVerifying(true);
    try {
      await loginWithOtp((identifier || '').trim(), otpValue.trim());
      toast.success('Welcome back!', 'You have been logged in successfully.');
      goToDashboard();
    } catch (err: any) {
      toast.error('Verification failed', err?.response?.data?.message || err?.message);
    } finally {
      setOtpVerifying(false);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink-900">Welcome back</h1>
      <p className="mt-1.5 text-sm text-ink-500">Sign in to manage your parcels and earnings.</p>

      <div className="mt-8 rounded-2xl border border-ink-200 bg-white p-6 shadow-sm sm:p-8">
        {!otpMode ? (
          <form onSubmit={handleSubmit(onPasswordLogin)} className="space-y-5">
            <div>
              <label className="mp-label">Phone or Email</label>
              <Input
                placeholder="Enter your phone or email"
                icon={<Smartphone className="h-4 w-4" />}
                error={errors.identifier?.message}
                {...register('identifier')}
              />
            </div>
            <div>
              <label className="mp-label">Password</label>
              <Input
                type="password"
                placeholder="Enter your password"
                icon={<KeyRound className="h-4 w-4" />}
                error={errors.password?.message}
                {...register('password')}
              />
            </div>
            {needs2fa && (
              <div>
                <label className="mp-label">2FA Code (Authenticator)</label>
                <Input
                  placeholder="6-digit code"
                  maxLength={6}
                  value={totpValue}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTotpValue(e.target.value.replace(/\D/g, ''))}
                />
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <Link href="/forgot-password" className="font-medium text-brand-600 hover:text-brand-700">
                Forgot password?
              </Link>
              <button type="button" onClick={() => setOtpMode(true)} className="font-medium text-brand-600 hover:text-brand-700">
                Use OTP instead
              </button>
            </div>
            <button type="submit" disabled={isSubmitting} className="mp-btn-primary w-full">
              {isSubmitting ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              {isSubmitting ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        ) : !otpSent ? (
          <div className="space-y-5">
            <p className="text-sm text-ink-600">Enter your phone or email to receive a one-time password.</p>
            <div>
              <label className="mp-label">Phone or Email</label>
              <Input
                placeholder="Enter your phone or email"
                icon={<Smartphone className="h-4 w-4" />}
                {...register('identifier')}
              />
            </div>
            <button onClick={handleSendOtp} disabled={otpSending} className="mp-btn-primary w-full">
              {otpSending ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : null}
              {otpSending ? 'Sending...' : 'Send OTP'}
            </button>
            <button type="button" onClick={() => setOtpMode(false)} className="flex w-full items-center justify-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700">
              <ArrowLeft className="h-4 w-4" />
              Back to password login
            </button>
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-sm text-ink-600">Enter the verification code sent to <span className="font-medium text-ink-900">{identifier}</span>.</p>
            <div>
              <label className="mp-label">OTP Code</label>
              <Input
                type="tel"
                placeholder="Enter OTP"
                maxLength={6}
                value={otpValue}
                onChange={(e) => setOtpValue(e.target.value.replace(/\D/g, ''))}
              />
            </div>
            <button onClick={handleVerifyOtp} disabled={otpValue.length < 4 || otpVerifying} className="mp-btn-primary w-full">
              {otpVerifying ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : null}
              {otpVerifying ? 'Verifying...' : 'Verify & Sign In'}
            </button>
            <button
              type="button"
              onClick={handleSendOtp}
              disabled={otpSending}
              className="w-full text-center text-sm font-medium text-brand-600 hover:text-brand-700 disabled:opacity-60"
            >
              {otpSending ? 'Sending...' : 'Resend OTP'}
            </button>
          </div>
        )}
      </div>

      <p className="mt-6 text-center text-sm text-ink-500">
        Don&apos;t have an account?{' '}
        <Link href="/register" className="font-medium text-brand-600 hover:text-brand-700">
          Register as Merchant
        </Link>
      </p>
    </div>
  );
}
