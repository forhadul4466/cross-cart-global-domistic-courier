'use client';

import { useState } from 'react';
import { Input } from '@crosscart/ui';
import { toast } from '@crosscart/ui';
import Link from 'next/link';
import { Mail, KeyRound, CheckCircle } from 'lucide-react';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<'identifier' | 'otp' | 'reset' | 'done'>('identifier');
  const [identifier, setIdentifier] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSendOtp = async () => {
    if (!identifier) return;
    setLoading(true);
    try {
      const { authApi } = await import('@crosscart/api-client');
      await authApi.sendOtp(identifier, 'PASSWORD_RESET');
      toast({ title: 'OTP sent', description: `A verification code has been sent to ${identifier}`, type: 'success' });
      setStep('otp');
    } catch (err: any) {
      toast({ title: 'Failed to send OTP', description: err?.response?.data?.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otp.length < 4) return;
    setLoading(true);
    try {
      const { authApi } = await import('@crosscart/api-client');
      const result = await authApi.verifyOtp(identifier, otp, 'PASSWORD_RESET');
      if (!result.resetToken) throw new Error('Invalid reset token');
      setResetToken(result.resetToken);
      toast({ title: 'OTP verified', description: 'Now choose a new password', type: 'success' });
      setStep('reset');
    } catch (err: any) {
      toast({ title: 'Invalid OTP', description: err?.response?.data?.message || err?.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async () => {
    if (password.length < 6) { toast({ title: 'Invalid Password', description: 'Password must be at least 6 characters', type: 'error' }); return; }
    if (password !== confirmPassword) { toast({ title: 'Password Mismatch', description: 'Passwords do not match', type: 'error' }); return; }
    setLoading(true);
    try {
      const { authApi } = await import('@crosscart/api-client');
      await authApi.resetPassword(resetToken, password);
      toast({ title: 'Password Reset', description: 'Your password has been reset successfully', type: 'success' });
      setStep('done');
    } catch (err: any) {
      toast({ title: 'Reset Failed', description: err?.response?.data?.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink-900">Reset Password</h1>
      <p className="mt-1.5 text-sm text-ink-500">
        {step === 'identifier' && 'Enter your registered phone or email'}
        {step === 'otp' && 'Enter the verification code sent to you'}
        {step === 'reset' && 'Choose a new password'}
        {step === 'done' && 'Your password has been updated'}
      </p>

      <div className="mt-8 rounded-2xl border border-ink-200 bg-white p-6 shadow-sm sm:p-8">
        {step === 'identifier' && (
          <div className="space-y-5">
            <div>
              <label className="mp-label">Phone or Email</label>
              <Input
                placeholder="Enter your registered phone or email"
                icon={<Mail className="h-4 w-4" />}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />
            </div>
            <button onClick={handleSendOtp} disabled={!identifier || loading} className="mp-btn-primary w-full">
              {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : null}
              Send Verification Code
            </button>
          </div>
        )}

        {step === 'otp' && (
          <div className="space-y-5">
            <div>
              <label className="mp-label">OTP Code</label>
              <Input
                placeholder="Enter the code sent to your device"
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
              />
            </div>
            <button onClick={handleVerifyOtp} disabled={otp.length < 4 || loading} className="mp-btn-primary w-full">
              {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : null}
              Verify Code
            </button>
            <button type="button" onClick={handleSendOtp} className="w-full text-center text-sm font-medium text-brand-600 hover:text-brand-700">
              Resend Code
            </button>
          </div>
        )}

        {step === 'reset' && (
          <div className="space-y-5">
            <div>
              <label className="mp-label">New Password</label>
              <Input
                type="password"
                placeholder="Min 6 characters"
                icon={<KeyRound className="h-4 w-4" />}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div>
              <label className="mp-label">Confirm Password</label>
              <Input
                type="password"
                placeholder="Repeat new password"
                icon={<KeyRound className="h-4 w-4" />}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            <button onClick={handleReset} disabled={loading} className="mp-btn-primary w-full">
              {loading ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : null}
              Reset Password
            </button>
          </div>
        )}

        {step === 'done' && (
          <div className="py-4 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-green-50">
              <CheckCircle className="h-8 w-8 text-green-500" />
            </div>
            <p className="font-semibold text-ink-900">Password Reset Successful</p>
            <p className="mt-1 text-sm text-ink-500">You can now sign in with your new password.</p>
            <Link href="/login" className="mp-btn-primary mt-6 w-full">Back to Sign In</Link>
          </div>
        )}
      </div>

      <p className="mt-6 text-center text-sm text-ink-500">
        Remember your password?{' '}
        <Link href="/login" className="font-medium text-brand-600 hover:text-brand-700">
          Sign In
        </Link>
      </p>
    </div>
  );
}
