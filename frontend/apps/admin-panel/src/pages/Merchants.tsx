import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { useMerchants, usePagination, useDebounce } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, Badge, StatusBadge, Modal, Input, Select, ConfirmDialog, toast, RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Building2, Plus, Edit3, CheckCircle, Power, PowerOff, Trash2, Ban, RotateCcw, XCircle } from 'lucide-react';
import { format } from 'date-fns';
import { merchantsApi } from '@crosscart/api-client';

const columnHelper = createColumnHelper<any>();

const verificationConfig: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' | 'red' | 'gray' }> = {
  PENDING: { label: 'Pending', variant: 'amber' },
  VERIFIED: { label: 'Verified', variant: 'green' },
  REJECTED: { label: 'Rejected', variant: 'red' },
  SUSPENDED: { label: 'Suspended', variant: 'gray' },
};

const statusFilterOptions = [
  { value: '', label: 'All statuses' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'VERIFIED', label: 'Verified' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'SUSPENDED', label: 'Suspended' },
];

/** Surface the server's validation/business error message, else the fallback. */
const serverError = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.message || fallback;

const columns: any[] = [
  columnHelper.accessor('companyName', { header: 'Company', cell: (info) => (
    <div className="flex items-center gap-3">
      <div className="w-8 h-8 rounded-lg bg-soft-green flex items-center justify-center text-primary font-semibold text-sm">
        {info.getValue().charAt(0)}
      </div>
      <div>
        <p className="font-medium text-foreground">{info.getValue()}</p>
        <p className="text-xs text-muted-foreground">{info.row.original.tradeName || '—'}</p>
      </div>
    </div>
  )}),
  columnHelper.accessor('phone', { header: 'Phone' }),
  columnHelper.accessor('city', { header: 'Location', cell: (info) => `${info.getValue()}, ${info.row.original.district}` }),
  columnHelper.accessor('verificationStatus', { header: 'Status', cell: (info) => {
    const conf = verificationConfig[info.getValue()] || { label: info.getValue()?.replace(/_/g, ' ') || '—', variant: 'gray' as const };
    return <Badge variant={conf.variant}>{conf.label}</Badge>;
  }}),
  columnHelper.accessor('isActive', { header: 'Active', cell: (info) => (
    <Badge variant={info.getValue() ? 'green' : 'gray'}>{info.getValue() ? 'Active' : 'Inactive'}</Badge>
  )}),
  columnHelper.accessor('codEnabled', { header: 'COD', cell: (info) => (
    info.getValue() ? <Badge variant="blue">Enabled</Badge> : <Badge variant="gray">Disabled</Badge>
  )}),
  columnHelper.accessor('createdAt', { header: 'Registered', cell: (info) => format(new Date(info.getValue()), 'MMM d, yyyy') }),
];

