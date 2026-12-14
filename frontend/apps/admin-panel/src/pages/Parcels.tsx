import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useParcels, usePagination, useDebounce, useBulkCreateParcel } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, StatusBadge, Modal, Input, Select, ConfirmDialog, toast, RecipientAddressInput } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { merchantsApi, parcelsApi, deliveriesApi, ridersApi } from '@crosscart/api-client';
import { Plus, Trash2, Layers, Combine, Printer, Search, X, Eye, Settings2, UserPlus, XCircle } from 'lucide-react';
import { locationsApi } from '@crosscart/api-client';
import { useEffect } from 'react';
import { format } from 'date-fns';

const columnHelper = createColumnHelper<any>();

const STATUS_OPTIONS = ['CREATED', 'PICKUP_REQUESTED', 'PICKUP_ASSIGNED', 'PICKED_UP', 'ARRIVED_HUB', 'SORTED', 'DISPATCHED', 'IN_TRANSIT', 'ARRIVED_DESTINATION_HUB', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED_DELIVERY', 'RETURN_REQUESTED', 'RETURNED', 'CANCELLED'];
const PRIORITY_OPTIONS = ['STANDARD', 'EXPRESS', 'SAME_DAY', 'SCHEDULED'];
const PACKAGE_TYPES = ['DOCUMENT', 'SMALL_BOX', 'MEDIUM_BOX', 'LARGE_BOX', 'CUSTOM'];

const TERMINAL_STATUSES = ['DELIVERED', 'RETURNED', 'CANCELLED'];

/** Extract the server-provided error message from an axios error. */
export const getErrMsg = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;

/** Mongo docs may expose _id only; accept both shapes. */
export const getRowId = (p: any): string => (p?.id ? String(p.id) : p?._id ? String(p._id) : '');

/** Open label HTML in a print-friendly window. */
export function openLabelHtml(html: string, title: string) {
  const win = window.open('', '_blank');
  if (!win) { toast({ title: 'Popup blocked — allow popups to print labels', type: 'error' }); return; }
  win.document.write(`<html><head><title>${title}</title></head><body>${html}</body></html>`);
  win.document.close();
  win.focus();
}

const columns = [
  columnHelper.accessor('trackingNumber', { header: 'Tracking #', cell: (info) => (
    <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
  )}),
  columnHelper.accessor('recipientName', { header: 'Recipient', cell: (info) => (
    <div>
      <p className="font-medium text-foreground">{info.getValue()}</p>
      <p className="text-xs text-muted-foreground">{info.row.original.recipientPhone}</p>
    </div>
  )}),
  columnHelper.accessor('merchant', { header: 'Merchant', cell: (info) => {
    const m = info.row.original.merchant;
    if (m) return <div><p className="font-medium text-foreground">{m.companyName || m.tradeName || m.name || '—'}</p><p className="text-xs text-muted-foreground">{m.phone || ''}</p></div>;
    return <span className="text-muted-foreground">—</span>;
  }}),
  columnHelper.accessor('origin', { header: 'From', cell: (info) => {
    const o = info.row.original;
    const parts = [o.senderCity, o.senderDistrict, o.senderDivision].filter(Boolean);
    return <div><p className="font-medium text-foreground">{parts.join(', ') || '—'}</p><p className="text-xs text-muted-foreground">{o.senderAddress || ''}</p></div>;
  }}),
  columnHelper.accessor('destination', { header: 'To', cell: (info) => {
    const d = info.row.original;
    const parts = [d.recipientCity, d.recipientDistrict, d.recipientDivision].filter(Boolean);
    return <div><p className="font-medium text-foreground">{parts.join(', ') || '—'}</p><p className="text-xs text-muted-foreground">{d.recipientAddress || ''}</p></div>;
  }}),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
  columnHelper.accessor('codAmount', { header: 'COD', cell: (info) => info.getValue() ? `৳${info.getValue()}` : '—' }),
  columnHelper.accessor('deliveryCharge', { header: 'Fee', cell: (info) => info.getValue() ? `৳${info.getValue()}` : '—' }),
  columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => format(new Date(info.getValue()), 'MMM d, yyyy') }),
];

