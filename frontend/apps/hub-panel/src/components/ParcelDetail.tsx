import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { parcelsApi } from '@crosscart/api-client';
import { Button, Modal, Spinner, StatusBadge, Timeline } from '@crosscart/ui';
import { Eye } from 'lucide-react';
import { format } from 'date-fns';

/**
 * Full-detail parcel viewer used from every hub-panel table: complete
 * shipment facts, sender/recipient blocks and the full tracking timeline.
 */
export function ParcelDetailButton({ parcelId, size = 'xs' }: { parcelId?: string; size?: 'xs' | 'sm' }) {
  const [open, setOpen] = useState(false);
  if (!parcelId) return null;
  return (
    <>
      <Button variant="ghost" size={size} icon={<Eye className="h-3.5 w-3.5 text-primary" />} title="View full details" onClick={() => setOpen(true)} />
      <ParcelDetailModal open={open} onClose={() => setOpen(false)} parcelId={parcelId} />
    </>
  );
}

export function ParcelDetailModal({ open, onClose, parcelId }: { open: boolean; onClose: () => void; parcelId: string }) {
  const { data: detail, isLoading } = useQuery({
    queryKey: ['parcels', 'hub-detail', parcelId],
    enabled: open && !!parcelId,
    queryFn: () => parcelsApi.getById(parcelId),
  });
  const { data: timeline } = useQuery({
    queryKey: ['parcels', 'hub-detail-timeline', parcelId],
    enabled: open && !!parcelId,
    // NOTE: this is a parcel _id, not a tracking number — getTimeline()
    // resolves by tracking number and would 404 on every open.
    queryFn: () => parcelsApi.getParcelTimeline(parcelId),
  });

  const { data: scanPhotos } = useQuery({
    queryKey: ['parcels', parcelId, 'scan-captures'],
    enabled: open && !!parcelId,
    queryFn: () => parcelsApi.getScanCaptures(parcelId),
  });
  const captures: any[] = Array.isArray(scanPhotos) ? scanPhotos : ((scanPhotos as any)?.data ?? []);

  const p: any = (detail as any)?.data ?? detail;
  const events: any[] = Array.isArray(timeline) ? timeline : ((timeline as any)?.data ?? []);
  const items = events
    .slice()
    .reverse()
    .map((e: any) => ({
      status: e.status,
      label: (e.status || 'Update').replace(/_/g, ' '),
      description: [e.note || e.description || '', e.location ? `@ ${e.location}` : ''].filter(Boolean).join(' '),
      date: e.createdAt ? format(new Date(e.createdAt), 'MMM d, hh:mm a') : undefined,
    }));

  return (
    <Modal open={open} onClose={onClose} title={`Parcel ${p?.trackingNumber || ''}`} size="xl">
      {isLoading ? (
        <div className="flex items-center justify-center py-16"><Spinner size="lg" /></div>
      ) : !p ? (
        <p className="text-sm text-muted-foreground py-8 text-center">Parcel details not available.</p>
      ) : (
        <div className="max-h-[70vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-primary">{p.trackingNumber}</span>
              <StatusBadge status={p.status} />
            </div>
            <span className="text-xs text-muted-foreground">
              {p.createdAt ? `Created ${format(new Date(p.createdAt), 'MMM d, yyyy hh:mm a')}` : ''}
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
            {[
              ['Merchant', p.merchant?.companyName || p.senderName || '—'],
              ['Merchant order', p.merchantOrderId || '—'],
              ['Type / Priority', `${p.type || '—'} / ${p.priority || '—'}`],
              ['Weight', `${p.weight ?? '—'} kg`],
              ['COD Amount', `৳${(Number(p.codAmount) || 0).toLocaleString()}`],
              ['Total amount', p.totalAmount != null ? `৳${Number(p.totalAmount).toLocaleString()}` : '—'],
              ['Delivery attempts', String(p.deliveryAttempts ?? 0)],
              ['Delivery OTP', p.otpCode ? 'set' : '—'],
              ['Assigned rider', p.deliveryAssignedTo?.fullName || (p.deliveryAssignedTo ? String(p.deliveryAssignedTo).slice(0, 10) + '…' : '—')],
              ['Current hub', p.currentHubId?.name || '—'],
              ['OTP verified', p.otpVerified ? 'Yes' : 'No'],
              ['Return reason', p.returnReason || '—'],
            ].map((row, i) => (
              <div key={i} className="rounded-lg border border-border bg-muted/50 px-3 py-2">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{row[0]}</p>
                <p className="text-sm font-medium text-foreground break-words">{String(row[1])}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div className="rounded-xl border border-border p-4">
              <h4 className="text-sm font-semibold text-foreground mb-2">Sender</h4>
              <Row label="Name">{p.senderName || '—'}</Row>
              <Row label="Phone">{p.senderPhone || '—'}</Row>
              <Row label="Address">{p.senderAddress || '—'}</Row>
            </div>
            <div className="rounded-xl border border-border p-4">
              <h4 className="text-sm font-semibold text-foreground mb-2">Recipient</h4>
              <Row label="Name">{p.recipientName || '—'}</Row>
              <Row label="Phone">{[p.recipientPhone, p.recipientAltPhone].filter(Boolean).join(' / ') || '—'}</Row>
              <Row label="Address">{p.recipientAddress || '—'}</Row>
              <Row label="Area">{[p.recipientArea, p.recipientThana, p.recipientUpazila, p.recipientCity, p.recipientDistrict, p.recipientDivision].filter(Boolean).join(', ') || '—'}</Row>
              <Row label="Postal code">{p.recipientPostalCode || '—'}</Row>
            </div>
          </div>

          <Row label="Note">{p.note || p.notes || '—'}</Row>

          <div className="mt-4">
            <h4 className="text-sm font-semibold text-foreground mb-2">Scan photos</h4>
            {captures.length === 0 ? (
              <p className="text-sm text-muted-foreground">No automatic scan photos yet.</p>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {captures.map((capture: any) => (
                  <a key={capture.id} href={capture.photoUrl} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl border border-border bg-card">
                    <img src={capture.photoUrl} alt={`Scan photo ${capture.trackingNumber}`} className="h-32 w-full object-cover" />
                    <div className="px-2 py-1.5 text-xs text-muted-foreground">
                      {capture.scannedAt ? format(new Date(capture.scannedAt), 'MMM d, hh:mm a') : ''}
                      {capture.latitude != null && capture.longitude != null ? ' · GPS' : ''}
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4">
            <h4 className="text-sm font-semibold text-foreground mb-2">Parcel journey</h4>
            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tracking events yet.</p>
            ) : (
              <Timeline items={items} />
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

function Row({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <p className="text-sm text-muted-foreground mb-1">
      {label && <span className="text-xs uppercase tracking-wide text-muted-foreground mr-2">{label}</span>}
      <span className="text-foreground">{children}</span>
    </p>
  );
}
