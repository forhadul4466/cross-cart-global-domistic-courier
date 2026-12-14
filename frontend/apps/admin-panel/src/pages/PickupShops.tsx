import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pickupShopsApi } from '@crosscart/api-client';
import { useDebounce, usePagination } from '@crosscart/hooks';
import {
  Badge, Button, Card, CardContent, ConfirmDialog, Input, Modal, PageHeader, Pagination,
  RecipientAddressInput, Select, Spinner, Textarea, toast,
} from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { format } from 'date-fns';
import { MapPin, Package, Pause, Pencil, Phone, Play, Plus, Search } from 'lucide-react';

const EMPTY_FORM = {
  name: '',
  code: '',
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
  capacity: '50',
  maxHoldDays: '7',
  latitude: '',
  longitude: '',
  notes: '',
};

type FormState = typeof EMPTY_FORM;

const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

function fmtDate(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy');
  } catch {
    return '—';
  }
}

const statusVariant = (status: string) =>
  status === 'ACTIVE' ? 'green' as const : status === 'PAUSED' ? 'amber' as const : 'gray' as const;

export default function PickupShops() {
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [searchText, setSearchText] = useState('');
  const search = useDebounce(searchText);
  const [status, setStatus] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<any | null>(null);
  const [toggling, setToggling] = useState<any | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pickup-shops', 'list', queryParams, search, status],
    queryFn: () => pickupShopsApi.list({
      ...queryParams,
      search: search || undefined,
      status: status || undefined,
    }),
  });

  const { data: stats } = useQuery({
    queryKey: ['pickup-shops', 'stats'],
    queryFn: () => pickupShopsApi.stats(),
  });

  const rows = data?.data || [];
  const meta: any = data?.meta || {};

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['pickup-shops'] });

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, any>) => pickupShopsApi.create(payload),
    onSuccess: (created: any) => {
      toast({ title: 'Pickup shop created', description: created?.code ? `Code ${created.code}` : undefined, type: 'success' });
      setShowCreate(false);
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not create pickup shop'), type: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, any> }) => pickupShopsApi.update(id, payload),
    onSuccess: () => {
      toast({ title: 'Pickup shop updated', type: 'success' });
      setEditing(null);
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not update pickup shop'), type: 'error' }),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, next }: { id: string; next: string }) => pickupShopsApi.updateStatus(id, next),
    onSuccess: () => {
      toast({ title: 'Shop status updated', type: 'success' });
      setToggling(null);
      refresh();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Could not update shop status'), type: 'error' }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pickup Shops"
        subtitle="The collection-point network where recipients can collect redirected parcels."
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setShowCreate(true)}>
            Add pickup shop
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Total shops" value={stats?.total ?? 0} hint={`${stats?.active ?? 0} active`} icon={<MapPin className="h-4 w-4" />} />
        <StatCard label="Parcels in stock" value={stats?.inStock ?? 0} hint={`${stats?.intakeToday ?? 0} received today`} icon={<Package className="h-4 w-4" />} />
        <StatCard label="Collected today" value={stats?.collectionToday ?? 0} hint="Hand-overs at counters" icon={<Package className="h-4 w-4" />} />
        <StatCard label="COD held" value={`৳${Number(stats?.codInStock ?? 0).toLocaleString()}`} hint={`${stats?.paused ?? 0} paused · ${stats?.closed ?? 0} closed`} icon={<Package className="h-4 w-4" />} />
      </div>

      <Card>
        <CardContent>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Input
              label="Search"
              placeholder="Name, code, phone or address"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              icon={<Search className="h-4 w-4" />}
              className="sm:max-w-sm"
            />
            <Select
              label="Status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              options={[
                { value: '', label: 'All statuses' },
                { value: 'ACTIVE', label: 'Active' },
                { value: 'PAUSED', label: 'Paused' },
                { value: 'CLOSED', label: 'Closed' },
              ]}
              className="sm:max-w-[180px]"
            />
            {(search || status) && (
              <Button
                variant="ghost"
                onClick={() => {
                  setSearchText('');
                  setStatus('');
                  setPage(1);
                }}
              >
                Clear
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent padding={false}>
          {isLoading ? (
            <div className="flex justify-center py-12"><Spinner size="lg" /></div>
          ) : isError ? (
            <div className="py-12 text-center">
              <p className="text-sm text-muted-foreground">Pickup shops could not be loaded.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()}>Retry</Button>
            </div>
          ) : rows.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-foreground">No pickup shops yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Add a collection point to start offering pickup-shop delivery.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3 font-semibold">Shop</th>
                    <th className="px-4 py-3 font-semibold">Location</th>
                    <th className="px-4 py-3 font-semibold">Contact</th>
                    <th className="px-4 py-3 font-semibold">Stock</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Added</th>
                    <th className="px-4 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((shop: any) => (
                    <tr key={shop.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">{shop.name}</p>
                        <p className="font-mono text-xs text-muted-foreground">{shop.code}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-foreground">{shop.city}, {shop.district}</p>
                        <p className="text-xs text-muted-foreground">{shop.division}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-foreground">{shop.contactName}</p>
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Phone className="h-3 w-3" /> {shop.contactPhone}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="text-foreground">{shop.stockCount ?? 0} / {shop.capacity ?? '—'}</p>
                        <p className="text-xs text-muted-foreground">Hold {shop.maxHoldDays ?? 7} days</p>
                      </td>
                      <td className="px-4 py-3">
                        <Badge variant={statusVariant(shop.status)}>{shop.status}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{fmtDate(shop.createdAt)}</td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setEditing(shop)}>
                            Edit
                          </Button>
                          {shop.status === 'ACTIVE' ? (
                            <Button size="sm" variant="ghost" icon={<Pause className="h-3.5 w-3.5" />} onClick={() => setToggling(shop)}>
                              Pause
                            </Button>
                          ) : (
                            <Button size="sm" variant="ghost" icon={<Play className="h-3.5 w-3.5" />} onClick={() => setToggling(shop)}>
                              Activate
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Pagination
        page={Number(meta.page || page)}
        totalPages={Number(meta.totalPages || 1)}
        onPageChange={(next) => setPage(next)}
      />

      <ShopFormModal
        open={showCreate}
        title="Add Pickup Shop"
        initial={EMPTY_FORM}
        submitLabel="Create shop"
        loading={createMutation.isPending}
        onClose={() => setShowCreate(false)}
        onSubmit={(payload) => createMutation.mutate(payload)}
      />

      <ShopFormModal
        open={!!editing}
        title={editing ? `Edit ${editing.name}` : 'Edit Pickup Shop'}
        initial={editing ? {
          name: editing.name || '',
          code: editing.code || '',
          legalName: editing.legalName || '',
          contactName: editing.contactName || '',
          contactPhone: editing.contactPhone || '',
          email: editing.email || '',
          address: editing.address || '',
          city: editing.city || '',
          district: editing.district || '',
          division: editing.division || '',
          postalCode: editing.postalCode || '',
          openingHours: editing.openingHours || '',
          capacity: String(editing.capacity ?? ''),
          maxHoldDays: String(editing.maxHoldDays ?? ''),
          latitude: editing.latitude != null ? String(editing.latitude) : '',
          longitude: editing.longitude != null ? String(editing.longitude) : '',
          notes: editing.notes || '',
        } : EMPTY_FORM}
        submitLabel="Save changes"
        loading={updateMutation.isPending}
        onClose={() => setEditing(null)}
        onSubmit={(payload) => editing && updateMutation.mutate({ id: editing.id, payload })}
      />

      <ConfirmDialog
        open={!!toggling}
        onClose={() => setToggling(null)}
        onConfirm={() => {
          if (!toggling) return;
          statusMutation.mutate({ id: toggling.id, next: toggling.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE' });
        }}
        title={toggling?.status === 'ACTIVE' ? 'Pause pickup shop' : 'Activate pickup shop'}
        message={
          toggling?.status === 'ACTIVE'
            ? `${toggling?.name || 'This shop'} will stop appearing in the recipient locator and new redirects will skip it. Parcels already in stock stay collectable.`
            : `${toggling?.name || 'This shop'} will appear in the recipient locator again and accept new redirects.`
        }
        variant={toggling?.status === 'ACTIVE' ? 'danger' : 'info'}
        confirmLabel={toggling?.status === 'ACTIVE' ? 'Pause shop' : 'Activate'}
        isLoading={statusMutation.isPending}
      />
    </div>
  );
}

function StatCard({ label, value, hint, icon }: { label: string; value: React.ReactNode; hint?: string; icon: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {icon}
        </div>
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="text-xl font-semibold text-foreground">{value}</p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

interface ShopFormModalProps {
  open: boolean;
  title: string;
  initial: FormState;
  submitLabel: string;
  loading: boolean;
  onClose: () => void;
  onSubmit: (payload: Record<string, any>) => void;
}

function ShopFormModal({ open, title, initial, submitLabel, loading, onClose, onSubmit }: ShopFormModalProps) {
  const [form, setForm] = useState<FormState>(initial);
  const [selection, setSelection] = useState<RecipientAddressSelection | null>(null);

  useEffect(() => {
    if (open) {
      setForm(initial);
      setSelection(null);
    }
    // The form resets whenever the modal re-opens for another row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial.name, initial.code]);

  const setField = (field: keyof FormState) => (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => setForm((prev) => ({ ...prev, [field]: e.target.value }));

  const valid = useMemo(() => (
    form.name.trim().length >= 2
    && form.contactName.trim().length >= 2
    && form.contactPhone.trim().length >= 6
    && form.address.trim().length >= 3
    && !!form.city.trim()
    && !!form.district.trim()
    && !!form.division.trim()
  ), [form]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) {
      toast({ title: 'Fill the required fields', description: 'Name, contact, phone, address, city, district and division are required.', type: 'error' });
      return;
    }
    const payload: Record<string, any> = {
      name: form.name.trim(),
      contactName: form.contactName.trim(),
      contactPhone: form.contactPhone.trim(),
      address: form.address.trim(),
      city: form.city.trim(),
      district: form.district.trim(),
      division: form.division.trim(),
    };
    if (form.code.trim()) payload.code = form.code.trim().toUpperCase();
    if (form.legalName.trim()) payload.legalName = form.legalName.trim();
    if (form.email.trim()) payload.email = form.email.trim();
    if (form.postalCode.trim()) payload.postalCode = form.postalCode.trim();
    if (form.openingHours.trim()) payload.openingHours = form.openingHours.trim();
    if (form.notes.trim()) payload.notes = form.notes.trim();
    if (form.capacity.trim()) payload.capacity = Number(form.capacity);
    if (form.maxHoldDays.trim()) payload.maxHoldDays = Number(form.maxHoldDays);
    if (form.latitude.trim()) payload.latitude = Number(form.latitude);
    if (form.longitude.trim()) payload.longitude = Number(form.longitude);
    onSubmit(payload);
  };

  return (
    <Modal open={open} onClose={onClose} title={title} size="lg">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Input label="Shop name *" value={form.name} onChange={setField('name')} placeholder="e.g. Banani Collection Point" />
          <Input label="Shop code" value={form.code} onChange={setField('code')} placeholder="Leave empty to auto-generate" />
          <Input label="Legal name" value={form.legalName} onChange={setField('legalName')} placeholder="Registered business name" />
          <Input label="Opening hours" value={form.openingHours} onChange={setField('openingHours')} placeholder="e.g. 9:00 AM – 9:00 PM" />
          <Input label="Contact person *" value={form.contactName} onChange={setField('contactName')} />
          <Input label="Contact phone *" value={form.contactPhone} onChange={setField('contactPhone')} placeholder="01XXXXXXXXX" />
          <Input label="Email" type="email" value={form.email} onChange={setField('email')} />
          <Input label="Postal code" value={form.postalCode} onChange={setField('postalCode')} />
          <Input label="Capacity (parcels)" type="number" min={1} value={form.capacity} onChange={setField('capacity')} />
          <Input label="Max hold days" type="number" min={1} value={form.maxHoldDays} onChange={setField('maxHoldDays')} />
          <Input label="Latitude" type="number" step="0.0001" value={form.latitude} onChange={setField('latitude')} placeholder="e.g. 23.8103" />
          <Input label="Longitude" type="number" step="0.0001" value={form.longitude} onChange={setField('longitude')} placeholder="e.g. 90.4125" />
        </div>

        <RecipientAddressInput
          label="Shop address *"
          required
          value={form.address}
          onValueChange={(value) => setForm((prev) => ({ ...prev, address: value }))}
          selection={selection}
          onSelectionChange={(next) => {
            setSelection(next);
            if (!next) return;
            setForm((prev) => ({
              ...prev,
              city: next.areaName || next.thanaName || prev.city,
              district: next.districtName || prev.district,
              division: next.divisionName || prev.division,
              postalCode: next.postalCode || prev.postalCode,
              latitude: next.latitude != null ? String(next.latitude) : prev.latitude,
              longitude: next.longitude != null ? String(next.longitude) : prev.longitude,
            }));
          }}
        />

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Input label="City *" value={form.city} onChange={setField('city')} />
          <Input label="District *" value={form.district} onChange={setField('district')} />
          <Input label="Division *" value={form.division} onChange={setField('division')} />
        </div>

        <Textarea
          label="Internal notes"
          value={form.notes}
          onChange={setField('notes')}
          rows={2}
          placeholder="Landmark, entrance, contact preferences..."
        />

        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={loading} isDisabled={!valid}>{submitLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}
