import React, { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCurrentUser, useParcels, useRiders, useAssignDelivery, usePagination, useDebounce, useScanOutbound, useHubScanCaptures } from '@crosscart/hooks';
import { DataTable, Button, PageHeader, StatusBadge, Select, Modal, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { ArrowUpFromLine, RefreshCw, Bike, Eye } from 'lucide-react';
import { format } from 'date-fns';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';
import { ParcelDetailButton } from '../components/ParcelDetail';
import AutoCaptureScanner from '../components/AutoCaptureScanner';

const getCurrentPosition = (): Promise<{ latitude: number; longitude: number } | null> =>
  new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  });

const columnHelper = createColumnHelper<any>();

const buildColumns = (photos: Record<string, any>) => [
  columnHelper.accessor('trackingNumber', { header: 'Tracking #', cell: (info) => (
    <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
  )}),
  columnHelper.accessor('merchant.companyName', { header: 'Merchant', cell: (info) => {
    const row = info.row.original;
    return row.merchant?.companyName || row.senderName || '—';
  } }),
  columnHelper.accessor('recipientName', { header: 'Recipient' }),
  columnHelper.accessor('recipientCity', { header: 'Destination City' }),
  columnHelper.accessor('recipientDistrict', { header: 'District' }),
  columnHelper.accessor('weight', { header: 'Weight', cell: (info) => `${info.getValue()} kg` }),
  columnHelper.accessor('codAmount', { header: 'COD', cell: (info) => `৳${info.getValue()?.toLocaleString() || '0'}` }),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
  columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => format(new Date(info.getValue()), 'MMM d, hh:mm a') }),
  columnHelper.display({
    id: 'scanPhoto',
    header: 'Scan photo',
    cell: (info) => {
      const capture = photos[info.row.original.id];
      if (!capture) return <span className="text-xs text-muted-foreground">No photo</span>;
      return (
        <a href={capture.photoUrl} target="_blank" rel="noreferrer" title="Open scan photo">
          <img src={capture.photoUrl} alt={`Scan photo ${info.row.original.trackingNumber}`} className="h-10 w-14 rounded-md border border-border object-cover" />
        </a>
      );
    },
  }),
  columnHelper.display({ header: 'Actions', cell: (info) => <ParcelDetailButton parcelId={info.row.original.id} /> }),
];

