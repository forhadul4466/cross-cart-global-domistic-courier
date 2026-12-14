import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useMyDeliveries, useParcel, useAvailableDelivery, useDeliveryScan, useFailDelivery, useScheduleRedelivery, useRiderMe, useAssignDelivery, useRegenerateDeliveryOtp, useRiderParcelLockerBookings, useRiderLockerAuthorization } from '@crosscart/hooks';
import { PageHeader, Card, CardHeader, CardContent, Button, Badge, Spinner, Input, Select, EmptyState, toast } from '@crosscart/ui';
import { Package, MapPin, Phone, User, Camera, ChevronLeft, CheckCircle2, MapPinned, XCircle, ClipboardCheck, Banknote, Weight, RefreshCcw, LockKeyhole, KeyRound, Navigation, Copy, ExternalLink } from 'lucide-react';
import { buildMapsUrl, copyToClipboard, openMapsUrl } from '../lib/maps';
import ScanInput, { extractTrackingNumber, type ScanCapture } from '../components/ScanInput';
import { OtpKeypad } from '../components/OtpKeypad';
import { enqueueAction } from '../lib/offline-queue';

const DELIVERY_FAIL_REASONS = [
  { value: 'CUSTOMER_UNAVAILABLE', label: 'Customer unavailable' },
  { value: 'PHONE_UNREACHABLE', label: 'Phone unreachable' },
  { value: 'WRONG_ADDRESS', label: 'Wrong address' },
  { value: 'CUSTOMER_REFUSED', label: 'Customer refused' },
  { value: 'ADDRESS_CLOSED', label: 'Address closed' },
  { value: 'PAYMENT_ISSUE', label: 'Payment issue' },
  { value: 'OTHER', label: 'Other' },
];

const getCurrentPosition = (): Promise<{ latitude: number; longitude: number } | null> =>
  new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  });

const resizeImage = (file: File, maxSize = 900): Promise<string> =>  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas not supported'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.7));
      };
      img.onerror = () => reject(new Error('Could not read image'));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });

