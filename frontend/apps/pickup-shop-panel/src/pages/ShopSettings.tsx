import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pickupShopsApi } from '@crosscart/api-client';
import {
  Badge, Button, Card, CardContent, CardHeader, Input, PageHeader, Spinner, Textarea, toast,
} from '@crosscart/ui';
import { Link } from 'react-router-dom';
import { Save, UserRound } from 'lucide-react';

const EMPTY = {
  name: '',
  legalName: '',
  contactName: '',
  contactPhone: '',
  email: '',
  address: '',
  city: '',
  district: '',
  division: '',
  postalCode: '',
  openingHours: '',
  latitude: '',
  longitude: '',
  notes: '',
};

export default function ShopSettings() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ ...EMPTY });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pickup-shop', 'me'],
    queryFn: () => pickupShopsApi.me(),
  });

  useEffect(() => {
    const shop = data?.shop;
    if (!shop) return;
    setForm({
      name: shop.name || '',
      legalName: shop.legalName || '',
      contactName: shop.contactName || '',
      contactPhone: shop.contactPhone || '',
      email: shop.email || '',
      address: shop.address || '',
      city: shop.city || '',
      district: shop.district || '',
      division: shop.division || '',
      postalCode: shop.postalCode || '',
      openingHours: shop.openingHours || '',
      latitude: shop.latitude != null ? String(shop.latitude) : '',
      longitude: shop.longitude != null ? String(shop.longitude) : '',
      notes: shop.notes || '',
    });
  }, [data]);

  const save = useMutation({
    mutationFn: (payload: Record<string, any>) => pickupShopsApi.updateMe(payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pickup-shop'] });
      toast.success('Shop profile updated');
    },
    onError: (err: any) => {
      toast.error('Could not update shop profile', err?.response?.data?.message || 'Please check the form and try again.');
    },
  });

  const update = (field: keyof typeof EMPTY) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.contactName.trim() || !form.contactPhone.trim()) {
      toast.error('Name, contact person and phone are required');
      return;
    }
    if (!form.address.trim() || !form.city.trim() || !form.district.trim() || !form.division.trim()) {
      toast.error('Address, city, district and division are required');
      return;
    }
    const payload: Record<string, any> = {
      name: form.name.trim(),
      legalName: form.legalName.trim() || undefined,
      contactName: form.contactName.trim(),
      contactPhone: form.contactPhone.trim(),
      email: form.email.trim() || '',
      address: form.address.trim(),
      city: form.city.trim(),
      district: form.district.trim(),
      division: form.division.trim(),
      postalCode: form.postalCode.trim() || undefined,
      openingHours: form.openingHours.trim() || undefined,
      notes: form.notes.trim() || undefined,
    };
    if (form.latitude.trim()) payload.latitude = Number(form.latitude);
    if (form.longitude.trim()) payload.longitude = Number(form.longitude);
    save.mutate(payload);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>
    );
  }

  if (isError || !data?.shop) {
    return (
      <div className="space-y-6">
        <PageHeader title="Shop Settings" subtitle="Update the details shown to recipients and riders." />
        <Card>
          <CardContent>
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <p className="text-sm text-muted-foreground">Shop details could not be loaded.</p>
              <Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const shop = data.shop;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shop Settings"
        subtitle="These details appear on the recipient tracking page and pickup shop locator."
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <h2 className="text-lg font-semibold text-foreground">Counter details</h2>
            <Badge variant={shop.status === 'ACTIVE' ? 'green' : shop.status === 'PAUSED' ? 'amber' : 'gray'}>
              {shop.status}
            </Badge>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Input label="Shop name" value={form.name} onChange={update('name')} required />
                <Input label="Legal name" value={form.legalName} onChange={update('legalName')} />
                <Input label="Contact person" value={form.contactName} onChange={update('contactName')} required />
                <Input label="Contact phone" value={form.contactPhone} onChange={update('contactPhone')} required />
                <Input label="Email" type="email" value={form.email} onChange={update('email')} />
                <Input label="Opening hours" placeholder="e.g. 9:00 AM – 9:00 PM" value={form.openingHours} onChange={update('openingHours')} />
              </div>

              <Input label="Street address" value={form.address} onChange={update('address')} required />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input label="City" value={form.city} onChange={update('city')} required />
                <Input label="District" value={form.district} onChange={update('district')} required />
                <Input label="Division" value={form.division} onChange={update('division')} required />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Input label="Postal code" value={form.postalCode} onChange={update('postalCode')} />
                <Input label="Latitude" value={form.latitude} onChange={update('latitude')} />
                <Input label="Longitude" value={form.longitude} onChange={update('longitude')} />
              </div>
              <Textarea
                label="Notes for the network"
                placeholder="Landmark, entrance, accessibility notes..."
                value={form.notes}
                onChange={update('notes')}
                rows={3}
              />
              <Button type="submit" loading={save.isPending} icon={<Save className="h-4 w-4" />}>
                Save changes
              </Button>
            </form>
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <h2 className="text-lg font-semibold text-foreground">Shop code</h2>
            </CardHeader>
            <CardContent>
              <p className="font-mono text-xl font-bold tracking-wide text-primary">{shop.code}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                This code identifies your shop on labels and in the network. It can only be changed by an
                administrator.
              </p>
              <div className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between border-b border-border/60 py-2">
                  <span className="text-muted-foreground">Capacity</span>
                  <span className="font-medium text-foreground">{shop.capacity} parcels</span>
                </div>
                <div className="flex justify-between border-b border-border/60 py-2">
                  <span className="text-muted-foreground">Hold limit</span>
                  <span className="font-medium text-foreground">{shop.maxHoldDays} days</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-muted-foreground">Current stock</span>
                  <span className="font-medium text-foreground">{shop.stockCount ?? 0}</span>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-lg font-semibold text-foreground">Your account</h2>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Update your own name, phone, email, photo and password from your personal profile page.
              </p>
              <Link to="/profile" className="mt-3 inline-block">
                <Button variant="outline" size="sm" icon={<UserRound className="h-4 w-4" />}>
                  Open my profile
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
