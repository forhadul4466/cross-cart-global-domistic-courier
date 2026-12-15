'use client';

import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { contractsApi } from '@crosscart/api-client';
import { Skeleton } from '@crosscart/ui';
import { formatCurrency } from '@crosscart/utils';
import { AlertTriangle, CalendarClock, CreditCard, FileSignature, ShieldCheck } from 'lucide-react';

const STATUS_STYLES: Record<string, string> = {
  OK: 'bg-green-50 text-green-700 border border-green-200',
  PREPAID: 'bg-muted text-ink-600 border border-border',
  NEAR_LIMIT: 'bg-amber-50 text-amber-700 border border-amber-200',
  OVER_LIMIT: 'bg-red-50 text-red-700 border border-red-200',
  HOLD: 'bg-red-50 text-red-700 border border-red-200',
};

function fmt(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy');
  } catch {
    return '—';
  }
}

export default function ContractCreditPage() {
  const [credit, setCredit] = useState<any>(null);
  const [contracts, setContracts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([contractsApi.myCredit(), contractsApi.myContracts({ page: 1, limit: 50 })])
      .then(([creditData, contractData]: any[]) => {
        if (!active) return;
        setCredit(creditData);
        setContracts(contractData?.data ?? []);
        setLoadError(false);
      })
      .catch(() => {
        if (!active) return;
        setLoadError(true);
      })
      .finally(() => active && setIsLoading(false));
    return () => {
      active = false;
    };
  }, []);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mp-card p-8 text-center">
        <p className="text-sm font-medium text-ink-900">Could not load your contract and credit details.</p>
        <p className="mt-1 text-sm text-ink-500">Refresh the page or contact your account manager.</p>
      </div>
    );
  }

  const status = credit?.status || 'PREPAID';
  const utilization = Math.min(100, Number(credit?.utilizationPct) || 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-ink-900">Contract & Credit</h1>
        <p className="text-sm text-ink-500">Your commercial agreement, payment terms and available credit.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="mp-card p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Credit limit</p>
            <CreditCard className="h-4 w-4 text-brand-600" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-ink-900">{formatCurrency(credit?.creditLimit || 0)}</p>
          <p className="mt-1 text-xs text-ink-500">{credit?.paymentTerms?.replace(/_/g, ' ') || 'Prepaid account'}</p>
        </div>
        <div className="mp-card p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Used</p>
            <FileSignature className="h-4 w-4 text-brand-600" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-ink-900">{formatCurrency(credit?.exposure || 0)}</p>
          <p className="mt-1 text-xs text-ink-500">{credit?.invoiceCount || 0} unpaid invoice(s)</p>
        </div>
        <div className="mp-card p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Available</p>
            <ShieldCheck className="h-4 w-4 text-brand-600" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-ink-900">{formatCurrency(credit?.available || 0)}</p>
          <p className="mt-1 text-xs text-ink-500">{utilization.toFixed(1)}% utilised</p>
        </div>
        <div className="mp-card p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium uppercase tracking-wide text-ink-500">Account status</p>
            {status === 'HOLD' || status === 'OVER_LIMIT' ? (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            ) : (
              <CalendarClock className="h-4 w-4 text-brand-600" />
            )}
          </div>
          <span className={`mp-badge mt-3 inline-flex ${STATUS_STYLES[status] || 'bg-muted text-ink-600'}`}>
            {status.replace(/_/g, ' ')}
          </span>
          {credit?.creditHoldReason && <p className="mt-2 text-xs text-red-600">{credit.creditHoldReason}</p>}
        </div>
      </div>

      <div className="mp-card p-5">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-ink-900">Credit utilisation</p>
          <p className="text-sm text-ink-500">{utilization.toFixed(1)}%</p>
        </div>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-ink-100">
          <div
            className={`h-full rounded-full ${utilization >= 100 ? 'bg-red-500' : utilization >= 80 ? 'bg-amber-500' : 'bg-brand-600'}`}
            style={{ width: `${Math.max(utilization, 1)}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-ink-500">
          Unbilled credit parcels: {formatCurrency(credit?.unbilledCredit || 0)}. Credit bookings are blocked once the limit is reached.
        </p>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink-900">Contracts</h2>
          <span className="text-xs text-ink-500">{contracts.length} total</span>
        </div>
        {contracts.length === 0 ? (
          <div className="mp-card p-8 text-center">
            <p className="text-sm font-medium text-ink-900">No contract on file</p>
            <p className="mt-1 text-sm text-ink-500">
              Your account is prepaid. Contact your account manager to discuss credit terms and volume pricing.
            </p>
          </div>
        ) : (
          contracts.map((contract) => (
            <div key={contract.id} className="mp-card p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-mono text-sm font-semibold text-ink-900">{contract.contractNumber}</p>
                    <span className={`mp-badge ${contract.status === 'ACTIVE' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-muted text-ink-600 border border-border'}`}>
                      {contract.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-ink-600">{contract.title}</p>
                  {contract.rateCard?.name && <p className="mt-1 text-xs text-ink-500">Rate card: {contract.rateCard.name}</p>}
                </div>
                <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:text-right">
                  <div>
                    <p className="text-xs text-ink-500">Term</p>
                    <p className="text-ink-900">{contract.paymentTerms?.replace(/_/g, ' ')}</p>
                  </div>
                  <div>
                    <p className="text-xs text-ink-500">Credit limit</p>
                    <p className="text-ink-900">{formatCurrency(contract.creditLimit || 0)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-ink-500">Start</p>
                    <p className="text-ink-900">{fmt(contract.startDate)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-ink-500">Ends</p>
                    <p className="text-ink-900">{fmt(contract.endDate)}</p>
                  </div>
                </div>
              </div>
              {contract.documentUrl && (
                <a href={contract.documentUrl} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-medium text-brand-600 hover:underline">
                  View signed contract
                </a>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
