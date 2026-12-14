import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { returnsApi, ridersApi } from '@crosscart/api-client';
import { Card, CardContent, PageHeader, Badge, StatusBadge, Spinner, EmptyState, Button, Select, Modal, Input, ConfirmDialog, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { Undo2, Building2, User, Package, ArrowLeft, MapPin, CheckCircle, XCircle, UserCheck, Settings2 } from 'lucide-react';

const getErrMsg = (err: any, fallback: string): string =>
  err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;

const statusConfig: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' | 'red' | 'purple' | 'gray' }> = {
  PENDING: { label: 'Pending', variant: 'amber' },
  APPROVED: { label: 'Approved', variant: 'blue' },
  ASSIGNED: { label: 'Assigned', variant: 'purple' },
  COMPLETED: { label: 'Completed', variant: 'green' },
  CANCELLED: { label: 'Cancelled', variant: 'gray' },
  REJECTED: { label: 'Rejected', variant: 'red' },
};

const processOptions = [
  { value: 'RESTOCK', label: 'Restock' },
  { value: 'REFUND', label: 'Refund' },
  { value: 'DISPOSE', label: 'Dispose' },
];

export default function ReturnDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: ret, isLoading, isError, refetch } = useQuery({
    queryKey: ['returns', id],
    queryFn: () => returnsApi.getById(id!),
    enabled: !!id,
  });

  const [confirmAction, setConfirmAction] = useState<'approve' | 'reject' | null>(null);
  const [showAssign, setShowAssign] = useState(false);
  const [riderId, setRiderId] = useState('');
  const [showProcess, setShowProcess] = useState(false);
  const [processAction, setProcessAction] = useState('RESTOCK');
  const [refundAmount, setRefundAmount] = useState('');

  const { data: ridersData } = useQuery({
    queryKey: ['riders', 'return-detail-options'],
    queryFn: () => ridersApi.list({ page: 1, limit: 100 }),
  });
  const riders = ridersData?.data ?? [];

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['returns'] });

  const approveMutation = useMutation({
    mutationFn: (rid: string) => returnsApi.approve(rid),
    onSuccess: () => { toast({ title: 'Return approved', type: 'success' }); setConfirmAction(null); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to approve return'), type: 'error' }),
  });
  const rejectMutation = useMutation({
    mutationFn: (rid: string) => returnsApi.reject(rid),
    onSuccess: () => { toast({ title: 'Return rejected', type: 'success' }); setConfirmAction(null); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to reject return'), type: 'error' }),
  });
  const assignMutation = useMutation({
    mutationFn: (rid: string) => returnsApi.assign(ret.id, { riderId: rid }),
    onSuccess: () => { toast({ title: 'Rider assigned', type: 'success' }); setShowAssign(false); setRiderId(''); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to assign rider'), type: 'error' }),
  });
  const processMutation = useMutation({
    mutationFn: (payload: { action: string; refundAmount?: number }) =>
      returnsApi.process(ret.id, { action: payload.action, ...(payload.refundAmount ? { refundAmount: payload.refundAmount } : {}) }),
    onSuccess: () => { toast({ title: 'Return processed', type: 'success' }); setShowProcess(false); setRefundAmount(''); invalidate(); },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to process return'), type: 'error' }),
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (isError) return <EmptyState title="Failed to load return request" description="The return request could not be loaded. Please try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;
  if (!ret) return <EmptyState title="Return not found" description="This return request does not exist." action={<Button variant="primary" onClick={() => navigate('/returns')}>Back to Returns</Button>} />;

  const conf = statusConfig[ret.status] || { label: ret.status, variant: 'gray' as const };
  const parcel = ret.parcel || {};
  const st = ret.status;

  const handleProcess = () => {
    if (processAction === 'REFUND' && !Number(refundAmount)) {
      toast({ title: 'Refund amount is required', type: 'error' });
      return;
    }
    processMutation.mutate({ action: processAction, refundAmount: processAction === 'REFUND' ? Number(refundAmount) : undefined });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Return ${id?.slice(0, 8)}`}
        subtitle={parcel.trackingNumber ? `Parcel ${parcel.trackingNumber}` : 'Return request'}
        onBack={() => navigate('/returns')}
        actions={
          <div className="flex flex-wrap gap-2">
            {st === 'PENDING' && (
              <>
                <Button variant="success" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setConfirmAction('approve')}>Approve</Button>
                <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => setConfirmAction('reject')}>Reject</Button>
              </>
            )}
            {st === 'APPROVED' && (
              <>
                <Button variant="primary" icon={<UserCheck className="h-4 w-4" />} onClick={() => { setRiderId(''); setShowAssign(true); }}>Assign Rider</Button>
                <Button variant="outline" icon={<Settings2 className="h-4 w-4" />} onClick={() => { setProcessAction('RESTOCK'); setRefundAmount(''); setShowProcess(true); }}>Process</Button>
              </>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <Undo2 className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-foreground">{parcel.trackingNumber || 'Return'}</h2>
            <div className="mt-3 flex justify-center">
              <Badge variant={conf.variant}>{conf.label}</Badge>
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Action</span><span className="font-medium text-foreground">{ret.returnAction || ret.action || '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Refund</span><span className="font-medium text-foreground">{ret.refundAmount ? `৳${ret.refundAmount}` : '—'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{ret.createdAt ? format(new Date(ret.createdAt), 'MMM d, yyyy HH:mm') : '—'}</span></div>
          </div>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Building2 className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Merchant</h3>
                </div>
                <p className="font-medium text-foreground text-sm">{ret.merchant?.companyName || '—'}</p>
                <p className="text-xs text-muted-foreground">{ret.merchant?.phone || ''}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <User className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Rider</h3>
                </div>
                <p className="font-medium text-foreground text-sm">{ret.rider?.user?.fullName || ret.rider?.name || 'Unassigned'}</p>
                <p className="text-xs text-muted-foreground">{ret.rider?.phone || ''}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent>
                <div className="flex items-center gap-2 mb-3">
                  <Package className="h-4 w-4 text-primary" />
                  <h3 className="font-semibold text-foreground">Recipient</h3>
                </div>
                <p className="font-medium text-foreground text-sm">{parcel.recipientName || '—'}</p>
                <p className="text-xs text-muted-foreground">{parcel.recipientPhone || ''}</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardContent>
              <h3 className="font-semibold text-foreground mb-3">Parcel Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Tracking Number</p><p className="font-medium text-primary font-mono">{parcel.trackingNumber || '—'}</p></div>
                <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Status</p><StatusBadge status={parcel.status} /></div>
                {(ret as any).returnTrackingNumber && (
                  <div className="p-3 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground">Return Tracking</p>
                    <p className="font-medium text-primary font-mono">{(ret as any).returnTrackingNumber}</p>
                  </div>
                )}
                {Number((ret as any).returnCharge ?? 0) > 0 && (
                  <div className="p-3 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground">Return Charge</p>
                    <p className="font-medium text-foreground">৳{Number((ret as any).returnCharge).toLocaleString()}</p>
                  </div>
                )}
                <div className="p-3 bg-muted rounded-lg col-span-2"><p className="text-xs text-primary">Recipient Address</p><p className="text-sm text-foreground flex items-start gap-1.5"><MapPin className="h-4 w-4 mt-0.5" />{parcel.recipientAddress || '—'}</p></div>
                <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">COD</p><p className="font-medium text-foreground">{parcel.codAmount ? `৳${parcel.codAmount}` : '—'}</p></div>
                <div className="p-3 bg-muted rounded-lg"><p className="text-xs text-muted-foreground">Weight</p><p className="font-medium text-foreground">{parcel.weight ? `${parcel.weight} kg` : '—'}</p></div>
              </div>
            </CardContent>
          </Card>

          {ret.reason && (
            <Card>
              <CardContent>
                <p className="text-xs text-muted-foreground font-medium mb-1">Reason</p>
                <p className="text-sm text-foreground">{ret.reason}</p>
              </CardContent>
            </Card>
          )}
          {ret.note && (
            <Card>
              <CardContent>
                <p className="text-xs text-muted-foreground font-medium mb-1">Note</p>
                <p className="text-sm text-foreground">{ret.note}</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <Modal open={showAssign} onClose={() => setShowAssign(false)} title="Assign Return Rider" size="sm">
        <div className="space-y-4">
          <Select
            label="Rider *"
            placeholder="Select a rider"
            options={riders.map((r: any) => ({ value: r.id, label: [r?.user?.fullName, r?.phone].filter(Boolean).join(' — ') || r.id }))}
            value={riderId}
            onChange={(e) => setRiderId(e.target.value)}
          />
          {riders.length === 0 && <p className="text-xs text-muted-foreground">No riders available.</p>}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowAssign(false)}>Cancel</Button>
            <Button variant="primary" icon={<UserCheck className="h-4 w-4" />} isDisabled={!riderId} isLoading={assignMutation.isPending}
              onClick={() => riderId && assignMutation.mutate(riderId)}>
              Assign
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={showProcess} onClose={() => setShowProcess(false)} title="Process Return" size="sm">
        <div className="space-y-4">
          <Select label="Action *" options={processOptions} value={processAction} onChange={(e) => setProcessAction(e.target.value)} />
          {processAction === 'REFUND' && (
            <Input label="Refund Amount (৳) *" type="number" min={0} step="0.01" value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)} placeholder="0" />
          )}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowProcess(false)}>Cancel</Button>
            <Button variant="primary" icon={<Settings2 className="h-4 w-4" />} onClick={handleProcess} isLoading={processMutation.isPending}>
              Process
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmAction === 'approve'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => approveMutation.mutate(id!)}
        title="Approve Return"
        message="Approve this return request? A rider can then be assigned to collect the parcel."
        variant="info"
        confirmLabel="Approve"
        isLoading={approveMutation.isPending}
      />
      <ConfirmDialog
        open={confirmAction === 'reject'}
        onClose={() => setConfirmAction(null)}
        onConfirm={() => rejectMutation.mutate(id!)}
        title="Reject Return"
        message="Are you sure you want to reject this return request?"
        variant="danger"
        confirmLabel="Reject"
        isLoading={rejectMutation.isPending}
      />
    </div>
  );
}
