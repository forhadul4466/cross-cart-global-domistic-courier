import React, { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTrackParcel, useParcelTimeline, useHubScans, useScanInbound, useScanOutbound } from '@crosscart/hooks';
import { Button, Card, CardHeader, CardContent, PageHeader, StatusBadge, Badge, Spinner, EmptyState, Timeline, TrackingJourney, toast } from '@crosscart/ui';
import { Package, Clock, ArrowDownToLine, ArrowUpFromLine, Camera, FileText, PenTool, Calendar } from 'lucide-react';
import { format } from 'date-fns';
import { parcelsApi } from '@crosscart/api-client';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';
import CodeScanner from '../components/CodeScanner';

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
  const hubId = useActiveHubId();
  const [barcode, setBarcode] = useState('');
  const [lookupMode, setLookupMode] = useState(false);
  const { data: parcel, isLoading: parcelLoading } = useTrackParcel(lookupMode ? barcode : '');
  const { data: timeline, isLoading: timelineLoading } = useParcelTimeline(lookupMode ? barcode : '');
  const { data: scansData, isLoading: scansLoading } = useHubScans(hubId, { limit: 10 });
  const scanInbound = useScanInbound();
  const scanOutbound = useScanOutbound();
  const [photo, setPhoto] = useState('');
  const [pod, setPod] = useState<any>(null);

  useEffect(() => {
    if (!parcel?.id) { setPod(null); return; }
    if (parcel?.status !== 'DELIVERED') { setPod(null); return; }
    parcelsApi
      .getPod(parcel.id)
      .then((res: any) => setPod(res?.data || res))
      .catch(() => setPod(null));
  }, [parcel?.id, parcel?.status]);

  // No hub context (no assignment, or admin has not picked a hub) —
  // never fire requests like POST /hubs//scan/inbound (404). Kept after every
  // hook so the hook order stays stable.
  if (!hubId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Scan Parcels" subtitle="Scan barcode or enter tracking number to process parcels" />
        <HubScopeRequired />
      </div>
    );
  }

  const refreshParcel = () => {
    qc.invalidateQueries({ queryKey: ['parcels', 'tracking', barcode] });
    qc.invalidateQueries({ queryKey: ['parcels', 'timeline', barcode] });
    qc.invalidateQueries({ queryKey: ['hubs', hubId, 'scans'] });
    qc.invalidateQueries({ queryKey: ['hubs', hubId, 'stats'] });
  };

  const handleScanInbound = async () => {
    if (!parcel) return;
    if (!photo) {
      toast.error('Scan the parcel with the camera first', 'Its photo is captured automatically at the moment the code is read.');
      return;
    }
    const location = await getCurrentPosition();
    try {
      const result: any = await scanInbound.mutateAsync({
        hubId,
        parcelIds: [parcel.id],
        photo,
        ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}),
      });
      if (Number(result?.scanned ?? 1) === 0) {
        toast.error(`${parcel.trackingNumber} was not scanned in — it may belong to another hub or be in an invalid state`);
      } else {
        toast.success(`${parcel.trackingNumber} scanned inbound`);
        setPhoto('');
      }
      refreshParcel();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to scan inbound');
    }
  };

  const handleScanOutbound = async () => {
    if (!parcel) return;
    if (!photo) {
      toast.error('Scan the parcel with the camera first', 'Its photo is captured automatically at the moment the code is read.');
      return;
    }
    const location = await getCurrentPosition();
    try {
      const result: any = await scanOutbound.mutateAsync({
        hubId,
        parcelIds: [parcel.id],
        photo,
        ...(location ? { latitude: location.latitude, longitude: location.longitude } : {}),
      });
      if (Number(result?.scanned ?? 1) === 0) {
        toast.error(`${parcel.trackingNumber} was not scanned out — check its status first`);
      } else {
        toast.success(`${parcel.trackingNumber} scanned outbound`);
        setPhoto('');
      }
      refreshParcel();
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to scan outbound');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scan Parcels"
        subtitle="Scan barcode or enter tracking number to process parcels"
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Barcode & QR Scanner</h3>
            </CardHeader>
            <CardContent>
              <CodeScanner
                onScan={(tracking, capture) => {
                  setBarcode(tracking);
                  setLookupMode(true);
                  // Camera scans carry the photo taken at the moment the code was read.
                  setPhoto(capture?.photo ?? '');
                }}
                captureFrame
                busy={lookupMode && parcelLoading}
                placeholder="Scan barcode / QR or enter tracking number..."
                hints={{
                  manual: 'Scan gun দিয়ে সরাসরি field-এ scan করুন (Enter auto-submits), অথবা tracking number টাইপ করুন।',
                  barcode: 'Parcel label-এর 1D barcode (Code128/EAN/Codabar) camera দিয়ে scan করুন।',
                  qr: 'Parcel-এর QR code camera দিয়ে scan করুন।',
                }}
              />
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
                      <StatusBadge status={parcel.status} />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
                    <div className="mt-4 flex items-center gap-3 rounded-xl border border-border bg-background p-3">
                      {photo ? (
                        <img src={photo} alt="Scan photo" className="h-20 w-20 shrink-0 rounded-md object-cover" />
                      ) : (
                        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground">
                          <Camera className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">{photo ? 'Scan photo captured automatically' : 'No scan photo yet'}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {photo ? 'Saved with this scan when you confirm.' : 'Scan the parcel code with the camera to capture its photo.'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 flex items-center gap-2 flex-wrap">
                      {/* Handover: pickup rider brings the parcel to the hub,
                          or a transfer arrives from another hub → hub receives
                          it here. After this the parcel appears in Incoming. */}
                      {['PICKED_UP', 'DISPATCHED', 'IN_TRANSIT', 'ARRIVED_DESTINATION_HUB'].includes(parcel.status) && (
                        <Button size="sm" variant="primary" icon={<ArrowDownToLine className="h-4 w-4" />} loading={scanInbound.isPending} onClick={handleScanInbound} disabled={parcel.currentHubId === hubId}>
                          {['PICKED_UP'].includes(parcel.status) ? 'Receive Handover at Hub' : 'Receive at Hub (Inbound)'}
                        </Button>
                      )}
                      {/* Ready to leave: sorted parcels get dispatched here,
                          after this the parcel shows as outbound. */}
                      {['SORTED'].includes(parcel.status) && (
                        <Button size="sm" variant="primary" icon={<ArrowUpFromLine className="h-4 w-4" />} loading={scanOutbound.isPending} onClick={handleScanOutbound}>
                          Dispatch from Hub (Outbound)
                        </Button>
                      )}
                      {parcel.status === 'ARRIVED_HUB' && (
                        <p className="text-xs text-amber-600">
                          Received at this hub — sort it from Incoming Parcels to move it to the outbound queue.
                        </p>
                      )}
                      {['DELIVERED', 'CANCELLED', 'RETURN_REQUESTED', 'RETURNED'].includes(parcel.status) && (
                        <p className="text-xs text-muted-foreground">No hub scan actions available for this status.</p>
                      )}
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

          {lookupMode && parcel && timeline && (
            <>
              <TrackingJourney
                currentStatus={parcel.status}
                events={Array.isArray(timeline) ? timeline : ((timeline as any)?.data ?? [])}
              />
              {parcel.status === 'DELIVERED' && (
                <Card>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <h3 className="text-lg font-semibold text-foreground">Delivery Proof</h3>
                    {(pod?.deliveredAt || parcel.deliveredAt) && (
                      <p className="text-sm text-muted-foreground flex items-center gap-1.5">
                        <Calendar className="h-4 w-4" />
                        Delivered {format(new Date(pod?.deliveredAt || parcel.deliveredAt), 'MMM d, yyyy HH:mm')}
                      </p>
                    )}
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Delivery Photo</p>
                        {(pod?.deliveryPhoto || parcel.deliveryPhoto) ? (
                          <a href={pod?.deliveryPhoto || parcel.deliveryPhoto} target="_blank" rel="noreferrer">
                            <img src={pod?.deliveryPhoto || parcel.deliveryPhoto} alt="Delivery proof" className="w-full max-h-80 rounded-xl border border-border object-cover hover:opacity-95 transition-opacity" />
                          </a>
                        ) : (
                          <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-border bg-muted/50 text-sm text-muted-foreground">
                            <div className="flex flex-col items-center gap-2"><Camera className="h-5 w-5" />No delivery photo</div>
                          </div>
                        )}
                      </div>
                      <div className="space-y-4">
                        <div>
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Recipient Signature</p>
                          {(pod?.signature || parcel.signature) ? (
                            <div className="rounded-xl bg-muted/50 p-4 border border-border">
                              <img src={pod?.signature || parcel.signature} alt="Signature" className="h-20" />
                            </div>
                          ) : (
                            <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-border bg-muted/50 text-sm text-muted-foreground">
                              <div className="flex flex-col items-center gap-2"><PenTool className="h-5 w-5" />No signature captured</div>
                            </div>
                          )}
                        </div>
                        <div>
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Delivery Note</p>
                          <div className="rounded-xl border border-border bg-muted/50/50 p-3">
                            <div className="flex items-start gap-2">
                              <FileText className="mt-0.5 h-4 w-4 text-muted-foreground" />
                              <p className="text-sm text-foreground">{pod?.deliveryNote || parcel.deliveryNote || '—'}</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
              <Card>
                <CardHeader>
                  <h3 className="text-lg font-semibold text-foreground">Tracking Timeline</h3>
                </CardHeader>
                <CardContent>
                  <Timeline
                    items={timeline?.map((event: any) => ({
                      title: event.status,
                      description: event.location || 'Hub',
                      time: format(new Date(event.createdAt), 'MMM d, hh:mm a'),
                      status: event.status.toLowerCase(),
                    })) || []}
                  />
                </CardContent>
              </Card>
            </>
          )}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-foreground">Scan History</h3>
                <Badge variant="blue">Recent</Badge>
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
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium text-foreground">{scan.parcel?.trackingNumber || '—'}</p>
                        <Badge variant={scan.scanType === 'INBOUND' ? 'purple' : scan.scanType === 'OUTBOUND' ? 'teal' : 'blue'}>{scan.scanType}</Badge>
                      </div>
                      <div className="flex items-center gap-2 mt-1">
                        <Clock className="h-3 w-3 text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">{format(new Date(scan.createdAt), 'MMM d, hh:mm a')}</span>
                      </div>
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
