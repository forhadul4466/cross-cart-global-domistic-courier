'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { parcelsApi } from '@crosscart/api-client';
import { AlertTriangle, CheckCircle2, History, ShieldCheck } from 'lucide-react';
import { Spinner } from '../primitives/spinner';

export interface ReceiverHistorySummary {
  total?: number;
  received?: number;
  refused?: number;
  held?: number;
  failed?: number;
  returned?: number;
  active?: number;
  riskLevel?: string;
  refusalRate?: number;
  successRate?: number;
  requiresConfirmation?: boolean;
  lastRefusedAt?: string | null;
  lastSeenAt?: string | null;
}

export interface ReceiverHistoryRow {
  id?: string;
  trackingNumber?: string;
  recipientName?: string;
  recipientDistrict?: string;
  status?: string;
  codAmount?: number;
  createdAt?: string;
  deliveredAt?: string;
  refused?: boolean;
  failReason?: string | null;
}

export interface ReceiverHistoryData {
  phone?: string;
  normalizedPhone?: string;
  summary?: ReceiverHistorySummary;
  recent?: ReceiverHistoryRow[];
}

export interface ReceiverHistoryCardProps {
  phone: string;
  name?: string;
  confirmed: boolean;
  onConfirmedChange: (value: boolean) => void;
  disabled?: boolean;
  /** Hide the confirmation checkbox for read-only staff/admin views. */
  showConfirmation?: boolean;
  className?: string;
}

const DEFAULT_RISK_STYLE = {
  label: 'Low risk',
  className: 'bg-green-50 text-green-700 border-green-200',
  icon: ShieldCheck,
};

const RISK_STYLE: Record<string, { label: string; className: string; icon: React.ElementType }> = {
  NEW: { label: 'New receiver', className: 'bg-amber-50 text-amber-700 border-amber-200', icon: AlertTriangle },
  LOW: DEFAULT_RISK_STYLE,
  MEDIUM: { label: 'Medium risk', className: 'bg-amber-50 text-amber-700 border-amber-200', icon: AlertTriangle },
  HIGH: { label: 'High risk', className: 'bg-red-50 text-red-700 border-red-200', icon: AlertTriangle },
};

function stat(value: number | undefined, label: string, tone: string) {
  return (
    <div key={label} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
      <p className={`text-lg font-bold ${tone}`}>{Number(value ?? 0)}</p>
      <p className="text-[10px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
    </div>
  );
}

/**
 * Receiver identity/history card shared by booking forms. It shows the
 * receiver's delivered/refused/held counts and requires an explicit identity
 * confirmation before the parcel can be booked.
 */
export function ReceiverHistoryCard({
  phone,
  name,
  confirmed,
  onConfirmedChange,
  disabled,
  showConfirmation = true,
  className = '',
}: ReceiverHistoryCardProps) {
  const digits = String(phone || '').replace(/\D/g, '');
  const enabled = !disabled && digits.length >= 6;
  const { data, isLoading, isError } = useQuery({
    queryKey: ['receiver-history', digits],
    queryFn: () => parcelsApi.receiverHistory(phone, name, 8),
    enabled,
    staleTime: 30_000,
  });

  if (!enabled) return null;

  const summary = (data as ReceiverHistoryData | undefined)?.summary ?? {};
  const recent = ((data as ReceiverHistoryData | undefined)?.recent ?? []).slice(0, 5);
  const risk = String(summary.riskLevel || (Number(summary.total ?? 0) === 0 ? 'NEW' : 'LOW')).toUpperCase();
  const style = RISK_STYLE[risk] ?? DEFAULT_RISK_STYLE;
  const RiskIcon = style.icon;

  return (
    <div className={`rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3 ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white border border-slate-200 text-slate-600">
            <History className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-slate-900">Receiver identity history</p>
            <p className="text-xs text-slate-500">
              {data?.normalizedPhone ? `History for ${data.normalizedPhone}` : 'Checking this phone number'}
              {name ? ` · ${name}` : ''}
            </p>
          </div>
        </div>
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${style.className}`}>
          <RiskIcon className="h-3 w-3" /> {style.label}
        </span>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Spinner size="sm" /> Checking previous parcels…
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-700">
          Could not load this receiver’s history. Confirm their identity and phone number manually.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            {stat(summary.received, 'Received', 'text-green-700')}
            {stat(summary.refused, 'Refused', Number(summary.refused ?? 0) > 0 ? 'text-red-700' : 'text-slate-700')}
            {stat(summary.held, 'On hold', Number(summary.held ?? 0) > 0 ? 'text-amber-700' : 'text-slate-700')}
            {stat(summary.total, 'Total', 'text-slate-900')}
          </div>

          <p className="text-xs text-slate-500">
            {Number(summary.total ?? 0) === 0
              ? 'No previous parcel history for this phone. Confirm the receiver carefully before booking.'
              : `${summary.received ?? 0} received · ${summary.refused ?? 0} refused · ${summary.held ?? 0} on hold · ${summary.failed ?? 0} failed`}
            {summary.refusalRate != null ? ` · ${summary.refusalRate}% refusal rate` : ''}
          </p>

          {recent.length > 0 ? (
            <div className="space-y-1.5 border-t border-slate-200 pt-2">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Recent parcels</p>
              {recent.map((row, index) => (
                <div key={row.id ?? row.trackingNumber ?? index} className="flex items-center justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate text-slate-600">
                    {row.trackingNumber ?? 'Parcel'} · {String(row.status ?? 'Unknown').replace(/_/g, ' ')}
                  </span>
                  {row.refused ? (
                    <span className="shrink-0 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">Refused</span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </>
      )}

      {showConfirmation ? (
      <label className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 ${confirmed ? 'border-green-300 bg-green-50' : 'border-slate-200 bg-white'}`}>
        <input
          type="checkbox"
          checked={confirmed}
          disabled={disabled}
          onChange={(event) => onConfirmedChange(event.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-slate-300 text-green-600 focus:ring-green-500"
        />
        <span>
          <span className="flex items-center gap-1 text-xs font-semibold text-slate-800">
            <CheckCircle2 className="h-3.5 w-3.5 text-green-600" /> I verified the receiver’s identity and phone number
          </span>
          <span className="block text-[11px] text-slate-500">This confirmation is required before the parcel is booked.</span>
        </span>
      </label>
      ) : null}
    </div>
  );
}

export default ReceiverHistoryCard;
