'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '@crosscart/auth';

export default function LoginPage() {
  const router = useRouter();
  const login = useAuth((s) => s.login);
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(phone, password, totp || undefined);
      router.push('/dashboard');
    } catch (err: any) {
      const msg = err.message || 'Login failed';
      if (msg.includes('TWO_FACTOR_REQUIRED')) {
        setNeeds2fa(true);
        setError('Enter the 6-digit code from your authenticator app.');
      } else {
        setError(msg);
      }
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
        <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Welcome Back</h1>
        <p className="text-sm text-warm-400 mt-1">Sign in to your account to continue</p>
      </div>

      <form onSubmit={handleSubmit} className="pn-card p-6 sm:p-8 space-y-5">
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">{error}</div>
        )}

        <div>
          <label className="pn-label">Phone Number</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="01XXXXXXXXX"
            required
            className="pn-input"
          />
        </div>

        <div>
          <label className="pn-label">Password</label>
          <div className="relative">
            <input
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
              className="pn-input pr-10"
            />
            <button type="button" onClick={() => setShowPw(!showPw)} className="absolute inset-y-0 right-0 pr-3 flex items-center text-warm-400 hover:text-warm-600">
              {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {needs2fa && (
          <div>
            <label className="pn-label">2FA Code (Authenticator)</label>
            <input
              type="text"
              value={totp}
              onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
              placeholder="6-digit code"
              maxLength={6}
              inputMode="numeric"
              required
              className="pn-input"
            />
          </div>
        )}

        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-sm text-pn-600 hover:text-pn-700 font-medium">
            Forgot password?
          </Link>
        </div>

        <button type="submit" disabled={loading} className="pn-btn-primary w-full">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {loading ? 'Signing in...' : 'Sign In'}
        </button>

        <p className="text-center text-sm text-warm-400">
          Don&apos;t have an account?{' '}
          <Link href="/register" className="text-pn-600 hover:text-pn-700 font-medium">
            Register
          </Link>
        </p>
      </form>
    </div>
  );
}
