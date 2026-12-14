import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { deliveriesApi, ridersApi } from '@crosscart/api-client';
import { DataTable, Button, PageHeader, Card, Select, Modal, Badge, Input, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { Plus, Truck, PlayCircle, CheckCircle2, XCircle, ShieldCheck, RotateCcw } from 'lucide-react';
import { format } from 'date-fns';

const getErrMsg = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;

const columnHelper = createColumnHelper<any>();

const deliveryStatusConfig: Record<string, { label: string; variant: 'blue' | 'amber' | 'green' | 'red' | 'gray' }> = {
  ASSIGNED: { label: 'Assigned', variant: 'blue' },
  IN_TRANSIT: { label: 'In Transit', variant: 'amber' },
  DELIVERED: { label: 'Delivered', variant: 'green' },
  FAILED: { label: 'Failed', variant: 'red' },
};

const statusOptions = [
  { value: '', label: 'All Statuses' },
  { value: 'ASSIGNED', label: 'Assigned' },
  { value: 'IN_TRANSIT', label: 'In Transit' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'FAILED', label: 'Failed' },
];

export default function Deliveries() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [showAssign, setShowAssign] = useState(false);
  const [parcelIds, setParcelIds] = useState('');
  const [riderId, setRiderId] = useState('');
  const [confirming, setConfirming] = useState<any>(null);
  const [failing, setFailing] = useState<any>(null);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [verifying, setVerifying] = useState<any>(null);
  const [otp, setOtp] = useState('');
  const [redelivering, setRedelivering] = useState<any>(null);
  const [scheduledDate, setScheduledDate] = useState('');
  const [timeSlot, setTimeSlot] = useState('');

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['deliveries'] });
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['deliveries', page, status],
    queryFn: () => deliveriesApi.listByHub({ page, limit: 20, status: status || undefined }),
  });
  const deliveries = data?.data ?? [];

  const { data: ridersData } = useQuery({
    queryKey: ['riders-options'],
    queryFn: () => ridersApi.list({ page: 1, limit: 100 }),
  });
  const riders = ridersData?.data ?? [];

  const assignMutation = useMutation({
    mutationFn: (payload: { parcelIds: string[]; riderId: string }) => deliveriesApi.assign(payload),
    onSuccess: () => { toast({ title: 'Delivery assigned successfully — parcels set to Out for Delivery', type: 'success' }); setShowAssign(false); setParcelIds(''); setRiderId(''); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to assign delivery'), type: 'error' }),
  });

  const startMutation = useMutation({
    mutationFn: (id: string) => deliveriesApi.start(id),
    onSuccess: () => { toast({ title: 'Delivery started', type: 'success' }); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to start delivery'), type: 'error' }),
  });

  const confirmMutation = useMutation({
    mutationFn: (payload: { id: string; note?: string }) => deliveriesApi.confirm(payload.id, { note: payload.note }),
    onSuccess: () => { toast({ title: 'Delivery confirmed', type: 'success' }); setConfirming(null); setNote(''); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to confirm delivery'), type: 'error' }),
  });

  const failMutation = useMutation({
    mutationFn: (payload: { id: string; reason: string }) => deliveriesApi.fail(payload.id, { reason: payload.reason }),
    onSuccess: () => { toast({ title: 'Delivery marked as failed', type: 'success' }); setFailing(null); setReason(''); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to mark delivery failed'), type: 'error' }),
  });

  const verifyOtpMutation = useMutation({
    mutationFn: (payload: { id: string; otp: string }) => deliveriesApi.verifyOtp(payload.id, { otp: payload.otp }),
    onSuccess: (res: any) => {
      const verified = res?.verified;
      toast({ title: verified ? 'OTP verified' : 'OTP verification failed', type: verified ? 'success' : 'error' });
      if (verified) { setVerifying(null); setOtp(''); invalidate(); }
    },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to verify OTP'), type: 'error' }),
  });

  const redeliverMutation = useMutation({
    mutationFn: (payload: { id: string; scheduledDate: string; timeSlot?: string }) => deliveriesApi.redeliver(payload.id, { scheduledDate: payload.scheduledDate, timeSlot: payload.timeSlot || undefined }),
    onSuccess: () => { toast({ title: 'Redelivery scheduled', type: 'success' }); setRedelivering(null); setScheduledDate(''); setTimeSlot(''); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to schedule redelivery'), type: 'error' }),
  });

  const handleVerifyOtp = () => {
    if (!otp.trim()) { toast({ title: 'OTP is required', type: 'error' }); return; }
    verifyOtpMutation.mutate({ id: verifying.id, otp: otp.trim() });
  };

  const handleAssign = () => {
    const ids = parcelIds.split(',').map((s) => s.trim()).filter(Boolean);
    if (!ids.length || !riderId) {
      toast({ title: 'Parcel IDs and rider are required', type: 'error' });
      return;
    }
    assignMutation.mutate({ parcelIds: ids, riderId });
  };

  const columns = useMemo(() => [
    columnHelper.accessor('id', { header: 'Assignment', cell: (info) => (
      <span className="font-mono text-xs text-muted-foreground">{String(info.getValue()).slice(0, 13)}…</span>
    )}),
    columnHelper.accessor('parcel.trackingNumber', { header: 'Tracking #', cell: (info) => (
      <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
    )}),
    columnHelper.accessor('parcel.recipientName', { header: 'Recipient', cell: (info) => {
      const row = info.row.original;
      return (
        <div>
          <p className="font-medium text-foreground">{row.parcel?.recipientName || '—'}</p>
          <p className="text-xs text-muted-foreground">{row.parcel?.recipientPhone}</p>
        </div>
      );
    }}),
    columnHelper.accessor('parcel.codAmount', { header: 'COD', cell: (info) => info.getValue() ? `৳${info.getValue()}` : '—' }),
    columnHelper.accessor('rider.phone', { header: 'Rider', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('status', { header: 'Status', cell: (info) => {
      const conf = deliveryStatusConfig[info.getValue()] || { label: info.getValue(), variant: 'gray' as const };
      return <Badge variant={conf.variant}>{conf.label}</Badge>;
    }}),
    columnHelper.accessor('createdAt', { header: 'Assigned At', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy h:mm a') : '—' }),
    columnHelper.display({ id: 'actions', header: 'Actions', cell: (info) => {
      const row = info.row.original;
      const st = row.status;
      return (
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          {st === 'ASSIGNED' && (
            <Button variant="ghost" size="xs" icon={<PlayCircle className="h-4 w-4 text-warning" />} title="Start Delivery"
              isLoading={startMutation.isPending && startMutation.variables === row.id} onClick={() => startMutation.mutate(row.id)} />
          )}
          {(st === 'ASSIGNED' || st === 'IN_TRANSIT') && (
            <>
              <Button variant="ghost" size="xs" icon={<ShieldCheck className="h-4 w-4 text-primary" />} title="Verify OTP" onClick={() => { setVerifying(row); setOtp(''); }} />
              <Button variant="ghost" size="xs" icon={<CheckCircle2 className="h-4 w-4 text-success" />} title="Confirm Delivered" onClick={() => { setConfirming(row); setNote(''); }} />
              <Button variant="ghost" size="xs" icon={<XCircle className="h-4 w-4 text-destructive" />} title="Mark Failed" onClick={() => { setFailing(row); setReason(''); }} />
            </>
          )}
          {st === 'FAILED' && (
            <Button variant="ghost" size="xs" icon={<RotateCcw className="h-4 w-4 text-warning" />} title="Schedule Redelivery" onClick={() => { setRedelivering(row); setScheduledDate(''); setTimeSlot(''); }} />
          )}
        </div>
      );
    }}),
  ], [startMutation.isPending]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Deliveries"
        subtitle="Assign, track and manage all delivery assignments"
        actions={
          <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setShowAssign(true)}>
            Assign Delivery
          </Button>
        }
      />

      <DataTable
        columns={columns}
        data={deliveries}
        isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        emptyMessage="No delivery assignments found"
        onRowClick={(row) => navigate(`/deliveries/${row.id}`)}
        toolbar={
          <div className="w-full sm:w-48">
            <Select
              aria-label="Filter deliveries by status"
              placeholder="Filter by status"
              options={statusOptions}
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            />
          </div>
        }
      />

      <Modal open={showAssign} onClose={() => setShowAssign(false)} title="Assign Delivery" size="md">
        <div className="space-y-4">
          <Input
            label="Parcel IDs (comma separated) *"
            value={parcelIds}
            onChange={(e) => setParcelIds(e.target.value)}
            placeholder="Internal parcel IDs (24-char object IDs)"
          />
          <p className="text-xs text-muted-foreground">Open a parcel on the Parcels page to copy its ID; the API expects internal parcel IDs, not tracking numbers.</p>
          <Select
            label="Rider *"
            placeholder="Select a rider"
            options={riders.map((r: any) => ({ value: r.id, label: [r?.user?.fullName, r?.phone].filter(Boolean).join(' — ') || r.id }))}
            value={riderId}
            onChange={(e) => setRiderId(e.target.value)}
          />
          {riders.length === 0 && <p className="text-xs text-muted-foreground">No riders available.</p>}
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setShowAssign(false)}>Cancel</Button>
            <Button variant="primary" icon={<Truck className="h-4 w-4" />} onClick={handleAssign} isLoading={assignMutation.isPending}>
              Assign
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!confirming} onClose={() => setConfirming(null)} title="Confirm Delivery" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Confirm delivery for <span className="font-mono font-medium text-primary">{confirming?.parcel?.trackingNumber}</span> to{' '}
            <span className="font-medium">{confirming?.parcel?.recipientName}</span>?
          </p>
          <Input label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Delivery note" />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setConfirming(null)}>Cancel</Button>
            <Button variant="success" icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => confirming && confirmMutation.mutate({ id: confirming.id, note })} isLoading={confirmMutation.isPending}>
              Confirm Delivered
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!failing} onClose={() => setFailing(null)} title="Mark Delivery as Failed" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Mark delivery of <span className="font-mono font-medium text-primary">{failing?.parcel?.trackingNumber}</span> as failed?
          </p>
          <Input label="Failure reason *" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Recipient unavailable" />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setFailing(null)}>Cancel</Button>
            <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => failing && reason && failMutation.mutate({ id: failing.id, reason })} isLoading={failMutation.isPending} isDisabled={!reason}>
              Mark Failed
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!verifying} onClose={() => setVerifying(null)} title="Verify Delivery OTP" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Verify recipient OTP for <span className="font-mono font-medium text-primary">{verifying?.parcel?.trackingNumber}</span>
          </p>
          <Input label="OTP *" value={otp} onChange={(e) => setOtp(e.target.value)} placeholder="4-digit OTP" maxLength={4} />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setVerifying(null)}>Cancel</Button>
            <Button variant="primary" icon={<ShieldCheck className="h-4 w-4" />} onClick={handleVerifyOtp} isLoading={verifyOtpMutation.isPending} isDisabled={!otp.trim()}>
              Verify OTP
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!redelivering} onClose={() => setRedelivering(null)} title="Schedule Redelivery" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Reschedule delivery of <span className="font-mono font-medium text-primary">{redelivering?.parcel?.trackingNumber}</span> for a new date
          </p>
          <Input label="New Delivery Date *" type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} />
          <Input label="Time Slot (optional)" value={timeSlot} onChange={(e) => setTimeSlot(e.target.value)} placeholder="e.g. 10am – 1pm" />
          <div className="flex justify-end gap-3 pt-2">
            <Button variant="outline" onClick={() => setRedelivering(null)}>Cancel</Button>
            <Button variant="primary" icon={<RotateCcw className="h-4 w-4" />} onClick={() => redelivering && scheduledDate && redeliverMutation.mutate({ id: redelivering.id, scheduledDate, timeSlot })} isLoading={redeliverMutation.isPending} isDisabled={!scheduledDate}>
              Schedule Redelivery
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
