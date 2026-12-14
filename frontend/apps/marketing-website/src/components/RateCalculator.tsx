'use client';

import { useState } from 'react';
import { Calculator, Loader2 } from 'lucide-react';
import { SmartAddressInput, type AddressSelection } from '@crosscart/ui';
import { API_BASE } from '@/lib/api';

type Quote = {
  currency?: string;
  serviceType?: string;
  destination?: { label?: string; zone?: { name?: string; type?: string } | null };
  weight?: { actualKg?: number; billableKg?: number };
  cod?: { amount?: number; fee?: number };
  charges?: { deliveryCharge?: number; codFee?: number; vatAmount?: number; totalCharge?: number };
  source?: string;
  estimated?: boolean;
};

const SERVICE_TYPES = [
  { value: 'STANDARD', label: 'Standard' },
  { value: 'EXPRESS', label: 'Express' },
  { value: 'SAME_DAY', label: 'Same Day' },
  { value: 'NEXT_DAY', label: 'Next Day' },
  { value: 'ECONOMY', label: 'Economy' },
];

/** Live rate calculator — quotes come from the public pricing engine (admin-managed rules). */
export default function RateCalculator() {
  const [form, setForm] = useState({ district: '', weight: '1', codAmount: '0', serviceType: 'STANDARD' });
  const [areaSelection, setAreaSelection] = useState<AddressSelection | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setQuote(null);
    try {
      const params = new URLSearchParams({
        weight: String(parseFloat(form.weight) || 1),
        codAmount: String(parseFloat(form.codAmount) || 0),
        serviceType: form.serviceType,
      });
      if (form.district) params.set('district', form.district);
      if (areaSelection?.areaId) params.set('areaId', areaSelection.areaId);
      const res = await fetch(`${API_BASE}/public/pricing/quote?${params.toString()}`, {
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) throw new Error('Quote unavailable');
      const body = await res.json();
      setQuote(body?.data ?? null);
    } catch {
      setError('Could not fetch a quote right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const charges = quote?.charges;
  const taka = (n: number | undefined) => `৳${(n ?? 0).toLocaleString('en-BD', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="mt-10 max-w-2xl mx-auto">
      <form onSubmit={handleQuote} className="rounded-2xl border border-gray-200 bg-white p-6 sm:p-8 shadow-card space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center">
            <Calculator className="w-5 h-5 text-primary-600" />
          </span>
          <div>
            <h3 className="font-semibold text-navy-900">Rate Calculator</h3>
            <p className="text-xs text-slate-500">Live rates straight from our pricing engine.</p>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <SmartAddressInput
              label="Destination area"
              placeholder="e.g. Banani, Dhanmondi or 1213"
              helperText="Search an area, thana, district or postal code."
              selectedLabel={
                areaSelection
                  ? [areaSelection.areaName, areaSelection.thanaName, areaSelection.districtName]
                      .filter(Boolean)
                      .join(', ')
                  : undefined
              }
              onChange={(selection) => {
                setAreaSelection(selection);
                setForm((current) => ({
                  ...current,
                  district: selection.districtName ?? selection.thanaName ?? current.district,
                }));
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Service Type</label>
            <select
              value={form.serviceType}
              onChange={(e) => setForm({ ...form, serviceType: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
            >
              {SERVICE_TYPES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="rc-weight" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Weight (kg)</label>
            <input
              id="rc-weight"
              type="number"
              min="0.1"
              step="0.1"
              value={form.weight}
              onChange={(e) => setForm({ ...form, weight: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
            />
          </div>
          <div>
            <label htmlFor="rc-cod" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">COD Amount (৳)</label>
            <input
              id="rc-cod"
              type="number"
              min="0"
              value={form.codAmount}
              onChange={(e) => setForm({ ...form, codAmount: e.target.value })}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary-400"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-primary !px-6 !py-3 inline-flex items-center gap-2 disabled:opacity-60"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Calculator className="w-4 h-4" />}
          {loading ? 'Calculating…' : 'Get Quote'}
        </button>
      </form>

      {error && (
        <p className="mt-4 text-center text-sm text-red-600">{error}</p>
      )}

      {quote && charges && (
        <div className="mt-6 rounded-2xl border border-gray-200 bg-white p-6 sm:p-8 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h4 className="font-semibold text-navy-900">Estimated Charges</h4>
            <span className="text-xs px-2.5 py-1 rounded-full bg-primary-50 text-primary-700 font-semibold">
              {quote.estimated ? 'Estimate' : quote.source === 'CUSTOMER_RULE' ? 'Live rule' : 'Standard rate'}
            </span>
          </div>
          <dl className="space-y-2.5 text-sm">
            <div className="flex justify-between"><dt className="text-slate-600">Delivery charge</dt><dd className="font-semibold text-navy-900">{taka(charges.deliveryCharge)}</dd></div>
            {(quote.cod?.fee ?? 0) > 0 && (
              <div className="flex justify-between"><dt className="text-slate-600">COD fee ({(quote.cod?.amount ?? 0).toLocaleString('en-BD')} COD)</dt><dd className="font-semibold text-navy-900">{taka(quote.cod?.fee)}</dd></div>
            )}
            <div className="flex justify-between"><dt className="text-slate-600">VAT</dt><dd className="font-semibold text-navy-900">{taka(charges.vatAmount)}</dd></div>
            <div className="flex justify-between border-t border-gray-100 pt-3 text-base"><dt className="font-semibold text-navy-900">Total</dt><dd className="font-bold text-primary-700">{taka(charges.totalCharge)}</dd></div>
          </dl>
          {quote.destination?.zone && (
            <p className="mt-3 text-xs text-slate-400">Zone: {quote.destination.zone.name} ({quote.destination.zone.type})</p>
          )}
        </div>
      )}
    </div>
  );
}
