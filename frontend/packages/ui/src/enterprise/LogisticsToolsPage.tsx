'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  claimsApi,
  claimsExtApi,
  deliveryExtApi,
  hubsApi,
  hubExtApi,
  parcelsApi,
  parcelOpsApi,
  vehicleExtApi,
  vehiclesApi,
} from '@crosscart/api-client';
import { PageHeader } from '../components/page-header';
import { Tabs, TabList, Tab, TabPanel } from '../primitives/tabs';
import { Card } from '../primitives/card';
import { Button } from '../primitives/button';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';
import { Textarea } from '../primitives/textarea';
import { toast } from '../feedback/toast';
import { errMsg, fmtDate, fmtDateTime, FormRow, IdSelect, Kpi, money, SimpleTable, StatusPill } from './helpers';

function ParcelOpsTab() {
  const qc = useQueryClient();
  const [parcelId, setParcelId] = useState('');
  const [loadedId, setLoadedId] = useState('');
  const [holdReason, setHoldReason] = useState('');
  const [releaseStatus, setReleaseStatus] = useState('');
  const [riderId, setRiderId] = useState('');
  const [reason, setReason] = useState('');
  const parcelQuery = useQuery({ queryKey: ['enterprise', 'parcel-op', loadedId], queryFn: () => parcelsApi.getById(loadedId), enabled: Boolean(loadedId) });
  const actionsQuery = useQuery({ queryKey: ['enterprise', 'parcel-actions', loadedId], queryFn: () => parcelOpsApi.actions(loadedId), enabled: Boolean(loadedId) });
  const parcel = parcelQuery.data;
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'parcel-op', loadedId] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'parcel-actions', loadedId] }),
  ]);
  const run = async (fn: () => Promise<any>, msg: string) => { try { await fn(); toast.success(msg); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  const hold = async () => { if (!holdReason.trim()) return toast.error('Reason is required'); await run(() => parcelOpsApi.hold(loadedId, { reason: holdReason.trim() }), 'Parcel placed on hold'); setHoldReason(''); };
  const release = async () => { await run(() => parcelOpsApi.release(loadedId, releaseStatus ? { status: releaseStatus } : {}), 'Parcel released'); setReleaseStatus(''); };
  const reassign = async () => { if (!riderId.trim()) return toast.error('Rider ID is required'); await run(() => parcelOpsApi.reassign(loadedId, { riderId: riderId.trim(), reason: reason || undefined }), 'Parcel reassigned'); setRiderId(''); setReason(''); };
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[260px] flex-1"><Input label="Parcel ID or tracking lookup" value={parcelId} onChange={(e) => setParcelId(e.target.value)} placeholder="Parcel UUID" /></div>
          <Button onClick={() => { if (!parcelId.trim()) return toast.error('Enter a parcel ID'); setLoadedId(parcelId.trim()); }}>Load parcel</Button>
        </div>
        {parcel && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi label="Tracking" value={<span className="font-mono text-base">{parcel.trackingNumber}</span>} />
            <Kpi label="Status" value={<StatusPill status={parcel.status} />} />
            <Kpi label="Recipient" value={parcel.recipientName} hint={parcel.recipientPhone} />
            <Kpi label="COD" value={money(parcel.codAmount)} />
          </div>
        )}
      </Card>
      {loadedId && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card>
            <h3 className="mb-2 text-sm font-semibold">Place on hold</h3>
            <Input label="Reason" value={holdReason} onChange={(e) => setHoldReason(e.target.value)} placeholder="Address verification pending" />
            <Button size="sm" className="mt-3" onClick={hold}>Hold parcel</Button>
          </Card>
          <Card>
            <h3 className="mb-2 text-sm font-semibold">Release hold</h3>
            <Select label="Release status (optional = previous)" value={releaseStatus} onChange={(e) => setReleaseStatus(e.target.value)} placeholder="Previous status" options={['CREATED', 'PICKUP_REQUESTED', 'PICKED_UP', 'ARRIVED_HUB', 'SORTED', 'DISPATCHED', 'IN_TRANSIT', 'ARRIVED_DESTINATION_HUB', 'RIDER_ASSIGNED', 'OUT_FOR_DELIVERY'].map((s) => ({ value: s, label: s.replace(/_/g, ' ') }))} />
            <Button size="sm" className="mt-3" onClick={release}>Release parcel</Button>
          </Card>
          <Card>
            <h3 className="mb-2 text-sm font-semibold">Reassign delivery rider</h3>
            <Input label="Rider ID" value={riderId} onChange={(e) => setRiderId(e.target.value)} placeholder="Rider UUID" />
            <Input label="Reason" className="mt-2" value={reason} onChange={(e) => setReason(e.target.value)} />
            <Button size="sm" className="mt-3" onClick={reassign}>Reassign</Button>
          </Card>
        </div>
      )}
      {loadedId && (
        <Card padding={false} className="p-2 sm:p-4">
          <h3 className="mb-2 px-2 text-sm font-semibold sm:px-0">Operational action history</h3>
          <SimpleTable
            rows={actionsQuery.data?.actions || []}
            isLoading={actionsQuery.isLoading}
            emptyTitle="No operational actions"
            columns={[
              { key: 'createdAt', label: 'Time', render: (a) => fmtDateTime(a.createdAt) },
              { key: 'action', label: 'Action', render: (a) => <StatusPill status={a.action} /> },
              { key: 'statusChange', label: 'Status change', render: (a) => `${a.previousStatus || '—'} → ${a.newStatus || '—'}` },
              { key: 'reason', label: 'Reason', render: (a) => a.reason || '—' },
              { key: 'actor', label: 'By', render: (a) => a.actorRole || a.actorId || '—' },
            ]}
          />
        </Card>
      )}
    </div>
  );
}

