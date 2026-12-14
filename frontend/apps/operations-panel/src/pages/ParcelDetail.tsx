import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useParcel, useParcelActivity, useParcelTimeline, useCancelParcel, useParcelLabel, useCurrentUser } from '@crosscart/hooks';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { parcelsApi } from '@crosscart/api-client';
import {
  Card, CardHeader, CardContent, Button, PageHeader, Badge, StatusBadge,
  Spinner, Timeline, ConfirmDialog, toast, TrackingJourney,
} from '@crosscart/ui';
import { format } from 'date-fns';
import { Printer, XCircle, MapPin, User, Package, DollarSign } from 'lucide-react';
import { ParcelStatus, UserRole } from '@crosscart/types';
import {
  PARCEL_STATUS_LABELS,
  PARCEL_STATUS_TRANSITIONS,
  PARCEL_CANCELLABLE_STATUSES,
} from '@crosscart/constants';

const PRIORITIES = ['STANDARD', 'EXPRESS', 'SAME_DAY', 'SCHEDULED'];

const priorityVariant: Record<string, 'red' | 'amber' | 'blue' | 'gray'> = {
  EXPRESS: 'red',
  SAME_DAY: 'amber',
  STANDARD: 'blue',
  SCHEDULED: 'gray',
};

export default function ParcelDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: parcel, isLoading } = useParcel(id!);
  const { data: activity } = useParcelActivity(id!);
  const { data: parcelTimeline } = useParcelTimeline(parcel?.trackingNumber ?? '');
  const cancelParcel = useCancelParcel();
  const generateLabel = useParcelLabel();
  const currentUser = useCurrentUser();
  const isAdmin = currentUser?.role === UserRole.SUPER_ADMIN || currentUser?.role === UserRole.ADMIN;
  const [showCancel, setShowCancel] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState('');
  const [selectedPriority, setSelectedPriority] = useState('');

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => parcelsApi.updateStatus(id, { status }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      queryClient.invalidateQueries({ queryKey: ['parcels', id, 'activity'] });
      toast.success('Status updated successfully');
      setSelectedStatus('');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to update status'),
  });

  const updatePriorityMutation = useMutation({
    mutationFn: ({ id, priority }: { id: string; priority: string }) => parcelsApi.updatePriority(id, { priority }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      queryClient.invalidateQueries({ queryKey: ['parcels', id, 'activity'] });
      toast.success('Priority updated successfully');
      setSelectedPriority('');
    },
    onError: (err: any) => toast.error(err?.response?.data?.message || 'Failed to update priority'),
  });

  const handleStatusUpdate = () => {
    if (!selectedStatus) return;
    updateStatusMutation.mutate({ id: id!, status: selectedStatus });
  };

  const handlePriorityUpdate = () => {
    if (!selectedPriority) return;
    updatePriorityMutation.mutate({ id: id!, priority: selectedPriority });
  };

  const handleCancel = async () => {
    try {
      await cancelParcel.mutateAsync(id!);
      toast.success('Parcel cancelled');
      setShowCancel(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to cancel parcel');
    }
  };

  const handlePrintLabel = async () => {
    try {
      const result = await generateLabel.mutateAsync(id!);
      if (result?.html) {
        const win = window.open('', '_blank');
        if (!win) {
          toast.error('Popup blocked — allow popups to print labels');
          return;
        }
        win.document.write(
          `<html><head><title>Label ${result.trackingNumber ?? parcel?.trackingNumber ?? ''}</title></head><body>${result.html}</body></html>`,
        );
        win.document.close();
        win.focus();
      } else {
        toast.error('Label generated without printable HTML');
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to generate label');
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!parcel) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">Parcel not found</p>
        <Button variant="outline" className="mt-4" onClick={() => navigate('/parcels')}>
          Back to Parcels
        </Button>
      </div>
    );
  }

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

  // Admins can force any status; everyone else follows the workflow map.
  const nextStatuses = isAdmin
    ? Object.values(ParcelStatus)
    : (PARCEL_STATUS_TRANSITIONS[parcel.status as ParcelStatus] ?? []);
  const availableStatuses = nextStatuses
    .filter((s) => s !== parcel.status)
    .map((s) => ({ value: s, label: PARCEL_STATUS_LABELS[s as ParcelStatus] ?? s.replace(/_/g, ' ') }))
    .filter((o) => o.value !== ParcelStatus.CANCELLED);

  const canCancel = isAdmin
    ? parcel.status !== ParcelStatus.CANCELLED && parcel.status !== ParcelStatus.RETURNED
    : PARCEL_CANCELLABLE_STATUSES.includes(parcel.status as ParcelStatus);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Parcel ${parcel.trackingNumber}`}
        subtitle={`Created ${format(new Date(parcel.createdAt), 'MMM d, yyyy, HH:mm')}`}
        onBack={() => navigate('/parcels')}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" icon={<Printer className="h-4 w-4" />} onClick={handlePrintLabel}>
              Print Label
            </Button>
            {canCancel && (
              <Button variant="danger" size="sm" icon={<XCircle className="h-4 w-4" />} onClick={() => setShowCancel(true)}>
                Cancel
              </Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Parcel Information</h3>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <User className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Sender</p>
                      <p className="font-medium text-foreground">{parcel.senderName}</p>
                      <p className="text-sm text-muted-foreground">{parcel.senderPhone}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <MapPin className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Recipient</p>
                      <p className="font-medium text-foreground">{parcel.recipientName}</p>
                      <p className="text-sm text-muted-foreground">{parcel.recipientPhone}</p>
                      <p className="text-sm text-muted-foreground">{parcel.recipientAddress}, {parcel.recipientCity}, {parcel.recipientDistrict}</p>
                    </div>
                  </div>
                </div>
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <Package className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Package Details</p>
                      <p className="font-medium text-foreground">Weight: {parcel.weight} kg</p>
                      {parcel.contents && <p className="text-sm text-muted-foreground">{parcel.contents}</p>}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <DollarSign className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <p className="text-sm text-muted-foreground">Payment</p>
                      <p className="font-medium text-foreground">COD: ৳{(parcel.codAmount ?? 0).toLocaleString()}</p>
                      <p className="text-sm text-muted-foreground">Delivery Charge: ৳{(parcel.deliveryCharge ?? 0).toLocaleString()}</p>
                      {parcel.totalCharge && <p className="text-sm text-muted-foreground">Total: ৳{(parcel.totalCharge).toLocaleString()}</p>}
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Update Parcel</h3>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Status</label>
                <div className="flex items-end gap-3">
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
                  <Button variant="primary" onClick={handleStatusUpdate} disabled={!selectedStatus} loading={updateStatusMutation.isPending}>
                    Update
                  </Button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Priority</label>
                <div className="flex items-end gap-3">
                  <div className="flex-1">
                    <select
                      value={selectedPriority}
                      onChange={(e) => setSelectedPriority(e.target.value)}
                      className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                    >
                      <option value="">Select priority...</option>
                      {PRIORITIES.filter((p) => p !== parcel.priority).map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                  </div>
                  <Button variant="outline" onClick={handlePriorityUpdate} disabled={!selectedPriority} loading={updatePriorityMutation.isPending}>
                    Update
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Status</h3>
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2 mb-4">
                <StatusBadge status={parcel.status} />
                <Badge variant={priorityVariant[parcel.priority] ?? 'blue'}>{parcel.priority}</Badge>
              </div>
              {parcel.merchant && (
                <div className="text-sm text-muted-foreground">
                  <span className="text-muted-foreground">Merchant: </span>
                  <span className="font-medium">{parcel.merchant.companyName}</span>
                </div>
              )}
            </CardContent>
          </Card>

          <TrackingJourney
            currentStatus={parcel.status}
            events={Array.isArray(parcelTimeline) ? parcelTimeline : ((parcelTimeline as any)?.data ?? [])}
          />

          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Timeline</h3>
            </CardHeader>
            <CardContent>
              {timelineItems.length > 0 ? (
                <Timeline items={timelineItems} />
              ) : (
                <p className="text-sm text-muted-foreground">No tracking events yet</p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={showCancel}
        onClose={() => setShowCancel(false)}
        onConfirm={handleCancel}
        title="Cancel Parcel"
        message={`Are you sure you want to cancel parcel ${parcel.trackingNumber}?`}
        variant="danger"
        confirmLabel="Cancel Parcel"
        isLoading={cancelParcel.isPending}
      />
    </div>
  );
}
