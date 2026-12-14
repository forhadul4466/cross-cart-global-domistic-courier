'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { authApi } from '@crosscart/api-client';
import { useAuth } from '@crosscart/auth';

export default function RegisterPage() {
  const router = useRouter();
  const login = useAuth((s) => s.login);
  const [form, setForm] = useState({ fullName: '', phone: '', password: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    if (form.password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    setLoading(true);
    try {
      await authApi.register({ fullName: form.fullName, phone: form.phone, password: form.password, role: 'CUSTOMER' });
      await login(form.phone, form.password);
      router.push('/dashboard');
    } catch (err: any) {
      setError(err?.response?.data?.message || err.message || 'Registration failed');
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
        <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Create Account</h1>
        <p className="text-sm text-warm-400 mt-1">Start tracking and managing your deliveries</p>
      </div>

      <form onSubmit={handleSubmit} className="pn-card p-6 sm:p-8 space-y-5">
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">{error}</div>
        )}

        <div>
          <label className="pn-label">Full Name</label>
          <input type="text" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Your full name" required className="pn-input" />
        </div>

        <div>
          <label className="pn-label">Phone Number</label>
          <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="01XXXXXXXXX" required className="pn-input" />
        </div>

        <div>
          <label className="pn-label">Password</label>
          <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters" minLength={8} required className="pn-input" />
        </div>

        <div>
          <label className="pn-label">Confirm Password</label>
          <input type="password" value={form.confirmPassword} onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })} placeholder="Repeat your password" required className="pn-input" />
        </div>

        <button type="submit" disabled={loading} className="pn-btn-primary w-full">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {loading ? 'Creating account...' : 'Create Account'}
        </button>

        <p className="text-center text-sm text-warm-400">
          Already have an account?{' '}
          <Link href="/login" className="text-pn-600 hover:text-pn-700 font-medium">Sign In</Link>
        </p>
      </form>
    </div>
  );
}
