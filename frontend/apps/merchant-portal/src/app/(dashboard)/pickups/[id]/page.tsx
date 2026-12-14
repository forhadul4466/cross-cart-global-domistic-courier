'use client';

import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { useState } from 'react';
import { usePickup, useCancelPickup } from '@crosscart/hooks';
import { StatusBadge, Skeleton, ConfirmDialog, toast } from '@crosscart/ui';
import { formatDate, formatCurrency } from '@crosscart/utils';
import { ArrowLeft, Calendar, Clock, MapPin, Package, Truck, User, Ban, ExternalLink } from 'lucide-react';

export default function PickupDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: pickup, isLoading } = usePickup(id);
  const cancelPickup = useCancelPickup();
  const [cancelOpen, setCancelOpen] = useState(false);

  const handleCancel = async () => {
    try {
      await cancelPickup.mutateAsync(id);
      toast.success('Pickup cancelled');
      setCancelOpen(false);
      router.push('/pickups');
    } catch (err: any) {
      toast.error('Failed to cancel pickup', err?.response?.data?.message);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-48 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl lg:col-span-2" />
        </div>
      </div>
    );
  }

  if (!pickup) {
    return (
      <div className="mp-card flex flex-col items-center justify-center py-16 text-center">
        <Package className="h-10 w-10 text-ink-300" />
        <p className="mt-4 font-semibold text-ink-900">Pickup not found</p>
        <Link href="/pickups" className="mp-btn-primary mt-6">Back to Pickups</Link>
      </div>
    );
  }

  const cancellable = ['PENDING', 'ASSIGNED'].includes(pickup.status);
  const collected = pickup.collectedParcels || 0;
  const total = pickup.totalParcels || pickup.parcels?.length || 0;
  const totalCod = (pickup.parcels || []).reduce(
    (sum: number, p: any) => sum + (Number(p?.codAmount) || 0),
    0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <button onClick={() => router.back()} className="mb-3 flex items-center gap-1.5 text-sm font-medium text-ink-500 transition-colors hover:text-brand-600">
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold tracking-tight text-ink-900">Pickup #{pickup.requestNumber || pickup.id.slice(0, 8)}</h1>
            <StatusBadge status={pickup.status} />
          </div>
          <p className="mt-1 text-sm text-ink-500">Requested {formatDate(pickup.createdAt)}</p>
        </div>
        {cancellable && (
          <button onClick={() => setCancelOpen(true)} disabled={cancelPickup.isPending} className="mp-btn-danger">
            <Ban className="h-4 w-4" /> Cancel Pickup
          </button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="mp-card p-6">
            <div className="mb-5 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <Calendar className="h-4 w-4" />
              </div>
              <h3 className="text-base font-semibold text-ink-900">Pickup Schedule</h3>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl bg-ink-50/60 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-400">Pickup Date</p>
                <p className="mt-1 text-sm font-semibold text-ink-900">{formatDate(pickup.pickupDate)}</p>
              </div>
              <div className="rounded-xl bg-ink-50/60 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-400">Time Slot</p>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-ink-900">
                  <Clock className="h-3.5 w-3.5 text-ink-400" />
                  {pickup.pickupTimeSlot || 'Flexible'}
                </p>
              </div>
              <div className="rounded-xl bg-ink-50/60 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-400">Parcels</p>
                <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-ink-900">
                  <Package className="h-3.5 w-3.5 text-ink-400" />
                  {collected} / {total} collected
                </p>
              </div>
            </div>
            {total > 0 && (
              <div className="mt-4 h-2 overflow-hidden rounded-full bg-ink-100">
                <div
                  className="h-full rounded-full bg-brand-600 transition-all"
                  style={{ width: `${Math.min(100, (collected / total) * 100)}%` }}
                />
              </div>
            )}
          </div>

          <div className="mp-card p-6">
            <div className="mb-5 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <MapPin className="h-4 w-4" />
              </div>
              <h3 className="text-base font-semibold text-ink-900">Pickup Location</h3>
            </div>
            <p className="text-sm text-ink-700">{pickup.address}</p>
            <p className="mt-1 text-sm text-ink-500">
              {pickup.city}{pickup.district ? `, ${pickup.district}` : ''}
            </p>
            {pickup.instructions && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                <p className="font-medium">Special instructions</p>
                <p className="mt-0.5">{pickup.instructions}</p>
              </div>
            )}
          </div>

          {pickup.parcels && pickup.parcels.length > 0 && (
            <div className="mp-card overflow-hidden">
              <div className="border-b border-ink-100 px-6 py-4">
                <h3 className="text-base font-semibold text-ink-900">Linked Parcels ({pickup.parcels.length})</h3>
              </div>
              <ul className="divide-y divide-ink-100">
                {pickup.parcels.map((p: any) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-6 py-3.5">
                    <div>
                      <Link href={`/parcels/${p.id}`} className="font-mono text-sm font-medium text-brand-600 hover:underline">
                        {p.trackingNumber}
                      </Link>
                      <p className="text-xs text-ink-500">{p.recipientName}</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <StatusBadge status={p.status} />
                      <Link href={`/parcels/${p.id}`} className="text-ink-400 hover:text-brand-600">
                        <ExternalLink className="h-4 w-4" />
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="mp-card p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <Truck className="h-4 w-4" />
              </div>
              <h3 className="text-base font-semibold text-ink-900">Assigned Rider</h3>
            </div>
            {pickup.rider ? (
              <div>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-ink-100">
                    <User className="h-5 w-5 text-ink-500" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-ink-900">
                      {pickup.rider.user?.fullName || pickup.rider.name || (pickup.rider.id ? pickup.rider.id.slice(0, 8) : 'Assigned rider')}
                    </p>
                    <p className="text-xs text-ink-500">{pickup.rider.phone || pickup.rider.user?.phone}</p>
                  </div>
                </div>
                <span className="mp-badge mt-3 bg-brand-50 text-brand-700">On the way to collect</span>
              </div>
            ) : (
              <p className="text-sm text-ink-500">No rider assigned yet. Our team is finding a rider near you.</p>
            )}
          </div>

          <div className="mp-card p-6">
            <h3 className="text-base font-semibold text-ink-900">Summary</h3>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-500">Request ID</dt>
                <dd className="font-mono text-ink-900">{pickup.requestNumber || pickup.id.slice(0, 10)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-500">Parcels</dt>
                <dd className="font-medium text-ink-900">{total}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-500">Collected</dt>
                <dd className="font-medium text-ink-900">{collected}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-500">Merchant</dt>
                <dd className="text-ink-900">{pickup.merchant?.companyName || '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-500">Total COD Value</dt>
                <dd className="font-semibold text-ink-900">{formatCurrency(totalCod)}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={handleCancel}
        title="Cancel pickup request?"
        message="The rider will no longer collect parcels for this request. You can schedule a new pickup later."
        confirmLabel="Cancel Pickup"
        cancelLabel="Keep Pickup"
        isLoading={cancelPickup.isPending}
      />
    </div>
  );
}
