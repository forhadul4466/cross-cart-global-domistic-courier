import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQueryClient, useMutation, useQuery } from '@tanstack/react-query';
import { useParcel, useParcelScans, useParcelTimeline, useUpdateParcel, useCancelParcel, useReturnParcel, useParcelLabel, useParcelFullTimeline, useDebounce } from '@crosscart/hooks';
import { parcelsApi, deliveriesApi, ridersApi } from '@crosscart/api-client';
import { Card, CardHeader, CardContent, PageHeader, Button, Badge, StatusBadge, Tabs, TabList, Tab, TabPanel, Spinner, EmptyState, Modal, Input, Select, ConfirmDialog, toast, TrackingJourney, RecipientAddressInput, ReceiverHistoryCard } from '@crosscart/ui';
import type { RecipientAddressSelection } from '@crosscart/ui';
import { PARCEL_STATUS_LABELS } from '@crosscart/constants';
import { format } from 'date-fns';
import { Package, ArrowLeft, XCircle, RotateCcw, Printer, MapPin, Clock, User, Phone, Map, DollarSign, Save, Flag, Camera, Activity as ActivityIcon, Scissors, Plus, Trash2, Shield, Combine, UserPlus } from 'lucide-react';
import { getErrMsg, openLabelHtml, getRowId } from './Parcels';

const PRIORITY_OPTIONS = ['STANDARD', 'EXPRESS', 'SAME_DAY', 'SCHEDULED'];

/**
 * Legal forward-only status workflow (mirrors the backend ParcelService
 * STATUS_TRANSITIONS map — admins may still force moves, but the UI offers
 * only valid next statuses per current status).
 */