function DeliveryProofTab() {
  const [id, setId] = useState('');
  const [loadedId, setLoadedId] = useState('');
  const proofQuery = useQuery({ queryKey: ['enterprise', 'delivery-proof', loadedId], queryFn: () => deliveryExtApi.proof(loadedId), enabled: Boolean(loadedId) });
  const attemptsQuery = useQuery({ queryKey: ['enterprise', 'delivery-attempts', loadedId], queryFn: () => deliveryExtApi.attempts(loadedId), enabled: Boolean(loadedId) });
  const proof = proofQuery.data;
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[260px] flex-1"><Input label="Delivery assignment ID or Parcel ID" value={id} onChange={(e) => setId(e.target.value)} placeholder="Assignment or parcel UUID" /></div>
          <Button onClick={() => { if (!id.trim()) return toast.error('Enter an ID'); setLoadedId(id.trim()); }}>Load proof & attempts</Button>
        </div>
      </Card>
      {loadedId && (
        <>
          <Card>
            <h3 className="mb-3 text-sm font-semibold">Proof of delivery</h3>
            {proofQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : proof ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Kpi label="Tracking" value={<span className="font-mono text-base">{proof.trackingNumber}</span>} />
                  <Kpi label="Delivered" value={<StatusPill status={proof.delivered ? 'DELIVERED' : proof.parcelStatus} />} />
                  <Kpi label="Recipient" value={proof.recipientName} />
                  <Kpi label="OTP verified" value={proof.otpVerified ? 'Yes' : 'No'} />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-border p-3 text-sm"><p className="text-xs text-muted-foreground">Delivered at</p><p>{fmtDateTime(proof.deliveredAt)}</p><p className="mt-2 text-xs text-muted-foreground">Location</p><p>{proof.deliveryLocation || '—'}</p><p className="font-mono text-xs">{proof.latitude != null ? `${proof.latitude}, ${proof.longitude}` : ''}</p></div>
                  <div className="rounded-xl border border-border p-3 text-sm"><p className="text-xs text-muted-foreground">Signature</p><p className="break-all font-mono text-xs">{proof.signature || '—'}</p><p className="mt-2 text-xs text-muted-foreground">Photo</p><p className="break-all font-mono text-xs">{proof.deliveryPhoto || '—'}</p><p className="mt-2 text-xs text-muted-foreground">Note</p><p>{proof.deliveryNote || '—'}</p></div>
                </div>
              </div>
            ) : <p className="text-sm text-muted-foreground">No proof data.</p>}
          </Card>
          <Card padding={false} className="p-2 sm:p-4">
            <h3 className="mb-2 px-2 text-sm font-semibold sm:px-0">Delivery attempts</h3>
            <SimpleTable
              rows={attemptsQuery.data?.attempts || []}
              isLoading={attemptsQuery.isLoading}
              emptyTitle="No delivery attempts"
              columns={[
                { key: 'attemptNumber', label: '#' },
                { key: 'status', label: 'Status', render: (a) => <StatusPill status={a.status} /> },
                { key: 'riderId', label: 'Rider', render: (a) => <span className="font-mono text-xs">{a.riderId || '—'}</span> },
                { key: 'reason', label: 'Reason / note', render: (a) => <div><p>{a.reason || '—'}</p><p className="text-xs text-muted-foreground">{a.note || ''}</p></div> },
                { key: 'assignedAt', label: 'Assigned', render: (a) => fmtDateTime(a.assignedAt) },
                { key: 'deliveredAt', label: 'Delivered', render: (a) => fmtDateTime(a.deliveredAt) },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
}

function HubOpsTab() {
  const qc = useQueryClient();
  const [hubId, setHubId] = useState('');
  const [capacity, setCapacity] = useState('');
  const [count, setCount] = useState('');
  const [countNotes, setCountNotes] = useState('');
  const hubsQuery = useQuery({ queryKey: ['enterprise', 'hubs-options'], queryFn: () => hubsApi.list({ limit: 100 }) });
  const hubOptions = (hubsQuery.data?.data || []).map((h: any) => ({ value: String(h.id), label: `${h.name} (${h.code})` }));
  const capacityQuery = useQuery({ queryKey: ['enterprise', 'hub-capacity', hubId], queryFn: () => hubExtApi.capacity(hubId), enabled: Boolean(hubId) });
  const reconQuery = useQuery({ queryKey: ['enterprise', 'hub-recon', hubId], queryFn: () => hubExtApi.reconciliation(hubId), enabled: Boolean(hubId) });
  const cap = capacityQuery.data;
  const recon = reconQuery.data;
  React.useEffect(() => { if (cap?.capacity != null) setCapacity(String(cap.capacity)); }, [cap?.capacity]);
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'hub-capacity', hubId] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'hub-recon', hubId] }),
  ]);
  const saveCapacity = async () => { try { await hubExtApi.updateCapacity(hubId, Number(capacity) || 0); toast.success('Capacity updated'); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  const recordCount = async () => {
    if (count === '') return toast.error('Enter physical parcel count');
    try { await hubExtApi.recordReconciliation(hubId, { physicalParcels: Number(count), notes: countNotes || undefined }); toast.success('Hub stock count recorded'); setCount(''); setCountNotes(''); await refresh(); } catch (e) { toast.error(errMsg(e)); }
  };
  return (
    <div className="space-y-4">
      <Card>
        <IdSelect label="Select hub" value={hubId} onChange={setHubId} options={hubOptions} placeholder="Select hub" />
      </Card>
      {hubId && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Kpi label="Capacity" value={cap?.capacity ?? '—'} />
            <Kpi label="Current parcels" value={cap?.currentParcels ?? 0} />
            <Kpi label="Utilization" value={cap?.utilizationPercent != null ? `${cap.utilizationPercent}%` : 'Unlimited'} />
            <Kpi label="Weight" value={`${cap?.currentWeightKg ?? 0} kg`} />
            <Kpi label="Status" value={<StatusPill status={cap?.status || '—'} />} />
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card>
              <h3 className="mb-2 text-sm font-semibold">Update parcel capacity</h3>
              <div className="flex items-end gap-2"><div className="flex-1"><Input label="Capacity" type="number" value={capacity} onChange={(e) => setCapacity(e.target.value)} /></div><Button onClick={saveCapacity}>Save capacity</Button></div>
            </Card>
            <Card>
              <h3 className="mb-2 text-sm font-semibold">Record physical stock count</h3>
              <FormRow>
                <Input label="Physical parcels" type="number" value={count} onChange={(e) => setCount(e.target.value)} />
                <Input label="Notes" value={countNotes} onChange={(e) => setCountNotes(e.target.value)} />
              </FormRow>
              <div className="mt-3 flex justify-end"><Button onClick={recordCount}>Record count</Button></div>
            </Card>
          </div>
          <Card>
            <h3 className="mb-2 text-sm font-semibold">Latest hub reconciliation</h3>
            {recon ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Kpi label="System parcels" value={recon.systemParcels ?? 0} />
                <Kpi label="Physical parcels" value={recon.physicalParcels ?? '—'} />
                <Kpi label="Difference" value={recon.difference ?? 0} />
                <Kpi label="Status" value={<StatusPill status={recon.status} />} />
              </div>
            ) : <p className="text-sm text-muted-foreground">No reconciliation data.</p>}
          </Card>
        </>
      )}
    </div>
  );
}

