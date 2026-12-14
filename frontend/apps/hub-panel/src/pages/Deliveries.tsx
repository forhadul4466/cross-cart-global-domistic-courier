import React, { useMemo, useState } from 'react';
import {
  useCurrentUser,
  useHubDeliveries,
  useHubDeliveryStats,
  useHubDeliveryStatsFallback,
  useParcels,
  useRiders,
  useAssignDelivery,
  useAutoAssignDelivery,
  useReassignDelivery,
  useStartDelivery,
  useConfirmDelivery,
  useVerifyDeliveryOtp,
  useFailDelivery,
  useScheduleRedelivery,
  useRegenerateDeliveryOtp,
  usePagination,
  useDebounce,
} from '@crosscart/hooks';
import { DataTable, PageHeader, Badge, Button, Modal, StatCard, toast } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import {
  Package, PlayCircle, CheckCircle2, XCircle, CalendarClock, PlusCircle, Bike,
  RefreshCw, Search, ShieldCheck, UserCheck, Wand2, KeyRound,
} from 'lucide-react';
import { format } from 'date-fns';
import { formatCurrency } from '@crosscart/utils';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';
import { ParcelDetailButton } from '../components/ParcelDetail';

const columnHelper = createColumnHelper<any>();

const statusVariant: Record<string, any> = {
  ASSIGNED: 'purple',
  IN_TRANSIT: 'blue',
  DELIVERED: 'green',
  FAILED: 'red',
  CANCELLED: 'gray',
};

const ASSIGNABLE_PARCEL_STATUSES = 'ARRIVED_HUB,ARRIVED_DESTINATION_HUB,SORTED';
const MANAGE_ROLES = ['HUB_MANAGER', 'HUB_OPERATOR', 'SUPER_ADMIN', 'ADMIN'];

