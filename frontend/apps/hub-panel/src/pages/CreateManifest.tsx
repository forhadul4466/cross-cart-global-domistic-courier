import React, { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { hubsApi } from '@crosscart/api-client';
import { useCreateManifest, useHubs, useParcels } from '@crosscart/hooks';
import { Button, Card, CardHeader, CardContent, PageHeader, Select, EmptyState, Modal, Spinner, toast } from '@crosscart/ui';
import { FilePlus, Plus, Trash2, Search, Check, Package } from 'lucide-react';
import { useActiveHubId } from '../hooks/useActiveHub';
import HubScopeRequired from '../components/HubScopeRequired';

const MANIFESTABLE_STATUSES = ['ARRIVED_HUB', 'SORTED'];

export default function CreateManifest() {
  const hubId = useActiveHubId();
  const [selectedHub, setSelectedHub] = useState('');
  const [selectedParcels, setSelectedParcels] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [notes, setNotes] = useState('');
  const [showParcelModal, setShowParcelModal] = useState(false);

  // The general hub list is hub-scoped for hub staff (only their own hub),
  // so destination choices come from the dedicated transfer-destinations
  // endpoint instead.
  const {
    data: destHubs,
    isLoading: hubsLoading,
    isError: hubsError,
    refetch: refetchHubs,
  } = useQuery({
    queryKey: ['hubs', 'transfer-destinations', hubId],
    queryFn: () => hubsApi.listTransferDestinations({ excludeHubId: hubId || undefined }),
    enabled: !!hubId,
    retry: false,
  });
  // Fallback for backends that predate /hubs/transfer-destinations: the
  // general list still returns every hub for admins.
  const fallbackQuery = useHubs({ limit: 200 });
  const fallbackHubs: any[] = (fallbackQuery.data?.data ?? []).filter((h: any) => h.id !== hubId);
  const primaryHubs: any[] = Array.isArray(destHubs) ? destHubs : [];
  const hubOptions = hubsError ? fallbackHubs : primaryHubs;
  const { data: parcelsData, isLoading: parcelsLoading } = useParcels({ hubId: hubId || undefined, limit: 100, include: 'merchant' });
  const createManifest = useCreateManifest();

  const availableParcels = useMemo(() => {
    const selected = new Set(selectedParcels);
    return (parcelsData?.data ?? []).filter(
      (p: any) => MANIFESTABLE_STATUSES.includes(p.status) || selected.has(p.id),
    );
  }, [parcelsData, selectedParcels]);

  const filteredParcels = availableParcels.filter(
    (p) =>
      (p.trackingNumber || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (p.recipientName || '').toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const toggleParcel = (id: string) => {
    setSelectedParcels((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    );
  };

  const addAllFiltered = () => {
    setSelectedParcels((prev) => {
      const newIds = filteredParcels.map((p) => p.id).filter((id) => !prev.includes(id));
      return [...prev, ...newIds];
    });
  };

  const handleCreateManifest = async () => {
    if (!hubId) {
      toast.error('Unable to determine your hub');
      return;
    }
    if (!selectedHub) {
      toast.error('Please select a destination hub');
      return;
    }
    if (selectedParcels.length === 0) {
      toast.error('Please add at least one parcel to the manifest');
      return;
    }
    try {
      await createManifest.mutateAsync({
        hubId,
        sourceHubId: hubId,
        destinationHubId: selectedHub,
        parcelIds: selectedParcels,
        notes: notes || undefined,
      });
      toast.success(`Manifest created with ${selectedParcels.length} parcels`);
      setSelectedParcels([]);
      setSelectedHub('');
      setNotes('');
    } catch (e: any) {
      toast.error(e?.response?.data?.message || 'Failed to create manifest');
    }
  };

  const selectedParcelData = availableParcels.filter((p) => selectedParcels.includes(p.id));
  const totalWeight = selectedParcelData.reduce((sum, p) => sum + (Number(p.weight) || 0), 0);
  const totalCod = selectedParcelData.reduce((sum, p) => sum + (Number(p.codAmount) || 0), 0);
  const destinationHubName = hubOptions.find((h: any) => h.id === selectedHub)?.name || 'Not selected';

  // No hub context — admins pick a hub, hub staff must be assigned first.
  // Keep this after every hook so the hook order stays identical across renders.
  if (!hubId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Create Manifest" subtitle="Create a new shipment manifest for outgoing parcels" />
        <HubScopeRequired />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Manifest"
        subtitle="Create a new shipment manifest for outgoing parcels"
        actions={
          <Button variant="primary" icon={<FilePlus className="h-4 w-4" />} onClick={handleCreateManifest} isLoading={createManifest.isPending}>
            Create Manifest
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Manifest Details</h3>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Destination Hub <span className="text-red-500">*</span></label>
                {hubsLoading ? (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Spinner size="sm" /> Loading destination hubs...
                  </div>
                ) : (
                  <>
                    <Select
                      value={selectedHub}
                      onChange={(e) => setSelectedHub(e.target.value)}
                      placeholder="Select destination hub..."
                    >
                      <option value="">Select destination hub...</option>
                      {hubOptions.map((hub: any) => (
                        <option key={hub.id} value={hub.id}>
                          {hub.name} ({hub.code}){hub.district ? ` — ${hub.district}` : ''}
                        </option>
                      ))}
                    </Select>
                    {hubsError && (
                      <p className="mt-1 text-xs text-amber-600">
                        Destination hub service unavailable on this backend — restart the backend to enable the full list.
                        {fallbackHubs.length > 0 ? ' Showing the fallback list instead.' : ''}
                      </p>
                    )}
                    {!hubsError && hubOptions.length === 0 && (
                      <p className="mt-1 text-xs text-amber-600">
                        No other active hub exists yet — ask an admin to create the destination hubs first.
                      </p>
                    )}
                  </>
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-foreground mb-1">Notes</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="block w-full rounded-lg border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-1 focus:ring-ring"
                  rows={3}
                  placeholder="Optional notes about this manifest..."
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-foreground">Selected Parcels ({selectedParcels.length})</h3>
                <Button variant="outline" size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setShowParcelModal(true)}>
                  Add Parcels
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {selectedParcelData.length === 0 ? (
                <EmptyState
                  icon={<Package className="h-10 w-10" />}
                  title="No parcels selected"
                  description="Click 'Add Parcels' to select parcels for this manifest."
                />
              ) : (
                <div className="space-y-2">
                  {selectedParcelData.map((parcel: any) => (
                    <div key={parcel.id} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                      <div>
                        <p className="text-sm font-medium text-foreground">{parcel.trackingNumber}</p>
                        <p className="text-xs text-muted-foreground">{parcel.recipientName} - {parcel.recipientCity}</p>
                      </div>
                      <div className="flex items-center gap-4">
                        <span className="text-sm text-muted-foreground">{parcel.weight} kg</span>
                        <span className="text-sm font-medium">৳{(Number(parcel.codAmount) || 0).toLocaleString()}</span>
                        <button
                          onClick={() => toggleParcel(parcel.id)}
                          className="p-1 rounded hover:bg-accent text-muted-foreground hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <h3 className="text-lg font-semibold text-foreground">Summary</h3>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Total Parcels</span>
                <span className="font-semibold">{selectedParcels.length}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Total Weight</span>
                <span className="font-semibold">{totalWeight.toFixed(1)} kg</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Total COD</span>
                <span className="font-semibold">৳{totalCod.toLocaleString()}</span>
              </div>
              <hr className="border-border" />
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">Destination</span>
                <span className="font-semibold">{destinationHubName}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <Modal open={showParcelModal} onClose={() => setShowParcelModal(false)} title="Add Parcels to Manifest" size="lg">
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search parcels..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-border bg-card pl-10 pr-4 py-2 text-sm focus:border-primary focus:outline-none"
              />
            </div>
            <Button variant="ghost" size="sm" onClick={addAllFiltered}>
              Select All
            </Button>
          </div>
          {parcelsLoading ? (
            <div className="flex items-center justify-center py-12">
              <Spinner size="lg" />
            </div>
          ) : availableParcels.length === 0 ? (
            <EmptyState
              icon={<Package className="h-10 w-10" />}
              title="No parcels available"
              description="Parcels at this hub with status ARRIVED_HUB or SORTED can be added to a manifest."
            />
          ) : (
            <div className="max-h-96 overflow-y-auto space-y-2">
              {filteredParcels.map((parcel: any) => {
                const isSelected = selectedParcels.includes(parcel.id);
                return (
                  <div
                    key={parcel.id}
                    className={`flex items-center justify-between p-3 rounded-lg border cursor-pointer transition-colors ${
                      isSelected ? 'border-primary bg-muted' : 'border-border hover:bg-accent/50'
                    }`}
                    onClick={() => toggleParcel(parcel.id)}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-5 h-5 rounded border-2 flex items-center justify-center ${
                        isSelected ? 'bg-primary border-primary' : 'border-border'
                      }`}>
                        {isSelected && <Check className="h-3 w-3 text-white" />}
                      </div>
                      <div>
                        <p className="text-sm font-medium text-foreground">{parcel.trackingNumber}</p>
                        <p className="text-xs text-muted-foreground">{parcel.recipientName} → {parcel.recipientCity}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground">{parcel.weight} kg</span>
                      <span className="text-sm font-medium">৳{(Number(parcel.codAmount) || 0).toLocaleString()}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex justify-between items-center pt-2 border-t border-border">
            <p className="text-sm text-muted-foreground">{selectedParcels.length} parcels selected</p>
            <Button onClick={() => setShowParcelModal(false)}>
              Done ({selectedParcels.length})
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
