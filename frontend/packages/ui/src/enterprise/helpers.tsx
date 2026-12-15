'use client';

import React from 'react';
import { Badge } from '../primitives/badge';
import { Spinner } from '../primitives/spinner';
import { EmptyState } from '../primitives/empty-state';
import { Input } from '../primitives/input';
import { Select } from '../primitives/select';

export const money = (value: any, currency = 'BDT') => {
  const n = Number(value || 0);
  return `${currency === 'BDT' ? '৳' : `${currency} `}${n.toLocaleString('en-BD', { maximumFractionDigits: 2 })}`;
};

export const fmtDate = (value?: string | Date | null) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const fmtDateTime = (value?: string | Date | null) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
};

export const errMsg = (err: any, fallback = 'Something went wrong') =>
  err?.response?.data?.message || err?.message || fallback;

export type PillVariant = 'green' | 'red' | 'amber' | 'blue' | 'gray' | 'purple' | 'orange' | 'teal';

export function statusVariant(status?: string): PillVariant {
  const s = String(status || '').toUpperCase();
  if (['ACTIVE', 'APPROVED', 'VERIFIED', 'RECEIVED', 'COMPLETED', 'PAID', 'CLOSED', 'RESOLVED', 'CONFIRMED', 'MATCHED', 'SUCCESS', 'DELIVERED', 'IN', 'RETURNED'].some((k) => s.includes(k))) {
    if (s === 'DISCREPANCY' || s === 'REJECTED' || s === 'FAILED' || s === 'DISPUTED' || s === 'SUSPENDED' || s === 'ARCHIVED' || s === 'CANCELLED' || s === 'OVERDUE' || s === 'SHORTAGE' || s === 'DAMAGED' || s === 'TERMINATED' || s === 'CRITICAL' || s === 'CONFIRMED' && false) return 'red';
    if (s === 'VERIFIED' || s === 'APPROVED' || s === 'ACTIVE' || s === 'RECEIVED' || s === 'COMPLETED' || s === 'PAID' || s === 'CLOSED' || s === 'RESOLVED' || s === 'SUCCESS' || s === 'DELIVERED' || s === 'MATCHED') return 'green';
  }
  if (['DISCREPANCY', 'REJECTED', 'FAILED', 'DISPUTED', 'SUSPENDED', 'ARCHIVED', 'CANCELLED', 'OVERDUE', 'SHORTAGE', 'DAMAGED', 'TERMINATED', 'CRITICAL', 'INACTIVE', 'DENIED'].some((k) => s.includes(k))) return 'red';
  if (['PENDING', 'DRAFT', 'OPEN', 'SUBMITTED', 'IN_TRANSIT', 'DISPATCHED', 'PROCESSING', 'PARTIAL', 'HOLD', 'ON_HOLD', 'INVESTIGATING', 'SCHEDULED', 'PENDING_SIGNATURE', 'WARNING', 'MEDIUM'].some((k) => s.includes(k))) return 'amber';
  if (['ACTIVE', 'APPROVED', 'VERIFIED', 'RECEIVED', 'COMPLETED', 'PAID', 'CLOSED', 'RESOLVED', 'CONFIRMED', 'MATCHED', 'SUCCESS', 'DELIVERED', 'LOW', 'IN'].includes(s)) return 'green';
  if (['ASSIGNED', 'NEW', 'RIDER_ASSIGNED', 'OUT_FOR_DELIVERY'].some((k) => s.includes(k))) return 'blue';
  return 'gray';
}

export const StatusPill = ({ status }: { status?: string }) => (
  <Badge variant={statusVariant(status)}>{String(status || '—').replace(/_/g, ' ')}</Badge>
);

export interface Column<T = any> {
  key: string;
  label: string;
  render?: (row: T) => React.ReactNode;
  className?: string;
}

export function SimpleTable<T extends Record<string, any>>({
  columns,
  rows,
  isLoading,
  emptyTitle = 'No records found',
  emptyDescription,
  actions,
  onRowClick,
}: {
  columns: Column<T>[];
  rows: T[];
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  actions?: (row: T) => React.ReactNode;
  onRowClick?: (row: T) => void;
}) {
  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner />
      </div>
    );
  }
  if (!rows || rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
            {columns.map((c) => (
              <th key={c.key} className={`px-3 py-2.5 font-medium ${c.className || ''}`}>
                {c.label}
              </th>
            ))}
            {actions && <th className="px-3 py-2.5 text-right font-medium">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr
              key={row.id || row._id || idx}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`border-b border-border/60 last:border-0 ${onRowClick ? 'cursor-pointer hover:bg-accent/40' : ''}`}
            >
              {columns.map((c) => (
                <td key={c.key} className={`px-3 py-2.5 align-top text-foreground ${c.className || ''}`}>
                  {c.render ? c.render(row) : row[c.key] ?? '—'}
                </td>
              ))}
              {actions && (
                <td className="px-3 py-2.5 align-top text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex flex-wrap items-center justify-end gap-1.5">{actions(row)}</div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Kpi({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4 shadow-card">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-bold text-foreground">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function FormRow({ children, cols = 2 }: { children: React.ReactNode; cols?: 1 | 2 | 3 }) {
  return <div className={`grid grid-cols-1 gap-3 ${cols === 2 ? 'sm:grid-cols-2' : cols === 3 ? 'sm:grid-cols-3' : ''}`}>{children}</div>;
}

/** Address fields used by organization / franchise / branch forms. */
export function AddressField({
  value,
  onChange,
  district,
  onDistrictChange,
  division,
  onDivisionChange,
}: {
  value: string;
  onChange: (v: string) => void;
  district?: string;
  onDistrictChange?: (v: string) => void;
  division?: string;
  onDivisionChange?: (v: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <Input label="Address" value={value} onChange={(e) => onChange(e.target.value)} placeholder="Street / area" />
      <Input label="District" value={district || ''} onChange={(e) => onDistrictChange?.(e.target.value)} placeholder="Dhaka" />
      <Input label="Division" value={division || ''} onChange={(e) => onDivisionChange?.(e.target.value)} placeholder="Dhaka" />
    </div>
  );
}

export function IdSelect({
  label,
  value,
  onChange,
  options,
  placeholder = 'Select...',
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
  placeholder?: string;
  disabled?: boolean;
}) {
  return (
    <Select
      label={label}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      options={options}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