export default function Deliveries() {
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const canManage = MANAGE_ROLES.includes(user?.role || '');
  const canOverrideOtp = user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN';

  const { page, setPage, queryParams } = usePagination();
  const [statusFilter, setStatusFilter] = useState('');
  const [riderFilter, setRiderFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebounce(searchInput, 350);

  const listParams = {
    ...queryParams,
    ...(hubId ? { hubId } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(riderFilter ? { riderId: riderFilter } : {}),
    ...(search ? { search } : {}),
    // Do not fire a doomed request before an admin picks a hub.
    ...(hubId ? {} : { enabled: false }),
  };

  const { data, isLoading, isError, refetch } = useHubDeliveries(listParams);
  const statsQuery = useHubDeliveryStats({ hubId: hubId || undefined });
  const { data: fallbackStats, refetch: refetchFallbackStats } = useHubDeliveryStatsFallback(
    { hubId: hubId || undefined },
    statsQuery.isError,
  );
  const stats = statsQuery.data ?? fallbackStats;
  const statsAreCompatibility = !statsQuery.data && Boolean(fallbackStats);
  const { data: riderData } = useRiders({ hubId: hubId || undefined, limit: 100 });
  const riders = riderData?.data ?? [];

  const [parcelSearchInput, setParcelSearchInput] = useState('');
  const parcelSearch = useDebounce(parcelSearchInput, 350);
  const {
    data: parcelData,
    isLoading: parcelLoading,
    isError: parcelError,
    refetch: refetchParcels,
  } = useParcels({
    statuses: ASSIGNABLE_PARCEL_STATUSES,
    limit: 100,
    ...(hubId ? { hubId } : {}),
    ...(parcelSearch ? { search: parcelSearch } : {}),
  });

  const assignDelivery = useAssignDelivery();
  const autoAssignDelivery = useAutoAssignDelivery();
  const reassignDelivery = useReassignDelivery();
  const startDelivery = useStartDelivery();
  const verifyOtp = useVerifyDeliveryOtp();
  const confirmDelivery = useConfirmDelivery();
  const failDelivery = useFailDelivery();
  const scheduleRedelivery = useScheduleRedelivery();
  const regenerateOtp = useRegenerateDeliveryOtp();

  const [assignOpen, setAssignOpen] = useState(false);
  const [selectedParcels, setSelectedParcels] = useState<any[]>([]);
  const [selectedRider, setSelectedRider] = useState('');

  const [confirmTarget, setConfirmTarget] = useState<any | null>(null);
  const [otp, setOtp] = useState('');
  const [confirmNote, setConfirmNote] = useState('');
  const [receivedBy, setReceivedBy] = useState('');
  const [overrideOtp, setOverrideOtp] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');

  const [failTarget, setFailTarget] = useState<any | null>(null);
  const [failReason, setFailReason] = useState('');
  const [failNote, setFailNote] = useState('');

  const [redeliverTarget, setRedeliverTarget] = useState<any | null>(null);
  const [redeliverDate, setRedeliverDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [redeliverSlot, setRedeliverSlot] = useState('');

  const [reassignTarget, setReassignTarget] = useState<any | null>(null);
  const [reassignRider, setReassignRider] = useState('');

  const selectedCod = useMemo(
    () => selectedParcels.reduce((sum, parcel) => sum + Number(parcel.codAmount || 0), 0),
    [selectedParcels],
  );

  // Client-side narrowing keeps search/rider filters useful against older API
  // builds that ignore those query parameters.
  const visibleDeliveries = useMemo(() => {
    const rows = data?.data ?? [];
    const term = search.trim().toLowerCase();
    return rows.filter((row: any) => {
      if (riderFilter && row.rider?.id !== riderFilter) return false;
      if (!term) return true;
      const haystack = [
        row.parcel?.trackingNumber,
        row.parcel?.recipientName,
        row.parcel?.recipientPhone,
        row.rider?.phone,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [data?.data, riderFilter, search]);

  // No hub context — admins pick a hub, hub staff must be assigned first.
  if (!hubId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Delivery Tracking" subtitle="Deliveries assigned to your hub's riders" />
        <HubScopeRequired />
      </div>
    );
  }

  const resetAssign = () => {
    setAssignOpen(false);
    setSelectedParcels([]);
    setSelectedRider('');
    setParcelSearchInput('');
  };

  const handleAssign = async () => {
    if (selectedParcels.length === 0) {
      toast.error('Select at least one parcel');
      return;
    }
    if (!selectedRider) {
      toast.error('Select a rider, or use Auto-assign');
      return;
    }
    try {
      await assignDelivery.mutateAsync({
        parcelIds: selectedParcels.map((parcel: any) => parcel.id),
        riderId: selectedRider,
      });
      toast.success(`${selectedParcels.length} parcel(s) assigned for delivery`);
      resetAssign();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to assign delivery');
    }
  };

  const handleAutoAssign = async () => {
    if (selectedParcels.length === 0) {
      toast.error('Select at least one parcel');
      return;
    }
    let assigned = 0;
    let lastError = '';
    for (const parcel of selectedParcels) {
      try {
        const result = await autoAssignDelivery.mutateAsync({ parcelId: parcel.id, hubId: hubId || undefined });
        if (result) assigned += 1;
      } catch (error: any) {
        lastError = error?.response?.data?.message || error?.message || 'Auto-assign failed';
      }
    }
    if (assigned > 0) {
      toast.success(`${assigned} parcel(s) auto-assigned to the best rider`);
      resetAssign();
    }
    if (assigned < selectedParcels.length) {
      toast.error(lastError || `${selectedParcels.length - assigned} parcel(s) had no available rider`);
    }
  };

  const handleStart = async (row: any) => {
    try {
      await startDelivery.mutateAsync(row.id);
      toast.success(`Delivery started for ${row.parcel?.trackingNumber || ''}`);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to start delivery');
    }
  };

  const resetConfirm = () => {
    setConfirmTarget(null);
    setOtp('');
    setConfirmNote('');
    setReceivedBy('');
    setOverrideOtp(false);
    setOverrideReason('');
  };

  const handleConfirm = async () => {
    if (!confirmTarget) return;
    if (overrideOtp && !overrideReason.trim()) {
      toast.error('An override reason is required to bypass OTP verification');
      return;
    }
    if (!overrideOtp && !confirmTarget.otpVerified) {
      if (!/^\d{4,6}$/.test(otp.trim())) {
        toast.error('Enter the OTP sent to the recipient phone');
        return;
      }
      try {
        await verifyOtp.mutateAsync({ id: confirmTarget.id, otp: otp.trim() });
      } catch (error: any) {
        toast.error(error?.response?.data?.message || 'Invalid or expired OTP');
        return;
      }
    }
    try {
      await confirmDelivery.mutateAsync({
        id: confirmTarget.id,
        note: confirmNote || undefined,
        recipientName: receivedBy || undefined,
        ...(overrideOtp ? { overrideOtp: true, overrideReason: overrideReason.trim() } : {}),
      });
      toast.success(`Delivery confirmed for ${confirmTarget.parcel?.trackingNumber || ''}`);
      resetConfirm();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to confirm delivery');
    }
  };

  const handleResendOtp = async (row: any) => {
    try {
      await regenerateOtp.mutateAsync(row.id);
      toast.success('A fresh OTP has been sent to the recipient phone');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to resend OTP');
    }
  };

  const handleFail = async () => {
    if (!failTarget || !failReason.trim()) return;
    try {
      await failDelivery.mutateAsync({ id: failTarget.id, reason: failReason, note: failNote || undefined });
      toast.success(`Delivery marked failed for ${failTarget.parcel?.trackingNumber || ''}`);
      setFailTarget(null);
      setFailReason('');
      setFailNote('');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to mark delivery failed');
    }
  };

  const handleRedeliver = async () => {
    if (!redeliverTarget || !redeliverDate) return;
    try {
      await scheduleRedelivery.mutateAsync({
        id: redeliverTarget.id,
        scheduledDate: new Date(`${redeliverDate}T00:00:00+06:00`).toISOString(),
        ...(redeliverSlot ? { timeSlot: redeliverSlot } : {}),
      });
      toast.success(`Redelivery scheduled for ${format(new Date(redeliverDate), 'MMM d, yyyy')}`);
      setRedeliverTarget(null);
      setRedeliverSlot('');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to schedule redelivery');
    }
  };

  const handleReassign = async () => {
    if (!reassignTarget) return;
    try {
      await reassignDelivery.mutateAsync({
        assignmentId: reassignTarget.id,
        ...(reassignRider ? { riderId: reassignRider } : {}),
      });
      toast.success(reassignRider ? 'Delivery reassigned' : 'Delivery auto-assigned to the best rider');
      setReassignTarget(null);
      setReassignRider('');
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to reassign delivery');
    }
  };

  const columns = [
    columnHelper.accessor('parcel.trackingNumber', {
      header: 'Tracking #',
      cell: (info) => (
        <span className="font-mono text-sm font-medium text-primary">{info.getValue() || '—'}</span>
      ),
    }),
    columnHelper.accessor('parcel.recipientName', { header: 'Recipient', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('parcel.recipientDistrict', { header: 'District', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('parcel.codAmount', {
      header: 'COD',
      cell: (info) => (info.getValue() ? formatCurrency(Number(info.getValue())) : '—'),
    }),
    columnHelper.accessor('rider.phone', { header: 'Rider', cell: (info) => info.getValue() || '—' }),
    columnHelper.accessor('otpVerified', {
      header: 'OTP',
      cell: (info) => (info.getValue() ? <Badge variant="green">Verified</Badge> : <Badge variant="gray">Pending</Badge>),
    }),
    columnHelper.accessor('status', {
      header: 'Status',
      cell: (info) => <Badge variant={statusVariant[info.getValue()] || 'gray'}>{info.getValue() || '—'}</Badge>,
    }),
    columnHelper.accessor('deliveredAt', {
      header: 'Delivered',
      cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'MMM d, hh:mm a') : '—'),
    }),
    columnHelper.accessor('createdAt', {
      header: 'Assigned',
      cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'MMM d, hh:mm a') : '—'),
    }),
    columnHelper.display({
      id: 'parcel',
      header: '',
      cell: (info) => <ParcelDetailButton parcelId={info.row.original?.parcel?.id} />,
    }),
    columnHelper.display({
      id: 'actions',
      header: 'Actions',
      cell: (info) => {
        const row = info.row.original;
        const status = row.status;
        if (!canManage) return <span className="text-xs text-muted-foreground/60">—</span>;
        return (
          <div className="flex flex-wrap items-center gap-1">
            {status !== 'DELIVERED' && status !== 'FAILED' && !row.otpVerified ? (
              <Button
                variant="ghost"
                size="xs"
                icon={<RefreshCw className="h-3.5 w-3.5 text-muted-foreground" />}
                title="Send a fresh OTP SMS to the recipient"
                onClick={() => handleResendOtp(row)}
                isLoading={regenerateOtp.isPending && regenerateOtp.variables === row.id}
              >
                OTP
              </Button>
            ) : null}
            {status === 'ASSIGNED' ? (
              <Button variant="ghost" size="xs" icon={<PlayCircle className="h-3.5 w-3.5 text-primary" />} onClick={() => handleStart(row)}>
                Start
              </Button>
            ) : null}
            {status === 'IN_TRANSIT' ? (
              <>
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<CheckCircle2 className="h-3.5 w-3.5 text-green-600" />}
                  onClick={() => { setConfirmTarget(row); setOtp(''); }}
                >
                  Confirm
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  icon={<XCircle className="h-3.5 w-3.5 text-red-500" />}
                  onClick={() => { setFailTarget(row); setFailReason(''); setFailNote(''); }}
                >
                  Fail
                </Button>
              </>
            ) : null}
            {status === 'ASSIGNED' || status === 'IN_TRANSIT' ? (
              <Button
                variant="ghost"
                size="xs"
                icon={<UserCheck className="h-3.5 w-3.5 text-purple-600" />}
                title="Move this delivery to another rider"
                onClick={() => { setReassignTarget(row); setReassignRider(''); }}
              >
                Reassign
              </Button>
            ) : null}
            {status === 'FAILED' ? (
              <Button
                variant="ghost"
                size="xs"
                icon={<CalendarClock className="h-3.5 w-3.5 text-purple-600" />}
                onClick={() => setRedeliverTarget(row)}
              >
                Redeliver
              </Button>
            ) : null}
          </div>
        );
      },
    }),
  ];

  const refreshAll = () => {
    refetch();
    statsQuery.refetch();
    refetchFallbackStats();
    refetchParcels();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Delivery Tracking"
        subtitle="Assign riders, verify recipient OTP and manage last-mile exceptions for your hub"
        actions={
          canManage ? (
            <Button variant="primary" icon={<PlusCircle className="h-4 w-4" />} onClick={() => setAssignOpen(true)}>
              New Delivery
            </Button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Assigned" value={stats?.assigned ?? '—'} icon={<Bike className="h-5 w-5" />} />
        <StatCard label="In Transit" value={stats?.inTransit ?? '—'} icon={<Package className="h-5 w-5" />} />
        <StatCard label={statsAreCompatibility ? 'Delivered (all)' : 'Delivered Today'} value={stats?.deliveredToday ?? '—'} icon={<CheckCircle2 className="h-5 w-5" />} trend="up" />
        <StatCard label={statsAreCompatibility ? 'Failed (all)' : 'Failed Today'} value={stats?.failedToday ?? '—'} icon={<XCircle className="h-5 w-5" />} />
      </div>

      <DataTable
        columns={columns}
        data={visibleDeliveries}
        isLoading={isLoading}
        isError={isError}
        onRetry={refetch}
        errorMessage="Could not load deliveries for this hub."
        total={data?.meta?.total}
        page={page}
        onPageChange={setPage}
        toolbar={
          <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                value={searchInput}
                onChange={(event) => { setSearchInput(event.target.value); setPage(1); }}
                placeholder="Search tracking / recipient / phone"
                className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(event) => { setStatusFilter(event.target.value); setPage(1); }}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            >
              <option value="">All Statuses</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="IN_TRANSIT">In Transit</option>
              <option value="DELIVERED">Delivered</option>
              <option value="FAILED">Failed</option>
            </select>
            <select
              value={riderFilter}
              onChange={(event) => { setRiderFilter(event.target.value); setPage(1); }}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            >
              <option value="">All Riders</option>
              {riders.map((rider: any) => (
                <option key={rider.id} value={rider.id}>{rider.user?.fullName || rider.phone}</option>
              ))}
            </select>
            <Button variant="outline" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={refreshAll}>
              Refresh
            </Button>
          </div>
        }
        emptyMessage={
          statusFilter || riderFilter || search
            ? 'No deliveries match the current filters'
            : 'No deliveries yet — assign a parcel to a rider to start'
        }
      />

      <Modal
        open={assignOpen}
        onClose={resetAssign}
        title="New Delivery — Assign Parcels to Rider"
        size="lg"
      >
        <div className="space-y-4">
          <div className="grid gap-3 rounded-lg bg-muted p-3 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2">
              <label className="block text-xs font-medium text-muted-foreground">Assign to rider</label>
              <select
                value={selectedRider}
                onChange={(event) => setSelectedRider(event.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
              >
                <option value="">Select a rider...</option>
                {riders.map((rider: any) => (
                  <option key={rider.id} value={rider.id}>
                    {rider.user?.fullName || rider.phone} ({rider.phone})
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <Button
                variant="primary"
                size="sm"
                disabled={selectedParcels.length === 0 || !selectedRider}
                isLoading={assignDelivery.isPending}
                icon={<Bike className="h-4 w-4" />}
                onClick={handleAssign}
              >
                Assign ({selectedParcels.length})
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={selectedParcels.length === 0}
                isLoading={autoAssignDelivery.isPending}
                icon={<Wand2 className="h-4 w-4" />}
                onClick={handleAutoAssign}
              >
                Auto-assign
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <input
                value={parcelSearchInput}
                onChange={(event) => setParcelSearchInput(event.target.value)}
                placeholder="Search parcels at this hub"
                className="w-full rounded-lg border border-border bg-background py-2 pl-9 pr-3 text-sm focus:border-primary focus:outline-none"
              />
            </div>
            {selectedParcels.length > 0 ? (
              <Badge variant="blue">
                {selectedParcels.length} selected · COD {formatCurrency(selectedCod)}
              </Badge>
            ) : null}
          </div>

          <DataTable
            columns={[
              columnHelper.accessor('trackingNumber', {
                header: 'Tracking #',
                cell: (info) => (
                  <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
                ),
              }),
              columnHelper.accessor('recipientName', { header: 'Recipient' }),
              columnHelper.accessor('recipientDistrict', { header: 'Destination' }),
              columnHelper.accessor('codAmount', {
                header: 'COD',
                cell: (info) => formatCurrency(Number(info.getValue() || 0)),
              }),
              columnHelper.display({
                id: 'parcel',
                header: '',
                cell: (info) => <ParcelDetailButton parcelId={info.row.original.id} />,
              }),
            ]}
            data={parcelData?.data ?? []}
            isLoading={parcelLoading}
            isError={parcelError}
            onRetry={refetchParcels}
            errorMessage="Could not load parcels waiting at this hub."
            selectable
            onSelectionChange={setSelectedParcels}
            emptyMessage="No parcels awaiting delivery at this hub"
          />
        </div>
      </Modal>

      <Modal
        open={!!confirmTarget}
        onClose={resetConfirm}
        title={`Confirm Delivery — ${confirmTarget?.parcel?.trackingNumber || ''}`}
      >
        <div className="space-y-4">
          {confirmTarget?.otpVerified ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              <ShieldCheck className="h-4 w-4" /> Recipient OTP already verified.
            </div>
          ) : (
            <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3">
              <label className="flex items-center gap-2 text-sm font-medium text-blue-900">
                <KeyRound className="h-4 w-4" /> Recipient OTP *
              </label>
              <p className="text-xs text-blue-800">
                Ask the recipient for the OTP sent to their phone. Hub staff cannot see or bypass the code.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoFocus
                  placeholder="Enter OTP"
                  className="flex-1 rounded-lg border border-blue-300 bg-card px-3 py-2 text-center font-mono text-lg tracking-[0.3em] focus:border-primary focus:outline-none"
                />
                <Button
                  variant="outline"
                  size="sm"
                  icon={<RefreshCw className="h-4 w-4" />}
                  isLoading={regenerateOtp.isPending}
                  onClick={() => confirmTarget && handleResendOtp(confirmTarget)}
                >
                  Resend
                </Button>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block text-sm font-medium">Received by (optional)</label>
            <input
              value={receivedBy}
              onChange={(event) => setReceivedBy(event.target.value)}
              placeholder="e.g. recipient's family member"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Note (optional)</label>
            <input
              value={confirmNote}
              onChange={(event) => setConfirmNote(event.target.value)}
              placeholder="e.g. handed to recipient"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>

          {canOverrideOtp ? (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <label className="flex items-center gap-2 text-sm font-medium text-amber-800">
                <input
                  type="checkbox"
                  checked={overrideOtp}
                  onChange={(event) => setOverrideOtp(event.target.checked)}
                  className="h-4 w-4 rounded border-border text-primary focus:ring-ring"
                />
                Override OTP verification (last resort, audited)
              </label>
              {overrideOtp ? (
                <input
                  value={overrideReason}
                  onChange={(event) => setOverrideReason(event.target.value)}
                  placeholder="Why is OTP verification being bypassed? *"
                  className="w-full rounded-lg border border-amber-300 bg-card px-3 py-2 text-sm focus:border-primary focus:outline-none"
                />
              ) : null}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={resetConfirm}>Cancel</Button>
            <Button
              variant="success"
              isLoading={verifyOtp.isPending || confirmDelivery.isPending}
              icon={<CheckCircle2 className="h-4 w-4" />}
              onClick={handleConfirm}
            >
              Confirm Delivered
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!reassignTarget}
        onClose={() => { setReassignTarget(null); setReassignRider(''); }}
        title={`Reassign Delivery — ${reassignTarget?.parcel?.trackingNumber || ''}`}
      >
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Current rider: <span className="font-medium text-foreground">{reassignTarget?.rider?.phone || '—'}</span>
          </p>
          <div>
            <label className="mb-1 block text-sm font-medium">New rider</label>
            <select
              value={reassignRider}
              onChange={(event) => setReassignRider(event.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            >
              <option value="">Auto-pick best rider (workload + district)</option>
              {riders
                .filter((rider: any) => rider.id !== reassignTarget?.rider?.id)
                .map((rider: any) => (
                  <option key={rider.id} value={rider.id}>
                    {rider.user?.fullName || rider.phone} ({rider.phone})
                  </option>
                ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setReassignTarget(null)}>Cancel</Button>
            <Button variant="primary" isLoading={reassignDelivery.isPending} icon={<UserCheck className="h-4 w-4" />} onClick={handleReassign}>
              Reassign
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!failTarget}
        onClose={() => setFailTarget(null)}
        title={`Fail Delivery — ${failTarget?.parcel?.trackingNumber || ''}`}
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">Reason *</label>
            <select
              value={failReason}
              onChange={(event) => setFailReason(event.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            >
              <option value="">Select reason...</option>
              <option value="recipient_unavailable">Recipient unavailable</option>
              <option value="wrong_address">Wrong address</option>
              <option value="recipient_refused">Recipient refused</option>
              <option value="contact_not_reachable">Contact not reachable</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Note (optional)</label>
            <input
              value={failNote}
              onChange={(event) => setFailNote(event.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setFailTarget(null)}>Cancel</Button>
            <Button variant="danger" disabled={!failReason.trim()} isLoading={failDelivery.isPending} icon={<XCircle className="h-4 w-4" />} onClick={handleFail}>
              Mark Failed
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={!!redeliverTarget}
        onClose={() => setRedeliverTarget(null)}
        title={`Schedule Redelivery — ${redeliverTarget?.parcel?.trackingNumber || ''}`}
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">New delivery date *</label>
            <input
              type="date"
              value={redeliverDate}
              min={new Date().toISOString().slice(0, 10)}
              onChange={(event) => setRedeliverDate(event.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Time slot (optional)</label>
            <input
              value={redeliverSlot}
              onChange={(event) => setRedeliverSlot(event.target.value)}
              placeholder="e.g. 10:00-13:00"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={() => setRedeliverTarget(null)}>Cancel</Button>
            <Button variant="primary" isLoading={scheduleRedelivery.isPending} icon={<CalendarClock className="h-4 w-4" />} onClick={handleRedeliver}>
              Schedule
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
