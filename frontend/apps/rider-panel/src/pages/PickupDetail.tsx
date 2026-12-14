import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { usePickup, useCompletePickup, useCancelPickup, useScanPickup, useRiderParcelLockerBookings, useRiderLockerAuthorization } from '@crosscart/hooks';
import { PageHeader, Card, CardHeader, CardContent, Button, Badge, Spinner, EmptyState, toast } from '@crosscart/ui';
import { Camera, MapPin, Phone, User, Package, ChevronLeft, ClipboardList, Clock, XCircle, CheckCircle2, Star, Truck, ShieldCheck, LockKeyhole, KeyRound, RefreshCw, Navigation, Copy, ExternalLink } from 'lucide-react';
import ScanInput, { extractTrackingNumber, type ScanCapture } from '../components/ScanInput';
import { buildMapsUrl, copyToClipboard, openMapsUrl } from '../lib/maps';

const getCurrentPosition = (): Promise<{ latitude: number; longitude: number } | null> =>
  new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 5000, maximumAge: 30000 },
    );
  });

export default function PickupDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: pickup, isLoading, isError } = usePickup(id ?? '');
  const completePickup = useCompletePickup();
  const cancelPickup = useCancelPickup();
  const scanPickup = useScanPickup();
  const [scannedCodes, setScannedCodes] = useState<string[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [lastPhoto, setLastPhoto] = useState('');
  const [lockerCode, setLockerCode] = useState('');
  const [lockerError, setLockerError] = useState('');

  const handleScan = async (raw: string, capture?: ScanCapture) => {
    const trackingNumber = extractTrackingNumber(raw);
    if (!trackingNumber) {
      toast.error('No valid barcode detected');
      return;
    }
    const location = await getCurrentPosition();
    try {
      // Camera scans attach the automatically captured frame. Manual entry and
      // camera-less desktops are still allowed — the backend treats the photo
      // as optional evidence, not a hard requirement.
      const result = await scanPickup.mutateAsync({
        id,
        barcode: trackingNumber,
        ...(capture?.photo ? { photo: capture.photo } : {}),
        ...(location || {}),
      });
      setScannedCodes((prev) => (prev.includes(trackingNumber) ? prev : [trackingNumber, ...prev]));
      if (capture?.photo) setLastPhoto(capture.photo);
      toast.success(result?.message || 'Parcel scanned');
      if (result?.pickupCompleted) {
        toast.success('Pickup completed');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to scan parcel');
      throw err;
    }
  };

  const pickupItems = (pickup?.parcels ?? pickup?.items ?? []) as any[];
  const lockerParcelId = pickupItems[0]?.id || pickupItems[0]?.parcelId || '';
  const {
    data: lockerData,
    refetch: refetchLockerBookings,
  } = useRiderParcelLockerBookings(lockerParcelId);
  const lockerAuthorization = useRiderLockerAuthorization();
  const originLockerBooking = (lockerData?.bookings ?? []).find(
    (booking: any) => booking.direction === 'ORIGIN_DROP' && booking.status === 'STORED',
  );
  const isLockerPickup = pickup?.source === 'LOCKER';

  const requestLockerCode = async () => {
    if (!originLockerBooking) return;
    setLockerError('');
    try {
      const result = await lockerAuthorization.mutateAsync(originLockerBooking.id);
      setLockerCode(result.code);
    } catch (err: any) {
      setLockerError(err?.response?.data?.message || 'Failed to generate locker code');
    }
  };

  const handleComplete = async () => {
    const totalParcels = pickup?.totalParcels
      ?? (Array.isArray(pickup?.parcels) ? pickup.parcels.length : pickup?.parcelCount ?? 0);
    const collectedParcels = pickup?.collectedParcels ?? scannedCodes.length;
    if (totalParcels > 0 && collectedParcels < totalParcels) {
      toast.error(`Scan all ${totalParcels} parcels before completing this pickup`);
      return;
    }
    setConfirming(true);
    try {
      await completePickup.mutateAsync({ id });
      toast.success('Pickup completed successfully');
      navigate('/pickups');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to complete pickup');
    } finally {
      setConfirming(false);
    }
  };

  const handleCancel = async () => {
    setConfirming(true);
    try {
      await cancelPickup.mutateAsync(id!);
      toast.success('Pickup cancelled');
      navigate('/pickups');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to cancel pickup');
    } finally {
      setConfirming(false);
    }
  };

  const handleCopyAddress = async () => {
    if (await copyToClipboard(address)) toast.success('Address copied');
    else toast.error('Could not copy the address');
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (isError || !pickup) {
    return (
      <div className="space-y-4">
        <button onClick={() => navigate('/pickups')} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-4 w-4" /> Back to Pickups
        </button>
        <EmptyState
          title="Pickup not found"
          description="This pickup may have been removed, or it is not assigned to you."
          action={<Button variant="primary" onClick={() => navigate('/pickups')}>Back to Pickups</Button>}
        />
      </div>
    );
  }

  const isCustomerPickup =
    pickup?.source === 'CUSTOMER' || (!pickup?.merchant && !!pickup?.customerId);
  const contactName = isLockerPickup
    ? originLockerBooking?.locker?.name || pickup?.lockerName || 'Locker pickup'
    : isCustomerPickup
      ? pickup?.senderName || 'Customer'
      : pickup?.merchant?.companyName || pickup?.storeName || pickup?.merchantName || pickup?.merchant?.name || 'Merchant';
  const contactPhone = isLockerPickup
    ? '—'
    : isCustomerPickup
      ? pickup?.senderPhone || '—'
      : pickup?.merchant?.phone || pickup?.merchantPhone || '—';
  const address = isLockerPickup
    ? [originLockerBooking?.locker?.name, originLockerBooking?.locker?.address || pickup?.lockerName, pickup?.address].filter(Boolean).join(', ')
    : pickup?.address || pickup?.merchant?.address || 'No address on file';
  const merchant = pickup?.merchant;
  const mapsUrl = buildMapsUrl(
    pickup?.latitude ?? pickup?.lat ?? merchant?.latitude ?? originLockerBooking?.locker?.latitude,
    pickup?.longitude ?? pickup?.lng ?? merchant?.longitude ?? originLockerBooking?.locker?.longitude,
    address,
  );
  const timeSlot = pickup?.pickupTimeSlot || pickup?.timeSlot || (pickup?.pickupDate
    ? new Date(pickup.pickupDate).toLocaleString()
    : (pickup?.scheduledAt ? new Date(pickup.scheduledAt).toLocaleString() : '—'));
  const items = pickup?.parcels ?? pickup?.items ?? [];
  const itemCount = Array.isArray(items) ? items.length : (pickup?.parcelCount ?? 0);
  const total = pickup?.totalParcels ?? itemCount;
  const collected = Math.max(Number(pickup?.collectedParcels ?? 0), scannedCodes.length);
  const progress = total > 0 ? Math.min(Math.round((collected / total) * 100), 100) : 0;
  const isCompleted = pickup?.status === 'COMPLETED';
  const allParcelsScanned = total <= 0 || collected >= total;

  const rider = pickup?.rider;
  const riderUser = rider?.user || (rider?.userId && typeof rider.userId === 'object' ? rider.userId : null);
  const riderName = rider?.fullName || riderUser?.fullName || 'Rider not assigned';
  const riderPhone = rider?.phone || riderUser?.phone || '';
  const riderPhoto = rider?.profilePhoto || rider?.avatarUrl || riderUser?.avatarUrl || '';
  const riderVehicle = [rider?.vehicleBrand, rider?.vehicleModel].filter(Boolean).join(' ') || rider?.vehicleType || '—';
  const riderStatus = rider?.status;

  return (
    <div className="space-y-4">
      <button onClick={() => navigate('/pickups')} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> Back to Pickups
      </button>
      <PageHeader title={`Pickup ${pickup?.id ? pickup.id.slice(0, 8).toUpperCase() : id}`} subtitle="Manage pickup task" />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-foreground">Scan Parcels</h3>
            {isCompleted ? (
              <Badge variant="green">Completed</Badge>
            ) : (
              <Badge variant="blue">{collected} / {total} collected</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {originLockerBooking ? (
            <div className="rounded-xl border border-brand/30 bg-soft-green/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand">
                    <LockKeyhole className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      Collect from {originLockerBooking.locker?.name || 'origin locker'}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {originLockerBooking.locker?.address || originLockerBooking.locker?.city || 'Locker address'}
                    </p>
                    <p className="mt-1 text-xs font-medium text-foreground">
                      Compartment <span className="font-mono">{originLockerBooking.compartmentCode}</span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void refetchLockerBookings()}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </button>
              </div>

              {lockerCode ? (
                <div className="mt-4 rounded-xl border border-border bg-white p-4 text-center">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Locker code</p>
                  <p className="font-mono text-3xl font-bold tracking-[0.3em] text-brand">{lockerCode}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Enter this code on the locker display under <b>Courier access</b>. Then scan each parcel below.
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground">The code expires in 15 minutes and works once.</p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void requestLockerCode()}
                  disabled={lockerAuthorization.isPending}
                  className="mt-3 inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                >
                  <KeyRound className="h-4 w-4" />
                  {lockerAuthorization.isPending ? 'Generating…' : 'Generate locker code'}
                </button>
              )}
              {lockerError ? <p className="mt-2 text-xs text-red-600">{lockerError}</p> : null}
            </div>
          ) : null}

          <ScanInput
            onScan={handleScan}
            captureFrame
            defaultMode="barcode"
            disabled={isCompleted}
            busy={scanPickup.isPending}
            hints={{
              manual: 'Scan gun দিয়ে scan করুন, অথবা tracking number টাইপ করুন। Manual entry-তে photo হয় না — camera দিয়ে scan করলে photo automatic capture হবে।',
              barcode: isLockerPickup
                ? 'Open the locker with the courier code, then scan each parcel — the photo is captured automatically.'
                : `Scan each parcel from the ${isCustomerPickup ? 'sender' : 'merchant'} — the parcel photo is captured automatically and sent with the scan.`,
              qr: isLockerPickup
                ? 'Open the locker with the courier code, then scan the parcel QR — the photo is captured automatically.'
                : 'Scan the parcel QR code — the photo is captured automatically and sent with the scan.',
            }}
          />

          {!isCompleted && lastPhoto && (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-background p-2">
              <img src={lastPhoto} alt="Last captured parcel" className="h-14 w-14 rounded-md object-cover" />
              <div className="min-w-0">
                <p className="flex items-center gap-1 text-sm font-medium text-foreground">
                  <Camera className="h-4 w-4 text-primary" /> Photo captured automatically
                </p>
                <p className="text-xs text-muted-foreground">Saved with the pickup scan and GPS location.</p>
              </div>
            </div>
          )}

          {!isCompleted && (
            <>
              <div>
                <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                  <span>Pickup progress</span>
                  <span>{progress}%</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div className="h-full bg-green-500 rounded-full transition-all" style={{ width: `${progress}%` }} />
                </div>
              </div>

              {Array.isArray(items) && items.length > 0 && (
                <div className="divide-y divide-border rounded-lg border border-border">
                  {items.map((item: any, i: number) => {
                    const code = extractTrackingNumber(item.trackingNumber || '');
                    const isScanned = code
                      ? scannedCodes.includes(code) || item.status === 'PICKED_UP'
                      : false;
                    return (
                      <div key={item.id ?? i} className="flex items-center justify-between px-3 py-2.5">
                        <div className="flex items-center gap-2 min-w-0">
                          {isScanned ? (
                            <CheckCircle2 className="h-4 w-4 text-green-500 flex-shrink-0" />
                          ) : (
                            <Package className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                          )}
                          <span className="text-sm text-foreground truncate">{item.trackingNumber || 'Parcel'}</span>
                        </div>
                        {isScanned && <Badge variant="green">Scanned</Badge>}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-foreground">
              {isLockerPickup ? 'Locker Information' : isCustomerPickup ? 'Sender Information' : 'Merchant Information'}
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {isLockerPickup && <Badge variant="purple">Locker pickup</Badge>}
              {isCustomerPickup && <Badge variant="purple">Customer pickup</Badge>}
              {pickup?.status && <Badge variant="blue">{pickup.status.replace(/_/g, ' ')}</Badge>}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0 rounded-full bg-muted p-3">
              <User className="h-6 w-6 text-muted-foreground" />
            </div>
            <div className="min-w-0">
              <p className="break-words font-semibold text-foreground">{contactName}</p>
              <p className="text-sm text-muted-foreground">{contactPhone}</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-5 w-5 flex-shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">Pickup Address</p>
              <p className="break-words text-sm text-muted-foreground">{address}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {mapsUrl && (
                  <button
                    type="button"
                    onClick={() => openMapsUrl(mapsUrl)}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    <Navigation className="h-3.5 w-3.5 text-primary" />
                    Open map
                    <ExternalLink className="h-3 w-3 text-muted-foreground" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopyAddress()}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                >
                  <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                  Copy address
                </button>
                {contactPhone !== '—' && (
                  <a
                    href={`tel:${contactPhone}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent"
                  >
                    <Phone className="h-3.5 w-3.5 text-green-600" />
                    Call
                  </a>
                )}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-5 w-5 flex-shrink-0 text-muted-foreground" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">Time Slot</p>
              <p className="break-words text-sm text-muted-foreground">{timeSlot}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-foreground">Rider Information</h3>
            {riderStatus && (
              <Badge variant={riderStatus === 'ONLINE' ? 'green' : 'gray'}>
                {riderStatus.replace(/_/g, ' ')}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-3">
            {riderPhoto ? (
              <img
                src={riderPhoto}
                alt={riderName}
                className="h-14 w-14 flex-shrink-0 rounded-full border border-border object-cover"
              />
            ) : (
              <div className="flex-shrink-0 rounded-full bg-muted p-3">
                <User className="h-6 w-6 text-muted-foreground" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="truncate font-semibold text-foreground">{riderName}</p>
                {rider?.isVerified && <ShieldCheck className="h-4 w-4 flex-shrink-0 text-green-600" />}
              </div>
              <p className="text-sm text-muted-foreground">{riderPhone || 'Phone not available'}</p>
            </div>
          </div>

          {rider ? (
            <>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-muted-foreground">Vehicle</p>
                  <p className="flex items-center gap-1 font-medium text-foreground">
                    <Truck className="h-4 w-4 text-muted-foreground" />
                    {riderVehicle}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Vehicle No.</p>
                  <p className="font-medium text-foreground">{rider?.vehicleRegNo || '—'}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Rating</p>
                  <p className="flex items-center gap-1 font-medium text-foreground">
                    <Star className="h-4 w-4 text-amber-500" />
                    {Number(rider?.rating || 0).toFixed(1)}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Deliveries</p>
                  <p className="font-medium text-foreground">{rider?.totalDeliveries ?? 0}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">KYC</p>
                  <p className="font-medium text-foreground">{rider?.kycStatus?.replace(/_/g, ' ') || '—'}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Shift</p>
                  <p className="font-medium text-foreground">{rider?.shift?.replace(/_/g, ' ') || '—'}</p>
                </div>
              </div>
              {riderPhone && (
                <Button
                  variant="outline"
                  className="w-full"
                  icon={<Phone className="h-4 w-4" />}
                  onClick={() => { window.location.href = `tel:${riderPhone}`; }}
                >
                  Call Rider
                </Button>
              )}
            </>
          ) : (
            <p className="text-sm text-muted-foreground">No rider is assigned to this pickup yet.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">Items to Pickup</h3>
        </CardHeader>
        <CardContent>
          {Array.isArray(items) && items.length > 0 ? (
            <div className="divide-y divide-border">
              {items.map((item: any, i: number) => (
                <div key={item.id ?? i} className="flex items-center justify-between gap-2 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Package className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{item.trackingNumber || item.name || item.description || 'Item'}</p>
                      {item.weight && <p className="text-xs text-muted-foreground">{item.weight}</p>}
                    </div>
                  </div>
                  {item.qty && <Badge variant="blue">x{item.qty}</Badge>}
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-between py-3">
              <div className="flex items-center gap-3">
                <Package className="h-4 w-4 text-muted-foreground" />
                <p className="text-sm font-medium text-foreground">Parcels in this pickup</p>
              </div>
              <Badge variant="blue">x{itemCount}</Badge>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">Actions</h3>
        </CardHeader>
        <CardContent className="space-y-3">
          {!isCompleted && !allParcelsScanned && (
            <p className="text-xs text-amber-600">
              Scan all {total} parcel{total === 1 ? '' : 's'} above to enable completion.
            </p>
          )}
          <Button
            className="w-full"
            variant="success"
            icon={<ClipboardList className="h-4 w-4" />}
            loading={confirming}
            onClick={handleComplete}
            disabled={isCompleted || !allParcelsScanned}
          >
            Complete Pickup
          </Button>
          {['ASSIGNED', 'IN_PROGRESS', 'PICKED_UP'].includes(pickup?.status) && (
            <Button variant="danger" className="w-full" icon={<XCircle className="h-4 w-4" />} loading={confirming} onClick={handleCancel}>
              Cancel Pickup
            </Button>
          )}
          <Button
            variant="outline"
            className="w-full"
            icon={<Phone className="h-4 w-4" />}
            disabled={contactPhone === '—'}
            onClick={() => { if (contactPhone !== '—') window.location.href = `tel:${contactPhone}`; }}
          >
            {isCustomerPickup ? 'Call Customer' : 'Call Merchant'}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
