import React, { useState } from 'react';
import { useAuth } from '@crosscart/auth';
import { useForm, FormProvider } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { uploadsApi, authApi } from '@crosscart/api-client';
import { PageHeader, Card, CardHeader, CardContent, Button, FormInput, Input, Avatar, Badge, Tabs, TabList, Tab, TabPanel, Spinner, ConfirmDialog, toast } from '@crosscart/ui';
import { Save, User, Shield, Key, Upload, Smartphone, Copy, CheckCircle2 } from 'lucide-react';
import { format } from 'date-fns';

const profileSchema = z.object({
  fullName: z.string().min(1, 'Name is required'),
  email: z.string().email('Invalid email').optional().or(z.literal('')),
  phone: z.string().min(1, 'Phone is required'),
  address: z.string().optional(),
  city: z.string().optional(),
  district: z.string().optional(),
  division: z.string().optional(),
  postalCode: z.string().optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(8, 'Minimum 8 characters'),
  confirmPassword: z.string().min(8, 'Minimum 8 characters'),
}).refine((data) => data.newPassword === data.confirmPassword, {
  message: 'Passwords do not match',
  path: ['confirmPassword'],
});

type ProfileData = z.infer<typeof profileSchema>;
type PasswordData = z.infer<typeof passwordSchema>;

