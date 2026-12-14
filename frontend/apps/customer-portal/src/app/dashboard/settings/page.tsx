'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { customerApi } from '@/lib/api';
import { authApi } from '@crosscart/api-client';
import { useAuth } from '@crosscart/auth';
import { useState, useEffect } from 'react';
import { User, Save, Loader2 } from 'lucide-react';
import TwoFactorCard from './two-factor-card';
import DeleteAccountCard from './delete-account-card';
import { NotificationPreferencesCard } from '@/components/NotificationPreferencesCard';
import { DeliveryPreferencesCard } from './delivery-preferences-card';

export default function SettingsPage() {
  const user = useAuth((s) => s.user);
  const loadUser = useAuth((s) => s.loadUser);

  const { data: profile, isLoading } = useQuery({
    queryKey: ['customer-profile'],
    queryFn: () => customerApi.getProfile(),
  });

  const queryClient = useQueryClient();
  const formState = useState({
    fullName: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    district: '',
    division: '',
    postalCode: '',
  });
  const [form, setForm] = formState;

  useEffect(() => {
    if (profile) {
      setForm({
        fullName: profile.fullName || user?.fullName || '',
        email: profile.email || user?.email || '',
        phone: profile.phone || user?.phone || '',
        address: profile.address || '',
        city: profile.city || '',
        district: profile.district || '',
        division: profile.division || '',
        postalCode: profile.postalCode || '',
      });
    }
  }, [profile, user, setForm]);

  const mutation = useMutation({
    // Self-service endpoint so customers share the same phone/email
    // verification rules as every other role.
    mutationFn: (data: any) => authApi.updateMe(data),
    onSuccess: async () => {
      await loadUser().catch(() => undefined);
      queryClient.invalidateQueries({ queryKey: ['customer-profile'] });
    },
  });

  if (isLoading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-pn-600" /></div>;
  }

  const current = profile || user;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-warm-900 tracking-tight">Settings</h1>
        <p className="text-sm text-warm-400 mt-1">Manage your profile and preferences.</p>
      </div>

      <div className="pn-card p-6 space-y-6">
        <div className="flex items-center gap-4 pb-6 border-b border-warm-100">
          <div className="w-16 h-16 rounded-2xl bg-pn-50 flex items-center justify-center">
            <User className="h-8 w-8 text-pn-600" />
          </div>
          <div>
            <p className="text-lg font-semibold text-warm-900">{current?.fullName || 'User'}</p>
            <p className="text-sm text-warm-400">{current?.phone}</p>
          </div>
        </div>

        <form onSubmit={(e) => { e.preventDefault(); mutation.mutate(form); }} className="space-y-4">
          <div>
            <label className="pn-label">Full Name</label>
            <input type="text" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Your full name" className="pn-input" />
          </div>
          <div>
            <label className="pn-label">Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="your@email.com" className="pn-input" />
          </div>
          <div>
            <label className="pn-label">Phone</label>
            <input
              type="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="01XXXXXXXXX"
              className="pn-input"
            />
            <p className="text-xs text-warm-400 mt-1.5">Changing this also changes your sign-in number.</p>
          </div>
          <div>
            <label className="pn-label">Street address</label>
            <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="House, road, area" className="pn-input" />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="pn-label">City</label>
              <input type="text" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="pn-input" />
            </div>
            <div>
              <label className="pn-label">District</label>
              <input type="text" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Division</label>
              <input type="text" value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })} className="pn-input" />
            </div>
            <div>
              <label className="pn-label">Postal code</label>
              <input type="text" value={form.postalCode} onChange={(e) => setForm({ ...form, postalCode: e.target.value })} className="pn-input" />
            </div>
          </div>

          <button type="submit" disabled={mutation.isPending} className="pn-btn-primary">
            {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {mutation.isPending ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>

      <DeliveryPreferencesCard />

      <NotificationPreferencesCard />

      <TwoFactorCard />

      <DeleteAccountCard />
    </div>
  );
}
