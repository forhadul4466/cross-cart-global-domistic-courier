'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowRight, Banknote, Clock, RotateCcw, Wallet } from 'lucide-react';
import { useMerchantHealth } from '@crosscart/hooks';
import { Card, CardContent, Skeleton } from '@crosscart/ui';
import { formatCurrency, formatDate } from '@crosscart/utils';

export function MerchantHealthCard({ merchantId }: { merchantId: string }) {
  const { data, isLoading } = useMerchantHealth(merchantId);

  if (isLoading || !data) {
    return <Card><CardContent className="p-5"><Skeleton className="h-40 w-full rounded-xl" /></CardContent></Card>;
  }

  const metrics = data.metrics ?? {};
  const aging = data.codAging ?? [];
  const max = Math.max(1, ...aging.map((a: any) => Number(a.amount || 0)));

  return (
    <Card>
      <div className="flex items-center justify-between border-b border-ink-100 p-5">
        <div>
          <h3 className="text-base font-semibold text-ink-900">COD &amp; settlement</h3>
          <p className="text-xs text-ink-500">Where your money is right now</p>
        </div>
        <Link href="/wallet" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
          Wallet <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
      <CardContent className="space-y-5 p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-ink-100 p-3">
            <div className="flex items-center gap-2 text-xs text-ink-500"><Banknote className="h-4 w-4" /> COD outstanding</div>
            <p className="mt-1 text-lg font-semibold text-ink-900">{formatCurrency(metrics.codOutstanding ?? 0)}</p>
          </div>
          <div className="rounded-xl border border-ink-100 p-3">
            <div className="flex items-center gap-2 text-xs text-ink-500"><Wallet className="h-4 w-4" /> Settlement due</div>
            <p className="mt-1 text-lg font-semibold text-ink-900">{formatCurrency(metrics.settlementPendingAmount ?? 0)}</p>
            <p className="text-[11px] text-ink-400">{metrics.settlementPendingCount ?? 0} settlement(s)</p>
          </div>
          <div className="rounded-xl border border-ink-100 p-3">
            <div className="flex items-center gap-2 text-xs text-ink-500"><RotateCcw className="h-4 w-4" /> Return rate</div>
            <p className="mt-1 text-lg font-semibold text-ink-900">{metrics.returnRate ?? 0}%</p>
            <p className="text-[11px] text-ink-400">last 30 days</p>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-ink-400">COD aging</p>
            <span className="text-[11px] text-ink-400">avg delivery {metrics.avgDeliveryHours ?? 0}h</span>
          </div>
          <div className="space-y-2">
            {aging.map((bucket: any) => (
              <div key={bucket.label} className="flex items-center gap-3">
                <span className="w-20 shrink-0 text-xs text-ink-500">{bucket.label}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-100">
                  <div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.round((Number(bucket.amount || 0) / max) * 100)}%` }} />
                </div>
                <span className="w-24 shrink-0 text-right text-xs font-medium text-ink-700">{formatCurrency(bucket.amount ?? 0)}</span>
              </div>
            ))}
          </div>
        </div>

        {metrics.lastSettlement ? (
          <div className="flex items-center gap-2 rounded-xl bg-ink-50 p-3 text-xs text-ink-500">
            <Clock className="h-4 w-4" />
            Last settlement: {metrics.lastSettlement.settlementNumber} · {formatCurrency(metrics.lastSettlement.netAmount)} · {formatDate(metrics.lastSettlement.processedAt)}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
