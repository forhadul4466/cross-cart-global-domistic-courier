import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ridersApi, hubsApi } from '@crosscart/api-client';
import { usePagination } from '@crosscart/hooks';
import { Card, CardHeader, CardContent, PageHeader, Button, Badge, Tabs, TabList, Tab, TabPanel, Spinner, EmptyState, ConfirmDialog, StatCard, DataTable, Modal, Input, Select, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { Star, Phone, Mail, Truck, CheckCircle, Wallet, MapPin, Clock, TrendingUp, Pencil, Trash2, Save, XCircle, FileImage } from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';
import PermissionsManager from '../components/PermissionsManager';

const columnHelper = createColumnHelper<any>();

/** Ratings can arrive as a number or an object ({ score }); never blank the page over it. */
function formatRating(value: unknown): string {
  const raw = value && typeof value === 'object' ? (value as any).score : value;
  const num = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(num) && num > 0 ? num.toFixed(1) : '—';
}

const RIDER_STATUS_VARIANT: Record<string, 'green' | 'gray' | 'amber' | 'blue' | 'purple'> = {
  ONLINE: 'green',
  OFFLINE: 'gray',
  BUSY: 'amber',
  ON_DELIVERY: 'blue',
  ON_BREAK: 'purple',
};

const earningColumns = [
  columnHelper.accessor('type', { header: 'Type', cell: (info) => <Badge variant="blue">{info.getValue()}</Badge> }),
  columnHelper.accessor('amount', { header: 'Amount', cell: (info) => `৳${info.getValue()?.toLocaleString() || '0'}` }),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <Badge variant={info.getValue() === 'PAID' ? 'green' : 'amber'}>{info.getValue()}</Badge> }),
  columnHelper.accessor('description', { header: 'Description', cell: (info) => info.getValue() || '—' }),
  columnHelper.accessor('createdAt', { header: 'Date', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy h:mm a') : '—' }),
];

const attendanceColumns = [
  columnHelper.accessor('date', { header: 'Date', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—' }),
  columnHelper.accessor('checkIn', { header: 'Check In', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'h:mm a') : '—' }),
  columnHelper.accessor('checkOut', { header: 'Check Out', cell: (info) => info.getValue() ? format(new Date(info.getValue()), 'h:mm a') : '—' }),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <Badge variant="blue">{info.getValue()}</Badge> }),
  columnHelper.accessor('locationCheckIn', { header: 'Check-in Location', cell: (info) => info.getValue() || '—' }),
  columnHelper.accessor('notes', { header: 'Notes', cell: (info) => info.getValue() || '—' }),
];

function EarningsTab({ riderId }: { riderId: string }) {
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['rider-earnings', riderId, queryParams],
    queryFn: () => ridersApi.getEarnings(riderId, queryParams),
    enabled: !!riderId,
  });

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;

  return (
    <DataTable
      columns={earningColumns}
      data={data?.data ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => refetch()}
      total={data?.meta?.total}
      page={page}
      onPageChange={setPage}
      emptyMessage="No earnings recorded yet"
    />
  );
}

function AttendanceTab({ riderId }: { riderId: string }) {
  const { page, setPage, queryParams } = usePagination();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['rider-attendance', riderId, queryParams],
    queryFn: () => ridersApi.getAttendance(riderId, queryParams),
    enabled: !!riderId,
  });

  if (isLoading) return <div className="flex justify-center py-8"><Spinner size="lg" /></div>;

  return (
    <DataTable
      columns={attendanceColumns}
      data={data?.data ?? []}
      isLoading={isLoading}
      isError={isError}
      onRetry={() => refetch()}
      total={data?.meta?.total}
      page={page}
      onPageChange={setPage}
      emptyMessage="No attendance records yet"
    />
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-muted-foreground flex-shrink-0">{label}</dt>
      <dd className="text-foreground text-right">{value}</dd>
    </div>
  );
}