export default function OutgoingParcels() {
  const queryClient = useQueryClient();
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const { page, setPage, queryParams } = usePagination();
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<any[]>([]);
  const debouncedSearch = useDebounce(search);
  const scanOutbound = useScanOutbound();
  const [photo, setPhoto] = useState('');
  // Outgoing = parcels that are leaving the hub next: they have been received
  // (Incoming), sorted, and now await dispatch. Arrived-but-unsorted parcels
  // stay on Incoming until hub staff sort them. Hub staff are auto-scoped
  // server-side; admins get the hub-picker scope explicitly.
  const { data, isLoading, refetch } = useParcels({
    ...queryParams,
    statuses: 'SORTED',
    search: debouncedSearch || undefined,
    include: 'merchant',
    ...(hubId && !user?.hubId ? { hubId } : {}),
  });

  // Latest automatic scan photo per row, keyed by parcel id.
  const rowIds: string[] = ((data?.data ?? []) as any[]).map((p) => p.id);
  const { data: scanPhotos } = useHubScanCaptures(hubId, rowIds);
  const photosByParcel = useMemo(() => {
    const map: Record<string, any> = {};
    for (const capture of (scanPhotos as any[]) ?? []) {
      if (!map[capture.parcelId]) map[capture.parcelId] = capture;
    }
    return map;
  }, [scanPhotos]);
  const columns = useMemo(() => buildColumns(photosByParcel), [photosByParcel]);

  // ===== Handover to rider (delivery) =====
  const assignDelivery = useAssignDelivery();
  // No status filter: rider statuses are ONLINE/OFFLINE/…, and the hub still
  // hands parcels to a rider standing right in front of it.
  const { data: ridersData } = useRiders({ limit: 100, hubId });
  const riderRows: any[] = (ridersData as any)?.data ?? [];
  const [showHandover, setShowHandover] = useState(false);
  const [handoverRider, setHandoverRider] = useState('');
  const [receipt, setReceipt] = useState<{ trackingNumber: string; otp: string }[] | null>(null);

  // No hub context — admins pick a hub, hub staff must be assigned first.
  if (!hubId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Outgoing Parcels" subtitle="Sorted parcels ready for dispatch from this hub" />
        <HubScopeRequired />
      </div>
    );
  }

  const handleDispatch = async () => {
    if (selected.length === 0) return;
    if (!photo) {
      toast.error('Scan a parcel first', 'The dispatch photo is taken automatically by the scanner above.');
      return;
    }
    const location = await getCurrentPosition();
    try {
      const result: any = await scanOutbound.mutateAsync({
        hubId,
        parcelIds: selected.map((p: any) => p.id),
        photo,
        ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}),
      });
      // The backend skips parcels not at this hub — report what actually moved.
      const scanned = Number(result?.scanned ?? selected.length);
      if (scanned === 0) {
        toast.error('No parcels were dispatched — they are not at the selected hub');
      } else if (scanned < selected.length) {
        toast.success(`${scanned} dispatched, ${selected.length - scanned} skipped (not at this hub)`);
      } else {
        toast.success(`${scanned} parcels dispatched`);
      }
      setSelected([]);
      setPhoto('');
      queryClient.invalidateQueries({ queryKey: ['hubs'] });
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to dispatch parcels');
    }
  };

  const handleHandover = async () => {
    if (selected.length === 0 || !handoverRider) return;
    try {
      const res = await assignDelivery.mutateAsync({ parcelIds: selected.map((p: any) => p.id), riderId: handoverRider });
      const riderName = riderRows.find((r) => r.id === handoverRider)?.user?.fullName || 'rider';
      const created: any[] = Array.isArray(res) ? res : (res?.assignments ?? []);
      // Per-parcel receipt: each assignment carries its own recipient OTP.
      const receiptRows = created
        .map((a: any) => {
          const parcel = selected.find((p: any) => p.id === a.parcelId);
          return { trackingNumber: parcel?.trackingNumber || a.parcelId, otp: a.otpCode };
        })
        .filter((r) => !!r.otp);
      setReceipt(receiptRows);
      toast.success(`${selected.length} parcels handed over to ${riderName} — out for delivery`);
      setSelected([]);
      setHandoverRider('');
      setShowHandover(false);
      refetch();
      queryClient.invalidateQueries({ queryKey: ['deliveries'] });
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to hand over parcels');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Outgoing Parcels"
        subtitle="Sorted parcels ready for dispatch from this hub"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" icon={<RefreshCw className="h-4 w-4" />} onClick={async () => { setSelected([]); await refetch(); toast.success('Refreshed'); }}>Refresh</Button>
            <Button
              variant="secondary"
              icon={<Bike className="h-4 w-4" />}
              onClick={() => { if (selected.length === 0) { toast.error('Select parcels first — checkbox from the table'); return; } setShowHandover(true); }}
              disabled={selected.length === 0}
            >
              Handover to Rider ({selected.length})
            </Button>
            <Button
              variant="primary"
              icon={<ArrowUpFromLine className="h-4 w-4" />}
              onClick={handleDispatch}
              disabled={selected.length === 0}
              isLoading={scanOutbound.isPending}
            >
              Dispatch Selected ({selected.length})
            </Button>
          </div>
        }
      />

      <AutoCaptureScanner hubId={hubId} onPhotoSaved={setPhoto} />

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        isLoading={isLoading}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        searchable
        selectable
        onSelectionChange={setSelected}
        searchPlaceholder="Search by tracking number or recipient..."
        onSearch={(q) => { setSearch(q); setPage(1); }}
        emptyMessage="No outgoing parcels found"
      />

      {/* Handover to rider modal */}
      <Modal
        open={showHandover}
        onClose={() => { setShowHandover(false); setHandoverRider(''); }}
        title={`Hand over ${selected.length} parcel${selected.length === 1 ? '' : 's'} to rider`}
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Selected parcels move to <strong>Out for Delivery</strong>. A delivery assignment with a 4-digit OTP is created — the rider confirms delivery by verifying the recipient's OTP.
          </p>
          {riderRows.length === 0 ? (
            <p className="text-sm text-amber-600">No active riders found for this hub yet. Add riders on the Riders page first.</p>
          ) : (
            <Select
              value={handoverRider}
              onChange={(e) => setHandoverRider(e.target.value)}
              placeholder="Select rider..."
            >
              <option value="">Select rider...</option>
              {riderRows.map((r: any) => (
                <option key={r.id} value={r.id}>
                  {r.user?.fullName || r.phone || r.id}{r.user?.phone ? ` (${r.user.phone})` : ''}{r.status === 'OFFLINE' ? ' — offline' : ''}
                </option>
              ))}
            </Select>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => { setShowHandover(false); setHandoverRider(''); }}>Cancel</Button>
            <Button
              variant="primary"
              onClick={handleHandover}
              disabled={!handoverRider || assignDelivery.isPending}
              isLoading={assignDelivery.isPending}
            >
              Confirm Handover
            </Button>
          </div>
        </div>
      </Modal>
      {/* Handover receipt — per-parcel OTP list */}
      <Modal
        open={!!receipt}
        onClose={() => setReceipt(null)}
        title="Handover Receipt — per-parcel OTP"
      >
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Each parcel has its <strong>own 4-digit OTP</strong>, sent by SMS to the recipient's phone. They read it out to the rider at the door. Valid for 12 hours — write the code on the delivery slip as backup.
          </p>
          <div className="border border-border rounded-xl divide-y divide-border max-h-72 overflow-y-auto">
            {(receipt ?? []).map((r, i) => (
              <div key={i} className="flex items-center justify-between px-4 py-2.5">
                <div>
                  <p className="font-mono text-sm font-medium text-primary">{r.trackingNumber}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-lg font-bold tracking-[0.3em] text-foreground">{r.otp}</span>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => { navigator.clipboard?.writeText(r.otp); toast.success('OTP copied'); }}
                  >
                    Copy
                  </Button>
                </div>
              </div>
            ))}
          </div>
          <div className="flex justify-end">
            <Button variant="primary" onClick={() => setReceipt(null)}>Done</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
