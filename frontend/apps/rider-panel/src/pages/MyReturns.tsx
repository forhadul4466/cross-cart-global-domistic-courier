import React, { useMemo, useState } from 'react';
import { useReturns, useScanReturn } from '@crosscart/hooks';
import {
  PageHeader, Card, CardContent, Badge, Button, Input, Modal, Select, Spinner, EmptyState, toast,
} from '@crosscart/ui';
import { CheckCircle2, MapPin, PackageCheck, RotateCcw, ScanLine } from 'lucide-react';

interface ReturnRow {
  id: string;
  status: string;
  reason?: string;
  description?: string;
  returnAddress?: string;
  returnCity?: string;
  returnDistrict?: string;
  latitude?: number;
  longitude?: number;
  createdAt?: string;
  returnedAt?: string;
  parcel?: { id?: string; trackingNumber?: string; recipientName?: string; recipientPhone?: string } | null;
  merchant?: { companyName?: string; phone?: string } | null;
}

const STATUS_VARIANT: Record<string, string> = {
  PENDING: 'yellow',
  APPROVED: 'blue',
  ASSIGNED: 'purple',
  COMPLETED: 'green',
  CANCELLED: 'gray',
  REJECTED: 'red',
};

export default function MyReturns() {
  const [status, setStatus] = useState('ASSIGNED');
  const { data, isLoading, isError, refetch } = useReturns({
    limit: 100,
    ...(status ? { status } : {}),
  });
  const scanReturn = useScanReturn();

  const [target, setTarget] = useState<ReturnRow | null>(null);
  const [barcode, setBarcode] = useState('');
  const [coords, setCoords] = useState<{ latitude?: number; longitude?: number }>({});
  const [locating, setLocating] = useState(false);

  const returns: ReturnRow[] = data?.data ?? [];
  const counts = useMemo(() => {
    return returns.reduce(
      (acc, row) => {
        if (row.status === 'ASSIGNED') acc.assigned += 1;
        if (row.status === 'COMPLETED') acc.completed += 1;
        return acc;
      },
      { assigned: 0, completed: 0 },
    );
  }, [returns]);

  const openScan = (row: ReturnRow) => {
    setTarget(row);
    setBarcode(row.parcel?.trackingNumber || '');
    setCoords({});
  };

  const captureLocation = () => {
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported on this device');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        setLocating(false);
        toast.success('Location captured');
      },
      (error) => {
        setLocating(false);
        toast.error(error.message || 'Could not capture your location');
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const handleScan = async () => {
    if (!target) return;
    if (!barcode.trim()) {
      toast.error('Enter or scan the parcel barcode');
      return;
    }
    const needsLocation = Number(target.latitude) && Number(target.longitude);
    if (needsLocation && (!coords.latitude || !coords.longitude)) {
      toast.error('This return has a geo-fence. Capture your location first.');
      return;
    }
    try {
      await scanReturn.mutateAsync({
        id: target.id,
        barcode: barcode.trim(),
        ...(coords.latitude ? { latitude: coords.latitude, longitude: coords.longitude } : {}),
      });
      toast.success('Return completed — parcel marked as returned');
      setTarget(null);
      refetch();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to complete return');
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="My Returns"
        subtitle="Collect returned parcels and scan them back to the merchant"
      />

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2 text-xs">
          <Badge variant="purple">Assigned on this list: {counts.assigned}</Badge>
          <Badge variant="green">Completed on this list: {counts.completed}</Badge>
        </div>
        <Select value={status} onChange={(event) => setStatus(event.target.value)} className="w-full sm:w-52">
          <option value="ASSIGNED">Assigned</option>
          <option value="COMPLETED">Completed</option>
          <option value="">All returns</option>
        </Select>
      </div>

      {isError ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="text-sm text-muted-foreground">Could not load your returns.</p>
            <Button variant="outline" onClick={() => refetch()}>Retry</Button>
          </CardContent>
        </Card>
      ) : returns.length === 0 ? (
        <EmptyState
          icon={<RotateCcw className="h-12 w-12" />}
          title="No returns here"
          description="When a hub assigns a return to you it will appear on this page."
        />
      ) : (
        <div className="space-y-3">
          {returns.map((row) => {
            const canComplete = row.status === 'ASSIGNED';
            return (
              <Card key={row.id}>
                <CardContent className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="flex-shrink-0 rounded-lg bg-muted p-2">
                        <PackageCheck className="h-5 w-5 text-primary" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {row.parcel?.trackingNumber || 'Return request'}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {row.parcel?.recipientName || 'Recipient'} · {row.merchant?.companyName || 'Merchant'}
                        </p>
                        <div className="mt-1 flex items-start gap-1 text-xs text-muted-foreground">
                          <MapPin className="mt-0.5 h-3 w-3 flex-shrink-0 text-muted-foreground" />
                          <span>
                            {[row.returnAddress, row.returnCity, row.returnDistrict].filter(Boolean).join(', ') || 'No return address'}
                          </span>
                        </div>
                      </div>
                    </div>
                    <Badge variant={(STATUS_VARIANT[row.status] || 'gray') as any}>{row.status}</Badge>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
                    <p className="text-xs text-muted-foreground">
                      Reason: {row.reason || '—'}
                      {row.status === 'COMPLETED' && row.returnedAt
                        ? ` · Returned ${new Date(row.returnedAt).toLocaleString()}`
                        : ''}
                    </p>
                    {canComplete ? (
                      <Button size="sm" icon={<ScanLine className="h-4 w-4" />} onClick={() => openScan(row)}>
                        Scan & Complete
                      </Button>
                    ) : row.status === 'COMPLETED' ? (
                      <span className="flex items-center gap-1 text-xs font-medium text-green-700">
                        <CheckCircle2 className="h-4 w-4" /> Completed
                      </span>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={!!target}
        onClose={() => setTarget(null)}
        title="Complete Return"
        description={target ? `${target.parcel?.trackingNumber || target.id} — scan the parcel barcode at the return location` : ''}
        footer={
          <>
            <Button variant="outline" onClick={() => setTarget(null)}>Cancel</Button>
            <Button
              variant="success"
              icon={<CheckCircle2 className="h-4 w-4" />}
              isLoading={scanReturn.isPending}
              onClick={handleScan}
            >
              Confirm Return
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Parcel barcode *"
            value={barcode}
            onChange={(event) => setBarcode(event.target.value)}
            placeholder="Tracking number from the label"
            autoFocus
          />
          <div className="rounded-lg border border-border bg-muted/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-foreground">Current location</p>
                <p className="text-xs text-muted-foreground">
                  {coords.latitude && coords.longitude
                    ? `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
                    : 'Required when the return has a geo-fence (500m).'}
                </p>
              </div>
              <Button size="sm" variant="outline" icon={<MapPin className="h-4 w-4" />} isLoading={locating} onClick={captureLocation}>
                Capture
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Scanning marks the parcel as RETURNED and closes the return request. This cannot be undone.
          </p>
        </div>
      </Modal>
    </div>
  );
}
