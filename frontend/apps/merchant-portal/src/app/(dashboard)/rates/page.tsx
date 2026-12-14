'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Skeleton, toast } from '@crosscart/ui';
import { formatCurrency } from '@crosscart/utils';
import { useAuth } from '@crosscart/auth';
import { merchantsApi } from '@crosscart/api-client';
import { Calculator, Ruler, Weight, MapPin, Banknote, Receipt, Package } from 'lucide-react';
import { Input } from '@crosscart/ui';

const ZONE_LABELS: Record<string, string> = {
  LOCAL: 'Local Area',
  IN_CITY: 'Inside City',
  IN_DIVISION: 'Within Division',
  OUT_OF_DIVISION: 'Outside Division',
};

const ZONE_ORDER = ['LOCAL', 'IN_CITY', 'IN_DIVISION', 'OUT_OF_DIVISION'];

const ZONE_STYLES: Record<string, string> = {
  LOCAL: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  IN_CITY: 'bg-brand-50 text-brand-700 border border-brand-200',
  IN_DIVISION: 'bg-violet-50 text-violet-700 border border-violet-200',
  OUT_OF_DIVISION: 'bg-amber-50 text-amber-700 border border-amber-200',
};

interface QuoteResult {
  weight: number;
  effectiveWeight: number;
  volumeWeight: number;
  deliveryCharge: number;
  codFee: number;
  vatAmount: number;
  totalCharge: number;
  codAmount: number;
  rule?: any;
}

