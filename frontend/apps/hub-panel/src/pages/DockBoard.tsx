import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUser, useManifests, useReceiveManifest, useVerifyManifest, useDispatchManifest } from '@crosscart/hooks';
import { Badge, Button, Card, CardContent, EmptyState, PageHeader, Spinner, StatCard, StatusBadge, toast } from '@crosscart/ui';
import { format } from 'date-fns';
import { ArrowDownToDot, ArrowUpFromDot, CheckCircle2, ShieldCheck, Truck } from 'lucide-react';
import DispatchModal from '../components/DispatchModal';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';

const ACTIVE_INCOMING = ['DISPATCHED', 'RECEIVED'];
const ACTIVE_OUTGOING = ['CREATED', 'DISPATCHED'];

export default function DockBoard() {
  const user = useCurrentUser();
  const hubId = useActiveHubId();
  const isAdminRole = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';

  const incoming = useManifests({ limit: 50, destinationHubId: hubId || undefined });
  const outgoing = useManifests({ limit: 50, sourceHubId: hubId || undefined });
  const receiveManifest = useReceiveManifest();
  const verifyManifest = useVerifyManifest();
  const dispatchManifest = useDispatchManifest();
  const [dispatchRow, setDispatchRow] = useState<any | null>(null);

  const incomingRows = useMemo(
    () => (incoming.data?.data ?? []).filter((m: any) => ACTIVE_INCOMING.includes(m.status)),
    [incoming.data],
  );
  const outgoingRows = useMemo(
    () => (outgoing.data?.data ?? []).filter((m: any) => ACTIVE_OUTGOING.includes(m.status)),
    [outgoing.data],
  );

  const isMyDestination = (row: any) => isAdminRole || (row.destinationHub?.id ?? row.destinationHubId) === hubId;
  const canDispatch = (row: any) => isAdminRole || (row.sourceHub?.id ?? row.sourceHubId) === hubId;

  const run = async (fn: () => Promise<any>, message: string) => {
    try {
      await fn();
      toast.success(message);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Action failed');
    }
  };

  const handleDispatch = async (row: any, payload: { vehicleInfo?: string; driverInfo?: string; notes?: string }) => {
    try {
      await dispatchManifest.mutateAsync({ manifestId: row.id, ...payload });
      toast.success('Transfer dispatched');
      setDispatchRow(null);
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to dispatch transfer');
    }
  };

  if (!hubId) return <HubScopeRequired />;

  const loading = incoming.isLoading || outgoing.isLoading;

  const renderManifest = (row: any, direction: 'in' | 'out') => {
    const hubName = direction === 'in'
      ? row.sourceHub?.name || 'Origin hub'
      : row.destinationHub?.name || 'Destination hub';
    return (
      <Card key={row.id}>
        <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-semibold text-primary">{row.manifestNumber}</span>
              <StatusBadge status={row.status} />
              <Badge variant="blue">{row.totalParcels ?? 0} parcels</Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {direction === 'in' ? 'From' : 'To'} {hubName}
              {row.totalWeight ? ` · ${row.totalWeight} kg` : ''}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {row.dispatchedAt
                ? `Dispatched ${format(new Date(row.dispatchedAt), 'MMM d, hh:mm a')}`
                : row.createdAt
                  ? `Created ${format(new Date(row.createdAt), 'MMM d, hh:mm a')}`
                  : 'No timestamp'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {direction === 'in' && row.status === 'DISPATCHED' && isMyDestination(row) ? (
              <Button size="sm" onClick={() => run(() => receiveManifest.mutateAsync({ manifestId: row.id }), 'Transfer received')}>
                <CheckCircle2 className="mr-1 h-4 w-4" /> Receive
              </Button>
            ) : null}
            {direction === 'in' && row.status === 'RECEIVED' && isMyDestination(row) ? (
              <Button size="sm" variant="outline" onClick={() => run(() => verifyManifest.mutateAsync(row.id), 'Transfer verified')}>
                <ShieldCheck className="mr-1 h-4 w-4" /> Verify
              </Button>
            ) : null}
            {direction === 'out' && row.status === 'CREATED' && canDispatch(row) ? (
              <Button size="sm" onClick={() => setDispatchRow(row)}>
                <Truck className="mr-1 h-4 w-4" /> Dispatch
              </Button>
            ) : null}
            <Link
              to={direction === 'in' ? '/transfers/incoming' : '/transfers/outgoing'}
              className="inline-flex items-center rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-accent"
            >
              Details
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dock & Dispatch Board"
        subtitle="Receive inbound transfers and dispatch outbound loads from one screen"
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Arriving Loads" value={incomingRows.filter((m: any) => m.status === 'DISPATCHED').length} icon={<ArrowDownToDot className="h-5 w-5" />} />
        <StatCard label="Awaiting Verification" value={incomingRows.filter((m: any) => m.status === 'RECEIVED').length} icon={<ShieldCheck className="h-5 w-5" />} />
        <StatCard label="Ready to Dispatch" value={outgoingRows.filter((m: any) => m.status === 'CREATED').length} icon={<Truck className="h-5 w-5" />} />
      </div>

      {loading ? (
        <div className="flex h-64 items-center justify-center"><Spinner size="lg" /></div>
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <ArrowDownToDot className="h-4 w-4 text-primary" /> Inbound dock
              </h2>
              <Link to="/transfers/incoming" className="text-xs font-semibold text-primary">View all</Link>
            </div>
            {incomingRows.length === 0 ? (
              <EmptyState title="Dock is clear" description="No incoming manifests are awaiting receive or verification." />
            ) : (
              incomingRows.map((row: any) => renderManifest(row, 'in'))
            )}
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-semibold">
                <ArrowUpFromDot className="h-4 w-4 text-primary" /> Outbound dispatch
              </h2>
              <Link to="/transfers/outgoing" className="text-xs font-semibold text-primary">View all</Link>
            </div>
            {outgoingRows.length === 0 ? (
              <EmptyState title="Nothing staged" description="Create a manifest to stage an outbound load." />
            ) : (
              outgoingRows.map((row: any) => renderManifest(row, 'out'))
            )}
          </section>
        </div>
      )}

      <DispatchModal
        open={!!dispatchRow}
        onClose={() => setDispatchRow(null)}
        loading={dispatchManifest.isPending}
        onConfirm={(payload) => dispatchRow && handleDispatch(dispatchRow, payload)}
      />
    </div>
  );
}
