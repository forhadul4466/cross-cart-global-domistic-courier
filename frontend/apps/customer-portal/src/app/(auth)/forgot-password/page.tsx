'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import { Loader2, ArrowLeft, CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { authApi } from '@crosscart/api-client';

type Step = 'phone' | 'otp' | 'password' | 'done';

/**
 * Full password-reset flow backed by the real auth API:
 *   1. POST /auth/password/forgot   → sends an OTP (PASSWORD_RESET purpose)
 *   2. POST /auth/otp/verify        → returns a short-lived resetToken
 *   3. POST /auth/password/reset    → sets the new password
 *
 * The previous page sent a lowercase purpose (the API only accepts
 * PASSWORD_RESET) and then told the customer to contact support instead of
 * letting them choose a new password.
 */
export default function ForgotPasswordPage() {
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [step, setStep] = useState<Step>('phone');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const sendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await authApi.forgotPassword(phone.trim());
      setStep('otp');
    } catch (err: any) {
      setError(err?.response?.data?.message || err.message || 'Failed to send OTP');
    } finally {
      setLoading(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = await authApi.verifyOtp(phone.trim(), otp.trim(), 'PASSWORD_RESET');
      if (!result?.resetToken) {
        throw new Error('Could not start the password reset. Please request a new code.');
      }
      setResetToken(result.resetToken);
      setStep('password');
    } catch (err: any) {
      setError(err?.response?.data?.message || err.message || 'Invalid OTP');
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await authApi.resetPassword(resetToken, password);
      setStep('done');
    } catch (err: any) {
      setError(err?.response?.data?.message || err.message || 'Failed to reset password');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="text-center mb-8 lg:hidden">
        <Link href="/" className="inline-flex items-center justify-center">
          <Image src="/LOGO_TYPE_MAIN.png" alt="Cross Cart" width={130} height={41} priority />
        </Link>
      </div>

      <div className="mb-8">
        <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Reset Password</h1>
        <p className="text-sm text-warm-400 mt-1">
          {step === 'phone' && 'We’ll send a one-time code to your registered phone or email'}
          {step === 'otp' && 'Enter the code we sent to verify it’s you'}
          {step === 'password' && 'Choose a new password for your account'}
          {step === 'done' && 'Your password has been updated'}
        </p>
      </div>

      <div className="pn-card p-6 sm:p-8">
        {step === 'phone' && (
          <form onSubmit={sendOtp} className="space-y-5">
            {error && <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">{error}</div>}
            <div>
              <label className="pn-label">Phone Number or Email</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="01XXXXXXXXX or you@example.com"
                required
                autoComplete="username"
                className="pn-input"
              />
            </div>
            <button type="submit" disabled={loading} className="pn-btn-primary w-full">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Send Reset Code
            </button>
            <p className="text-center text-sm text-warm-400">
              <Link href="/login" className="text-pn-600 hover:text-pn-700 inline-flex items-center gap-1 font-medium">
                <ArrowLeft className="h-3 w-3" /> Back to login
              </Link>
            </p>
          </form>
        )}

        {step === 'otp' && (
          <form onSubmit={verifyOtp} className="space-y-5">
            <p className="text-sm text-warm-400">
              Enter the code sent to <span className="font-medium text-warm-700">{phone}</span>
            </p>
            {error && <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">{error}</div>}
            <div>
              <label className="pn-label">Verification Code</label>
              <input
                type="text"
                inputMode="numeric"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                placeholder="6-digit OTP"
                maxLength={6}
                required
                autoComplete="one-time-code"
                className="pn-input text-center text-lg tracking-widest"
              />
            </div>
            <button type="submit" disabled={loading || otp.length !== 6} className="pn-btn-primary w-full">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Verify Code
            </button>
            <div className="flex items-center justify-between text-sm">
              <button
                type="button"
                onClick={() => { setStep('phone'); setOtp(''); setError(''); }}
                className="text-warm-400 hover:text-warm-600 inline-flex items-center gap-1"
              >
                <ArrowLeft className="h-3 w-3" /> Change number
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={async () => {
                  setError('');
                  setLoading(true);
                  try {
                    await authApi.forgotPassword(phone.trim());
                  } catch (err: any) {
                    setError(err?.response?.data?.message || err.message || 'Failed to resend code');
                  } finally {
                    setLoading(false);
                  }
                }}
                className="text-pn-600 hover:text-pn-700 font-medium disabled:opacity-50"
              >
                Resend code
              </button>
            </div>
          </form>
        )}

        {step === 'password' && (
          <form onSubmit={resetPassword} className="space-y-5">
            {error && <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">{error}</div>}
            <div>
              <label className="pn-label">New Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  minLength={8}
                  required
                  autoComplete="new-password"
                  className="pn-input pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 px-3 text-warm-400 hover:text-warm-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label className="pn-label">Confirm New Password</label>
              <input
                type={showPassword ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
                minLength={8}
                required
                autoComplete="new-password"
                className="pn-input"
              />
            </div>
            <button type="submit" disabled={loading} className="pn-btn-primary w-full">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Update Password
            </button>
          </form>
        )}

        {step === 'done' && (
          <div className="text-center py-6 space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-green-50 flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-8 w-8 text-green-600" />
            </div>
            <div>
              <p className="font-semibold text-warm-900">Password updated</p>
              <p className="text-sm text-warm-400 mt-1">You can now sign in with your new password.</p>
            </div>
            <Link href="/login" className="pn-btn-primary inline-flex">
              Back to Login
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