export default function RatesPage() {
  const user = useAuth((s) => s.user);
  const merchantId = user?.merchantId;
  const [rules, setRules] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [activeZone, setActiveZone] = useState<string>('ALL');

  // Calculator state
  const [weight, setWeight] = useState('0.5');
  const [codAmount, setCodAmount] = useState('0');
  const [length, setLength] = useState('');
  const [width, setWidth] = useState('');
  const [height, setHeight] = useState('');
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const [quoting, setQuoting] = useState(false);

  useEffect(() => {
    let active = true;
    if (!merchantId) {
      setRules([]);
      setLoadError(false);
      setIsLoading(false);
      return;
    }
    merchantsApi
      .getPricing(merchantId)
      .then((res: any) => {
        if (!active) return;
        const rows = Array.isArray(res) ? res : res?.data ?? res?.pricing ?? [];
        setRules(rows);
        setLoadError(false);
      })
      .catch(() => { if (active) { setRules([]); setLoadError(true); } })
      .finally(() => active && setIsLoading(false));
    return () => { active = false; };
  }, [merchantId]);

  if (loadError) {
    return (
      <div className="mp-card p-8 text-center">
        <p className="text-lg text-ink-500">Could not load pricing rules. Please refresh and try again.</p>
        <button onClick={() => window.location.reload()} className="mp-btn-primary mt-4">Retry</button>
      </div>
    );
  }

  const filteredRules = activeZone === 'ALL'
    ? rules
    : rules.filter((r) => r.zoneType === activeZone);

  const sortedRules = [...filteredRules].sort((a, b) =>
    (ZONE_ORDER.indexOf(a.zoneType) - ZONE_ORDER.indexOf(b.zoneType)) || ((a.weightMin ?? 0) - (b.weightMin ?? 0)),
  );

  const handleQuote = async () => {
    if (!merchantId) return;
    const w = Number(weight);
    if (isNaN(w) || w <= 0) { toast.error('Enter a valid weight'); return; }
    setQuoting(true);
    setQuote(null);
    try {
      const params: Record<string, any> = { weight: w, codAmount: Number(codAmount) || 0 };
      if (length) params.length = Number(length);
      if (width) params.width = Number(width);
      if (height) params.height = Number(height);
      const result = await merchantsApi.getQuote(merchantId, params);
      setQuote(result as QuoteResult);
    } catch (err: any) {
      toast.error('Quote failed', err?.response?.data?.message || 'No pricing rule matches this weight yet.');
    } finally {
      setQuoting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-brand-600">Rates</p>
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Delivery Rates &amp; Calculator</h1>
        <p className="mt-1 text-sm text-ink-500">Your custom pricing rules and a live quote calculator.</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Rate table */}
        <div className="lg:col-span-3">
          <div className="mp-card overflow-hidden">
            <div className="border-b border-ink-100 p-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-ink-900">Your Pricing Rules</h3>
                  <p className="text-xs text-ink-500">Configured by the Cross Cart team for your account.</p>
                </div>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                  <Ruler className="h-4 w-4" />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 border-b border-ink-100 bg-ink-50/50 px-5 py-3">
              {['ALL', ...ZONE_ORDER].map((zone) => (
                <button
                  key={zone}
                  onClick={() => setActiveZone(zone)}
                  className={activeZone === zone
                    ? 'rounded-full bg-brand-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm shadow-brand-600/20'
                    : 'rounded-full border border-ink-200 bg-white px-3.5 py-1.5 text-xs font-medium text-ink-600 transition-colors hover:border-brand-400 hover:text-brand-700'}
                >
                  {zone === 'ALL' ? 'All Zones' : ZONE_LABELS[zone]}
                </button>
              ))}
            </div>

            <div className="divide-y divide-ink-100">
              {isLoading ? (
                <div className="space-y-3 p-5">
                  {[1, 2, 3].map((i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
                </div>
              ) : sortedRules.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-5 py-14 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50">
                    <Ruler className="h-6 w-6 text-brand-500" />
                  </div>
                  <p className="mt-3 text-sm font-semibold text-ink-900">
                    {rules.length === 0 ? 'No pricing rules configured' : 'No rules in this zone'}
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-ink-500">
                    {rules.length === 0
                      ? (loadError
                        ? 'Could not load your pricing rules. Please refresh and try again.'
                        : 'Your delivery rates will appear here once the Cross Cart team sets up pricing for your account.')
                      : 'Choose “All Zones” to see every pricing rule on your account.'}
                  </p>
                </div>
              ) : (
                sortedRules.map((rule, i) => (
                  <div key={i} className="flex items-center justify-between gap-4 p-4 transition-colors hover:bg-ink-50/50">
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                        <MapPin className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink-900">{ZONE_LABELS[rule.zoneType] || rule.zoneType}</p>
                        <p className="text-xs text-ink-500">
                          {rule.weightMin} - {rule.weightMax === 999999 ? '∞' : rule.weightMax} kg
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className={`mp-badge ${ZONE_STYLES[rule.zoneType] || 'bg-ink-100 text-ink-600'}`}>
                        {ZONE_LABELS[rule.zoneType] || rule.zoneType}
                      </span>
                      <span className="text-base font-bold text-ink-900">{formatCurrency(rule.basePrice)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Calculator */}
        <div className="lg:col-span-2">
          <div className="mp-card p-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
                <Calculator className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-ink-900">Rate Calculator</h3>
                <p className="text-xs text-ink-500">Estimate the delivery cost instantly.</p>
              </div>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <label className="mp-label">Weight (kg) *</label>
                <Input type="number" step="0.1" min="0.1" placeholder="e.g. 1.5" value={weight} onChange={(e) => setWeight(e.target.value)} icon={<Weight className="h-4 w-4 text-ink-400" />} />
              </div>
              <div>
                <label className="mp-label">COD Amount (৳)</label>
                <Input type="number" min="0" placeholder="e.g. 500" value={codAmount} onChange={(e) => setCodAmount(e.target.value)} icon={<Banknote className="h-4 w-4 text-ink-400" />} />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium text-ink-500">Dimensions (cm, optional for volumetric weight)</p>
                <div className="grid grid-cols-3 gap-2">
                  <Input type="number" placeholder="L" value={length} onChange={(e) => setLength(e.target.value)} />
                  <Input type="number" placeholder="W" value={width} onChange={(e) => setWidth(e.target.value)} />
                  <Input type="number" placeholder="H" value={height} onChange={(e) => setHeight(e.target.value)} />
                </div>
              </div>
              <button onClick={handleQuote} disabled={quoting} className="mp-btn-primary w-full">
                {quoting ? (
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                ) : (
                  <Calculator className="h-4 w-4" />
                )}
                Calculate Estimate
              </button>
            </div>

            {quote && (
              <div className="mt-5 space-y-3 rounded-xl border border-brand-200 bg-brand-50/40 p-4">
                <div className="flex items-center justify-between border-b border-brand-100 pb-2">
                  <span className="text-sm text-ink-600">Effective Weight</span>
                  <span className="text-sm font-semibold text-ink-900">{quote.effectiveWeight ?? quote.weight} kg</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-ink-600">Delivery Charge</span>
                  <span className="text-sm font-medium text-ink-900">{formatCurrency(quote.deliveryCharge)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-ink-600">COD Fee</span>
                  <span className="text-sm font-medium text-ink-900">{formatCurrency(quote.codFee)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-ink-600">VAT (5%)</span>
                  <span className="text-sm font-medium text-ink-900">{formatCurrency(quote.vatAmount)}</span>
                </div>
                <div className="flex items-center justify-between rounded-lg bg-brand-600 px-3 py-2.5">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Receipt className="h-4 w-4" /> Total
                  </span>
                  <span className="text-base font-bold text-white">{formatCurrency(quote.totalCharge)}</span>
                </div>
                <Link
                  href={`/parcels/create?weight=${quote.effectiveWeight ?? quote.weight}&codAmount=${quote.codAmount ?? 0}`}
                  className="mp-btn-primary w-full"
                >
                  <Package className="h-4 w-4" /> Create Parcel with these rates
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