export default function Merchants() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const [statusFilter, setStatusFilter] = useState('');
  const { data, isLoading, isError, refetch } = useMerchants({ ...queryParams, search: debouncedSearch || undefined, ...(statusFilter ? { verificationStatus: statusFilter } : {}) });
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<any>(null);
  const [toggleRow, setToggleRow] = useState<any>(null);
  const [deleteRow, setDeleteRow] = useState<any>(null);
  const [rejectRow, setRejectRow] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState('');
  // Suspend / reactivate with an optional note ("activate from the list").
  const [statusActionRow, setStatusActionRow] = useState<any>(null);
  const [statusAction, setStatusAction] = useState<'SUSPEND' | 'REACTIVATE'>('SUSPEND');
  const [statusActionReason, setStatusActionReason] = useState('');

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['merchants'] });

  const [form, setForm] = useState({
    companyName: '', tradeName: '', businessType: '', email: '', phone: '',
    address: '', city: '', district: '', division: '', postalCode: '', codEnabled: true, codLimit: '',
    contactName: '', password: '',
  });
  const [addressSelection, setAddressSelection] = useState<RecipientAddressSelection | null>(null);

  const createMutation = useMutation({
    mutationFn: () => merchantsApi.create({
      ...form,
      deliveryArea: addressSelection ?? undefined,
      user: { fullName: form.contactName, password: form.password, email: form.email || undefined },
    }),
    onSuccess: () => {
      toast({ title: 'Merchant created successfully', type: 'success' });
      setShowCreate(false);
      setForm({ companyName: '', tradeName: '', businessType: '', email: '', phone: '', address: '', city: '', district: '', division: '', postalCode: '', codEnabled: true, codLimit: '', contactName: '', password: '' });
      setAddressSelection(null);
      invalidate();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to create merchant'), type: 'error' }),
  });

  const updateMutation = useMutation({
    mutationFn: (payload: any) => merchantsApi.update(payload.id, payload.data),
    onSuccess: () => { toast({ title: 'Merchant updated', type: 'success' }); setEditing(null); invalidate(); },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to update merchant'), type: 'error' }),
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) => merchantsApi.verify(id),
    onSuccess: () => { toast({ title: 'Merchant verified', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to verify merchant'), type: 'error' }),
  });

  const rejectMutation = useMutation({
    mutationFn: (payload: { id: string; reason: string }) => merchantsApi.reject(payload.id, payload.reason),
    onSuccess: () => { toast({ title: 'Merchant verification rejected', type: 'success' }); setRejectRow(null); setRejectReason(''); invalidate(); },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to reject merchant'), type: 'error' }),
  });

  // Suspend / reactivate the verification status from the list. The note is
  // sent as `rejectionReason` — the only free-text field PUT /merchants/:id
  // accepts (there is no generic `reason` field on the update endpoint).
  const suspendMutation = useMutation({
    mutationFn: (payload: { row: any; action: 'SUSPEND' | 'REACTIVATE'; reason: string }) =>
      merchantsApi.update(payload.row.id, payload.action === 'SUSPEND'
        ? { verificationStatus: 'SUSPENDED', rejectionReason: payload.reason.trim() || undefined }
        : { verificationStatus: 'PENDING', rejectionReason: '' }),
    onSuccess: (_res, payload) => {
      toast({
        title: payload.action === 'SUSPEND' ? 'Merchant suspended' : 'Merchant reactivated',
        description: payload.action === 'SUSPEND' ? undefined : 'Returned to Pending — verify the merchant again.',
        type: 'success',
      });
      setStatusActionRow(null);
      setStatusActionReason('');
      invalidate();
    },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to update merchant status'), type: 'error' }),
  });

  const toggleMutation = useMutation({
    mutationFn: (row: any) => merchantsApi.update(row.id, { isActive: !row.isActive }),
    onSuccess: () => { toast({ title: 'Merchant status updated', type: 'success' }); setToggleRow(null); invalidate(); },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to update merchant status'), type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => merchantsApi.remove(id),
    onSuccess: () => { toast({ title: 'Merchant deleted', type: 'success' }); setDeleteRow(null); invalidate(); },
    onError: (err: any) => toast({ title: serverError(err, 'Failed to delete merchant'), type: 'error' }),
  });

  const canSubmit = form.companyName.trim().length >= 2 && form.phone.trim().length >= 11 && form.city.trim().length >= 2 && form.district.trim().length >= 2 && form.division.trim().length >= 2 && form.contactName.trim().length >= 2 && form.password.trim().length >= 8;

  const setField = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((prev) => ({ ...prev, [key]: e.target.value }));
  };

  const openEdit = (row: any) => {
    setEditing(row);
    setAddressSelection(row.deliveryArea ?? null);
    setForm({
      companyName: row.companyName || '', tradeName: row.tradeName || '', businessType: row.businessType || '', email: row.email || '', phone: row.phone || '',
      address: row.address || '', city: row.city || '', district: row.district || '', division: row.division || '', postalCode: row.postalCode || '',
      codEnabled: row.codEnabled ?? true, codLimit: row.codLimit != null ? String(row.codLimit) : '',
      contactName: '', password: '',
    });
  };

  const handleUpdate = () => {
    if (!editing) return;
    // city/district/division reject empty strings on the backend (min 2 chars,
    // no '' literal allowed) — omit them instead of sending ''.
    const data: Record<string, any> = {
      companyName: form.companyName.trim(), tradeName: form.tradeName.trim(), businessType: form.businessType.trim(),
      email: form.email.trim() || undefined, address: form.address.trim(), city: form.city.trim() || undefined, district: form.district.trim() || undefined,
      division: form.division.trim() || undefined, postalCode: form.postalCode.trim() || undefined,
      codEnabled: form.codEnabled, codLimit: form.codLimit !== '' ? Number(form.codLimit) : undefined,
      deliveryArea: addressSelection ?? undefined,
    };
    updateMutation.mutate({ id: editing.id, data });
  };

  const renderActions = (row: any) => (
    <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
      {row.verificationStatus === 'PENDING' && (
        <>
          <Button size="sm" variant="success" icon={<CheckCircle className="h-3 w-3" />} title="Verify merchant"
            onClick={() => verifyMutation.mutate(row.id)} isLoading={verifyMutation.isPending && verifyMutation.variables === row.id} />
          <Button size="sm" variant="outline" icon={<XCircle className="h-3 w-3 text-destructive" />} title="Reject merchant verification"
            onClick={() => { setRejectRow(row); setRejectReason(''); }} />
        </>
      )}
      {row.verificationStatus !== 'SUSPENDED' ? (
        <Button size="sm" variant="outline" icon={<Ban className="h-3 w-3 text-warning" />} title="Suspend merchant"
          onClick={() => { setStatusActionRow(row); setStatusAction('SUSPEND'); setStatusActionReason(''); }} />
      ) : (
        <Button size="sm" variant="outline" icon={<RotateCcw className="h-3 w-3" />} title="Reactivate merchant"
          onClick={() => { setStatusActionRow(row); setStatusAction('REACTIVATE'); setStatusActionReason(''); }} />
      )}
      <Button size="sm" variant="outline" icon={<Edit3 className="h-3 w-3" />} title="Edit merchant" onClick={() => openEdit(row)} />
      <Button size="sm" variant={row.isActive ? 'danger' : 'success'} icon={row.isActive ? <PowerOff className="h-3 w-3" /> : <Power className="h-3 w-3" />}
        title={row.isActive ? 'Deactivate merchant' : 'Activate merchant'} onClick={() => setToggleRow(row)} />
      <Button size="sm" variant="danger" icon={<Trash2 className="h-3.5 w-3.5" />} title="Delete merchant"
        onClick={() => setDeleteRow(row)} />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Merchants"
        subtitle="Manage all registered merchants"
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setShowCreate(true)}>
            Add Merchant
          </Button>
        }
      />

      <DataTable
        columns={columns.concat([columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => renderActions(info.row.original) })])}
        data={data?.data ?? []}
        isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        searchable
        searchPlaceholder="Search merchants by name, phone, or city..."
        onSearch={(q) => { setSearch(q); setPage(1); }}
        toolbar={
          <div className="w-full sm:w-48">
            <Select aria-label="Filter merchants by status" placeholder="Filter by status" options={statusFilterOptions} value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} />
          </div>
        }
        onRowClick={(row) => navigate(`/merchants/${row.id}`)}
        emptyMessage="No merchants found"
      />

      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="Add Merchant" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Company Name *" value={form.companyName} onChange={setField('companyName')} placeholder="e.g. Gadget House BD" />
            <Input label="Trade Name" value={form.tradeName} onChange={setField('tradeName')} placeholder="Optional" />
            <Input label="Business Type" value={form.businessType} onChange={setField('businessType')} placeholder="e.g. E-commerce" />
            <Input label="Email" type="email" value={form.email} onChange={setField('email')} placeholder="merchant@example.com" />
            <Input label="Phone *" value={form.phone} onChange={setField('phone')} placeholder="01XXXXXXXXX" />
            <Input label="Postal Code" value={form.postalCode} onChange={setField('postalCode')} placeholder="Optional" />
            <div className="md:col-span-2">
              <RecipientAddressInput
                label="Business Address"
                value={form.address}
                onValueChange={(value) => setForm((prev) => ({ ...prev, address: value }))}
                selection={addressSelection}
                onSelectionChange={(selection) => {
                  setAddressSelection(selection);
                  if (!selection) return;
                  setForm((prev) => ({
                    ...prev,
                    division: selection.divisionName ?? prev.division,
                    district: selection.districtName ?? prev.district,
                    city: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? prev.city,
                    postalCode: selection.postalCode ?? prev.postalCode,
                  }));
                }}
                helperText="Type the full business address. We will detect the division, district, thana, area and postal code for you."
              />
            </div>
            <Input label="City *" value={form.city} onChange={setField('city')} placeholder="e.g. Dhaka" />
            <Input label="District *" value={form.district} onChange={setField('district')} placeholder="e.g. Dhaka" />
            <Input label="Division *" value={form.division} onChange={setField('division')} placeholder="e.g. Dhaka" />
          </div>
          <div className="rounded-xl bg-muted border border-border p-4">
            <p className="text-sm font-medium text-primary mb-3">Login Account</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input label="Contact Full Name *" value={form.contactName} onChange={setField('contactName')} placeholder="Merchant login account name" />
              <Input label="Login Password *" type="password" value={form.password} onChange={setField('password')} placeholder="At least 8 characters" />
            </div>
            <p className="text-xs text-muted-foreground mt-2">This creates a merchant login (phone + password). Permissions can be managed from the merchant detail page.</p>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} isLoading={createMutation.isPending} isDisabled={!canSubmit} onClick={() => createMutation.mutate()}>
              Create Merchant
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit Merchant" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Company Name" value={form.companyName} onChange={setField('companyName')} />
            <Input label="Trade Name" value={form.tradeName} onChange={setField('tradeName')} />
            <Input label="Business Type" value={form.businessType} onChange={setField('businessType')} />
            <Input label="Email" type="email" value={form.email} onChange={setField('email')} />
            <Input label="Phone" value={form.phone} onChange={setField('phone')} />
            <Input label="Postal Code" value={form.postalCode} onChange={setField('postalCode')} />
            <div className="md:col-span-2">
              <RecipientAddressInput
                label="Business Address"
                value={form.address}
                onValueChange={(value) => setForm((prev) => ({ ...prev, address: value }))}
                selection={addressSelection}
                onSelectionChange={(selection) => {
                  setAddressSelection(selection);
                  if (!selection) return;
                  setForm((prev) => ({
                    ...prev,
                    division: selection.divisionName ?? prev.division,
                    district: selection.districtName ?? prev.district,
                    city: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? prev.city,
                    postalCode: selection.postalCode ?? prev.postalCode,
                  }));
                }}
                helperText="Type the full business address. We will detect the division, district, thana, area and postal code for you."
              />
            </div>
            <Input label="City" value={form.city} onChange={setField('city')} />
            <Input label="District" value={form.district} onChange={setField('district')} />
            <Input label="Division" value={form.division} onChange={setField('division')} />
            <Input label="COD Limit (৳)" type="number" min={0} value={form.codLimit} onChange={setField('codLimit')} />
            <label className="flex items-center gap-2 text-sm font-medium text-foreground">
              <input type="checkbox" checked={form.codEnabled} onChange={(e) => setForm({ ...form, codEnabled: e.target.checked })} className="rounded border-border text-primary focus:ring-primary" />
              COD Enabled
            </label>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" icon={<Edit3 className="h-4 w-4" />} isLoading={updateMutation.isPending} onClick={handleUpdate}>Save Changes</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!toggleRow}
        onClose={() => setToggleRow(null)}
        onConfirm={() => toggleRow && toggleMutation.mutate(toggleRow)}
        title={toggleRow?.isActive ? 'Deactivate Merchant' : 'Activate Merchant'}
        message={`Are you sure you want to ${toggleRow?.isActive ? 'deactivate' : 'activate'} ${toggleRow?.companyName || 'this merchant'}?`}
        variant={toggleRow?.isActive ? 'danger' : 'info'}
        confirmLabel={toggleRow?.isActive ? 'Deactivate' : 'Activate'}
        isLoading={toggleMutation.isPending}
      />

      <Modal open={!!rejectRow} onClose={() => setRejectRow(null)} title="Reject Merchant Verification" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Rejecting {rejectRow?.companyName || 'this merchant'} will keep their account blocked from creating parcels until re-approved. You can add a reason (shown to the merchant).
          </p>
          <Input
            label="Reason (optional)"
            placeholder="e.g. Invalid trade license"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setRejectRow(null)}>Cancel</Button>
            <Button variant="danger" icon={<XCircle className="h-4 w-4" />} isLoading={rejectMutation.isPending}
              onClick={() => rejectRow && rejectMutation.mutate({ id: rejectRow.id, reason: rejectReason.trim() })}>
              Reject
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!statusActionRow} onClose={() => setStatusActionRow(null)} size="md"
        title={statusAction === 'SUSPEND' ? 'Suspend Merchant' : 'Reactivate Merchant'}>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {statusAction === 'SUSPEND'
              ? `Suspension blocks ${statusActionRow?.companyName || 'this merchant'} from operating until they are reactivated. You can add a note explaining the suspension.`
              : `${statusActionRow?.companyName || 'This merchant'} will be returned to Pending so an administrator can verify them again. An existing note can be cleared below.`}
          </p>
          <Input
            label={statusAction === 'SUSPEND' ? 'Reason (optional)' : 'Clear previous note (empty field clears it)'}
            placeholder={statusAction === 'SUSPEND' ? 'e.g. Under KYC investigation' : 'Leave empty to clear the note'}
            value={statusActionReason}
            onChange={(e) => setStatusActionReason(e.target.value)}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setStatusActionRow(null)}>Cancel</Button>
            <Button
              variant={statusAction === 'SUSPEND' ? 'danger' : 'primary'}
              icon={statusAction === 'SUSPEND' ? <Ban className="h-4 w-4" /> : <RotateCcw className="h-4 w-4" />}
              isLoading={suspendMutation.isPending}
              onClick={() => statusActionRow && suspendMutation.mutate({ row: statusActionRow, action: statusAction, reason: statusActionReason })}
            >
              {statusAction === 'SUSPEND' ? 'Suspend' : 'Reactivate'}
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={!!deleteRow}
        onClose={() => setDeleteRow(null)}
        onConfirm={() => deleteRow && deleteMutation.mutate(deleteRow.id)}
        title="Delete Merchant"
        message={`Are you sure you want to delete ${deleteRow?.companyName || 'this merchant'}? Their account will be deactivated and they will no longer appear in lists.`}
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