const PARCEL_STATUS_TRANSITIONS: Record<string, string[]> = {
  CREATED: ['PICKUP_REQUESTED', 'PICKUP_ASSIGNED', 'CANCELLED'],
  PICKUP_REQUESTED: ['PICKUP_ASSIGNED', 'PICKED_UP', 'CANCELLED'],
  PICKUP_ASSIGNED: ['PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['ARRIVED_HUB', 'CANCELLED'],
  ARRIVED_HUB: ['SORTED', 'DISPATCHED', 'OUT_FOR_DELIVERY', 'ON_HOLD'],
  SORTED: ['DISPATCHED', 'OUT_FOR_DELIVERY', 'ON_HOLD'],
  DISPATCHED: ['IN_TRANSIT', 'ARRIVED_DESTINATION_HUB'],
  IN_TRANSIT: ['ARRIVED_DESTINATION_HUB'],
  ARRIVED_DESTINATION_HUB: ['SORTED', 'OUT_FOR_DELIVERY', 'ON_HOLD'],
  RIDER_ASSIGNED: ['OUT_FOR_DELIVERY', 'ON_HOLD'],
  OUT_FOR_DELIVERY: ['DELIVERED', 'FAILED_DELIVERY', 'ON_HOLD'],
  ON_HOLD: ['OUT_FOR_DELIVERY', 'FAILED_DELIVERY', 'RETURN_REQUESTED', 'CANCELLED'],
  DELIVERED: [],
  FAILED_DELIVERY: ['OUT_FOR_DELIVERY', 'RETURN_REQUESTED', 'ON_HOLD'],
  RETURN_REQUESTED: ['RETURN_IN_TRANSIT', 'RETURNED', 'CANCELLED'],
  RETURN_IN_TRANSIT: ['RETURNED'],
  RETURNED: [],
  CANCELLED: [],
};

const RIDER_ASSIGNABLE_STATUSES = [
  'PICKUP_ASSIGNED', 'ARRIVED_DESTINATION_HUB', 'RIDER_ASSIGNED', 'ON_HOLD', 'FAILED_DELIVERY', 'OUT_FOR_DELIVERY',
];

export default function ParcelDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: parcel, isLoading, isError, refetch } = useParcel(id!);
  const updateParcel = useUpdateParcel();
  const cancelParcel = useCancelParcel();
  const returnParcel = useReturnParcel();
  const parcelLabel = useParcelLabel();

  const [showEditModal, setShowEditModal] = useState(false);
  const [editForm, setEditForm] = useState<any>({});
  const [editAddressSelection, setEditAddressSelection] = useState<RecipientAddressSelection | null>(null);
  const [confirmAction, setConfirmAction] = useState<string | null>(null);

  // Return request — backend requires a reason (min 5 chars).
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [returnForm, setReturnForm] = useState<any>({ reason: '', description: '' });

  const [showStatusModal, setShowStatusModal] = useState(false);
  const [statusForm, setStatusForm] = useState<any>({ status: '', note: '' });
  const nextStatuses = PARCEL_STATUS_TRANSITIONS[parcel?.status as string] ?? [];
  const statusMutation = useMutation({ mutationFn: ({ id: pid, data }: { id: string; data: any }) => parcelsApi.updateStatus(pid, data) });

  const [showPriorityModal, setShowPriorityModal] = useState(false);
  const [priorityForm, setPriorityForm] = useState<any>({ priority: 'STANDARD' });
  const priorityMutation = useMutation({ mutationFn: ({ id: pid, data }: { id: string; data: any }) => parcelsApi.updatePriority(pid, data) });

  // Assign rider — creates a delivery assignment (parcel moves to OUT_FOR_DELIVERY).
  const canAssignRider = !!parcel && RIDER_ASSIGNABLE_STATUSES.includes(parcel.status) && parcel.status !== 'OUT_FOR_DELIVERY';
  const [showRiderModal, setShowRiderModal] = useState(false);
  const [riderId, setRiderId] = useState('');
  const { data: ridersData } = useQuery({
    queryKey: ['riders', 'detail-options'],
    queryFn: () => ridersApi.list({ page: 1, limit: 100 }),
  });
  const riderOptions = (ridersData?.data ?? []).map((r: any) => ({
    value: getRowId(r),
    label: [r?.user?.fullName, r?.phone].filter(Boolean).join(' — ') || getRowId(r),
  }));
  const assignRiderMutation = useMutation({
    mutationFn: (rid: string) => deliveriesApi.assign({ parcelIds: [id!], riderId: rid }),
    onSuccess: () => {
      toast({ title: 'Rider assigned — parcel set to Out for Delivery', type: 'success' });
      setShowRiderModal(false); setRiderId(''); invalidate();
    },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to assign rider'), type: 'error' }),
  });

  // Merge this parcel into a consolidated one with other parcels of the same merchant.
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [mergeSearch, setMergeSearch] = useState('');
  const debouncedMergeSearch = useDebounce(mergeSearch);
  const [mergeIds, setMergeIds] = useState<string[]>([]);
  const mergeCandidates = useQuery({
    queryKey: ['parcels', 'merge-search', debouncedMergeSearch],
    queryFn: () => parcelsApi.list({ search: debouncedMergeSearch || undefined, limit: 10 }),
    enabled: showMergeModal,
  });
  const mergeMutation = useMutation({
    mutationFn: () => parcelsApi.merge({ parcelIds: [id!, ...mergeIds] }),
    onSuccess: () => {
      toast({ title: 'Parcels merged', type: 'success' });
      setShowMergeModal(false); setMergeIds([]); setMergeSearch('');
      queryClient.invalidateQueries({ queryKey: ['parcels'] });
      navigate('/parcels');
    },
    onError: (err: any) => toast({ title: getErrMsg(err, 'Failed to merge parcels'), type: 'error' }),
  });

  const [showPodModal, setShowPodModal] = useState(false);
  const { data: pod, isLoading: podLoading } = useQuery({
    queryKey: ['parcels', id, 'pod'],
    queryFn: () => parcelsApi.getPod(id!),
    enabled: !!id && (showPodModal || parcel?.status === 'DELIVERED'),
  });

  const [showSplitModal, setShowSplitModal] = useState(false);
  const emptySplitRow = () => ({ recipientName: '', recipientPhone: '', recipientAddress: '', recipientCity: '', recipientDistrict: '', recipientDivision: '', weight: '', contents: '', codAmount: '' });
  const [splitRows, setSplitRows] = useState<any[]>([emptySplitRow()]);
  const [splitSelections, setSplitSelections] = useState<Record<number, RecipientAddressSelection | null>>({});
  const splitMutation = useMutation({
    mutationFn: (rows: any[]) => parcelsApi.split(id!, {
      parcels: rows.map((r, i) => {
        const area = splitSelections[i] ?? null;
        return {
          recipientName: r.recipientName || undefined,
          recipientPhone: r.recipientPhone || undefined,
          recipientAddress: r.recipientAddress || undefined,
          recipientCity: r.recipientCity || undefined,
          recipientDistrict: r.recipientDistrict || undefined,
          recipientDivision: r.recipientDivision || undefined,
          recipientAreaId: area?.areaId,
          recipientThanaId: area?.thanaId,
          recipientUpazilaId: area?.upazilaId,
          recipientDistrictId: area?.districtId,
          recipientDivisionId: area?.divisionId,
          recipientZoneId: area?.zoneId || undefined,
          recipientThana: area?.thanaName ?? r.recipientCity,
          recipientArea: area?.areaName,
          recipientPostalCode: area?.postalCode,
          recipientLatitude: area?.latitude ?? undefined,
          recipientLongitude: area?.longitude ?? undefined,
          weight: Number(r.weight) || 1,
          contents: r.contents || undefined,
          codAmount: r.codAmount ? Number(r.codAmount) : 0,
        };
      }),
    }),
    onSuccess: () => { toast({ title: 'Parcel split', type: 'success' }); setShowSplitModal(false); setSplitRows([emptySplitRow()]); setSplitSelections({}); invalidate(); },
    onError: (err: any) => toast({ title: err?.response?.data?.message || 'Failed to split parcel', type: 'error' }),
  });

  if (isLoading) return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  if (!parcel) return <EmptyState title="Parcel not found" description="This parcel does not exist." action={<Button variant="primary" onClick={() => navigate('/parcels')}>Back to Parcels</Button>} />;
  if (isError) return <EmptyState title="Failed to load parcel" description="The parcel could not be loaded. Check the connection and try again." action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>} />;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['parcels', id] });

  const handleEdit = async () => {
    try {
      const area = editAddressSelection;
      await updateParcel.mutateAsync({
        id: id!,
        data: {
          ...editForm,
          recipientAreaId: area?.areaId,
          recipientThanaId: area?.thanaId,
          recipientUpazilaId: area?.upazilaId,
          recipientDistrictId: area?.districtId,
          recipientDivisionId: area?.divisionId,
          recipientZoneId: area?.zoneId || undefined,
          recipientThana: area?.thanaName ?? editForm.recipientCity,
          recipientArea: area?.areaName,
          recipientPostalCode: area?.postalCode,
          recipientLatitude: area?.latitude ?? undefined,
          recipientLongitude: area?.longitude ?? undefined,
        },
      });
      toast({ title: 'Parcel updated', type: 'success' }); setShowEditModal(false); invalidate();
    }
    catch (err) { toast({ title: getErrMsg(err, 'Failed to update parcel'), type: 'error' }); }
  };

  const handleCancel = async () => {
    try { await cancelParcel.mutateAsync(id!); toast({ title: 'Parcel cancelled', type: 'success' }); setConfirmAction(null); invalidate(); }
    catch (err) { toast({ title: getErrMsg(err, 'Failed to cancel parcel'), type: 'error' }); }
  };

  const handleReturn = async () => {
    if (!returnForm.reason || returnForm.reason.trim().length < 5) {
      toast({ title: 'Return reason is required (min 5 characters)', type: 'error' });
      return;
    }
    try {
      await returnParcel.mutateAsync({ id: id!, reason: returnForm.reason.trim(), ...(returnForm.description ? { description: returnForm.description.trim() } : {}) });
      toast({ title: 'Return requested', type: 'success' });
      setShowReturnModal(false); setReturnForm({ reason: '', description: '' }); invalidate();
    } catch (err) { toast({ title: getErrMsg(err, 'Failed to request return'), type: 'error' }); }
  };

  const handleStatus = async () => {
    try {
      await statusMutation.mutateAsync({ id: id!, data: { status: statusForm.status, note: statusForm.note || undefined } });
      toast({ title: 'Status updated', type: 'success' }); setShowStatusModal(false); setStatusForm({ status: '', note: '' }); invalidate();
    } catch (err) { toast({ title: getErrMsg(err, 'Failed to update status'), type: 'error' }); }
  };

  const handlePriority = async () => {
    try {
      await priorityMutation.mutateAsync({ id: id!, data: { priority: priorityForm.priority } });
      toast({ title: 'Priority updated', type: 'success' }); setShowPriorityModal(false); invalidate();
    } catch (err) { toast({ title: getErrMsg(err, 'Failed to update priority'), type: 'error' }); }
  };

  const handleLabel = async () => {
    try {
      const label: any = await parcelLabel.mutateAsync(id!);
      if (!label?.html) { toast({ title: 'Label generated without printable HTML', type: 'error' }); return; }
      openLabelHtml(label.html, `Label ${label.trackingNumber ?? parcel.trackingNumber}`);
    } catch (err) { toast({ title: getErrMsg(err, 'Failed to generate label'), type: 'error' }); }
  };

  const openEdit = () => {
    setEditAddressSelection(parcel.recipientAreaId ? {
      areaId: parcel.recipientAreaId,
      areaName: parcel.recipientArea || '',
      thanaId: parcel.recipientThanaId,
      thanaName: parcel.recipientThana,
      upazilaId: parcel.recipientUpazilaId,
      upazilaName: parcel.recipientUpazila,
      districtId: parcel.recipientDistrictId,
      districtName: parcel.recipientDistrict,
      divisionId: parcel.recipientDivisionId,
      divisionName: parcel.recipientDivision,
      postalCode: parcel.recipientPostalCode,
      breadcrumb: [parcel.recipientDivision, parcel.recipientDistrict, parcel.recipientThana || parcel.recipientCity, parcel.recipientArea].filter(Boolean).join(' > '),
      deliveryAvailable: true,
      zoneId: parcel.recipientZoneId,
      zoneCode: parcel.recipientZoneCode,
      zoneType: parcel.recipientZoneType,
      latitude: parcel.recipientLatitude,
      longitude: parcel.recipientLongitude,
    } : null);
    setEditForm({
      recipientName: parcel.recipientName || '',
      recipientPhone: parcel.recipientPhone || '',
      recipientAddress: parcel.recipientAddress || '',
      recipientCity: parcel.recipientCity || '',
      recipientDistrict: parcel.recipientDistrict || '',
      recipientDivision: parcel.recipientDivision || '',
      weight: parcel.weight ?? 0,
      contents: parcel.contents || '',
      codAmount: parcel.codAmount ?? 0,
      deliveryCharge: parcel.deliveryCharge ?? parcel.deliveryFee ?? 0,
      deliveryNote: parcel.deliveryNote || '',
      internalNote: parcel.internalNote || '',
    });
    setShowEditModal(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader title={`Parcel #${parcel.trackingNumber}`} subtitle={`Status: ${parcel.status}`} onBack={() => navigate('/parcels')}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" icon={<Printer className="h-4 w-4" />} onClick={handleLabel} isLoading={parcelLabel.isPending}>Label</Button>
            <Button variant="outline" icon={<Camera className="h-4 w-4" />} onClick={() => setShowPodModal(true)}>POD</Button>
            {canAssignRider && (
              <Button variant="outline" icon={<UserPlus className="h-4 w-4" />} onClick={() => { setRiderId(''); setShowRiderModal(true); }}>Assign Rider</Button>
            )}
            <Button variant="outline" icon={<Flag className="h-4 w-4" />} onClick={() => { setPriorityForm({ priority: parcel.priority || 'STANDARD' }); setShowPriorityModal(true); }}>Priority</Button>
            <Button variant="outline" icon={<ActivityIcon className="h-4 w-4" />} disabled={nextStatuses.length === 0}
              onClick={() => { setStatusForm({ status: nextStatuses[0] || '', note: '' }); setShowStatusModal(true); }}
              title={nextStatuses.length === 0 ? 'No further status transitions from a terminal state' : undefined}>Status</Button>
            <Button variant="outline" icon={<Save className="h-4 w-4" />} onClick={openEdit}>Edit</Button>
            <Button variant="outline" icon={<Combine className="h-4 w-4" />} onClick={() => { setMergeIds([]); setMergeSearch(''); setShowMergeModal(true); }}>Merge</Button>
            <Button variant="outline" icon={<Scissors className="h-4 w-4" />} onClick={() => setShowSplitModal(true)}>Split</Button>
            <Button variant="outline" icon={<RotateCcw className="h-4 w-4" />} disabled={['RETURNED', 'CANCELLED'].includes(parcel.status)}
              onClick={() => { setReturnForm({ reason: '', description: '' }); setShowReturnModal(true); }}>Return</Button>
            {['RETURNED', 'CANCELLED'].includes(parcel.status) ? null : (
              <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => setConfirmAction('cancel')}>Cancel</Button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-soft-green flex items-center justify-center mx-auto">
              <Package className="h-8 w-8 text-primary" />
            </div>
            <h2 className="mt-4 text-xl font-semibold text-foreground">{parcel.trackingNumber}</h2>
            <div className="mt-3 flex justify-center gap-2">
              <StatusBadge status={parcel.status} />
            </div>
          </div>
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Weight</span><span className="text-foreground">{parcel.weight ? `${parcel.weight} kg` : 'N/A'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">COD Amount</span><span className="text-foreground">{parcel.codAmount ? `৳${parcel.codAmount}` : 'N/A'}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Delivery Fee</span><span className="text-foreground">৳{parcel.deliveryCharge ?? parcel.deliveryFee ?? 0}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Created</span><span className="text-foreground">{format(new Date(parcel.createdAt), 'MMM d, yyyy HH:mm')}</span></div>
          </div>
        </Card>

        <div className="lg:col-span-2">
          <Tabs defaultValue="details">
            <TabList>
              <Tab value="details">Details</Tab>
              <Tab value="tracking">Tracking Timeline</Tab>
              <Tab value="scans">Scan History</Tab>
              <Tab value="activity">Activity</Tab>
            </TabList>

            <TabPanel value="details">
              {parcel.status === 'DELIVERED' && (
                <Card className="mb-6">
                  <CardHeader className="flex flex-row items-center justify-between">
                    <h2 className="text-lg font-semibold text-foreground">Delivery Proof</h2>
                    {(pod?.deliveredAt || parcel.deliveredAt) && (
                      <p className="text-sm text-muted-foreground text-muted-foreground">Delivered: {format(new Date(pod?.deliveredAt || parcel.deliveredAt), 'PPP p')}</p>
                    )}
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-muted-foreground mb-2">Delivery Photo</p>
                        {(pod?.deliveryPhoto || parcel.deliveryPhoto) ? (
                          <a href={pod?.deliveryPhoto || parcel.deliveryPhoto} target="_blank" rel="noreferrer">
                            <img src={pod?.deliveryPhoto || parcel.deliveryPhoto} alt="Delivery proof" className="w-full max-h-[420px] rounded-xl border border-border object-cover hover:opacity-95 transition-opacity" />
                          </a>
                        ) : (
                          <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground text-muted-foreground">
                            <div className="flex flex-col items-center gap-2"><Camera className="w-5 h-5" />No delivery photo captured</div>
                          </div>
                        )}
                      </div>
                      <div className="space-y-4">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-muted-foreground mb-2">Recipient Signature</p>
                          {(pod?.signature || parcel.signature) ? (
                            <div className="rounded-xl bg-muted p-4 border border-border">
                              <img src={pod?.signature || parcel.signature} alt="Signature" className="h-20" />
                            </div>
                          ) : (
                            <div className="flex h-28 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground text-muted-foreground">
                              <div className="flex flex-col items-center gap-2"><Package className="w-5 h-5" />No signature captured</div>
                            </div>
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-muted-foreground mb-2">Delivery Note</p>
                          <div className="rounded-xl border border-border p-3 bg-card">
                            <p className="text-sm text-foreground">{pod?.deliveryNote || parcel.deliveryNote || '-'}</p>
                          </div>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
              <Card>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-3 bg-muted rounded-lg">
                      <p className="text-xs text-muted-foreground">Merchant</p>
                      <p className="text-sm font-medium text-foreground">{parcel.merchant?.companyName || parcel.merchantName || 'N/A'}</p>
                      <p className="text-xs text-muted-foreground">{parcel.merchant?.phone || parcel.merchantPhone || ''}</p>
                    </div>
                    <div className="p-3 bg-muted rounded-lg">
                      <p className="text-xs text-muted-foreground">Rider</p>
                      <p className="text-sm font-medium text-foreground">{parcel.rider?.name || parcel.rider?.fullName || parcel.riderName || (parcel.deliveryAssignedTo ? 'Assigned' : 'Not assigned')}</p>
                      <p className="text-xs text-muted-foreground">{parcel.rider?.phone || ''}</p>
                    </div>
                    <div className="p-3 bg-muted rounded-lg">
                      <p className="text-xs text-primary">Origin</p>
                      <p className="text-sm font-medium text-foreground">{parcel.origin || parcel.senderDistrict || parcel.senderCity || parcel.senderAddress || 'N/A'}</p>
                      <p className="text-xs text-muted-foreground">{parcel.originAddress || parcel.senderAddress || ''}</p>
                    </div>
                    <div className="p-3 bg-soft-green rounded-lg">
                      <p className="text-xs text-success">Destination</p>
                      <p className="text-sm font-medium text-foreground">{parcel.destination || parcel.recipientDistrict || parcel.recipientCity || 'N/A'}</p>
                      <p className="text-xs text-muted-foreground">{parcel.destinationAddress || parcel.recipientAddress || ''}</p>
                    </div>
                  </div>
                  <div className="p-3 bg-muted rounded-lg">
                    <p className="text-xs text-muted-foreground">Recipient</p>
                    <p className="text-sm font-medium text-foreground">{parcel.recipientName || 'N/A'}</p>
                    <p className="text-xs text-muted-foreground">{parcel.recipientPhone || ''} — {parcel.recipientAddress || ''}</p>
                  </div>
                  {parcel.recipientPhone ? (
                    <ReceiverHistoryCard
                      phone={String(parcel.recipientPhone)}
                      name={String(parcel.recipientName || '')}
                      confirmed={false}
                      onConfirmedChange={() => undefined}
                      showConfirmation={false}
                    />
                  ) : null}
                  {parcel.notes && <div className="p-3 bg-warning/10 rounded-lg"><p className="text-xs text-warning">Notes</p><p className="text-sm text-foreground">{parcel.notes}</p></div>}
                </CardContent>
              </Card>
            </TabPanel>

            <TabPanel value="tracking">
              <TrackingTimeline trackingNumber={parcel.trackingNumber} currentStatus={parcel.status} />
            </TabPanel>

            <TabPanel value="scans">
              <ScanHistory parcelId={id!} />
            </TabPanel>

            <TabPanel value="activity">
              <ActivityFeed parcelId={id!} />
            </TabPanel>
          </Tabs>
        </div>
      </div>

      <Modal open={showEditModal} onClose={() => setShowEditModal(false)} title="Edit Parcel" size="md">
        <div className="space-y-4">
          <Input label="Recipient Name" value={editForm.recipientName} onChange={(e) => setEditForm({ ...editForm, recipientName: e.target.value })} />
          <Input label="Recipient Phone" value={editForm.recipientPhone} onChange={(e) => setEditForm({ ...editForm, recipientPhone: e.target.value })} />
          <RecipientAddressInput
            label="Recipient Address"
            value={editForm.recipientAddress}
            onValueChange={(value) => setEditForm((prev: any) => ({ ...prev, recipientAddress: value }))}
            selection={editAddressSelection}
            onSelectionChange={(selection) => {
              setEditAddressSelection(selection);
              if (!selection) return;
              setEditForm((prev: any) => ({
                ...prev,
                recipientDivision: selection.divisionName ?? prev.recipientDivision,
                recipientDistrict: selection.districtName ?? prev.recipientDistrict,
                recipientCity: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? prev.recipientCity,
              }));
            }}
            helperText="Type the full delivery address. We will detect the city, thana, area and postal code for you."
          />
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Input label="City / Thana" value={editForm.recipientCity} onChange={(e) => setEditForm({ ...editForm, recipientCity: e.target.value })} />
            <Input label="District" value={editForm.recipientDistrict} onChange={(e) => setEditForm({ ...editForm, recipientDistrict: e.target.value })} />
            <Input label="Division" value={editForm.recipientDivision} onChange={(e) => setEditForm({ ...editForm, recipientDivision: e.target.value })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Weight (kg)" type="number" value={String(editForm.weight ?? '')} onChange={(e) => setEditForm({ ...editForm, weight: Number(e.target.value) })} />
            <Input label="COD Amount" type="number" value={String(editForm.codAmount ?? '')} onChange={(e) => setEditForm({ ...editForm, codAmount: Number(e.target.value) })} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input label="Delivery Fee" type="number" value={String(editForm.deliveryCharge ?? '')} onChange={(e) => setEditForm({ ...editForm, deliveryCharge: Number(e.target.value) })} />
            <Input label="Contents" value={editForm.contents} onChange={(e) => setEditForm({ ...editForm, contents: e.target.value })} />
          </div>
          <Input label="Delivery Note" value={editForm.deliveryNote} onChange={(e) => setEditForm({ ...editForm, deliveryNote: e.target.value })} />
          <Input label="Internal Note" value={editForm.internalNote} onChange={(e) => setEditForm({ ...editForm, internalNote: e.target.value })} />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowEditModal(false)}>Cancel</Button>
            <Button variant="primary" icon={<Save className="h-4 w-4" />} onClick={handleEdit} isLoading={updateParcel.isPending}>Save</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog open={confirmAction === 'cancel'} onClose={() => setConfirmAction(null)} onConfirm={handleCancel} title="Cancel Parcel" message="Cancel this parcel? Any prepaid charge is refunded to the merchant's wallet. This action cannot be undone." variant="danger" confirmLabel="Cancel Parcel" isLoading={cancelParcel.isPending} />

      <Modal open={showStatusModal} onClose={() => setShowStatusModal(false)} title="Update Parcel Status" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Current status: <StatusBadge status={parcel.status} />
          </p>
          {nextStatuses.length === 0 ? (
            <p className="text-sm text-muted-foreground">This parcel is in a terminal status ({PARCEL_STATUS_LABELS[parcel.status as keyof typeof PARCEL_STATUS_LABELS] || parcel.status}). No further transitions are available.</p>
          ) : (
            <>
              <Select label="New Status *" value={statusForm.status} options={nextStatuses.map((s: string) => ({ value: s, label: PARCEL_STATUS_LABELS[s as keyof typeof PARCEL_STATUS_LABELS] || s.replace(/_/g, ' ') }))} onChange={(e) => setStatusForm({ ...statusForm, status: e.target.value })} />
              <Input label="Note (optional)" value={statusForm.note} onChange={(e) => setStatusForm({ ...statusForm, note: e.target.value })} placeholder="Note recorded on the tracking event" />
              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={() => setShowStatusModal(false)}>Cancel</Button>
                <Button variant="primary" onClick={handleStatus} isDisabled={!statusForm.status} isLoading={statusMutation.isPending}>Update Status</Button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <Modal open={showPriorityModal} onClose={() => setShowPriorityModal(false)} title="Update Parcel Priority" size="sm">
        <div className="space-y-4">
          <Select label="Priority" value={priorityForm.priority} options={PRIORITY_OPTIONS.map((p) => ({ value: p, label: p.replace(/_/g, ' ') }))} onChange={(e) => setPriorityForm({ ...priorityForm, priority: e.target.value })} />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowPriorityModal(false)}>Cancel</Button>
            <Button variant="primary" onClick={handlePriority} isLoading={priorityMutation.isPending}>Update Priority</Button>
          </div>
        </div>
      </Modal>

      <Modal open={showReturnModal} onClose={() => setShowReturnModal(false)} title="Request Return to Merchant" size="md">
        <div className="space-y-4">
          <Input label="Reason *" value={returnForm.reason} onChange={(e) => setReturnForm({ ...returnForm, reason: e.target.value })} placeholder="e.g. Recipient refused the parcel (min 5 characters)" error={returnForm.reason && returnForm.reason.trim().length < 5 ? 'Reason must be at least 5 characters' : undefined} />
          <Input label="Details (optional)" value={returnForm.description} onChange={(e) => setReturnForm({ ...returnForm, description: e.target.value })} placeholder="Additional return details" />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowReturnModal(false)}>Cancel</Button>
            <Button variant="primary" icon={<RotateCcw className="h-4 w-4" />} onClick={handleReturn} isLoading={returnParcel.isPending}>Request Return</Button>
          </div>
        </div>
      </Modal>

      <Modal open={showRiderModal} onClose={() => setShowRiderModal(false)} title="Assign Delivery Rider" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            The parcel moves to <span className="font-medium">Out for Delivery</span>; a delivery assignment with a recipient OTP is created.
          </p>
          {parcel.rider && <p className="text-xs text-muted-foreground">Currently assigned rider: <span className="font-medium">{parcel.rider.name || parcel.riderName}</span></p>}
          <Select label="Rider *" placeholder="Select a rider" value={riderId} options={riderOptions} onChange={(e) => setRiderId(e.target.value)} />
          {riderOptions.length === 0 && <p className="text-xs text-muted-foreground">No riders available.</p>}
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowRiderModal(false)}>Cancel</Button>
            <Button variant="primary" icon={<UserPlus className="h-4 w-4" />} isDisabled={!riderId} isLoading={assignRiderMutation.isPending} onClick={() => assignRiderMutation.mutate(riderId)}>
              Assign Rider
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={showMergeModal} onClose={() => setShowMergeModal(false)} title="Merge Into Consolidated Parcel" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Select parcels of the same merchant to consolidate with <span className="font-mono font-medium text-primary">{parcel.trackingNumber}</span>. Two or more parcels total; originals are cancelled.
          </p>
          <Input
            placeholder="Search other parcels by tracking number..."
            value={mergeSearch}
            onChange={(e) => setMergeSearch(e.target.value)}
          />
          <div className="rounded-xl border border-border divide-y divide-border max-h-52 overflow-y-auto">
            {(mergeCandidates.data?.data ?? []).filter((p: any) => getRowId(p) !== id).map((p: any) => {
              const pid = getRowId(p);
              const already = mergeIds.includes(pid);
              return (
                <button key={pid} type="button" disabled={already}
                  onClick={() => setMergeIds((prev) => already ? prev.filter((x) => x !== pid) : [...prev, pid])}
                  className={`w-full flex items-center justify-between px-4 py-2 text-left text-sm hover:bg-accent ${already ? 'bg-soft-green' : ''}`}>
                  <span>
                    <span className="font-mono font-medium text-primary">{p.trackingNumber}</span>
                    <span className="text-muted-foreground/70 ml-2">→ {p.recipientName} · {p.recipientDistrict}</span>
                  </span>
                  {already && <span className="text-xs text-primary font-medium">Selected</span>}
                </button>
              );
            })}
            {(mergeCandidates.data?.data ?? []).length === 0 && (
              <p className="px-4 py-3 text-sm text-muted-foreground/70">{mergeCandidates.isLoading ? 'Searching…' : 'No parcels found.'}</p>
            )}
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowMergeModal(false)}>Cancel</Button>
            <Button variant="primary" icon={<Combine className="h-4 w-4" />} isDisabled={mergeIds.length === 0} isLoading={mergeMutation.isPending}
              onClick={() => mergeMutation.mutate()}>
              Merge {mergeIds.length + 1} Parcels
            </Button>
          </div>
        </div>
      </Modal>

      <Modal open={showPodModal} onClose={() => setShowPodModal(false)} title={`Proof of Delivery — ${parcel.trackingNumber}`} size="md">
        {podLoading ? (
          <div className="flex justify-center py-8"><Spinner size="lg" /></div>
        ) : pod ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div><p className="text-xs text-muted-foreground">Status</p><StatusBadge status={pod.status} /></div>
              <div><p className="text-xs text-muted-foreground">Delivered At</p><p className="font-medium text-foreground">{pod.deliveredAt ? format(new Date(pod.deliveredAt), 'MMM d, yyyy HH:mm') : '—'}</p></div>
              <div><p className="text-xs text-muted-foreground">Recipient</p><p className="font-medium text-foreground">{pod.recipientName}</p><p className="text-xs text-muted-foreground">{pod.recipientPhone}</p></div>
              <div><p className="text-xs text-muted-foreground">COD Amount</p><p className="font-medium text-foreground">{pod.codAmount ? `৳${pod.codAmount}` : '—'}</p></div>
            </div>
              {pod.rider && parcel.rider && (
                <div className="p-3 bg-soft-green rounded-xl border border-success/20">
                  <p className="text-xs font-semibold uppercase tracking-wider text-success flex items-center gap-1">
                    <Shield className="h-3 w-3" /> Rider Details
                  </p>
                  <div className="mt-2 flex items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-success text-success">
                      <User className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">{parcel.rider.name || parcel.riderName || '—'}</p>
                      {parcel.rider.phone && <a href={"tel:" + parcel.rider.phone} className="text-xs text-primary hover:underline">{parcel.rider.phone}</a>}
                    </div>
                    {pod.rider.deliveredAt && <span className="ml-auto text-xs text-success">Delivered {format(new Date(pod.rider.deliveredAt), 'MMM d, HH:mm')}</span>}
                  </div>
                </div>
              )}
              {pod.deliveryPhoto ? (
              <img src={pod.deliveryPhoto} alt="Delivery proof" className="w-full rounded-xl border border-border" />
            ) : (
              <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No delivery photo captured</div>
            )}
            {pod.signature && <div className="rounded-xl bg-muted p-4"><p className="text-xs text-muted-foreground mb-1">Recipient Signature</p><img src={pod.signature} alt="Signature" className="h-16" /></div>}
            {pod.deliveryNote && <div className="rounded-xl bg-warning/10 p-3 text-sm text-foreground"><p className="text-xs text-warning font-medium">Delivery Note</p>{pod.deliveryNote}</div>}
            {pod.events?.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">Delivery Events</p>
                {pod.events.map((e: any, i: number) => (
                  <div key={i} className="flex justify-between text-sm border-b border-border pb-2 last:border-0">
                    <span className="text-foreground">{e.status.replace(/_/g, ' ')}{e.note ? ` — ${e.note}` : ''}</span>
                    <span className="text-xs text-muted-foreground/70">{e.createdAt ? format(new Date(e.createdAt), 'MMM d, HH:mm') : ''}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <EmptyState title="No proof of delivery" description="This parcel has no delivery proof on record." />
        )}
      </Modal>

      <Modal open={showSplitModal} onClose={() => { setShowSplitModal(false); setSplitRows([emptySplitRow()]); setSplitSelections({}); }} title="Split Parcel" size="lg">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Create multiple parcels from this one. The original parcel will be cancelled.</p>
          <div className="space-y-4 max-h-[50vh] overflow-y-auto pr-1">
            {splitRows.map((row, i) => (
              <div key={i} className="rounded-xl border border-border p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-foreground">Parcel #{i + 1}</p>
                  {splitRows.length > 1 && (
                    <button type="button" className="text-destructive hover:text-danger" onClick={() => {
                      setSplitRows((prev) => prev.filter((_, j) => j !== i));
                      // Keep each row's selected area attached to the same row after removal.
                      setSplitSelections((prev) => {
                        const next: Record<number, RecipientAddressSelection | null> = {};
                        for (const key of Object.keys(prev)) {
                          const idx = Number(key);
                          if (idx === i) continue;
                          next[idx > i ? idx - 1 : idx] = prev[idx];
                        }
                        return next;
                      });
                    }}>
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <Input label="Recipient Name" value={row.recipientName} onChange={(e) => setSplitRows((prev) => prev.map((r, j) => j === i ? { ...r, recipientName: e.target.value } : r))} />
                  <Input label="Recipient Phone" value={row.recipientPhone} onChange={(e) => setSplitRows((prev) => prev.map((r, j) => j === i ? { ...r, recipientPhone: e.target.value } : r))} />
                  <div className="md:col-span-2">
                    <RecipientAddressInput
                      label="Recipient Address"
                      value={row.recipientAddress}
                      onValueChange={(value) => setSplitRows((prev) => prev.map((r, j) => j === i ? { ...r, recipientAddress: value } : r))}
                      selection={splitSelections[i] ?? null}
                      onSelectionChange={(selection) => {
                        setSplitSelections((prev) => ({ ...prev, [i]: selection }));
                        if (!selection) return;
                        setSplitRows((prev) => prev.map((r, j) => j === i ? {
                          ...r,
                          recipientDivision: selection.divisionName ?? r.recipientDivision,
                          recipientDistrict: selection.districtName ?? r.recipientDistrict,
                          recipientCity: selection.thanaName ?? selection.upazilaName ?? selection.areaName ?? r.recipientCity,
                        } : r));
                      }}
                      helperText="Type the full delivery address. We will detect the city, thana and area for you."
                    />
                  </div>
                  <Input label="City" value={row.recipientCity} onChange={(e) => setSplitRows((prev) => prev.map((r, j) => j === i ? { ...r, recipientCity: e.target.value } : r))} />
                  <Input label="District" value={row.recipientDistrict} onChange={(e) => setSplitRows((prev) => prev.map((r, j) => j === i ? { ...r, recipientDistrict: e.target.value } : r))} />
                  <Input label="Division" value={row.recipientDivision} onChange={(e) => setSplitRows((prev) => prev.map((r, j) => j === i ? { ...r, recipientDivision: e.target.value } : r))} />
                  <Input label="Weight (kg)" type="number" value={row.weight} onChange={(e) => setSplitRows((prev) => prev.map((r, j) => j === i ? { ...r, weight: e.target.value } : r))} />
                  <Input label="COD Amount (৳)" type="number" value={row.codAmount} onChange={(e) => setSplitRows((prev) => prev.map((r, j) => j === i ? { ...r, codAmount: e.target.value } : r))} />
                  <div className="md:col-span-2">
                  <Input label="Contents" value={row.contents} onChange={(e) => setSplitRows((prev) => prev.map((r, j) => j === i ? { ...r, contents: e.target.value } : r))} />
                </div>
                </div>
              </div>
            ))}
          </div>
          <Button variant="outline" icon={<Plus className="h-4 w-4" />} onClick={() => setSplitRows((prev) => [...prev, emptySplitRow()])}>Add Parcel</Button>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowSplitModal(false)}>Cancel</Button>
            <Button variant="primary" icon={<Scissors className="h-4 w-4" />} onClick={() => splitMutation.mutate(splitRows)} isDisabled={splitRows.length === 0} isLoading={splitMutation.isPending}>Split Into {splitRows.length} Parcels</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function TrackingTimeline({ trackingNumber, currentStatus }: { trackingNumber: string; currentStatus?: string }) {
  const { data: timeline, isLoading, isError, refetch } = useParcelTimeline(trackingNumber);
  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;
  const events: any[] = Array.isArray(timeline) ? timeline : ((timeline as any)?.data ?? []);
  if (events.length === 0) {
    return (
      <div className="space-y-6">
        <TrackingJourney currentStatus={currentStatus} events={[]} />
        <Card><EmptyState title="No tracking events" description="No tracking updates yet." /></Card>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <TrackingJourney currentStatus={currentStatus} events={events} />
      <Card><CardContent><div className="space-y-4">
        <p className="text-sm font-medium text-muted-foreground">Event Log</p>
        {events.map((event: any, i: number) => (
          <div key={i} className="flex gap-3">
            <div className="flex flex-col items-center">
              <div className="w-3 h-3 rounded-full bg-primary mt-1.5" />
              {i < events.length - 1 && <div className="w-0.5 flex-1 bg-muted my-1" />}
            </div>
            <div className="flex-1 pb-4">
              <p className="text-sm font-medium text-foreground">
                {PARCEL_STATUS_LABELS[event.status as keyof typeof PARCEL_STATUS_LABELS] || event.status?.replace(/_/g, ' ')}
              </p>
              <p className="text-xs text-muted-foreground">{event.location ? `${event.location} — ` : ''}{event.createdAt ? format(new Date(event.createdAt), 'MMM d, yyyy HH:mm') : ''}</p>
              {(event.note || event.remark) && <p className="text-xs text-muted-foreground/70 mt-0.5">{event.note || event.remark}</p>}
            </div>
          </div>
        ))}
      </div></CardContent></Card>
    </div>
  );
}

function ScanHistory({ parcelId }: { parcelId: string }) {
  const { data: scans, isLoading, isError, refetch } = useParcelScans(parcelId);
  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;
  if (isError) {
    return (
      <Card>
        <EmptyState
          title="Could not load scans"
          description="Please retry."
          action={<Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>}
        />
      </Card>
    );
  }
  const scanList: any[] = Array.isArray(scans) ? scans : ((scans as any)?.scans ?? (scans as any)?.data ?? []);
  if (scanList.length === 0) return <Card><EmptyState title="No scans" description="No scan history available." /></Card>;
  return (
    <Card><CardContent><div className="divide-y divide-border">
      {scanList.map((scan: any, i: number) => {
        const lat = Number(scan.latitude);
        const lng = Number(scan.longitude);
        const hasCoords = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0);
        const mapUrl = hasCoords
          ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
          : scan.location
            ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(scan.location)}`
            : null;
        return (
          <div key={scan.id || i} className="flex items-start gap-3 py-3">
            {scan.photo ? (
              <a href={scan.photo} target="_blank" rel="noreferrer" className="flex-shrink-0">
                <img
                  src={scan.photo}
                  alt={`${scan.scanType || 'Scan'} evidence`}
                  className="h-16 w-16 rounded-lg border border-border object-cover hover:opacity-90"
                />
              </a>
            ) : (
              <div className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground">
                <Camera className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-medium text-foreground">
                  {String(scan.scanType || scan.action || scan.type || 'Scan').replace(/_/g, ' ')}
                </p>
                {hasCoords && <Badge variant="blue">GPS</Badge>}
                {scan.photo ? <Badge variant="green">Photo</Badge> : null}
              </div>
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="h-3 w-3 flex-shrink-0" />
                <span className="break-all">
                  {hasCoords ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : scan.location || 'Location not captured'}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-muted-foreground/70">
                {scan.createdAt ? format(new Date(scan.createdAt), 'MMM d, yyyy HH:mm') : ''}
                {scan.scannedBy ? ` · by ${String(scan.scannedBy).slice(0, 8)}` : ''}
              </p>
              {mapUrl ? (
                <a href={mapUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex text-xs font-medium text-primary hover:underline">
                  View on map
                </a>
              ) : null}
            </div>
          </div>
        );
      })}
    </div></CardContent></Card>
  );
}

function ActivityFeed({ parcelId }: { parcelId: string }) {
  const { data: activity, isLoading, isError, refetch } = useParcelFullTimeline(parcelId);
  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;
  const items: any[] = Array.isArray(activity) ? activity : ((activity as any)?.activity ?? (activity as any)?.data ?? []);
  if (items.length === 0) return <Card><EmptyState title="No activity" description="No activity recorded for this parcel." /></Card>;
  return (
    <Card><CardContent><div className="space-y-4">
      {items.map((event: any, i: number) => (
        <div key={i} className="flex gap-3">
          <div className="flex flex-col items-center">
            <div className={`w-3 h-3 rounded-full mt-1.5 ${event.type === 'audit' ? 'bg-warning' : 'bg-primary'}`} />
            {i < items.length - 1 && <div className="w-0.5 flex-1 bg-muted my-1" />}
          </div>
          <div className="flex-1 pb-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-foreground">{event.label || event.action || event.status?.replace(/_/g, ' ')}</p>
              <Badge variant={event.type === 'audit' ? 'amber' : 'blue'}>{event.type || 'event'}</Badge>
            </div>
            {event.description && <p className="text-xs text-muted-foreground mt-0.5">{event.description}</p>}
            <p className="text-xs text-muted-foreground/70 mt-0.5">
              {event.location ? `${event.location} — ` : ''}{event.createdAt ? format(new Date(event.createdAt), 'MMM d, yyyy HH:mm') : ''}
            </p>
          </div>
        </div>
      ))}
    </div></CardContent></Card>
  );
}