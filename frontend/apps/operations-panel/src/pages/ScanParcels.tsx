import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCurrentUser, useParcel, useTrackParcel, useParcelActivity, useHubs, useTransferDestinations, useHubScans, useScanInbound, useScanOutbound, useSortParcels } from '@crosscart/hooks';
import { useMutation } from '@tanstack/react-query';
import { parcelsApi } from '@crosscart/api-client';
import { Button, Card, CardHeader, CardContent, PageHeader, StatusBadge, Badge, Spinner, EmptyState, Timeline, CodeScanner, ScanPhotoCapture, toast } from '@crosscart/ui';
import { Package, Clock, ArrowDownToLine, ArrowUpFromLine, Filter, CircleDot, MapPin } from 'lucide-react';
import { format } from 'date-fns';
import { ParcelStatus, UserRole } from '@crosscart/types';
import { PARCEL_STATUS_LABELS, PARCEL_STATUS_TRANSITIONS } from '@crosscart/constants';

const HUB_STATUSES = [ParcelStatus.ARRIVED_HUB, ParcelStatus.ARRIVED_DESTINATION_HUB, ParcelStatus.SORTED];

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

export default function ScanParcels() {
  const qc = useQueryClient();
  const user = useCurrentUser();
  const isAdmin = user?.role === UserRole.SUPER_ADMIN || user?.role === UserRole.ADMIN;
  const [selectedHubId, setSelectedHubId] = useState('');
  const [destinationHubId, setDestinationHubId] = useState('');
  // Hub staff are pinned to their own hub; admins pick one explicitly.
  const hubId = user?.hubId || selectedHubId;
  const { data: hubsData } = useHubs({ limit: 200 });
  // /hubs is scoped to the caller's own hub for hub staff, so it cannot power
  // the outbound destination picker. transfer-destinations excludes the caller
  // hub and returns every other active hub.
  const { data: destinationsData } = useTransferDestinations(hubId ? { excludeHubId: hubId } : undefined);
  // Fall back to the hub list when the destination endpoint is unavailable
  // (older API builds); admins see every hub there, hub staff only their own.
  const destinationHubs = (destinationsData?.length ?? 0) > 0
    ? (destinationsData as any[])
    : (hubsData?.data ?? []).filter((h: any) => h.id !== hubId);
  const [barcode, setBarcode] = useState('');
  const [lookupMode, setLookupMode] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState('');
  const [photo, setPhoto] = useState('');

  const { data: trackedParcel, isLoading: parcelLoading } = useTrackParcel(lookupMode ? barcode.trim().toUpperCase() : '');
  // The public tracking endpoint omits staff-only fields such as currentHubId,
  // so load the full parcel once tracking has resolved its id.
  const { data: parcelDetails } = useParcel(trackedParcel?.id ?? '');
  const parcel = parcelDetails ?? trackedParcel;
  const { data: activity } = useParcelActivity(parcel?.id ?? '');
  const { data: scansData, isLoading: scansLoading } = useHubScans(hubId, { limit: 10 });
  const scanInbound = useScanInbound();
  const scanOutbound = useScanOutbound();
  const sortParcels = useSortParcels();

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => parcelsApi.updateStatus(id, { status }),
    onSuccess: () => {
      toast.success('Status updated successfully');
      setSelectedStatus('');
      refreshParcel();
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to update status'),
  });

  const handleLookup = (code: string) => {
    const normalized = code.trim();
    if (!normalized) return;
    setBarcode(normalized);
    setLookupMode(true);
  };

  const refreshParcel = () => {
    qc.invalidateQueries({ queryKey: ['parcels', 'tracking', barcode.trim().toUpperCase()] });
    if (parcel?.id) {
      qc.invalidateQueries({ queryKey: ['parcels', parcel.id] });
      qc.invalidateQueries({ queryKey: ['parcels', parcel.id, 'activity'] });
    }
    qc.invalidateQueries({ queryKey: ['hubs', hubId, 'scans'] });
    qc.invalidateQueries({ queryKey: ['parcels'] });
  };

  const runScan = async (action: 'INBOUND' | 'SORTED' | 'OUTBOUND') => {
    if (!parcel) return;
    if (!hubId) {
      toast.error('Select a hub before scanning parcels');
      return;
    }
    if (!photo) {
      toast.error('Take a scan photo first', 'The photo is stored with this parcel scan point.');
      return;
    }
    const location = await getCurrentPosition();
    const evidence = { photo, ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}) };
    let scanned = false;
    try {
      if (action === 'INBOUND') {
        const result: any = await scanInbound.mutateAsync({ hubId, parcelIds: [parcel.id], ...evidence });
        if (Number(result?.scanned ?? 1) === 0) {
          toast.error(`${parcel.trackingNumber} was not scanned in — it may belong to another hub or be in an invalid state`);
        } else {
          scanned = true;
          toast.success(`${parcel.trackingNumber} scanned inbound — Arrived at Hub`);
        }
      } else if (action === 'SORTED') {
        const result: any = await sortParcels.mutateAsync({ hubId, parcelIds: [parcel.id], ...evidence });
        const skipped = result?.skipped ?? [];
        if (Number(result?.sorted ?? 1) === 0 || skipped.length > 0) {
          const reason = skipped[0]?.reason ? String(skipped[0].reason).replace(/_/g, ' ').toLowerCase() : 'not at this hub or invalid status';
          toast.error(`${parcel.trackingNumber} was not sorted — ${reason}`);
        } else {
          scanned = true;
          toast.success(`${parcel.trackingNumber} marked Sorted`);
        }
      } else {
        if (!destinationHubId) {
          toast.error('Select the destination hub before scanning outbound');
          return;
        }
        if (destinationHubId === hubId) {
          toast.error('Destination hub must be different from the current hub');
          return;
        }
        const result: any = await scanOutbound.mutateAsync({ hubId, parcelIds: [parcel.id], destinationHubId, ...evidence });
        if (Number(result?.scanned ?? 1) === 0) {
          toast.error(`${parcel.trackingNumber} was not scanned out — check its status first`);
        } else {
          scanned = true;
          toast.success(`${parcel.trackingNumber} scanned outbound — Dispatched`);
        }
      }
      if (scanned) setPhoto('');
      refreshParcel();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to process scan');
    }
  };

  const handleManualUpdate = () => {
    if (!selectedStatus || !parcel) return;
    updateStatusMutation.mutate({ id: parcel.id, status: selectedStatus });
  };

  const atThisHub = !!hubId && parcel?.currentHubId === hubId;
  const timelineItems = (activity ?? []).map((event: any) => ({
    status: 'completed' as const,
    label: event.label ?? event.status?.replace(/_/g, ' '),
    description: event.description
      ? `${event.description}${event.actorRole ? ` · by ${event.actorRole}` : ''}`
      : event.actorRole
        ? `by ${event.actorRole}`
        : undefined,
    date: format(new Date(event.createdAt), 'MMM d, yyyy HH:mm'),
  }));

  const availableStatuses = (isAdmin
    ? Object.values(ParcelStatus)
    : (PARCEL_STATUS_TRANSITIONS[parcel?.status as ParcelStatus] ?? []))
    .filter((s) => s !== parcel?.status)
    .map((s) => ({ value: s, label: PARCEL_STATUS_LABELS[s as ParcelStatus] ?? s.replace(/_/g, ' ') }))
    .filter((o) => o.value !== ParcelStatus.CANCELLED);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scan Parcels"
        subtitle="Scan barcode / QR or enter tracking number — the timeline updates automatically"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Barcode / QR Scanner</h3>
            </CardHeader>
            <CardContent>
              <CodeScanner
                onScan={handleLookup}
                busy={lookupMode && parcelLoading}
                placeholder="Scan barcode or QR, or type tracking number..."
              />
              {!user?.hubId && (
                <div className="mt-4">
                  <label className="block text-sm font-medium text-foreground mb-1">Hub</label>
                  <select
                    value={selectedHubId}
                    onChange={(e) => { setSelectedHubId(e.target.value); setDestinationHubId(''); }}
                    className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                  >
                    <option value="">Select the hub you are scanning at...</option>
                    {(hubsData?.data ?? []).map((hub: any) => (
                      <option key={hub.id} value={hub.id}>{hub.name} ({hub.code})</option>
                    ))}
                  </select>
                  <p className="mt-1 text-xs text-muted-foreground">Scan actions are recorded against this hub.</p>
                </div>
              )}
            </CardContent>
          </Card>

          {lookupMode && (
            <>
              {parcelLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Spinner size="lg" />
                </div>
              ) : parcel ? (
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <h3 className="text-lg font-semibold text-foreground">Parcel Details</h3>
                      <div className="flex items-center gap-2">
                        <StatusBadge status={parcel.status} />
                        <Badge variant="blue">{parcel.priority}</Badge>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-xs text-muted-foreground uppercase font-semibold">Tracking Number</p>
                        <p className="text-sm font-medium text-foreground">{parcel.trackingNumber}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground uppercase font-semibold">Merchant</p>
                        <p className="text-sm font-medium text-foreground">{parcel.merchant?.companyName || '—'}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground uppercase font-semibold">Recipient</p>
                        <p className="text-sm font-medium text-foreground">{parcel.recipientName}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground uppercase font-semibold">Destination</p>
                        <p className="text-sm font-medium text-foreground">{parcel.recipientCity}, {parcel.recipientDistrict}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground uppercase font-semibold">Weight</p>
                        <p className="text-sm font-medium text-foreground">{parcel.weight} kg</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground uppercase font-semibold">COD Amount</p>
                        <p className="text-sm font-medium text-foreground">৳{parcel.codAmount?.toLocaleString() || '0'}</p>
                      </div>
                    </div>

                    <div className="mt-4 p-3 rounded-lg bg-muted/50 border border-border">
                      <p className="text-xs text-muted-foreground mb-2 flex items-center gap-1">
                        <CircleDot className="h-3 w-3" /> Hub scan actions — timeline updates automatically
                      </p>
                      <ScanPhotoCapture
                        value={photo}
                        onChange={setPhoto}
                        required
                        label="Scan photo"
                        hint="Capture the parcel at this scan point (stored with location for admin review)."
                        className="mb-3"
                      />
                      <div className="mb-3">
                        <label className="block text-xs font-medium text-muted-foreground mb-1">Outbound destination hub</label>
                        <select
                          value={destinationHubId}
                          onChange={(e) => setDestinationHubId(e.target.value)}
                          className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                        >
                          <option value="">Select destination hub (required for outbound)...</option>
                          {destinationHubs.map((hub: any) => (
                            <option key={hub.id} value={hub.id}>{hub.name} ({hub.code})</option>
                          ))}
                        </select>
                        {destinationHubs.length === 0 && (
                          <p className="mt-1 text-xs text-amber-600">
                            No other active hubs available. Ask an admin to add another hub first.
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="primary" icon={<ArrowDownToLine className="h-4 w-4" />} loading={scanInbound.isPending} onClick={() => runScan('INBOUND')} disabled={atThisHub && HUB_STATUSES.includes(parcel.status)}>
                          Scan Inbound
                        </Button>
                        <Button size="sm" variant="outline" icon={<Filter className="h-4 w-4" />} loading={sortParcels.isPending} onClick={() => runScan('SORTED')} disabled={!atThisHub || ![ParcelStatus.ARRIVED_HUB, ParcelStatus.ARRIVED_DESTINATION_HUB].includes(parcel.status)}>
                          Mark Sorted
                        </Button>
                        <Button size="sm" variant="outline" icon={<ArrowUpFromLine className="h-4 w-4" />} loading={scanOutbound.isPending} onClick={() => runScan('OUTBOUND')} disabled={!atThisHub || !HUB_STATUSES.includes(parcel.status) || !destinationHubId}>
                          Scan Outbound
                        </Button>
                      </div>
                    </div>

                    <div className="mt-4 p-3 rounded-lg border border-dashed border-border">
                      <p className="text-xs text-muted-foreground mb-2">Manual status update (use when an automatic scan doesn't apply)</p>
                      <div className="flex gap-2">
                        <div className="flex-1">
                          <select
                            value={selectedStatus}
                            onChange={(e) => setSelectedStatus(e.target.value)}
                            className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                          >
                            <option value="">Select new status...</option>
                            {availableStatuses.map((opt) => (
                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        </div>
                        <Button variant="outline" onClick={handleManualUpdate} disabled={!selectedStatus} loading={updateStatusMutation.isPending}>
                          Update
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <EmptyState
                  icon={<Package className="h-12 w-12" />}
                  title="Parcel Not Found"
                  description={`No parcel found with tracking number "${barcode}".`}
                />
              )}
            </>
          )}

          {lookupMode && parcel && (
            <Card>
              <CardHeader>
                <h3 className="text-lg font-semibold text-foreground">Activity Timeline</h3>
              </CardHeader>
              <CardContent>
                {timelineItems.length > 0 ? (
                  <Timeline items={timelineItems} />
                ) : (
                  <p className="text-sm text-muted-foreground">No activity yet</p>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-foreground">Recent Scans</h3>
                <Badge variant="blue">Hub</Badge>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {scansLoading ? (
                <div className="flex items-center justify-center py-10">
                  <Spinner />
                </div>
              ) : (scansData?.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground py-8 text-center">No scans yet at this hub.</p>
              ) : (
                <div className="divide-y divide-border">
                  {(scansData?.data ?? []).map((scan: any) => (
                    <div key={scan.id} className="p-4 hover:bg-accent/50">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {scan.photo ? (
                            <a href={scan.photo} target="_blank" rel="noreferrer" className="flex-shrink-0">
                              <img src={scan.photo} alt="Scan" className="h-9 w-9 rounded object-cover border border-border" />
                            </a>
                          ) : null}
                          <p className="truncate text-sm font-medium text-foreground">{scan.parcel?.trackingNumber || '—'}</p>
                        </div>
                        <Badge variant={scan.scanType === 'INBOUND' ? 'purple' : scan.scanType === 'OUTBOUND' ? 'teal' : 'blue'}>{scan.scanType}</Badge>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <Clock className="h-3 w-3 text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">{format(new Date(scan.createdAt), 'MMM d, hh:mm a')}</span>
                      </div>
                      {(scan.latitude || scan.longitude) ? (
                        <a
                          href={`https://www.google.com/maps/search/?api=1&query=${scan.latitude},${scan.longitude}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                        >
                          <MapPin className="h-3 w-3" /> {Number(scan.latitude).toFixed(5)}, {Number(scan.longitude).toFixed(5)}
                        </a>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