function FleetExtrasTab() {
  const qc = useQueryClient();
  const [vehicleId, setVehicleId] = useState('');
  const [trip, setTrip] = useState({ origin: '', destination: '', driverName: '', startOdometer: '', endOdometer: '', distanceKm: '', notes: '' });
  const [fuel, setFuel] = useState({ liters: '', amount: '', odometerKm: '', station: '', fuelType: 'DIESEL' });
  const [expense, setExpense] = useState({ category: 'TOLL', amount: '', description: '', incurredAt: new Date().toISOString().slice(0, 10) });
  const vehiclesQuery = useQuery({ queryKey: ['enterprise', 'vehicles-options'], queryFn: () => vehiclesApi.list({ limit: 200 }) });
  const tripsQuery = useQuery({ queryKey: ['enterprise', 'vehicle-trips', vehicleId], queryFn: () => vehicleExtApi.trips(vehicleId, { limit: 50 }), enabled: Boolean(vehicleId) });
  const fuelQuery = useQuery({ queryKey: ['enterprise', 'vehicle-fuel', vehicleId], queryFn: () => vehicleExtApi.fuel(vehicleId, { limit: 50 }), enabled: Boolean(vehicleId) });
  const expensesQuery = useQuery({ queryKey: ['enterprise', 'vehicle-expenses', vehicleId], queryFn: () => vehicleExtApi.expenses(vehicleId, { limit: 50 }), enabled: Boolean(vehicleId) });
  const vehicleOptions = (vehiclesQuery.data?.data || []).map((v: any) => ({ value: String(v.id), label: `${v.registrationNumber} · ${v.type || ''} ${v.brand || ''}` }));
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'vehicle-trips', vehicleId] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'vehicle-fuel', vehicleId] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'vehicle-expenses', vehicleId] }),
  ]);
  const addTrip = async () => {
    if (!trip.origin || !trip.destination) return toast.error('Origin and destination are required');
    try {
      await vehicleExtApi.addTrip(vehicleId, {
        origin: trip.origin, destination: trip.destination, driverName: trip.driverName || undefined,
        ...(trip.startOdometer !== '' ? { startOdometer: Number(trip.startOdometer) } : {}),
        ...(trip.endOdometer !== '' ? { endOdometer: Number(trip.endOdometer), endedAt: new Date().toISOString() } : {}),
        ...(trip.distanceKm !== '' ? { distanceKm: Number(trip.distanceKm) } : {}), notes: trip.notes || undefined,
      });
      toast.success('Trip recorded'); setTrip({ origin: '', destination: '', driverName: '', startOdometer: '', endOdometer: '', distanceKm: '', notes: '' }); await refresh();
    } catch (e) { toast.error(errMsg(e)); }
  };
  const addFuel = async () => {
    if (!fuel.liters || !fuel.amount) return toast.error('Liters and amount are required');
    try { await vehicleExtApi.addFuel(vehicleId, { ...fuel, liters: Number(fuel.liters), amount: Number(fuel.amount), ...(fuel.odometerKm !== '' ? { odometerKm: Number(fuel.odometerKm) } : {}) }); toast.success('Fuel log recorded'); setFuel({ liters: '', amount: '', odometerKm: '', station: '', fuelType: 'DIESEL' }); await refresh(); } catch (e) { toast.error(errMsg(e)); }
  };
  const addExpense = async () => {
    if (!expense.amount) return toast.error('Amount is required');
    try { await vehicleExtApi.addExpense(vehicleId, { ...expense, amount: Number(expense.amount), incurredAt: new Date(expense.incurredAt).toISOString() }); toast.success('Expense recorded'); setExpense({ category: 'TOLL', amount: '', description: '', incurredAt: new Date().toISOString().slice(0, 10) }); await refresh(); } catch (e) { toast.error(errMsg(e)); }
  };
  const setExpenseStatus = async (id: string, status: string) => { try { await vehicleExtApi.setExpenseStatus(vehicleId, id, status); toast.success('Expense updated'); await refresh(); } catch (e) { toast.error(errMsg(e)); } };
  return (
    <div className="space-y-4">
      <Card><IdSelect label="Select vehicle" value={vehicleId} onChange={setVehicleId} options={vehicleOptions} placeholder="Select vehicle" /></Card>
      {vehicleId && (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card>
              <h3 className="mb-2 text-sm font-semibold">Add trip</h3>
              <div className="space-y-2">
                <FormRow><Input label="Origin" value={trip.origin} onChange={(e) => setTrip({ ...trip, origin: e.target.value })} /><Input label="Destination" value={trip.destination} onChange={(e) => setTrip({ ...trip, destination: e.target.value })} /></FormRow>
                <FormRow><Input label="Driver" value={trip.driverName} onChange={(e) => setTrip({ ...trip, driverName: e.target.value })} /><Input label="Distance km" type="number" value={trip.distanceKm} onChange={(e) => setTrip({ ...trip, distanceKm: e.target.value })} /></FormRow>
                <FormRow><Input label="Start odometer" type="number" value={trip.startOdometer} onChange={(e) => setTrip({ ...trip, startOdometer: e.target.value })} /><Input label="End odometer" type="number" value={trip.endOdometer} onChange={(e) => setTrip({ ...trip, endOdometer: e.target.value })} /></FormRow>
                <Button size="sm" onClick={addTrip}>Record trip</Button>
              </div>
            </Card>
            <Card>
              <h3 className="mb-2 text-sm font-semibold">Add fuel log</h3>
              <div className="space-y-2">
                <FormRow><Input label="Liters" type="number" value={fuel.liters} onChange={(e) => setFuel({ ...fuel, liters: e.target.value })} /><Input label="Amount" type="number" value={fuel.amount} onChange={(e) => setFuel({ ...fuel, amount: e.target.value })} /></FormRow>
                <FormRow><Input label="Odometer" type="number" value={fuel.odometerKm} onChange={(e) => setFuel({ ...fuel, odometerKm: e.target.value })} /><Input label="Station" value={fuel.station} onChange={(e) => setFuel({ ...fuel, station: e.target.value })} /></FormRow>
                <Button size="sm" onClick={addFuel}>Record fuel</Button>
              </div>
            </Card>
            <Card>
              <h3 className="mb-2 text-sm font-semibold">Add expense</h3>
              <div className="space-y-2">
                <FormRow><Select label="Category" value={expense.category} options={['TOLL', 'PARKING', 'REPAIR', 'TYRE', 'INSURANCE', 'TAX', 'FINE', 'OTHER'].map((c) => ({ value: c, label: c }))} onChange={(e) => setExpense({ ...expense, category: e.target.value })} /><Input label="Amount" type="number" value={expense.amount} onChange={(e) => setExpense({ ...expense, amount: e.target.value })} /></FormRow>
                <Input label="Description" value={expense.description} onChange={(e) => setExpense({ ...expense, description: e.target.value })} />
                <Button size="sm" onClick={addExpense}>Record expense</Button>
              </div>
            </Card>
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Card padding={false} className="p-3 sm:p-4">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Trips</h3><span className="text-xs text-muted-foreground">{tripsQuery.data?.summary?.distanceKm ?? 0} km total</span></div>
              <SimpleTable rows={tripsQuery.data?.data || []} emptyTitle="No trips" columns={[{ key: 'route', label: 'Route', render: (t) => `${t.origin} → ${t.destination}` }, { key: 'distanceKm', label: 'Distance', render: (t) => t.distanceKm != null ? `${t.distanceKm} km` : '—' }, { key: 'status', label: 'Status', render: (t) => <StatusPill status={t.status} /> }, { key: 'startedAt', label: 'Date', render: (t) => fmtDate(t.startedAt || t.createdAt) }]} />
            </Card>
            <Card padding={false} className="p-3 sm:p-4">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Fuel logs</h3><span className="text-xs text-muted-foreground">{money(fuelQuery.data?.summary?.amount ?? 0)} · {fuelQuery.data?.summary?.liters ?? 0} L</span></div>
              <SimpleTable rows={fuelQuery.data?.data || []} emptyTitle="No fuel logs" columns={[{ key: 'fueledAt', label: 'Date', render: (f) => fmtDate(f.fueledAt) }, { key: 'liters', label: 'Liters' }, { key: 'amount', label: 'Amount', render: (f) => money(f.amount) }, { key: 'station', label: 'Station', render: (f) => f.station || '—' }]} />
            </Card>
            <Card padding={false} className="p-3 sm:p-4 lg:col-span-2">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">Expenses</h3><span className="text-xs text-muted-foreground">{money(expensesQuery.data?.summary?.total ?? 0)} total</span></div>
              <SimpleTable rows={expensesQuery.data?.data || []} emptyTitle="No expenses" columns={[{ key: 'incurredAt', label: 'Date', render: (e) => fmtDate(e.incurredAt) }, { key: 'category', label: 'Category', render: (e) => <StatusPill status={e.category} /> }, { key: 'description', label: 'Description', render: (e) => e.description || '—' }, { key: 'amount', label: 'Amount', render: (e) => money(e.amount) }, { key: 'status', label: 'Status', render: (e) => <StatusPill status={e.status} /> }]} actions={(e) => e.status === 'PENDING' ? <><Button size="xs" onClick={() => setExpenseStatus(e.id, 'APPROVED')}>Approve</Button><Button size="xs" variant="danger" onClick={() => setExpenseStatus(e.id, 'REJECTED')}>Reject</Button></> : null} />
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function ClaimsToolsTab() {
  const qc = useQueryClient();
  const [claimId, setClaimId] = useState('');
  const [loadedId, setLoadedId] = useState('');
  const [doc, setDoc] = useState({ title: '', type: 'EVIDENCE', url: '' });
  const claimsQuery = useQuery({ queryKey: ['enterprise', 'claims-options'], queryFn: () => claimsApi.list({ limit: 100 }) });
  const attachmentsQuery = useQuery({ queryKey: ['enterprise', 'claim-attachments', loadedId], queryFn: () => claimsExtApi.attachments(loadedId), enabled: Boolean(loadedId) });
  const historyQuery = useQuery({ queryKey: ['enterprise', 'claim-history', loadedId], queryFn: () => claimsExtApi.history(loadedId), enabled: Boolean(loadedId) });
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['enterprise', 'claim-attachments', loadedId] }),
    qc.invalidateQueries({ queryKey: ['enterprise', 'claim-history', loadedId] }),
  ]);
  const add = async () => {
    if (!doc.title || !doc.url) return toast.error('Title and URL are required');
    try { await claimsExtApi.addAttachment(loadedId, doc); toast.success('Attachment added'); setDoc({ title: '', type: 'EVIDENCE', url: '' }); await refresh(); } catch (e) { toast.error(errMsg(e)); }
  };
  const options = (claimsQuery.data?.data || []).map((c: any) => ({ value: String(c.id || c._id), label: `${c.claimNumber || c.id} · ${c.type || ''} · ${c.status || ''}` }));
  const history = historyQuery.data?.history || [];
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[260px] flex-1"><IdSelect label="Select claim (or paste claim ID)" value={claimId} onChange={setClaimId} options={options} placeholder="Select claim" /></div>
          <Button onClick={() => { if (!claimId.trim()) return toast.error('Select or enter a claim ID'); setLoadedId(claimId.trim()); }}>Load claim</Button>
        </div>
      </Card>
      {loadedId && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <h3 className="mb-2 text-sm font-semibold">Attachments ({attachmentsQuery.data?.total ?? 0})</h3>
            <div className="space-y-1.5 text-sm">
              {(attachmentsQuery.data?.attachments || []).map((a: any) => (
                <div key={a.id} className="flex items-center justify-between gap-2 rounded-lg border border-border/60 px-2.5 py-1.5">
                  <div><p className="text-xs font-medium">{a.title || a.type}</p><p className="text-[11px] text-muted-foreground">{a.type} · {fmtDate(a.createdAt)}</p></div>
                  <a className="text-xs text-primary underline" href={a.url} target="_blank" rel="noreferrer">Open</a>
                </div>
              ))}
              {!attachmentsQuery.data?.attachments?.length && <p className="text-muted-foreground">No attachments.</p>}
            </div>
            <div className="mt-3 space-y-2">
              <FormRow><Input label="Title" value={doc.title} onChange={(e) => setDoc({ ...doc, title: e.target.value })} /><Select label="Type" value={doc.type} options={['EVIDENCE', 'PHOTO', 'INVOICE', 'RECEIPT', 'OTHER'].map((t) => ({ value: t, label: t }))} onChange={(e) => setDoc({ ...doc, type: e.target.value })} /></FormRow>
              <Input label="URL" value={doc.url} onChange={(e) => setDoc({ ...doc, url: e.target.value })} placeholder="https://..." />
              <Button size="sm" onClick={add}>Add attachment</Button>
            </div>
          </Card>
          <Card>
            <h3 className="mb-2 text-sm font-semibold">Claim history</h3>
            <div className="max-h-[420px] space-y-2 overflow-y-auto">
              {history.map((h: any, idx: number) => (
                <div key={idx} className="rounded-lg border border-border/60 px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2"><StatusPill status={h.status} /><span className="text-xs text-muted-foreground">{fmtDateTime(h.at)}</span></div>
                  {h.note && <p className="mt-1 text-xs text-muted-foreground">{h.note}</p>}
                </div>
              ))}
              {history.length === 0 && <p className="text-sm text-muted-foreground">No history entries.</p>}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

export function LogisticsToolsPage({ initialTab = 'parcel' }: { initialTab?: 'parcel' | 'delivery' | 'hub' | 'fleet' | 'claims' }) {
  const [tab, setTab] = useState(initialTab);
  return (
    <div>
      <PageHeader title="Logistics Tools" subtitle="Parcel operational control, delivery proof, hub stock, fleet logs and claim evidence" />
      <Tabs selectedKey={tab} onSelectionChange={(k) => setTab(k as typeof tab)}>
        <TabList>
          <Tab value="parcel">Parcel Ops</Tab>
          <Tab value="delivery">Delivery Proof</Tab>
          <Tab value="hub">Hub Capacity</Tab>
          <Tab value="fleet">Fleet Trips & Fuel</Tab>
          <Tab value="claims">Claim Attachments</Tab>
        </TabList>
        <TabPanel value="parcel"><ParcelOpsTab /></TabPanel>
        <TabPanel value="delivery"><DeliveryProofTab /></TabPanel>
        <TabPanel value="hub"><HubOpsTab /></TabPanel>
        <TabPanel value="fleet"><FleetExtrasTab /></TabPanel>
        <TabPanel value="claims"><ClaimsToolsTab /></TabPanel>
      </Tabs>
    </div>
  );
}
