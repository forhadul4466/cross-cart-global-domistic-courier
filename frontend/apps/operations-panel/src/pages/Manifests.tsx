import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useHubs, useTransferDestinations, useParcels, useCurrentUser, useCreateManifest } from '@crosscart/hooks';
import { Button, Card, CardHeader, CardContent, PageHeader, StatusBadge, toast, Modal } from '@crosscart/ui';
import { FileText, Send, PackageCheck } from 'lucide-react';
import { UserRole } from '@crosscart/types';

export default function Manifests() {
  const navigate = useNavigate();
  const { data: hubsData } = useHubs({ limit: 200 });
  const user = useCurrentUser();
  const isHubActor = user?.role === UserRole.HUB_MANAGER || user?.role === UserRole.HUB_OPERATOR;
  const [sourceHub, setSourceHub] = useState(user?.hubId ?? '');
  const [destinationHub, setDestinationHub] = useState('');
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [driverInfo, setDriverInfo] = useState('');
  const [selectedParcels, setSelectedParcels] = useState<string[]>([]);
  const [showResult, setShowResult] = useState<{ manifestNumber?: string; count: number } | null>(null);

  // Hub staff can only manifest from their own hub; pin it once the user loads.
  useEffect(() => {
    if (isHubActor && user?.hubId) setSourceHub(user.hubId);
  }, [isHubActor, user?.hubId]);

  const { data: availableParcels, isLoading: parcelsLoading } = useParcels({
    statuses: 'ARRIVED_HUB,ARRIVED_DESTINATION_HUB,SORTED',
    limit: 100,
    hubId: sourceHub || undefined,
  });
  // /hubs only returns the caller's own hub for hub staff, so it cannot fill
  // the destination picker. transfer-destinations returns every other hub.
  const { data: destinationsData } = useTransferDestinations(sourceHub ? { excludeHubId: sourceHub } : undefined);
  // Never show another hub's inventory before a source hub is chosen (admins
  // would otherwise be able to submit parcels the source hub does not hold).
  const selectableParcels = sourceHub ? (availableParcels?.data ?? []) : [];

  const createManifest = useCreateManifest();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceHub) { toast.error('Please select the source hub'); return; }
    if (!destinationHub) { toast.error('Please select the destination hub'); return; }
    if (sourceHub === destinationHub) { toast.error('Source and destination hubs must be different'); return; }
    if (selectedParcels.length === 0) { toast.error('Please select at least one parcel'); return; }
    try {
      const manifest = await createManifest.mutateAsync({
        hubId: sourceHub,
        destinationHubId: destinationHub,
        parcelIds: selectedParcels,
        vehicleInfo: vehicleInfo.trim() || undefined,
        driverInfo: driverInfo.trim() || undefined,
      });
      setShowResult({
        manifestNumber: manifest?.manifestNumber,
        count: manifest?.totalParcels ?? selectedParcels.length,
      });
      setSelectedParcels([]);
      toast.success('Manifest created successfully');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to create manifest');
    }
  };

  const changeSourceHub = (hubId: string) => {
    setSourceHub(hubId);
    setDestinationHub('');
    setSelectedParcels([]);
  };

  const toggleParcel = (id: string) => {
    if (!sourceHub) return;
    setSelectedParcels((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const hubOptions = (hubsData?.data ?? []).map((h: any) => ({
    value: h.id,
    label: `${h.name} (${h.code})`,
  }));

  // Prefer the dedicated destination endpoint. If an older API build does not
  // expose it, fall back to the caller's hub list (admins see every hub).
  const otherHubOptions = hubOptions.filter((o) => o.value !== sourceHub);
  const destinationOptions = (destinationsData?.length ?? 0) > 0
    ? (destinationsData as any[]).map((h: any) => ({ id: h.id, name: h.name, code: h.code }))
    : otherHubOptions.map((o) => ({ id: o.value, name: o.label, code: '' }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Manifest"
        subtitle="Batch parcels to a hub for dispatch"
        onBack={() => navigate('/manifests/history')}
        actions={
          <Button
            variant="outline"
            size="sm"
            icon={<FileText className="h-4 w-4" />}
            onClick={() => navigate('/manifests/history')}
          >
            View History
          </Button>
        }
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <h3 className="text-lg font-semibold text-foreground">Manifest Details</h3>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Source hub</label>
                {hubOptions.length > 0 ? (
                  <select
                    value={sourceHub}
                    onChange={(e) => changeSourceHub(e.target.value)}
                    disabled={isHubActor}
                    className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring disabled:bg-muted disabled:text-muted-foreground"
                  >
                    <option value="">Select source hub...</option>
                    {hubOptions.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={sourceHub}
                    onChange={(e) => changeSourceHub(e.target.value)}
                    placeholder="Enter hub ID"
                    className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  {isHubActor ? 'Pinned to your assigned hub.' : 'Parcels currently held at this hub.'}
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Destination hub</label>
                {destinationOptions.length > 0 ? (
                  <select
                    value={destinationHub}
                    onChange={(e) => setDestinationHub(e.target.value)}
                    className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                  >
                    <option value="">Select destination hub...</option>
                    {destinationOptions.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.code ? `${h.name} (${h.code})` : h.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={destinationHub}
                    onChange={(e) => setDestinationHub(e.target.value)}
                    placeholder="Enter destination hub ID"
                    className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                )}
                <p className="mt-1 text-xs text-muted-foreground">
                  {destinationOptions.length === 0
                    ? 'No destination hub list available. Enter the hub ID manually or ask an admin to create another hub.'
                    : 'Where this manifest is being sent.'}
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Vehicle / transport</label>
                <input
                  value={vehicleInfo}
                  onChange={(e) => setVehicleInfo(e.target.value)}
                  placeholder="e.g. Truck DHK-THA-11-2345"
                  className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <p className="mt-1 text-xs text-muted-foreground">Optional — printed on the manifest.</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Driver / courier</label>
                <input
                  value={driverInfo}
                  onChange={(e) => setDriverInfo(e.target.value)}
                  placeholder="e.g. Rahim Uddin · 017XXXXXXXX"
                  className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                />
                <p className="mt-1 text-xs text-muted-foreground">Optional — who is carrying this manifest.</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-foreground">Select Parcels</h3>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted-foreground">{selectedParcels.length} selected</span>
                <Button
                  type="submit"
                  size="sm"
                  icon={<Send className="h-4 w-4" />}
                  loading={createManifest.isPending}
                  disabled={!sourceHub || !destinationHub || selectedParcels.length === 0}
                >
                  Create Manifest
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent padding={false}>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-border">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase w-10">
                      <input
                        type="checkbox"
                        checked={selectedParcels.length === selectableParcels.length && selectableParcels.length > 0}
                        disabled={!sourceHub}
                        onChange={() => {
                          if (selectedParcels.length === selectableParcels.length) {
                            setSelectedParcels([]);
                          } else {
                            setSelectedParcels(selectableParcels.map((p: any) => p.id));
                          }
                        }}
                        className="rounded border-border"
                      />
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Tracking</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Recipient</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Destination</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Weight</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase">Status</th>
                  </tr>
                </thead>
                <tbody className="bg-card divide-y divide-border">
                  {parcelsLoading && sourceHub ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-sm text-muted-foreground">
                        Loading parcels held at this hub...
                      </td>
                    </tr>
                  ) : selectableParcels.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-12 text-center text-sm text-muted-foreground">
                        {sourceHub
                          ? 'No parcels available for manifesting. Parcels must be at a hub with status SORTED or ARRIVED_HUB.'
                          : 'Select a source hub to see the parcels currently held there.'}
                      </td>
                    </tr>
                  ) : (
                    selectableParcels.map((parcel: any) => (
                      <tr
                        key={parcel.id}
                        className={`hover:bg-accent/50 cursor-pointer transition-colors ${selectedParcels.includes(parcel.id) ? 'bg-muted' : ''}`}
                        onClick={() => toggleParcel(parcel.id)}
                      >
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedParcels.includes(parcel.id)}
                            disabled={!sourceHub}
                            onChange={() => toggleParcel(parcel.id)}
                            className="rounded border-border"
                            onClick={(e) => e.stopPropagation()}
                          />
                        </td>
                        <td className="px-4 py-3 font-mono text-sm font-medium text-primary">{parcel.trackingNumber}</td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground">{parcel.recipientName}</p>
                          <p className="text-xs text-muted-foreground">{parcel.recipientPhone}</p>
                        </td>
                        <td className="px-4 py-3 text-sm text-muted-foreground">{parcel.recipientDistrict}</td>
                        <td className="px-4 py-3 text-sm text-foreground">{parcel.weight} kg</td>
                        <td className="px-4 py-3"><StatusBadge status={parcel.status} /></td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </form>

      <Modal open={!!showResult} onClose={() => setShowResult(null)} size="sm">
        <div className="text-center py-4 space-y-4">
          <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto">
            <PackageCheck className="h-8 w-8 text-green-600" />
          </div>
          <h3 className="text-xl font-semibold text-foreground">Manifest Created</h3>
          <p className="text-sm text-muted-foreground">
            Manifest <span className="font-mono font-medium text-primary">{showResult?.manifestNumber}</span> created with {showResult?.count} parcel(s).
          </p>
          <div className="flex justify-center gap-3">
            <Button variant="outline" onClick={() => { setShowResult(null); navigate('/manifests/history'); }}>
              View History
            </Button>
            <Button variant="primary" onClick={() => setShowResult(null)}>
              Create Another
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