function TwoFactorSection() {
  const [setupData, setSetupData] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [token, setToken] = useState('');
  const [secretCopied, setSecretCopied] = useState(false);
  const [confirmDisable, setConfirmDisable] = useState(false);

  const { data: status, isLoading: statusLoading, refetch } = useQuery({
    queryKey: ['two-fa-status'],
    queryFn: () => authApi.twoFaStatus(),
  });

  const setupMutation = useMutation({
    mutationFn: () => authApi.twoFaSetup(),
    onSuccess: (data) => { setSetupData(data); setToken(''); setSecretCopied(false); },
    onError: () => toast({ title: 'Failed to start 2FA setup', type: 'error' }),
  });

  const verifyMutation = useMutation({
    mutationFn: (t: string) => authApi.twoFaVerify(t),
    onSuccess: () => {
      toast({ title: 'Two-factor authentication enabled', type: 'success' });
      setSetupData(null);
      setToken('');
      refetch();
    },
    onError: () => toast({ title: 'Invalid token, please try again', type: 'error' }),
  });

  const disableMutation = useMutation({
    mutationFn: (t: string) => authApi.twoFaDisable(t),
    onSuccess: () => {
      toast({ title: 'Two-factor authentication disabled', type: 'success' });
      setToken('');
      refetch();
    },
    onError: () => toast({ title: 'Failed to disable 2FA', type: 'error' }),
  });

  const enabled = !!status?.enabled;

  const handleCopySecret = async () => {
    if (!setupData) return;
    try {
      await navigator.clipboard.writeText(setupData.secret);
      setSecretCopied(true);
      setTimeout(() => setSecretCopied(false), 2000);
    } catch {
      toast({ title: 'Failed to copy secret', type: 'error' });
    }
  };

  if (statusLoading) return <div className="flex justify-center py-8"><Spinner /></div>;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between w-full">
          <h3 className="flex items-center gap-2 text-lg font-semibold"><Smartphone className="h-5 w-5 text-primary" /> Two-Factor Authentication</h3>
          <Badge variant={enabled ? 'success' : 'gray'}>{enabled ? 'Enabled' : 'Disabled'}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 max-w-lg">
        <p className="text-sm text-muted-foreground">
          Add an extra layer of security to your account using an authenticator app such as Google Authenticator or Authy.
        </p>

        {enabled ? (
          <div className="space-y-4">
            <Input label="6-digit Authenticator Code" placeholder="000000" maxLength={6} value={token} onChange={(e) => setToken(e.target.value.replace(/\D/g, ''))} />
            <Button
              variant="danger"
              icon={<Shield className="h-4 w-4" />}
              disabled={!token.trim()}
              onClick={() => setConfirmDisable(true)}
              isLoading={disableMutation.isPending}
            >
              Disable 2FA
            </Button>
          </div>
        ) : setupData ? (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">Add this key to Google Authenticator / Authy</p>
              <div className="p-3 bg-muted rounded-lg">
                <p className="text-xs text-muted-foreground mb-1">Authenticator URL</p>
                <a href={setupData.otpauthUrl} target="_blank" rel="noreferrer" className="block font-mono text-xs text-primary break-all hover:underline">{setupData.otpauthUrl}</a>
              </div>
              <div className="p-3 bg-muted rounded-lg">
                <p className="text-xs text-muted-foreground mb-1">Secret (copy this)</p>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono text-sm text-foreground break-all">{setupData.secret}</code>
                  <Button variant="outline" size="xs" icon={secretCopied ? <CheckCircle2 className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />} onClick={handleCopySecret}>
                    {secretCopied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
              </div>
            </div>
            <Input label="6-digit Verification Code" placeholder="000000" maxLength={6} value={token} onChange={(e) => setToken(e.target.value.replace(/\D/g, ''))} />
            <div className="flex justify-end gap-3">
              <Button variant="outline" onClick={() => { setSetupData(null); setToken(''); }} disabled={verifyMutation.isPending}>Cancel</Button>
              <Button
                variant="primary"
                icon={<Shield className="h-4 w-4" />}
                disabled={token.trim().length < 6}
                onClick={() => verifyMutation.mutate(token.trim())}
                isLoading={verifyMutation.isPending}
              >
                Verify & Enable
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="primary"
            icon={<Shield className="h-4 w-4" />}
            onClick={() => setupMutation.mutate()}
            isLoading={setupMutation.isPending}
          >
            Set up 2FA
          </Button>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirmDisable}
        onClose={() => setConfirmDisable(false)}
        onConfirm={() => {
          disableMutation.mutate(token.trim(), {
            onSettled: () => {
              setConfirmDisable(false);
              setToken('');
            },
          });
        }}
        title="Disable two-factor authentication"
        message="Your account will no longer require an authenticator code at sign-in. This makes your account significantly easier to compromise."
        variant="danger"
        confirmLabel="Disable 2FA"
        isLoading={disableMutation.isPending}
      />
    </Card>
  );
}

export default function Profile() {
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);

  const profileMutation = useMutation({
    // Self-service update: works for every role and keeps the admin-only
    // user-management endpoint out of the profile page.
    mutationFn: (data: ProfileData) => authApi.updateMe(data),
    onSuccess: (updated: any) => {
      if (user) setUser({ ...user, ...updated });
      toast({ title: 'Profile updated successfully', type: 'success' });
    },
    onError: (err: any) => { toast({ title: err?.response?.data?.message || err?.message || 'Failed to update profile', type: 'error' }); },
  });

  const passwordMutation = useMutation({
    mutationFn: (data: { currentPassword: string; newPassword: string }) =>
      authApi.changePassword(data.currentPassword, data.newPassword),
    onSuccess: () => {
      toast({ title: 'Password changed successfully', description: 'Other devices have been signed out.', type: 'success' });
      passwordForm.reset();
    },
    onError: (err: any) => { toast({ title: err?.response?.data?.message || err?.message || 'Failed to change password', type: 'error' }); },
  });

  const [avatarUploading, setAvatarUploading] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    setAvatarUploading(true);
    try {
      const { url } = await uploadsApi.upload('AVATAR', file);
      const updated = await authApi.updateMe({ avatarUrl: url });
      setUser({ ...user, ...updated, avatarUrl: url });
      toast({ title: 'Profile photo updated', type: 'success' });
    } catch {
      toast({ title: 'Failed to upload photo', type: 'error' });
    } finally {
      setAvatarUploading(false);
    }
  };

  const profileForm = useForm<ProfileData>({
    resolver: zodResolver(profileSchema),
    values: {
      fullName: user?.fullName || '',
      email: user?.email || '',
      phone: user?.phone || '',
      address: user?.address || '',
      city: user?.city || '',
      district: user?.district || '',
      division: user?.division || '',
      postalCode: user?.postalCode || '',
    },
  });

  const passwordForm = useForm<PasswordData>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  });

  const handleProfileSave = async (data: ProfileData) => {
    await profileMutation.mutateAsync(data);
  };

  const handlePasswordChange = async (data: PasswordData) => {
    await passwordMutation.mutateAsync({ currentPassword: data.currentPassword, newPassword: data.newPassword });
  };

  if (!user) {
    return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  }

  return (
    <div className="space-y-6">
      <PageHeader title="My Profile" subtitle="Manage your admin account" />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="relative inline-block">
              <Avatar src={user.avatarUrl} fallback={user.fullName} size="lg" />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="absolute -bottom-1 -right-1 rounded-full bg-primary text-white p-1.5 shadow-md hover:bg-primary/90 disabled:opacity-50"
                disabled={avatarUploading}
                title="Upload photo"
              >
                <Upload className="h-3.5 w-3.5" />
              </button>
              <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleAvatarUpload} />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-foreground">{user.fullName}</h2>
            <p className="text-sm text-muted-foreground">{user.phone}</p>
            <div className="mt-3">
              <Badge variant="purple">{user.role?.replace(/_/g, ' ')}</Badge>
            </div>
            {avatarUploading && <p className="mt-2 text-xs text-muted-foreground">Uploading photo...</p>}
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Email</span>
              <span className="text-foreground">{user.email || 'Not set'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">User ID</span>
              <span className="text-foreground font-mono text-xs">{user.id}</span>
            </div>
          </div>
        </Card>

        <div className="lg:col-span-2">
          <Tabs defaultValue="profile">
            <TabList>
              <Tab value="profile">Profile Information</Tab>
              <Tab value="security">Security</Tab>
            </TabList>

            <TabPanel value="profile">
              <FormProvider {...profileForm}>
                <form onSubmit={profileForm.handleSubmit(handleProfileSave)}>
                  <Card>
                    <CardHeader><h3 className="text-lg font-semibold">Edit Profile</h3></CardHeader>
                    <CardContent className="space-y-4 max-w-lg">
                      <FormInput name="fullName" label="Full Name" required />
                      <FormInput name="phone" label="Phone" required />
                      <FormInput name="email" label="Email" type="email" />
                      <FormInput name="address" label="Street Address" />
                      <div className="grid gap-4 sm:grid-cols-2">
                        <FormInput name="city" label="City" />
                        <FormInput name="district" label="District" />
                        <FormInput name="division" label="Division" />
                        <FormInput name="postalCode" label="Postal Code" />
                      </div>
                    </CardContent>
                    <div className="px-6 pb-6 flex justify-end">
                      <Button type="submit" icon={<Save className="h-4 w-4" />} isLoading={profileMutation.isPending}>Save Changes</Button>
                    </div>
                  </Card>
                </form>
              </FormProvider>
            </TabPanel>

            <TabPanel value="security">
              <FormProvider {...passwordForm}>
                <form onSubmit={passwordForm.handleSubmit(handlePasswordChange)}>
                  <Card>
                    <CardHeader><h3 className="text-lg font-semibold">Change Password</h3></CardHeader>
                    <CardContent className="space-y-4 max-w-lg">
                      <FormInput name="currentPassword" label="Current Password" type="password" required />
                      <FormInput name="newPassword" label="New Password" type="password" required />
                      <FormInput name="confirmPassword" label="Confirm New Password" type="password" required />
                    </CardContent>
                    <div className="px-6 pb-6 flex justify-end">
                      <Button type="submit" icon={<Key className="h-4 w-4" />} isLoading={passwordMutation.isPending}>Change Password</Button>
                    </div>
                  </Card>
                </form>
              </FormProvider>
              <div className="mt-6">
                <TwoFactorSection />
              </div>
            </TabPanel>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

