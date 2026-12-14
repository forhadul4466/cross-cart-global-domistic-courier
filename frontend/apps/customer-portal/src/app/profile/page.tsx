'use client';

import { useQuery } from '@tanstack/react-query';
import { customerApi } from '@/lib/api';
import { Loader2, LogOut, Settings, MapPin, Phone, Mail, User } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@crosscart/auth';
import { AuthGuard } from '@/components/AuthGuard';

export default function ProfilePage() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const isAuthenticated = useAuth((s) => s.isAuthenticated);

  const { data: profile, isLoading } = useQuery({
    queryKey: ['customer-profile'],
    queryFn: () => customerApi.getProfile(),
    enabled: isAuthenticated,
  });

  const handleLogout = async () => {
    await logout();
    router.push('/');
  };

  if (isLoading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
        <Loader2 className="h-8 w-8 animate-spin text-pn-600" />
      </div>
    );
  }

  const fullName = profile?.fullName || user?.fullName || 'User Name';
  const email = profile?.email || user?.email || '';
  const phone = profile?.phone || user?.phone || '';
  const address = profile?.address || profile?.city || '';

  return (
    <AuthGuard>
    <div className="min-h-[70vh] px-4 py-12">
      <div className="mx-auto max-w-2xl">
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Profile</h1>
            <Link href="/dashboard/settings" className="pn-btn-secondary">
              <Settings className="h-4 w-4" /> Edit profile
            </Link>
          </div>

          <div className="pn-card p-6">
            <div className="flex items-center gap-5">
              <div className="w-16 h-16 rounded-2xl bg-pn-600 flex items-center justify-center shrink-0">
                <span className="text-white font-medium text-xl">
                  {fullName.split(' ')[0]?.[0]?.toUpperCase() || 'U'}
                </span>
              </div>
              <div>
                <h2 className="text-xl font-semibold text-warm-900">{fullName}</h2>
                {email && <p className="text-sm text-warm-500">{email}</p>}
                <p className="text-sm text-warm-400 mt-0.5">{phone}</p>
              </div>
            </div>
          </div>

          <div className="pn-card p-6">
            <h2 className="text-lg font-semibold text-warm-900 mb-4 tracking-pn">Personal Information</h2>
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-xl border border-warm-100 p-3.5">
                <div className="w-9 h-9 rounded-lg bg-pn-50 flex items-center justify-center shrink-0">
                  <User className="h-4 w-4 text-pn-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-warm-400">Full Name</p>
                  <p className="text-sm font-medium text-warm-900">{fullName}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-warm-100 p-3.5">
                <div className="w-9 h-9 rounded-lg bg-pn-50 flex items-center justify-center shrink-0">
                  <Phone className="h-4 w-4 text-pn-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-warm-400">Phone Number</p>
                  <p className="text-sm font-medium text-warm-900">{phone || 'Not provided'}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-warm-100 p-3.5">
                <div className="w-9 h-9 rounded-lg bg-pn-50 flex items-center justify-center shrink-0">
                  <Mail className="h-4 w-4 text-pn-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-warm-400">Email</p>
                  <p className="text-sm font-medium text-warm-900">{email || 'Not provided'}</p>
                </div>
              </div>

              <div className="flex items-center gap-3 rounded-xl border border-warm-100 p-3.5">
                <div className="w-9 h-9 rounded-lg bg-pn-50 flex items-center justify-center shrink-0">
                  <MapPin className="h-4 w-4 text-pn-600" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-warm-400">Address</p>
                  <p className="text-sm font-medium text-warm-900">{address || 'Not provided'}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-100 transition-colors"
            >
              Logout <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
    </AuthGuard>
  );
}