const emptyEntry = () => ({
  senderName: '',
  senderPhone: '',
  senderAddress: '',
  recipientName: '',
  recipientPhone: '',
  recipientAddress: '',
  recipientCity: '',
  recipientDistrict: '',
  recipientDivision: '',
  recipientPostalCode: '',
  weight: '',
  codAmount: '',
  packageType: 'MEDIUM_BOX',
  priority: 'STANDARD',
  contents: '',
  deliveryNote: '',
});

export default function Parcels() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [selected, setSelected] = useState<any[]>([]);
  const [savedViews, setSavedViews] = useState<Array<{ name: string; search: string; status: string }>>(() => {
    try {
      return JSON.parse(localStorage.getItem('crosscart:parcel-views') || '[]');
    } catch {
      return [];
    }
  });
  const debouncedSearch = useDebounce(search);
  const { data, isLoading, isError, refetch } = useParcels({
    ...queryParams,
    search: debouncedSearch || undefined,
    status: statusFilter || undefined,
  });

  const applyView = (name: string) => {
    const view = savedViews.find((v) => v.name === name);
    if (!view) return;
    setSearch(view.search);
    setStatusFilter(view.status);
    setPage(1);
  };
  const saveCurrentView = () => {
    const name = window.prompt('Saved view name');
    if (!name?.trim()) return;
    const next = [...savedViews.filter((v) => v.name !== name.trim()), { name: name.trim(), search, status: statusFilter }];
    setSavedViews(next);
    try { localStorage.setItem('crosscart:parcel-views', JSON.stringify(next)); } catch { /* storage unavailable */ }
  };

  const [showBulk, setShowBulk] = useState(false);
  const [bulkAddressSelection, setBulkAddressSelection] = useState<RecipientAddressSelection | null>(null);
  const [senderAddressSelection, setSenderAddressSelection] = useState<RecipientAddressSelection | null>(null);

  const [entry, setEntry] = useState<any>(emptyEntry());
  const [batch, setBatch] = useState<any[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const bulkCreate = useBulkCreateParcel();
  const { data: merchantList } = useQuery({ queryKey: ['merchants', 'options'], queryFn: () => merchantsApi.list({ page: 1, limit: 200 }) });
  const merchantOptions = (merchantList?.data ?? []).map((m: any) => ({ value: m.id, label: m.companyName || m.tradeName || m.id }));

  const [showMerge, setShowMerge] = useState(false);
  const [mergeSearch, setMergeSearch] = useState('');
  const debouncedMergeSearch = useDebounce(mergeSearch);
  const [mergeIds, setMergeIds] = useState<any[]>([]);
  const mergeSearchQuery = useQuery({
    queryKey: ['parcels', 'merge-search', debouncedMergeSearch],
    queryFn: () => parcelsApi.list({ search: debouncedMergeSearch || undefined, limit: 10 }),
    enabled: showMerge,
  });
  const mergeMutation = useMutation({
    mutationFn: () => parcelsApi.merge({ parcelIds: mergeIds.map((p) => getRowId(p)) }),
    onSuccess: () => { toast({ title: 'Parcels merged', type: 'success' }); setShowMerge(false); setMergeIds([]); setMergeSearch(''); queryClient.invalidateQueries({ queryKey: ['parcels'] }); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to merge parcels', type: 'error' }),
  });

  const [showLabels, setShowLabels] = useState(false);
  const [labelSearch, setLabelSearch] = useState('');
  const debouncedLabelSearch = useDebounce(labelSearch);
  const [labelIds, setLabelIds] = useState<any[]>([]);
  const labelSearchQuery = useQuery({
    queryKey: ['parcels', 'label-search', debouncedLabelSearch],
    queryFn: () => parcelsApi.list({ search: debouncedLabelSearch || undefined, limit: 10 }),
    enabled: showLabels,
  });
  const labelsMutation = useMutation({
    mutationFn: () => parcelsApi.bulkLabels(labelIds.map((p) => getRowId(p))),
    onSuccess: (res: any) => {
      const html = (res?.labels ?? []).map((l: any) => l.html).filter(Boolean).join('<div style="page-break-after: always"></div>');
      if (!html) { toast({ title: 'No labels generated', type: 'error' }); return; }
      openLabelHtml(html, 'Parcel Labels');
      setShowLabels(false); setLabelIds([]); setLabelSearch('');
    },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to generate labels'), type: 'error' }),
  });

  // ===== Row actions =====
  const { data: rowRidersData } = useQuery({
    queryKey: ['riders', 'row-options'],
    queryFn: () => ridersApi.list({ page: 1, limit: 100 }),
  });
  const rowRiderOptions = (rowRidersData?.data ?? []).map((r: any) => {
    const name = r?.user?.fullName;
    const phone = r?.phone;
    return {
      value: getRowId(r),
      label: [name, phone].filter(Boolean).join(' — ') || getRowId(r),
    };
  });

  const [statusRow, setStatusRow] = useState<any>(null);
  const [statusValue, setStatusValue] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const updateStatusMutation = useMutation({
    mutationFn: (payload: { id: string; status: string; note?: string }) =>
      parcelsApi.updateStatus(payload.id, { status: payload.status, note: payload.note || undefined }),
    onSuccess: () => {
      toast({ title: 'Status updated', type: 'success' });
      setStatusRow(null); setStatusValue(''); setStatusNote('');
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
    },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to update status'), type: 'error' }),
  });

  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const cancelMutation = useMutation({
    mutationFn: (id: string) => parcelsApi.cancel(id),
    onSuccess: () => { setConfirmCancelId(null); toast({ title: 'Parcel cancelled', type: 'success' }); queryClient.invalidateQueries({ queryKey: ['parcels'] }); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to cancel parcel'), type: 'error' }),
  });

  const [assignRow, setAssignRow] = useState<any>(null);
  const [assignRiderId, setAssignRiderId] = useState('');
  const assignRiderMutation = useMutation({
    mutationFn: (payload: { id: string; riderId: string }) => deliveriesApi.assign({ parcelIds: [payload.id], riderId: payload.riderId }),
    onSuccess: () => { setAssignRow(null); setAssignRiderId(''); toast({ title: 'Rider assigned — parcel set to Out for Delivery', type: 'success' }); queryClient.invalidateQueries({ queryKey: ['parcels'] }); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to assign rider'), type: 'error' }),
  });

  const labelMutation = useMutation({
    mutationFn: (id: string) => parcelsApi.generateLabel(id),
    onSuccess: (res: any) => {
      if (!res?.html) { toast({ title: 'Label generated without printable HTML', type: 'error' }); return; }
      openLabelHtml(res.html, `Label ${res.trackingNumber ?? ''}`);
    },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to generate label'), type: 'error' }),
  });

  const tableColumns = [
    ...columns,
    columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => {
      const row = info.row.original;
      const rowId = getRowId(row);
      if (!rowId) return <span className="text-xs text-muted-foreground/50">—</span>;
      const terminal = TERMINAL_STATUSES.includes(row.status);
      return (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button variant="ghost" size="xs" icon={<Eye className="h-4 w-4 text-muted-foreground" />} title="View details" onClick={() => navigate(`/parcels/${rowId}`)} />
          {!terminal && (
            <Button variant="ghost" size="xs" icon={<Settings2 className="h-4 w-4 text-primary" />} title="Update status"
              onClick={() => { setStatusRow(row); setStatusValue(''); setStatusNote(''); }} />
          )}
          <Button variant="ghost" size="xs" icon={<Printer className="h-4 w-4 text-primary" />} title="Generate label"
            onClick={() => labelMutation.mutate(rowId)} isLoading={labelMutation.isPending && labelMutation.variables === rowId} />
          {!terminal && (
            <Button variant="ghost" size="xs" icon={<UserPlus className="h-4 w-4 text-warning" />} title="Assign rider"
              onClick={() => { setAssignRow(row); setAssignRiderId(''); }} />
          )}
          {!terminal && row.status !== 'DELIVERED' && (
            <Button variant="ghost" size="xs" icon={<XCircle className="h-4 w-4 text-danger" />} title="Cancel parcel"
              onClick={() => setConfirmCancelId(rowId)} />
          )}
        </div>
      );
    }}),
  ];

  const validateEntry = () => {
    const e: Record<string, string> = {};
    if (!entry.senderName || entry.senderName.length < 2) e.senderName = 'Sender name is required';
    if (!entry.senderPhone || entry.senderPhone.length < 11) e.senderPhone = 'Sender phone must be at least 11 digits';
    if (!entry.recipientName || entry.recipientName.length < 2) e.recipientName = 'Recipient name is required';
    if (!entry.recipientPhone || entry.recipientPhone.length < 11) e.recipientPhone = 'Recipient phone must be at least 11 digits';
    if (!entry.recipientAddress || entry.recipientAddress.length < 5) e.recipientAddress = 'Recipient address is required';
    if (!entry.recipientCity || entry.recipientCity.length < 2) e.recipientCity = 'City is required';
    if (!entry.recipientDistrict || entry.recipientDistrict.length < 2) e.recipientDistrict = 'District is required';
    if (!entry.recipientDivision || entry.recipientDivision.length < 2) e.recipientDivision = 'Division is required';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const addToBatch = () => {
    if (!validateEntry()) return;
    setBatch((prev) => [...prev, {
      senderName: entry.senderName,
      senderPhone: entry.senderPhone,
      senderAddress: entry.senderAddress || undefined,
      recipientName: entry.recipientName,
      recipientPhone: entry.recipientPhone,
      recipientAddress: entry.recipientAddress,
      recipientCity: entry.recipientCity,
      recipientDistrict: entry.recipientDistrict,
      recipientDivision: entry.recipientDivision,
      recipientPostalCode: entry.recipientPostalCode || bulkAddressSelection?.postalCode,
      recipientAreaId: bulkAddressSelection?.areaId,
      recipientThanaId: bulkAddressSelection?.thanaId,
      recipientUpazilaId: bulkAddressSelection?.upazilaId,
      recipientDistrictId: bulkAddressSelection?.districtId,
      recipientDivisionId: bulkAddressSelection?.divisionId,
      recipientZoneId: bulkAddressSelection?.zoneId || undefined,
      recipientThana: bulkAddressSelection?.thanaName,
      recipientArea: bulkAddressSelection?.areaName,
      recipientLatitude: bulkAddressSelection?.latitude ?? undefined,
      recipientLongitude: bulkAddressSelection?.longitude ?? undefined,
      weight: Number(entry.weight) || 1,
      codAmount: entry.codAmount ? Number(entry.codAmount) : undefined,
      packageType: entry.packageType,
      priority: entry.priority,
      contents: entry.contents || undefined,
      deliveryNote: entry.deliveryNote || undefined,
    }]);
    setEntry(emptyEntry());
    setBulkAddressSelection(null);
    setSenderAddressSelection(null);
    setErrors({});
  };

  const handleBulkCreate = async () => {
    if (batch.length === 0) return;
    try {
      await bulkCreate.mutateAsync(batch);
      toast({ title: `${batch.length} parcel${batch.length > 1 ? 's' : ''} created`, type: 'success' });
      setShowBulk(false);
      setBatch([]);
    } catch (err) {
      toast({ title: getErrMsg(err, 'Failed to create parcels'), type: 'error' });
    }
  };

  const set = (key: string, value: string) => {
    setEntry((prev: any) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: '' }));
  };

  const exportSelected = () => {
    const rows = selected.length > 0 ? selected : (data?.data ?? []);
    if (rows.length === 0) { toast({ title: 'No parcels to export', type: 'error' }); return; }
    const headers = ['Tracking #', 'Recipient', 'Phone', 'Status', 'COD', 'Created'];
    const lines = [headers.join(',')].concat(
      rows.map((p: any) => [
        p.trackingNumber,
        p.recipientName,
        p.recipientPhone,
        p.status,
        p.codAmount ?? 0,
        p.createdAt ? new Date(p.createdAt).toISOString() : '',
      ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')),
    );
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `parcels-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const printSelectedLabels = async () => {
    const ids = (selected.length > 0 ? selected : []).map(getRowId).filter(Boolean);
    if (ids.length === 0) { toast({ title: 'Select at least one parcel', type: 'error' }); return; }
    try {
      const res = await parcelsApi.bulkLabels(ids);
      const html = (res?.labels ?? []).map((l: any) => l.html).filter(Boolean).join('<div style="page-break-after: always"></div>');
      if (!html) { toast({ title: 'No labels generated', type: 'error' }); return; }
      openLabelHtml(html, 'Parcel Labels');
    } catch (err: any) {
      toast({ title: getErrMsg(err, 'Failed to generate labels'), type: 'error' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Parcels" subtitle="Track and manage all parcels"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" icon={<Combine className="h-4 w-4" />} onClick={() => setShowMerge(true)}>Merge</Button>
            <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={() => setShowLabels(true)}>Labels</Button>
            <Button variant="primary" icon={<Layers className="h-4 w-4" />} onClick={() => setShowBulk(true)}>Bulk Create</Button>
          </div>
        }
      />
      {selected.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3">
          <span className="text-sm font-medium">{selected.length} selected</span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button size="sm" variant="outline" icon={<Printer className="h-4 w-4" />} onClick={printSelectedLabels}>Labels</Button>
            <Button size="sm" variant="outline" onClick={exportSelected}>Export CSV</Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>Clear</Button>
          </div>
        </div>
      ) : null}
      <DataTable
        columns={tableColumns}
        data={data?.data ?? []}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        searchable
        searchPlaceholder="Search by tracking number, recipient, or merchant..."
        onSearch={(q) => { setSearch(q); setPage(1); }}
        selectable
        onSelectionChange={setSelected}
        onRowClick={(row) => navigate(`/parcels/${row.id}`)}
        emptyMessage="No parcels found"
        toolbar={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }} className="w-full sm:w-44">
              <option value="">All statuses</option>
              {STATUS_OPTIONS.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
            </Select>
            <Select value="" onChange={(e) => applyView(e.target.value)} className="w-full sm:w-40">
              <option value="">Saved views</option>
              {savedViews.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
            </Select>
            <Button size="sm" variant="outline" onClick={saveCurrentView}>Save view</Button>
          </div>
        }
      />

      <Modal open={showBulk} onClose={() => setShowBulk(false)} title="Bulk Create Parcels" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Sender Name" value={entry.senderName} onChange={(e) => set('senderName', e.target.value)} error={errors.senderName} />
            <Input label="Sender Phone" value={entry.senderPhone} onChange={(e) => set('senderPhone', e.target.value)} error={errors.senderPhone} />
            <div className="md:col-span-2">
              <RecipientAddressInput
                label="Sender Address"
                value={entry.senderAddress}
                onValueChange={(value) => set('senderAddress', value)}
                selection={senderAddressSelection}
                onSelectionChange={setSenderAddressSelection}
                helperText="Type the full pickup address. We will detect the city, thana and area for you."
              />
            </div>
            <Input label="Recipient Name" value={entry.recipientName} onChange={(e) => set('recipientName', e.target.value)} error={errors.recipientName} />
            <Input label="Recipient Phone" value={entry.recipientPhone} onChange={(e) => set('recipientPhone', e.target.value)} error={errors.recipientPhone} />
            <div className="md:col-span-2">
              <RecipientAddressInput
                label="Recipient Address"
                required
                value={entry.recipientAddress}
                onValueChange={(value) => set('recipientAddress', value)}
                selection={bulkAddressSelection}
                onSelectionChange={(selection) => {
                  setBulkAddressSelection(selection);
                  if (!selection) return;
                  if (selection.divisionName) set('recipientDivision', selection.divisionName);
                  if (selection.districtName) set('recipientDistrict', selection.districtName);
                  const city = selection.thanaName ?? selection.upazilaName ?? selection.areaName;
                  if (city) set('recipientCity', city);
                  if (selection.postalCode) set('recipientPostalCode', selection.postalCode);
                }}
                error={errors.recipientAddress}
                helperText="Type the full delivery address. We will detect the division, district, thana, area and postal code for you."
              />
            </div>
            <Input label="City" value={entry.recipientCity} onChange={(e) => set('recipientCity', e.target.value)} error={errors.recipientCity} />
            <Input label="District" value={entry.recipientDistrict} onChange={(e) => set('recipientDistrict', e.target.value)} error={errors.recipientDistrict} />
            <Input label="Division" value={entry.recipientDivision} onChange={(e) => set('recipientDivision', e.target.value)} error={errors.recipientDivision} />
            <Input label="Postal Code" value={entry.recipientPostalCode} onChange={(e) => set('recipientPostalCode', e.target.value)} />
            <Select label="Package Type" value={entry.packageType} options={PACKAGE_TYPES.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} onChange={(e) => set('packageType', e.target.value)} />
            <Select label="Priority" value={entry.priority} options={PRIORITY_OPTIONS.map((t) => ({ value: t, label: t.replace(/_/g, ' ') }))} onChange={(e) => set('priority', e.target.value)} />
            <Input label="Weight (kg)" type="number" value={String(entry.weight)} onChange={(e) => set('weight', e.target.value)} />
            <Input label="COD Amount (৳)" type="number" value={String(entry.codAmount)} onChange={(e) => set('codAmount', e.target.value)} />
            <Input label="Contents" value={entry.contents} onChange={(e) => set('contents', e.target.value)} />
            <div className="md:col-span-2">
              <Input label="Delivery Note" value={entry.deliveryNote} onChange={(e) => set('deliveryNote', e.target.value)} />
            </div>
          </div>

          <div className="flex justify-end">
            <Button variant="outline" icon={<Plus className="h-4 w-4" />} onClick={addToBatch}>Add to Batch</Button>
          </div>

          {batch.length > 0 && (
            <div className="rounded-xl border border-border divide-y divide-border max-h-48 overflow-y-auto">
              {batch.map((b, i) => (
                <div key={i} className="flex items-center justify-between px-4 py-2 text-sm">
                  <span className="text-foreground">{b.recipientName} <span className="text-muted-foreground/70">→ {b.recipientDistrict}</span></span>
                  <button type="button" className="text-destructive hover:text-danger" onClick={() => setBatch(batch.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowBulk(false)}>Cancel</Button>
            <Button variant="primary" onClick={handleBulkCreate} isDisabled={batch.length === 0} isLoading={bulkCreate.isPending}>
              Create {batch.length > 0 ? `${batch.length} Parcel${batch.length > 1 ? 's' : ''}` : 'Parcels'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={showMerge} onClose={() => { setShowMerge(false); setMergeIds([]); setMergeSearch(''); }} title="Merge Parcels" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Select 2–10 parcels from the same merchant to merge into one new parcel. Originals are cancelled.</p>
          <ParcelPicker
            search={mergeSearch}
            onSearchChange={setMergeSearch}
            query={mergeSearchQuery}
            selected={mergeIds}
            onSelect={(p) => setMergeIds((prev) => prev.find((x) => getRowId(x) === getRowId(p)) ? prev : [...prev, p])}
            onRemove={(id) => setMergeIds((prev) => prev.filter((x) => getRowId(x) !== id))}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowMerge(false)}>Cancel</Button>
            <Button variant="primary" icon={<Combine className="h-4 w-4" />} onClick={() => mergeMutation.mutate()} isDisabled={mergeIds.length < 2} isLoading={mergeMutation.isPending}>
              Merge {mergeIds.length >= 2 ? `${mergeIds.length} Parcels` : ''}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={showLabels} onClose={() => { setShowLabels(false); setLabelIds([]); setLabelSearch(''); }} title="Generate Labels" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Select parcels to generate printable thermal labels.</p>
          <ParcelPicker
            search={labelSearch}
            onSearchChange={setLabelSearch}
            query={labelSearchQuery}
            selected={labelIds}
            onSelect={(p) => setLabelIds((prev) => prev.find((x) => getRowId(x) === getRowId(p)) ? prev : [...prev, p])}
            onRemove={(id) => setLabelIds((prev) => prev.filter((x) => getRowId(x) !== id))}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowLabels(false)}>Cancel</Button>
            <Button variant="primary" icon={<Printer className="h-4 w-4" />} onClick={() => labelsMutation.mutate()} isDisabled={labelIds.length === 0} isLoading={labelsMutation.isPending}>
              Generate {labelIds.length > 0 ? `${labelIds.length} Label${labelIds.length > 1 ? 's' : ''}` : 'Labels'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Row action: update status */}
      <Modal open={!!statusRow} onClose={() => setStatusRow(null)} title={`Update Status — ${statusRow?.trackingNumber ?? ''}`} size="md">
        <div className="space-y-4">
          {statusRow && <StatusBadge status={statusRow.status} />}
          <Select
            label="New Status *"
            placeholder="Select new status"
            value={statusValue}
            options={STATUS_OPTIONS.filter((s) => s !== statusRow?.status).map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))}
            onChange={(e) => setStatusValue(e.target.value)}
          />
          <Input label="Note (optional)" value={statusNote} onChange={(e) => setStatusNote(e.target.value)} placeholder="Recorded on the tracking event" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setStatusRow(null)}>Cancel</Button>
            <Button variant="primary" isDisabled={!statusValue} isLoading={updateStatusMutation.isPending}
              onClick={() => statusRow && updateStatusMutation.mutate({ id: getRowId(statusRow), status: statusValue, note: statusNote })}>
              Update Status
            </Button>
          </div>
        </div>
      </Modal>

      {/* Row action: assign rider */}
      <Modal open={!!assignRow} onClose={() => setAssignRow(null)} title={`Assign Rider — ${assignRow?.trackingNumber ?? ''}`} size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            The parcel is moved to <span className="font-medium">Out for Delivery</span> and a delivery assignment with an OTP is created.
          </p>
          <Select
            label="Rider *"
            placeholder="Select a rider"
            value={assignRiderId}
            options={rowRiderOptions}
            onChange={(e) => setAssignRiderId(e.target.value)}
          />
          {rowRiderOptions.length === 0 && <p className="text-xs text-muted-foreground">No riders available.</p>}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setAssignRow(null)}>Cancel</Button>
            <Button variant="primary" icon={<UserPlus className="h-4 w-4" />} isDisabled={!assignRiderId} isLoading={assignRiderMutation.isPending}
              onClick={() => assignRow && assignRiderMutation.mutate({ id: getRowId(assignRow), riderId: assignRiderId })}>
              Assign Rider
            </Button>
          </div>
        </div>
      </Modal>

      {/* Row action: cancel */}
      <ConfirmDialog
        open={!!confirmCancelId}
        onClose={() => setConfirmCancelId(null)}
        onConfirm={() => confirmCancelId && cancelMutation.mutate(confirmCancelId)}
        title="Cancel Parcel"
        message="Cancel this parcel? Any prepaid charge is refunded to its wallet. This action cannot be undone."
        variant="danger"
        confirmLabel="Cancel Parcel"
        isLoading={cancelMutation.isPending}
      />
    </div>
  );
}

function ParcelPicker({ search, onSearchChange, query, selected, onSelect, onRemove }: {
  search: string;
  onSearchChange: (v: string) => void;
  query: any;
  selected: any[];
  onSelect: (p: any) => void;
  onRemove: (id: string) => void;
}) {
  const results = query?.data?.data ?? [];
  const isSelected = (p: any) => selected.some((x) => getRowId(x) === getRowId(p));
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground/70" />
          <Input aria-label="Search parcels by tracking number" className="pl-9" placeholder="Search by tracking number..." value={search} onChange={(e) => onSearchChange(e.target.value)} />
        </div>
      </div>
      <div className="rounded-xl border border-border divide-y divide-border max-h-44 overflow-y-auto">
        {results.map((p: any) => {
          const already = isSelected(p);
          return (
            <button key={getRowId(p) || p.trackingNumber} type="button" disabled={already} onClick={() => onSelect(p)}
              className={`w-full flex items-center justify-between px-4 py-2 text-left text-sm hover:bg-accent ${already ? 'opacity-50' : ''}`}>
              <span>
                <span className="font-mono font-medium text-primary">{p.trackingNumber}</span>
                <span className="text-muted-foreground/70 ml-2">→ {p.recipientName} · {p.recipientDistrict}</span>
              </span>
              {already && <X className="h-4 w-4 text-muted-foreground/50" />}
            </button>
          );
        })}
        {results.length === 0 && <p className="px-4 py-3 text-sm text-muted-foreground/70">No parcels found.</p>}
      </div>
      {selected.length > 0 && (
        <div className="rounded-xl border border-border divide-y divide-border max-h-40 overflow-y-auto">
          {selected.map((p) => (
            <div key={getRowId(p)} className="flex items-center justify-between px-4 py-2 text-sm">
              <span className="font-mono text-foreground">{p.trackingNumber}</span>
              <button type="button" className="text-destructive hover:text-danger" onClick={() => onRemove(getRowId(p))}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
