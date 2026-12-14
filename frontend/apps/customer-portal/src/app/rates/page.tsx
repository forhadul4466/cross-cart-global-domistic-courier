'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ratesApi } from '@/lib/api';
import { Calculator, Loader2 } from 'lucide-react';
import { SmartAddressInput, type AddressSelection } from '@crosscart/ui';
import { formatCurrency } from '@crosscart/utils';

const SERVICE_TYPES = [
  { value: 'STANDARD', label: 'Standard' },
  { value: 'EXPRESS', label: 'Express' },
  { value: 'SAME_DAY', label: 'Same Day' },
  { value: 'NEXT_DAY', label: 'Next Day' },
  { value: 'ECONOMY', label: 'Economy' },
];

export default function RatesPage() {
  const [form, setForm] = useState({ toDistrict: '', weight: '1', codAmount: '0', serviceType: 'STANDARD' });
  const [destination, setDestination] = useState<AddressSelection | null>(null);

  const mutation = useMutation({
    mutationFn: (data: any) => ratesApi.quote(data),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate({
      district: form.toDistrict || undefined,
      areaId: destination?.areaId || undefined,
      weight: parseFloat(form.weight),
      codAmount: parseFloat(form.codAmount) || 0,
      serviceType: form.serviceType,
    });
  };

  return (
    <div className="container-page py-12">
      <div className="max-w-2xl mx-auto">
        <div className="text-center mb-10">
          <div className="w-14 h-14 rounded-2xl bg-pn-50 flex items-center justify-center mx-auto mb-4">
            <Calculator className="h-7 w-7 text-pn-600" />
          </div>
          <h1 className="text-3xl font-bold text-warm-900 tracking-tight">Delivery Rate Calculator</h1>
          <p className="text-warm-400 mt-2">Estimate your delivery charges instantly.</p>
        </div>

        <form onSubmit={handleSubmit} className="pn-card p-6 sm:p-8 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <SmartAddressInput
                label="Destination area"
                placeholder="e.g. Banani, Dhanmondi or 1213"
                helperText="Search an area, thana, district or postal code."
                selectedLabel={
                  destination
                    ? [destination.areaName, destination.thanaName, destination.districtName]
                        .filter(Boolean)
                        .join(', ')
                    : undefined
                }
                onChange={(selection) => {
                  setDestination(selection);
                  setForm((current) => ({
                    ...current,
                    toDistrict: selection.districtName ?? selection.thanaName ?? current.toDistrict,
                  }));
                }}
              />
            </div>
            <div>
              <label className="pn-label">Service Type</label>
              <select value={form.serviceType} onChange={(e) => setForm({ ...form, serviceType: e.target.value })} className="pn-input">
                {SERVICE_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div>
              <label className="pn-label">Weight (kg)</label>
              <input type="number" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} min="0.1" step="0.1" required className="pn-input" />
            </div>
            <div>
              <label className="pn-label">COD Amount (৳)</label>
              <input type="number" value={form.codAmount} onChange={(e) => setForm({ ...form, codAmount: e.target.value })} min="0" className="pn-input" />
            </div>
          </div>

          <button type="submit" disabled={mutation.isPending} className="pn-btn-primary w-full">
            {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />}
            Calculate Rate
          </button>

          {mutation.data && (() => {
            const q = mutation.data as any;
            const charges = q.charges ?? q;
            const destination = q.destination;
            return (
              <div className="rounded-xl bg-green-50 border border-green-200 p-6">
                <p className="text-sm text-green-700 mb-3 tracking-pn text-center">Estimated Delivery Charge</p>
                <p className="text-3xl font-bold text-green-700 text-center">{formatCurrency(charges.totalCharge || 0)}</p>
                <div className="mt-4 space-y-1.5 text-xs text-green-700">
                  <div className="flex justify-between"><span>Delivery charge</span><span>{formatCurrency(charges.deliveryCharge || 0)}</span></div>
                  {charges.codFee > 0 && <div className="flex justify-between"><span>COD fee</span><span>{formatCurrency(charges.codFee)}</span></div>}
                  {charges.vatAmount > 0 && <div className="flex justify-between"><span>VAT</span><span>{formatCurrency(charges.vatAmount)}</span></div>}
                  <div className="flex justify-between font-semibold border-t border-green-200 pt-1.5"><span>Total</span><span>{formatCurrency(charges.totalCharge || 0)}</span></div>
                </div>
                {q.weight?.billableKg != null && (
                  <p className="text-[11px] text-green-600 mt-2 text-center">Billable weight: {q.weight.billableKg} kg</p>
                )}
                {destination?.zone?.name && (
                  <p className="text-[11px] text-green-600 mt-1 text-center">Zone: {destination.zone.name}</p>
                )}
                {q.estimated && (
                  <p className="text-[11px] text-amber-600 mt-1 text-center">Estimated — the destination could not be mapped to a zone.</p>
                )}
              </div>
            );
          })()}

          {mutation.error && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700">
              {(mutation.error as any).message || 'Failed to calculate rate'}
            </div>
          )}
        </form>

        <div className="mt-8 pn-card p-6">
          <h3 className="font-semibold text-warm-900 mb-2 tracking-pn">How pricing works</h3>
          <p className="text-sm text-warm-500">
            Prices are calculated from Cross Cart&apos;s official pricing rules — based on destination zone, billable weight
            (actual vs volumetric), service type and COD amount. The calculator above always shows the live rate.
          </p>
        </div>
      </div>
    </div>
  );
}
