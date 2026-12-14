import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useManifests, useManifest, usePagination, useDebounce, useCurrentUser,
  useDispatchManifest, useReceiveManifest, useVerifyManifest,
} from '@crosscart/hooks';
import { DataTable, Button, PageHeader, Card, StatusBadge, toast, Modal } from '@crosscart/ui';
import { createColumnHelper } from '@tanstack/react-table';
import { FileText, Send, Eye, PackageCheck, ShieldCheck } from 'lucide-react';
import { format } from 'date-fns';
import { UserRole } from '@crosscart/types';

const columnHelper = createColumnHelper<any>();

const columns = [
  columnHelper.accessor('manifestNumber', { header: 'Manifest #', cell: (info) => (
    <span className="font-mono text-sm font-medium text-primary">{info.getValue()}</span>
  )}),
  columnHelper.accessor('sourceHub.name', { header: 'From', cell: (info) => (
    <span className="font-medium text-foreground">{info.getValue() || info.row.original.sourceHubId || '—'}</span>
  )}),
  columnHelper.accessor('destinationHub.name', { header: 'To', cell: (info) => (
    <span className="font-medium text-foreground">{info.getValue() || info.row.original.destinationHubId || '—'}</span>
  )}),
  columnHelper.accessor('totalParcels', { header: 'Parcels', cell: (info) => info.getValue() ?? 0 }),
  columnHelper.accessor('status', { header: 'Status', cell: (info) => <StatusBadge status={info.getValue()} /> }),
  columnHelper.accessor('createdAt', { header: 'Created', cell: (info) => format(new Date(info.getValue()), 'MMM d, yyyy HH:mm') }),
];

