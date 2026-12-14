'use client';
import React, { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Camera, KeyRound, Loader2, Mail, MapPin, Phone, Save, User } from 'lucide-react';
import { useAuth } from '@crosscart/auth';
import { authApi, uploadsApi } from '@crosscart/api-client';
import { Avatar } from '../primitives/avatar';
import { Button } from '../primitives/button';
import { Card, CardContent, CardHeader } from '../primitives/card';
import { Input } from '../primitives/input';
import { PageHeader } from '../components/page-header';
import { toast } from '../feedback/toast';

interface ProfileForm {
  fullName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode: string;
  avatarUrl: string;
}

const EMPTY: ProfileForm = {
  fullName: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  district: '',
  division: '',
  postalCode: '',
  avatarUrl: '',
};

/**
 * Self-service profile editor shared by every web panel.
 *
 * Uses the authenticated `PUT /auth/me` endpoint, so the same form works for
 * admin, finance, hub, operations, rider, support and merchant staff without
 * granting them the admin-only user-management API.
 */
export function SelfProfilePage({
  title = 'My profile',
  subtitle = 'Update your personal details, photo and password.',
}: {
  title?: string;
  subtitle?: string;
}) {
  const user = useAuth((state) => state.user);
  const loadUser = useAuth((state) => state.loadUser);
  const [form, setForm] = useState<ProfileForm>(EMPTY);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const profileQuery = useQuery({
    queryKey: ['auth', 'profile'],
    queryFn: () => authApi.me(),
  });

  useEffect(() => {
    const profile = profileQuery.data ?? user ?? {};
    setForm({
      fullName: String(profile.fullName ?? ''),
      phone: String(profile.phone ?? ''),
      email: String(profile.email ?? ''),
      address: String(profile.address ?? ''),
      city: String(profile.city ?? ''),
      district: String(profile.district ?? ''),
      division: String(profile.division ?? ''),
      postalCode: String(profile.postalCode ?? ''),
      avatarUrl: String(profile.avatarUrl ?? ''),
    });
  }, [profileQuery.data, user]);

  const setField = (key: keyof ProfileForm) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const save = useMutation({
    mutationFn: () =>
      authApi.updateMe({
        fullName: form.fullName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        district: form.district.trim(),
        division: form.division.trim(),
        postalCode: form.postalCode.trim(),
        avatarUrl: form.avatarUrl.trim(),
      }),
    onSuccess: async () => {
      await loadUser().catch(() => undefined);
      await profileQuery.refetch();
      toast({ title: 'Profile updated', type: 'success' });
    },
    onError: (error: any) => {
      toast({ title: 'Could not update profile', description: error?.message, type: 'error' });
    },
  });

  const password = useMutation({
    mutationFn: () => authApi.changePassword(currentPassword, newPassword),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast({ title: 'Password changed', description: 'Other devices have been signed out.', type: 'success' });
    },
    onError: (error: any) => {
      toast({ title: 'Could not change password', description: error?.message, type: 'error' });
    },
  });

  const pickAvatar = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      setUploading(true);
      const uploaded = await uploadsApi.upload('AVATAR', file);
      setForm((prev) => ({ ...prev, avatarUrl: uploaded.url }));
    } catch (error: any) {
      toast({ title: 'Could not upload photo', description: error?.message, type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  const submitProfile = () => {
    if (form.fullName.trim().length < 2) {
      toast({ title: 'Enter your full name', type: 'error' });
      return;
    }
    if (form.phone.replace(/\D/g, '').length < 11) {
      toast({ title: 'Enter a valid phone number', type: 'error' });
      return;
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      toast({ title: 'Enter a valid email address', type: 'error' });
      return;
    }
    save.mutate();
  };

  const submitPassword = () => {
    if (!currentPassword) {
      toast({ title: 'Enter your current password', type: 'error' });
      return;
    }
    if (newPassword.length < 8) {
      toast({ title: 'Use at least 8 characters for the new password', type: 'error' });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({ title: 'The new passwords do not match', type: 'error' });
      return;
    }
    password.mutate();
  };

  if (profileQuery.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader title={title} subtitle={subtitle} />

      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardContent className="flex flex-col items-center gap-3 pt-6 text-center">
            <Avatar src={form.avatarUrl || undefined} fallback={form.fullName || 'CC'} size="xl" />
            <div>
              <p className="text-lg font-semibold text-foreground">{form.fullName || 'Your name'}</p>
              <p className="text-sm capitalize text-muted-foreground">{String(user?.role ?? '').toLowerCase()}</p>
            </div>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={pickAvatar} />
            <Button
              variant="outline"
              size="sm"
              icon={uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
            >
              {uploading ? 'Uploading…' : 'Change photo'}
            </Button>
            <p className="text-xs text-muted-foreground">This photo appears across every Cross Cart panel.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              <User className="h-5 w-5 text-primary" /> Personal details
            </h2>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Full name" value={form.fullName} onChange={setField('fullName')} icon={<User className="h-4 w-4" />} />
              <Input label="Phone number" value={form.phone} onChange={setField('phone')} icon={<Phone className="h-4 w-4" />} />
            </div>
            <Input label="Email" type="email" value={form.email} onChange={setField('email')} icon={<Mail className="h-4 w-4" />} />
            <Input label="Street address" value={form.address} onChange={setField('address')} icon={<MapPin className="h-4 w-4" />} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="City" value={form.city} onChange={setField('city')} />
              <Input label="District" value={form.district} onChange={setField('district')} />
              <Input label="Division" value={form.division} onChange={setField('division')} />
              <Input label="Postal code" value={form.postalCode} onChange={setField('postalCode')} />
            </div>
            <div className="flex justify-end">
              <Button onClick={submitProfile} isLoading={save.isPending} icon={<Save className="h-4 w-4" />}>
                Save changes
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <KeyRound className="h-5 w-5 text-primary" /> Change password
          </h2>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Input
            label="Current password"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <Input label="New password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          <Input
            label="Confirm new password"
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <div className="sm:col-span-3 flex justify-end">
            <Button
              variant="outline"
              onClick={submitPassword}
              isLoading={password.isPending}
              icon={<KeyRound className="h-4 w-4" />}
            >
              Update password
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
