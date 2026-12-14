import React, { useState } from 'react';
import { Button, Input, Modal } from '@crosscart/ui';

/**
 * Shared dispatch-confirmation modal for manifests (used from the Manifests
 * list and Outgoing Transfers). Captures optional vehicle / driver info that
 * the backend persists with the manifest for the audit trail.
 */
export default function DispatchModal({ open, onClose, onConfirm, loading }: {
  open: boolean;
  onClose: () => void;
  onConfirm: (payload: { vehicleInfo?: string; driverInfo?: string; notes?: string }) => void;
  loading?: boolean;
}) {
  const [vehicleInfo, setVehicleInfo] = useState('');
  const [driverInfo, setDriverInfo] = useState('');
  const [notes, setNotes] = useState('');

  return (
    <Modal open={open} onClose={onClose} title="Dispatch Manifest">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">Confirm the hand-over of this loaded manifest to the transport. Vehicle and driver details are stored with the manifest.</p>
        <Input label="Vehicle Info (optional)" placeholder="e.g. Truck Saturn / DHAKA-GA-4582" value={vehicleInfo} onChange={(e) => setVehicleInfo(e.target.value)} />
        <Input label="Driver Info (optional)" placeholder="e.g. Karim — 017XXXXXXXX" value={driverInfo} onChange={(e) => setDriverInfo(e.target.value)} />
        <Input label="Notes (optional)" placeholder="Anything special about this trip" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            isLoading={loading}
            onClick={() => {
              onConfirm({
                vehicleInfo: vehicleInfo.trim() || undefined,
                driverInfo: driverInfo.trim() || undefined,
                notes: notes.trim() || undefined,
              });
              setVehicleInfo(''); setDriverInfo(''); setNotes('');
            }}
          >
            Dispatch
          </Button>
        </div>
      </div>
    </Modal>
  );
}