export default function ManifestHistory() {
  const navigate = useNavigate();
  const { page, setPage } = usePagination();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search);
  const [selectedManifest, setSelectedManifest] = useState<any>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const user = useCurrentUser();

  const { data, isLoading } = useManifests({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
  });

  const { data: detail } = useManifest(detailOpen && selectedManifest?.id ? selectedManifest.id : '');
  const manifest = detail ?? selectedManifest;

  const dispatchManifest = useDispatchManifest();
  const receiveManifest = useReceiveManifest();
  const verifyManifest = useVerifyManifest();

  const isHubActor = user?.role === UserRole.HUB_MANAGER || user?.role === UserRole.HUB_OPERATOR;
  const myHubId = user?.hubId ? String(user.hubId) : '';
  const isSourceHub = !isHubActor || (!!myHubId && myHubId === String(manifest?.sourceHubId ?? ''));
  const isDestinationHub = !isHubActor || (!!myHubId && myHubId === String(manifest?.destinationHubId ?? ''));

  const handleViewDetail = (row: any) => {
    setSelectedManifest(row);
    setDetailOpen(true);
  };

  const runAction = async (action: 'dispatch' | 'receive' | 'verify') => {
    if (!manifest?.id) return;
    try {
      if (action === 'dispatch') {
        await dispatchManifest.mutateAsync({ manifestId: manifest.id });
        toast.success('Manifest dispatched');
      } else if (action === 'receive') {
        await receiveManifest.mutateAsync({ manifestId: manifest.id });
        toast.success('Manifest received at destination hub');
      } else {
        const result: any = await verifyManifest.mutateAsync(manifest.id);
        const reconciliation = result?.reconciliation;
        const missing = Array.isArray(reconciliation?.missingParcels) ? reconciliation.missingParcels.length : 0;
        if (missing > 0) {
          toast.warning(
            'Manifest verified with missing parcels',
            `${missing} parcel(s) were expected but not received at the destination hub.`,
          );
        } else {
          toast.success('Manifest verified — all expected parcels received');
        }
      }
      setDetailOpen(false);
    } catch (err: any) {
      toast.error(err?.response?.data?.message || `Failed to ${action} manifest`);
    }
  };

  const actionPending = dispatchManifest.isPending || receiveManifest.isPending || verifyManifest.isPending;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manifest History"
        subtitle="View all previously created manifests"
        actions={
          <Button variant="primary" size="sm" icon={<FileText className="h-4 w-4" />} onClick={() => navigate('/manifests')}>
            Create Manifest
          </Button>
        }
      />

      <Card padding={false}>
        <DataTable
          columns={[
            ...columns,
            columnHelper.display({
              id: 'actions',
              header: 'Actions',
              cell: (info) => (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={<Eye className="h-4 w-4" />}
                  onClick={(e) => { e.stopPropagation(); handleViewDetail(info.row.original); }}
                >
                  View
                </Button>
              ),
            }),
          ]}
          data={data?.data ?? []}
          isLoading={isLoading}
          total={data?.meta?.total}
          page={page}
          onPageChange={setPage}
          searchable
          searchPlaceholder="Search by manifest number..."
          onSearch={(q) => { setSearch(q); setPage(1); }}
          emptyMessage="No manifests found"
          onRowClick={(row) => handleViewDetail(row)}
        />
      </Card>

      <Modal open={detailOpen} onClose={() => setDetailOpen(false)} size="lg">
        {manifest && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xl font-semibold text-foreground">{manifest.manifestNumber || 'Manifest'}</h3>
                <p className="text-sm text-muted-foreground">
                  Created {manifest.createdAt ? format(new Date(manifest.createdAt), 'MMM d, yyyy HH:mm') : ''}
                </p>
              </div>
              <StatusBadge status={manifest.status} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-muted-foreground">Source hub</p>
                <p className="font-medium">{manifest.sourceHub?.name || manifest.sourceHubId || '—'}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Destination hub</p>
                <p className="font-medium">{manifest.destinationHub?.name || manifest.destinationHubId || '—'}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Parcels</p>
                <p className="font-medium">{manifest.totalParcels ?? manifest.parcels?.length ?? 0}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Total Weight</p>
                <p className="font-medium">{manifest.totalWeight != null ? `${manifest.totalWeight} kg` : '—'}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Vehicle / transport</p>
                <p className="font-medium">{manifest.vehicleInfo || '—'}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Driver / courier</p>
                <p className="font-medium">{manifest.driverInfo || '—'}</p>
              </div>
            </div>

            {manifest.notes && (
              <div>
                <p className="text-sm text-muted-foreground">Notes</p>
                <p className="text-sm text-foreground">{manifest.notes}</p>
              </div>
            )}

            {Array.isArray(manifest.parcels) && manifest.parcels.length > 0 && (
              <div>
                <p className="text-sm text-muted-foreground mb-2">Parcels ({manifest.parcels.length})</p>
                <div className="max-h-52 overflow-y-auto divide-y divide-border border border-border rounded-lg">
                  {manifest.parcels.map((item: any) => (
                    <div key={item.id ?? item.parcel?.id} className="flex items-center justify-between px-3 py-2">
                      <span className="font-mono text-sm text-foreground">{item.parcel?.trackingNumber || item.parcelId}</span>
                      <span className="text-xs text-muted-foreground">{item.parcel?.recipientDistrict || ''} · {item.status}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-3">
              {manifest.status === 'CREATED' && isSourceHub && (
                <Button variant="primary" icon={<Send className="h-4 w-4" />} loading={actionPending} onClick={() => runAction('dispatch')}>
                  Dispatch Manifest
                </Button>
              )}
              {manifest.status === 'DISPATCHED' && isDestinationHub && (
                <Button variant="primary" icon={<PackageCheck className="h-4 w-4" />} loading={actionPending} onClick={() => runAction('receive')}>
                  Receive Manifest
                </Button>
              )}
              {manifest.status === 'RECEIVED' && isDestinationHub && (
                <Button variant="primary" icon={<ShieldCheck className="h-4 w-4" />} loading={actionPending} onClick={() => runAction('verify')}>
                  Verify Manifest
                </Button>
              )}
              {(manifest.status === 'DISPATCHED' && !isDestinationHub) && (
                <p className="text-sm text-muted-foreground">Only the destination hub can receive this manifest.</p>
              )}
              {(manifest.status === 'CREATED' && !isSourceHub) && (
                <p className="text-sm text-muted-foreground">Only the source hub can dispatch this manifest.</p>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