export default function RiderDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showVerify, setShowVerify] = useState(false);
  const [showReject, setShowReject] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showToggle, setShowToggle] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [editForm, setEditForm] = useState({
    alternatePhone: '', vehicleType: '', vehicleRegNo: '', drivingLicense: '', emergencyContact: '', hubId: '',
  });

  const { data: hubsData } = useQuery({
    queryKey: ['hubs', { page: 1, limit: 100 }],
    queryFn: () => hubsApi.list({ page: 1, limit: 100 }),
  });
  const hubs = hubsData?.data ?? [];

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['rider-detail', id],
    queryFn: () => ridersApi.getById(id!),
    enabled: !!id,
  });
  const rider = (data as any);

  const { data: perfData, isLoading: perfLoading } = useQuery({
    queryKey: ['rider-performance', id],
    queryFn: () => ridersApi.getPerformance(id!),
    enabled: !!id,
  });
  const performance = (perfData as any);

  const verifyMutation = useMutation({
    mutationFn: () => ridersApi.verify(id!),
    onSuccess: () => { toast({ title: 'Rider approved successfully', type: 'success' }); setShowVerify(false); queryClient.invalidateQueries({ queryKey: ['rider-detail', id] }); queryClient.invalidateQueries({ queryKey: ['riders'] }); },
    onError: () => toast({ title: 'Failed to approve rider', type: 'error' }),
  });

  const rejectMutation = useMutation({
    mutationFn: () => ridersApi.reject(id!, rejectReason || undefined),
    onSuccess: () => { toast({ title: 'Rider verification rejected', type: 'success' }); setShowReject(false); setRejectReason(''); queryClient.invalidateQueries({ queryKey: ['rider-detail', id] }); queryClient.invalidateQueries({ queryKey: ['riders'] }); },
    onError: () => toast({ title: 'Failed to reject rider', type: 'error' }),
  });

  const toggleMutation = useMutation({
    mutationFn: () => ridersApi.update(id!, { isActive: !rider.isActive }),
    onSuccess: () => { toast({ title: rider.isActive ? 'Rider deactivated' : 'Rider activated', type: 'success' }); setShowToggle(false); queryClient.invalidateQueries({ queryKey: ['rider-detail', id] }); queryClient.invalidateQueries({ queryKey: ['riders'] }); },
    onError: () => toast({ title: 'Failed to update rider', type: 'error' }),
  });

  const openEdit = () => {
    setEditForm({
      alternatePhone: rider.alternatePhone || '',
      vehicleType: rider.vehicleType || '',
      vehicleRegNo: rider.vehicleRegNo || '',
      drivingLicense: rider.drivingLicense || '',
      emergencyContact: rider.emergencyContact || '',
      hubId: rider.hubId || (rider.hub?.id) || '',
    });
    setShowEdit(true);
  };

  const editMutation = useMutation({
    mutationFn: () => {
      const data: Record<string, any> = {
        alternatePhone: editForm.alternatePhone.trim() || undefined,
        vehicleType: editForm.vehicleType || undefined,
        vehicleRegNo: editForm.vehicleRegNo.trim() || undefined,
        drivingLicense: editForm.drivingLicense.trim() || undefined,
        emergencyContact: editForm.emergencyContact.trim() || undefined,
      };
      if (editForm.hubId) data.hubId = editForm.hubId;
      return ridersApi.update(id!, data);
    },
    onSuccess: () => { toast({ title: 'Rider updated', type: 'success' }); setShowEdit(false); queryClient.invalidateQueries({ queryKey: ['rider-detail', id] }); queryClient.invalidateQueries({ queryKey: ['riders'] }); },
    onError: () => toast({ title: 'Failed to update rider', type: 'error' }),
  });

  const deleteMutation = useMutation({
    mutationFn: () => ridersApi.remove(id!),
    onSuccess: () => { toast({ title: 'Rider deleted', type: 'success' }); navigate('/riders'); },
    onError: () => toast({ title: 'Failed to delete rider', type: 'error' }),
  });

  if (isLoading) {
    return <div className="flex items-center justify-center h-96"><Spinner size="lg" /></div>;
  }