export default function DeliveryDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { data: deliveriesData, isLoading: deliveriesLoading } = useMyDeliveries({ limit: 100 });
  const { data: rider } = useRiderMe();
  // The id in the URL may be a delivery-assignment id (opened from "My
  // Deliveries") or a parcel id (opened from "Available Deliveries").
  const delivery = (deliveriesData?.data ?? []).find((d: any) => d.id === id || d.parcel?.id === id) ?? null;
  // The URL id is either a delivery-assignment id or a parcel id. The generic
  // parcel endpoint is rider-scoped to assigned parcels, so an unclaimed
  // parcel is loaded through the dedicated available-delivery endpoint.
  const assignedParcelId = delivery?.parcel?.id ?? '';
  const { data: parcelData, isLoading: parcelLoading, refetch: refetchParcel } = useParcel(assignedParcelId);
  const { data: availableParcel, isLoading: availableLoading } = useAvailableDelivery(!delivery && id ? id : '');
  const parcel = parcelData ?? delivery?.parcel ?? availableParcel ?? null;
  const scanDelivery = useDeliveryScan();
  const failDelivery = useFailDelivery();
  const scheduleRedelivery = useScheduleRedelivery();
  const assignDelivery = useAssignDelivery();
  const regenerateOtp = useRegenerateDeliveryOtp();

  const [scannedAtHub, setScannedAtHub] = useState(false);
  const [scannedAtDoor, setScannedAtDoor] = useState(false);
  const [lastBarcode, setLastBarcode] = useState('');
  const [photo, setPhoto] = useState('');
  const [otp, setOtp] = useState('');
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [failReason, setFailReason] = useState('CUSTOMER_UNAVAILABLE');
  const [failNote, setFailNote] = useState('');
  const [redeliveryDate, setRedeliveryDate] = useState('');
  const [lockerCode, setLockerCode] = useState('');
  const [lockerCodeError, setLockerCodeError] = useState('');

  const {
    data: lockerData,
    refetch: refetchLockerBookings,
  } = useRiderParcelLockerBookings(parcelData?.id || '');
  const lockerAuthorization = useRiderLockerAuthorization();
  const destinationLockerBooking = (lockerData?.bookings ?? []).find(
    (booking: any) => booking.direction === 'DESTINATION_PICKUP' && ['RESERVED', 'AWAITING_DROP', 'STORED'].includes(booking.status),
  );

  const requestDestinationLockerCode = async () => {
    if (!destinationLockerBooking) return;
    setLockerCodeError('');
    try {
      const result = await lockerAuthorization.mutateAsync(destinationLockerBooking.id);
      setLockerCode(result.code);
    } catch (err: any) {
      setLockerCodeError(err?.response?.data?.message || 'Failed to generate locker code');
    }
  };

  const currentStatus = delivery?.status || parcel?.status || '';
  const isLoading = deliveriesLoading || (!delivery && (parcelLoading || availableLoading));

  const captureLocation = async () => {
    const loc = await getCurrentPosition();
    if (loc) setLocation(loc);
    return loc;
  };

  const handleHubScan = async (raw: string, capture?: ScanCapture) => {
    const trackingNumber = extractTrackingNumber(raw);
    if (!trackingNumber) {
      toast.error('No valid barcode detected');
      return;
    }
    const hubPhoto = capture?.photo;
    if (!hubPhoto) {
      toast.error(
        'Scan with the camera',
        'The parcel photo is captured automatically at the moment the code is read.',
      );
      throw new Error('Scan with the camera so the parcel photo is captured automatically.');
    }
    const loc = await captureLocation();
    try {
      const result = await scanDelivery.mutateAsync({ barcode: trackingNumber, photo: hubPhoto, latitude: loc?.latitude, longitude: loc?.longitude });
      setLastBarcode(trackingNumber);
      if (result?.phase === 'out_for_delivery') {
        setScannedAtHub(true);
        toast.success(result?.message || 'Parcel scanned at hub');
      } else {
        toast.success(result?.message || 'Parcel scanned');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to scan parcel');
      throw err;
    }
  };

  const handleDoorScan = async (raw: string, capture?: ScanCapture) => {
    const trackingNumber = extractTrackingNumber(raw);
    if (!trackingNumber) {
      toast.error('No valid barcode detected');
      return;
    }
    const doorPhoto = capture?.photo;
    if (!doorPhoto) {
      toast.error(
        'Scan with the camera',
        'The parcel photo is captured automatically at the moment the code is read.',
      );
      throw new Error('Scan with the camera so the parcel photo is captured automatically.');
    }
    const loc = await captureLocation();
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLastBarcode(trackingNumber);
      setLocation(loc);
      setPhoto(doorPhoto);
      setScannedAtDoor(true);
      enqueueAction({
        type: 'scan',
        payload: { barcode: trackingNumber, photo: doorPhoto, latitude: loc?.latitude, longitude: loc?.longitude },
      });
      toast.info('Doorstep scan saved offline', 'It will be synced when you are back online.');
      return;
    }
    try {
      const result = await scanDelivery.mutateAsync({
        barcode: trackingNumber,
        photo: doorPhoto,
        latitude: loc?.latitude,
        longitude: loc?.longitude,
      });
      setLastBarcode(trackingNumber);
      setLocation(loc);
      setPhoto(doorPhoto);
      setScannedAtDoor(true);
      toast.success(result?.message || 'Parcel matched at the doorstep');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to scan parcel');
      throw err;
    }
  };

  const handleRegenerateOtp = async () => {
    if (!delivery?.id) {
      toast.error('Delivery assignment not found');
      return;
    }
    try {
      await regenerateOtp.mutateAsync(delivery.id);
      toast.success('A new OTP has been sent to the recipient');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to resend OTP');
    }
  };

  const handleConfirm = async () => {
    const trackingNumber = lastBarcode || extractTrackingNumber(parcel?.trackingNumber || '');
    if (!trackingNumber) {
      toast.error('Scan the parcel at the doorstep first');
      return;
    }
    if (!photo) {
      toast.error('Please attach a delivery photo');
      return;
    }
    if (!otp.trim()) {
      toast.error('Enter the recipient OTP to confirm delivery');
      return;
    }
    const loc = location || (await captureLocation());
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueAction({
        type: 'confirm',
        payload: {
          barcode: trackingNumber,
          otp: otp.trim(),
          photo,
          latitude: loc?.latitude,
          longitude: loc?.longitude,
        },
      });
      toast.info('Delivery confirmation saved offline', 'It will be submitted automatically when you are back online.');
      navigate('/deliveries');
      return;
    }
    try {
      const result = await scanDelivery.mutateAsync({
        barcode: trackingNumber,
        otp: otp || undefined,
        photo,
        latitude: loc?.latitude,
        longitude: loc?.longitude,
        confirm: true,
      });
      toast.success(result?.message || 'Delivery confirmed');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to confirm delivery');
    }
  };

  const handleFail = async () => {
    if (!delivery?.id) {
      toast.error('Delivery assignment not found');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueAction({
        type: 'fail',
        payload: { assignmentId: delivery.id, data: { reason: failReason, note: failNote || undefined } },
      });
      setFailNote('');
      toast.info('Failure saved offline', 'It will be submitted when you are back online.');
      return;
    }
    try {
      await failDelivery.mutateAsync({ id: delivery.id, reason: failReason, note: failNote || undefined });
      setFailNote('');
      toast.success('Delivery marked as failed');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to update delivery');
    }
  };

  const handleRedeliver = async () => {
    if (!delivery?.id) {
      toast.error('Delivery assignment not found');
      return;
    }
    if (!redeliveryDate) {
      toast.error('Please choose a redelivery date');
      return;
    }
    try {
      await scheduleRedelivery.mutateAsync({ id: delivery.id, scheduledDate: redeliveryDate });
      toast.success('Redelivery scheduled');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to schedule redelivery');
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImage(file);
      setPhoto(dataUrl);
    } catch {
      toast.error('Failed to read image');
    }
  };

  const handleAccept = async () => {
    const parcelId = parcel?.id;
    if (!parcelId) {
      toast.error('Parcel not found');
      return;
    }
    if (!rider?.id) {
      toast.error('No rider profile found for your account');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      enqueueAction({ type: 'assign', payload: { parcelIds: [parcelId], riderId: rider.id } });
      toast.info('Saved offline', 'This delivery will be accepted automatically when you are back online.');
      return;
    }
    try {
      await assignDelivery.mutateAsync({ parcelIds: [parcelId], riderId: rider.id });
      toast.success('Delivery accepted — start the hub scan below');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to accept delivery');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!delivery && !parcel) {
    return (
      <div className="space-y-4">
        <button onClick={() => navigate('/deliveries/available')} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ChevronLeft className="h-4 w-4" /> Back to Available Deliveries
        </button>
        <EmptyState
          title="Delivery not found"
          description="This delivery may have been removed or is no longer available."
          action={<Button variant="primary" onClick={() => navigate('/deliveries/available')}>Back to Available Deliveries</Button>}
        />
      </div>
    );
  }

  const recipientName = delivery?.recipientName || parcel?.recipientName || 'Recipient';
  const recipientPhone = delivery?.recipientPhone || parcel?.recipientPhone || '—';
  const recipientAddress =
    [delivery?.recipientAddress || parcel?.recipientAddress, delivery?.recipientArea || parcel?.recipientArea, delivery?.recipientDistrict || parcel?.recipientDistrict, delivery?.recipientCity || parcel?.recipientCity]
      .filter(Boolean)
      .join(', ') || 'No address on file';
  const mapsUrl = buildMapsUrl(
    delivery?.recipientLatitude ?? parcel?.recipientLatitude ?? delivery?.latitude ?? parcel?.latitude,
    delivery?.recipientLongitude ?? parcel?.recipientLongitude ?? delivery?.longitude ?? parcel?.longitude,
    recipientAddress,
  );
  const handleCopyAddress = async () => {
    if (await copyToClipboard(recipientAddress)) toast.success('Address copied');
    else toast.error('Could not copy the address');
  };
  const trackingNumber = delivery?.trackingNumber || parcel?.trackingNumber || (delivery?.parcel?.trackingNumber ?? id);
  const codAmount = Number(parcel?.codAmount ?? delivery?.codAmount ?? 0);
  const weight = parcel?.weight ?? delivery?.weight;
  const priority = parcel?.priority || delivery?.priority || 'STANDARD';
  const isAssigned = currentStatus === 'ASSIGNED';
  const isInTransit = currentStatus === 'IN_TRANSIT';
  const isDelivered = currentStatus === 'DELIVERED';
  const parcelAtLocker = parcel?.status === 'AT_DESTINATION_LOCKER';
  const isAtLocker = currentStatus === 'AT_DESTINATION_LOCKER' || parcelAtLocker;
  const isFailed = currentStatus === 'FAILED' || currentStatus === 'FAILED_DELIVERY';
  const usesDestinationLocker = Boolean(destinationLockerBooking);

  // A parcel with no assignment for this rider can still be opened from the
  // "Available Deliveries" list. It may be free to claim or already taken.
  // A failed parcel without an active assignment can be claimed for a reattempt.
  const isAvailable = !delivery && Boolean(parcel) && !isDelivered;
  const assignedToOther = Boolean(
    parcel?.deliveryAssignedTo
      && parcel?.assignedToMe !== true
      && (!rider?.id || String(parcel.deliveryAssignedTo) !== String(rider.id)),
  );

  return (
    <div className="space-y-4">
      <button onClick={() => navigate(delivery ? '/deliveries' : '/deliveries/available')} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeft className="h-4 w-4" /> {delivery ? 'Back to My Deliveries' : 'Back to Available Deliveries'}
      </button>
      <PageHeader
        title="Delivery Details"
        subtitle={`Tracking ${trackingNumber}`}
      />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-foreground">Customer Information</h3>
            <div className="flex flex-wrap items-center gap-2">
              {priority !== 'STANDARD' && <Badge variant="red">{priority.replace(/_/g, ' ')}</Badge>}
              <Badge variant="blue">{currentStatus ? currentStatus.replace(/_/g, ' ') : '—'}</Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex-shrink-0 rounded-full bg-muted p-3">
              <User className="h-6 w-6 text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="break-words font-semibold text-foreground">{recipientName}</p>
              <p className="text-sm text-muted-foreground">{recipientPhone}</p>
            </div>
            {recipientPhone && recipientPhone !== '—' && (
              <Button
                size="sm"
                variant="outline"
                className="flex-shrink-0"
                icon={<Phone className="h-4 w-4" />}
                onClick={() => { window.location.href = `tel:${recipientPhone}`; }}
              >
                Call
              </Button>
            )}
          </div>
          <div className="flex items-start gap-3">
            <MapPin className="mt-0.5 h-5 w-5 flex-shrink-0 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">Delivery Address</p>
              <p className="break-words text-sm text-muted-foreground">{recipientAddress}</p>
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
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-border p-3 text-sm">
            <div className="min-w-0">
              <p className="text-muted-foreground">Tracking No.</p>
              <p className="break-all font-mono font-medium text-foreground">{trackingNumber}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Weight</p>
              <p className="flex items-center gap-1 font-medium text-foreground">
                <Weight className="h-4 w-4 text-muted-foreground" />{weight ? `${weight} kg` : '—'}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Collect on Delivery</p>
              <p className="flex items-center gap-1 font-medium text-foreground">
                <Banknote className="h-4 w-4 text-green-600" />৳{codAmount.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Payment</p>
              <p className="font-medium text-foreground">{codAmount > 0 ? 'Cash on delivery' : 'Prepaid'}</p>
            </div>
          </div>
          {(parcel?.senderName || parcel?.senderAddress) && (
            <div className="flex items-start gap-3">
              <Package className="mt-0.5 h-5 w-5 flex-shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Pickup From</p>
                <p className="break-words text-sm text-muted-foreground">
                  {[parcel?.senderName, parcel?.senderAddress].filter(Boolean).join(' · ')}
                </p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {isAvailable && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-foreground">Available Delivery</h3>
              <Badge variant="yellow">Unclaimed</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {assignedToOther ? (
              <div className="flex items-center gap-2 text-sm text-amber-600">
                <XCircle className="h-5 w-5" /> This delivery is already assigned to another rider.
              </div>
            ) : (
              <>
                <p className="text-sm text-muted-foreground">
                  Review the customer details above, then accept this delivery to start the delivery workflow.
                </p>
                <Button
                  className="w-full"
                  variant="primary"
                  icon={<ClipboardCheck className="h-4 w-4" />}
                  loading={assignDelivery.isPending}
                  disabled={!rider?.id}
                  onClick={handleAccept}
                >
                  Accept Delivery
                </Button>
                {!rider?.id && (
                  <p className="text-xs text-red-500">No rider profile is linked to your account.</p>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}

      {!isAvailable && (
      <Card>
        <CardHeader>
          <h3 className="text-lg font-semibold text-foreground">Delivery Workflow</h3>
        </CardHeader>
        <CardContent className="space-y-4">
          {isAssigned && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                <b>Step 1 — Hub scan:</b> Scan the parcel barcode at the hub to add <b>Out for Delivery</b> to the parcel timeline. The parcel photo is captured automatically.
              </p>
              {scannedAtHub ? (
                <div className="flex items-center gap-2 text-sm text-green-600 font-medium">
                  <CheckCircle2 className="h-5 w-5" /> Scanned at hub — parcel is now Out for Delivery.
                </div>
              ) : (
                <ScanInput
                  onScan={handleHubScan}
                  captureFrame
                  defaultMode="barcode"
                  busy={scanDelivery.isPending}
                  hints={{
                    manual: 'Scan gun দিয়ে scan করুন, অথবা tracking number টাইপ করুন। Manual entry-তে photo হয় না — camera দিয়ে scan করলে photo automatic capture হবে।',
                    barcode: 'Scan the parcel label — its photo is captured automatically and stored with the hub scan point.',
                    qr: 'Scan the parcel QR code — its photo is captured automatically and stored with the hub scan point.',
                  }}
                />
              )}
            </div>
          )}

          {isInTransit && usesDestinationLocker ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm text-green-600 font-medium">
                <CheckCircle2 className="h-5 w-5" /> Scanned at hub — Out for Delivery
              </div>
              <div className="rounded-xl border border-brand/30 bg-soft-green/60 p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-brand">
                    <LockKeyhole className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">
                      Destination locker: {destinationLockerBooking?.locker?.name || 'Locker'}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {destinationLockerBooking?.locker?.address || destinationLockerBooking?.locker?.city || ''}
                    </p>
                    <p className="mt-1 text-xs font-medium text-foreground">
                      Compartment <span className="font-mono">{destinationLockerBooking?.compartmentCode}</span>
                    </p>
                  </div>
                </div>

                {destinationLockerBooking?.status === 'STORED' || parcelAtLocker ? (
                  <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                    <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" /> Parcel stored in locker</p>
                    <p className="mt-1 text-xs">Pickup PIN sent to the recipient and the sender.</p>
                    <button
                      type="button"
                      onClick={() => { void refetchLockerBookings(); void refetchParcel(); }}
                      className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline"
                    >
                      <RefreshCcw className="h-3.5 w-3.5" /> Refresh status
                    </button>
                  </div>
                ) : lockerCode ? (
                  <div className="mt-4 rounded-xl border border-border bg-white p-4 text-center">
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Locker code</p>
                    <p className="font-mono text-3xl font-bold tracking-[0.3em] text-brand">{lockerCode}</p>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Enter this code on the locker display under <b>Courier access</b>. The parcel is stored and the PIN is sent to the recipient and sender.
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void requestDestinationLockerCode()}
                    disabled={lockerAuthorization.isPending}
                    className="mt-3 inline-flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    <KeyRound className="h-4 w-4" />
                    {lockerAuthorization.isPending ? 'Generating…' : 'Generate locker code'}
                  </button>
                )}
                {lockerCodeError ? <p className="mt-2 text-xs text-red-600">{lockerCodeError}</p> : null}
                <button
                  type="button"
                  onClick={() => { void refetchLockerBookings(); void refetchParcel(); }}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                >
                  <RefreshCcw className="h-3.5 w-3.5" /> Refresh locker status
                </button>
              </div>
            </div>
          ) : isInTransit && !usesDestinationLocker ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm text-green-600 font-medium">
                <CheckCircle2 className="h-5 w-5" /> Scanned at hub — Out for Delivery
              </div>
              <p className="text-sm text-muted-foreground">
                <b>Step 2 — Doorstep scan:</b> At the customer's door, scan the parcel barcode again. The photo and GPS location are captured automatically.
              </p>
              {!scannedAtDoor ? (
                <ScanInput
                  onScan={handleDoorScan}
                  captureFrame
                  defaultMode="barcode"
                  busy={scanDelivery.isPending}
                  hints={{
                    manual: 'Scan gun দিয়ে scan করুন, অথবা tracking number টাইপ করুন। Manual entry-তে photo হয় না — camera দিয়ে scan করলে photo automatic capture হবে।',
                    barcode: "Scan the parcel at the customer's doorstep — its photo is captured automatically with GPS.",
                    qr: "Scan the parcel QR code at the customer's doorstep — its photo is captured automatically with GPS.",
                  }}
                />
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-sm text-green-600 font-medium">
                    <CheckCircle2 className="h-5 w-5" /> Doorstep scan matched
                  </div>

                  <div>
                    <p className="text-sm font-medium text-foreground mb-1">Delivery Photo</p>
                    {photo ? (
                      <div className="flex items-start gap-3">
                        <img src={photo} alt="Delivery proof" className="h-24 w-24 rounded-lg object-cover border border-border" />
                        <label className="cursor-pointer text-xs text-primary hover:underline flex items-center gap-1 mt-1">
                          <Camera className="h-3 w-3" /> Retake
                          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoChange} />
                        </label>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center h-28 border-2 border-dashed border-border rounded-lg cursor-pointer hover:border-primary transition-colors">
                        <Camera className="h-6 w-6 text-muted-foreground mb-1" />
                        <span className="text-sm text-muted-foreground">Take photo or upload</span>
                        <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoChange} />
                      </label>
                    )}
                  </div>

                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <MapPinned className="h-4 w-4 text-muted-foreground" />
                    {location ? (
                      <span>Parcel location captured: {location.latitude.toFixed(6)}, {location.longitude.toFixed(6)}</span>
                    ) : (
                      <span>Parcel location will be captured automatically on confirm.</span>
                    )}
                  </div>

                  <div className="max-w-lg">
                    <OtpKeypad
                      value={otp}
                      onChange={setOtp}
                      onResend={handleRegenerateOtp}
                      resending={regenerateOtp.isPending}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    The recipient receives the code by SMS. If it expired or never arrived, resend before confirming.
                  </p>

                  <Button className="w-full sm:w-auto" variant="success" icon={<CheckCircle2 className="h-4 w-4" />} loading={scanDelivery.isPending} onClick={handleConfirm}>
                    Confirm Delivery
                  </Button>
                </div>
              )}
            </div>
          ) : null}

          {isDelivered && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm text-green-600 font-medium">
                <CheckCircle2 className="h-5 w-5" /> Delivered successfully
              </div>
              {parcel?.deliveryPhoto && (
                <img src={parcel.deliveryPhoto} alt="Proof of delivery" className="h-auto w-full max-w-sm rounded-lg border border-border" />
              )}
              {parcel?.deliveryLocation && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <MapPinned className="h-3 w-3" /> Delivered at {parcel.deliveryLocation}
                </p>
              )}
            </div>
          )}

          {isFailed && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">This delivery failed. Choose a date to reschedule a redelivery.</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-w-lg">
                <Input
                  label="Redelivery Date"
                  type="date"
                  value={redeliveryDate}
                  onChange={(e) => setRedeliveryDate(e.target.value)}
                />
              </div>
              <Button className="w-full sm:w-auto" size="sm" icon={<Package className="h-4 w-4" />} loading={scheduleRedelivery.isPending} onClick={handleRedeliver}>
                Schedule Redelivery
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {(isAssigned || isInTransit) && (
        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Update Status</h3>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid max-w-lg grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Failure Reason"
                value={failReason}
                onChange={(e) => setFailReason(e.target.value)}
                options={DELIVERY_FAIL_REASONS}
                placeholder=""
              />
              <Input
                label="Note (optional)"
                placeholder="e.g. recipient asked to retry tomorrow"
                value={failNote}
                onChange={(e) => setFailNote(e.target.value)}
              />
            </div>
            <Button
              variant="danger"
              className="w-full sm:w-auto"
              icon={<XCircle className="h-4 w-4" />}
              loading={failDelivery.isPending}
              onClick={handleFail}
            >
              Mark Failed
            </Button>
          </CardContent>
        </Card>
      )}

      {isDelivered && (
        <Card>
          <CardContent className="space-y-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-green-600" />
              <p className="text-sm text-foreground">Delivery completed and added to the parcel timeline.</p>
            </div>
            <Button variant="outline" icon={<Phone className="h-4 w-4" />} onClick={() => navigate('/deliveries')}>
              Back to My Deliveries
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