if (isError) {
    return (
      <EmptyState
        title="Failed to load rider"
        description="The rider could not be loaded. Check the connection and try again."
        action={<Button variant="outline" onClick={() => refetch()}>Retry</Button>}
      />
    );
  }


  if (!rider) {
    return (
      <EmptyState
        title="Rider not found"
        description="The rider you are looking for does not exist."
        action={<Button variant="primary" onClick={() => navigate('/riders')}>Back to Riders</Button>}
      />
    );
  }


  const user = rider.user || {};
  const wallet = rider.wallet || {};
  const statusVariant = RIDER_STATUS_VARIANT[rider.status] || 'gray';

  return (
    <div className="space-y-6">
      <PageHeader
        title={user.fullName || rider.name || 'Rider'}
        subtitle={`${user.phone || rider.phone || '—'} · ${rider.hub?.name || 'Unassigned hub'}`}
        onBack={() => navigate('/riders')}
        actions={
          <div className="flex flex-wrap gap-2">
            {!rider.isVerified && (
              <>
                <Button variant="success" icon={<CheckCircle className="h-4 w-4" />} onClick={() => setShowVerify(true)}>
                  Approve Rider
                </Button>
                <Button variant="danger" icon={<XCircle className="h-4 w-4" />} onClick={() => setShowReject(true)}>
                  Reject
                </Button>
              </>
            )}
            <Button variant="outline" icon={<Pencil className="h-4 w-4" />} onClick={openEdit}>Edit</Button>
            <Button variant={rider.isActive ? 'danger' : 'success'} onClick={() => setShowToggle(true)}>
              {rider.isActive ? 'Deactivate' : 'Activate'}
            </Button>
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setShowDelete(true)}>
              Delete
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Rating" value={formatRating(rider.rating)} icon={<Star className="h-5 w-5 text-warning" />} />
        <StatCard label="Total Deliveries" value={(rider.totalDeliveries ?? 0).toLocaleString()} icon={<Truck className="h-5 w-5" />} />
        <StatCard label="Wallet Balance" value={`৳${(wallet.balance ?? 0).toLocaleString()}`} icon={<Wallet className="h-5 w-5" />} />
        <StatCard label="Status" value={rider.status || 'OFFLINE'} icon={<MapPin className="h-5 w-5" />} />
      </div>

      <Tabs defaultValue="overview">
        <TabList>
          <Tab value="overview">Overview</Tab>
          <Tab value="performance">Performance</Tab>
          <Tab value="earnings">Earnings</Tab>
          <Tab value="attendance">Attendance</Tab>
          <Tab value="permissions">Permissions</Tab>
        </TabList>

        <TabPanel value="overview">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Card>
              <CardHeader><h3 className="text-lg font-semibold">Personal Information</h3></CardHeader>
              <CardContent>
                <dl className="divide-y divide-border text-sm">
                  <InfoRow label="Full Name" value={user.fullName || rider.name || '—'} />
                  <InfoRow label="Phone" value={<span className="flex items-center justify-end gap-1"><Phone className="h-3.5 w-3.5 text-muted-foreground/70" />{user.phone || rider.phone || '—'}</span>} />
                  <InfoRow label="Email" value={<span className="flex items-center justify-end gap-1"><Mail className="h-3.5 w-3.5 text-muted-foreground/70" />{user.email || 'N/A'}</span>} />
                  <InfoRow label="Alternate Phone" value={rider.alternatePhone || 'N/A'} />
                  <InfoRow label="Emergency Contact" value={rider.emergencyContact || 'N/A'} />
                  <InfoRow label="NID Number" value={rider.nidNumber || 'N/A'} />
                  <InfoRow label="Joined" value={rider.createdAt ? format(new Date(rider.createdAt), 'MMM d, yyyy') : '—'} />
                </dl>
              </CardContent>
            </Card>

            <div className="space-y-6">
              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Vehicle & Documents</h3></CardHeader>
                <CardContent>
                  <dl className="divide-y divide-border text-sm">
                    <InfoRow label="Vehicle Type" value={rider.vehicleType || '—'} />
                    <InfoRow label="Vehicle Reg No" value={rider.vehicleRegNo || '—'} />
                    <InfoRow label="Driving License" value={rider.drivingLicense || '—'} />
                    <InfoRow label="Assigned Hub" value={rider.hub?.name || 'Unassigned'} />
                    <InfoRow label="Hub Code" value={rider.hub?.code || '—'} />
                  </dl>
                </CardContent>
              </Card>

              <Card>
                <CardHeader><h3 className="text-lg font-semibold">KYC Documents</h3></CardHeader>
                <CardContent>
                  <div className="mb-3 flex flex-wrap gap-2">
                    <Badge variant={rider.kycStatus === 'VERIFIED' ? 'green' : rider.kycStatus === 'REJECTED' ? 'red' : 'amber'}>
                      {rider.kycStatus || 'PENDING'}
                    </Badge>
                    {rider.kycRejectedReason && (
                      <span className="text-xs text-destructive">{rider.kycRejectedReason}</span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {[
                      { label: 'Profile Photo', url: rider.profilePhoto },
                      { label: 'NID Photo', url: rider.nidPhoto },
                      { label: 'Driving License', url: rider.licensePhoto },
                      { label: 'Vehicle Photo', url: rider.vehiclePhoto },
                    ].map((doc) =>
                      doc.url ? (
                        <a key={doc.label} href={doc.url} target="_blank" rel="noreferrer" className="group block">
                          <div className="relative overflow-hidden rounded-lg border border-border bg-muted">
                            <img src={doc.url} alt={doc.label} className="h-32 w-full object-cover transition-transform group-hover:scale-105" />
                            <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/40">
                              <span className="text-xs font-medium text-white opacity-0 transition-opacity group-hover:opacity-100">View</span>
                            </div>
                          </div>
                          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><FileImage className="h-3 w-3" />{doc.label}</p>
                        </a>
                      ) : null,
                    )}
                  </div>
                  {!rider.nidPhoto && !rider.licensePhoto && !rider.vehiclePhoto && !rider.profilePhoto && (
                    <p className="text-sm text-muted-foreground">No KYC documents uploaded yet.</p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Account Status</h3></CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant={rider.isVerified ? 'green' : 'amber'}>{rider.isVerified ? 'Verified' : 'Pending Verification'}</Badge>
                    <Badge variant={statusVariant}>{rider.status || 'OFFLINE'}</Badge>
                    <Badge variant={rider.isActive ? 'green' : 'gray'}>{rider.isActive ? 'Active' : 'Inactive'}</Badge>
                  </div>
                  <dl className="divide-y divide-border text-sm mt-4">
                    <InfoRow label="Wallet Earned" value={`৳${(wallet.totalEarned ?? 0).toLocaleString()}`} />
                    <InfoRow label="Wallet Withdrawn" value={`৳${(wallet.totalWithdrawn ?? 0).toLocaleString()}`} />
                    <InfoRow label="Last Transaction" value={wallet.lastTransactionAt ? format(new Date(wallet.lastTransactionAt), 'MMM d, yyyy h:mm a') : '—'} />
                  </dl>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabPanel>

        <TabPanel value="performance">
          {perfLoading ? (
            <div className="flex justify-center py-8"><Spinner size="lg" /></div>
          ) : !performance ? (
            <EmptyState title="No performance data" description="Performance metrics are not available for this rider yet." />
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
                <StatCard label="Successful Deliveries" value={(performance.successfulDeliveries ?? 0).toLocaleString()} icon={<CheckCircle className="h-5 w-5 text-success" />} />
                <StatCard label="Failed Deliveries" value={(performance.failedDeliveries ?? 0).toLocaleString()} icon={<Truck className="h-5 w-5 text-destructive" />} />
                <StatCard label="On-Time Deliveries" value={(performance.onTimeDeliveries ?? 0).toLocaleString()} icon={<Clock className="h-5 w-5 text-primary" />} />
                <StatCard label="Rating" value={formatRating(performance.rating)} icon={<Star className="h-5 w-5 text-warning" />} />
                <StatCard label="Avg Delivery Time" value={performance.avgDeliveryTime ? `${performance.avgDeliveryTime} min` : '—'} icon={<Clock className="h-5 w-5" />} />
                <StatCard label="Total Distance" value={performance.totalDistance ? `${performance.totalDistance} km` : '—'} icon={<TrendingUp className="h-5 w-5" />} />
              </div>

              <Card>
                <CardHeader><h3 className="text-lg font-semibold">Deliveries Breakdown</h3></CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Success Rate</p>
                      <div className="h-3 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full bg-success rounded-full"
                          style={{ width: `${performance.totalDeliveries ? Math.round((performance.successfulDeliveries / performance.totalDeliveries) * 100) : 0}%` }}
                        />
                      </div>
                      <p className="text-sm font-medium text-foreground mt-2">
                        {performance.totalDeliveries ? Math.round((performance.successfulDeliveries / performance.totalDeliveries) * 100) : 0}%
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">On-Time Rate</p>
                      <div className="h-3 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full bg-primary rounded-full"
                          style={{ width: `${performance.totalDeliveries ? Math.round((performance.onTimeDeliveries / performance.totalDeliveries) * 100) : 0}%` }}
                        />
                      </div>
                      <p className="text-sm font-medium text-foreground mt-2">
                        {performance.totalDeliveries ? Math.round((performance.onTimeDeliveries / performance.totalDeliveries) * 100) : 0}%
                      </p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground mb-2">Total Deliveries</p>
                      <div className="h-3 rounded-full bg-muted overflow-hidden">
                        <div className="h-full bg-primary rounded-full" style={{ width: `${Math.min(100, performance.totalDeliveries)}%` }} />
                      </div>
                      <p className="text-sm font-medium text-foreground mt-2">{performance.totalDeliveries ?? 0}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </TabPanel>

        <TabPanel value="earnings">
          <EarningsTab riderId={id!} />
        </TabPanel>

        <TabPanel value="attendance">
          <AttendanceTab riderId={id!} />
        </TabPanel>

        <TabPanel value="permissions">
          <PermissionsManager users={rider.user ? [rider.user] : []} onChanged={() => queryClient.invalidateQueries({ queryKey: ['rider-detail', id] })} />
        </TabPanel>
      </Tabs>

      <ConfirmDialog
        open={showVerify}
        onClose={() => setShowVerify(false)}
        onConfirm={() => verifyMutation.mutate()}
        title="Approve Rider"
        message="Are you sure you want to approve this rider? They will be able to accept delivery assignments."
        variant="info"
        confirmLabel="Approve"
        isLoading={verifyMutation.isPending}
      />

      <Modal open={showReject} onClose={() => setShowReject(false)} title="Reject Rider Verification" size="md">
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Rejecting this rider will block them from receiving delivery assignments until re-approved. You can add a reason for the rejection (shown to the rider).
          </p>
          <Input
            label="Reason (optional)"
            placeholder="e.g. Invalid NID document"
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowReject(false)}>Cancel</Button>
            <Button variant="danger" icon={<XCircle className="h-4 w-4" />} isLoading={rejectMutation.isPending} onClick={() => rejectMutation.mutate()}>
              Reject
            </Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={showToggle}
        onClose={() => setShowToggle(false)}
        onConfirm={() => toggleMutation.mutate()}
        title={rider.isActive ? 'Deactivate Rider' : 'Activate Rider'}
        message={rider.isActive ? 'This rider will stop receiving delivery assignments.' : 'This rider will be able to receive delivery assignments again.'}
        variant={rider.isActive ? 'danger' : 'info'}
        confirmLabel={rider.isActive ? 'Deactivate' : 'Activate'}
        isLoading={toggleMutation.isPending}
      />

      <Modal open={showEdit} onClose={() => setShowEdit(false)} title="Edit Rider" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Select
              label="Vehicle Type"
              placeholder="Select vehicle type"
              value={editForm.vehicleType}
              onChange={(e) => setEditForm((prev) => ({ ...prev, vehicleType: e.target.value }))}
              options={[
                { value: 'BIKE', label: 'Bike' },
                { value: 'CYCLE', label: 'Cycle' },
                { value: 'VAN', label: 'Van' },
                { value: 'CAR', label: 'Car' },
              ]}
            />
            <Input label="Vehicle Reg No" value={editForm.vehicleRegNo} onChange={(e) => setEditForm((prev) => ({ ...prev, vehicleRegNo: e.target.value }))} />
            <Input label="Alternate Phone" value={editForm.alternatePhone} onChange={(e) => setEditForm((prev) => ({ ...prev, alternatePhone: e.target.value }))} />
            <Input label="Driving License" value={editForm.drivingLicense} onChange={(e) => setEditForm((prev) => ({ ...prev, drivingLicense: e.target.value }))} />
            <Input label="Emergency Contact" value={editForm.emergencyContact} onChange={(e) => setEditForm((prev) => ({ ...prev, emergencyContact: e.target.value }))} />
            <Select
              label="Assigned Hub"
              placeholder="Select a hub"
              value={editForm.hubId}
              onChange={(e) => setEditForm((prev) => ({ ...prev, hubId: e.target.value }))}
              options={hubs.map((h: any) => ({ value: h.id, label: `${h.name} (${h.code})` }))}
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowEdit(false)}>Cancel</Button>
            <Button variant="primary" icon={<Save className="h-4 w-4" />} isLoading={editMutation.isPending} onClick={() => editMutation.mutate()}>Save Changes</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={showDelete}
        onClose={() => setShowDelete(false)}
        onConfirm={() => deleteMutation.mutate()}
        title="Delete Rider"
        message="Are you sure you want to delete this rider? Their account will be deactivated and they will no longer appear in lists."
        variant="danger"
        confirmLabel="Delete"
        isLoading={deleteMutation.isPending}
      />
    </div>
  );
}
