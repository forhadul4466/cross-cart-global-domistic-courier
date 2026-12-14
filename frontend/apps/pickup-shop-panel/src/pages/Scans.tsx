import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pickupShopsApi } from '@crosscart/api-client';
import { usePagination } from '@crosscart/hooks';
import {
  Badge, Button, Card, CardContent, CardHeader, Input, PageHeader, Pagination, Select, Spinner,
} from '@crosscart/ui';
import { format } from 'date-fns';

const ACTION_OPTIONS = [
  { value: '', label: 'All actions' },
  { value: 'INTAKE', label: 'Received' },
  { value: 'COLLECTION', label: 'Collected' },
  { value: 'RETURN', label: 'Returned' },
  { value: 'STOCK_COUNT', label: 'Stock count' },
];

const actionBadge: Record<string, { label: string; variant: 'blue' | 'green' | 'amber' }> = {
  INTAKE: { label: 'Received', variant: 'blue' },
  COLLECTION: { label: 'Collected', variant: 'green' },
  RETURN: { label: 'Returned', variant: 'amber' },
  STOCK_COUNT: { label: 'Stock count', variant: 'amber' },
};

function fmt(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy, hh:mm a');
  } catch {
    return '—';
  }
}

export default function Scans() {
  const { page, setPage, queryParams } = usePagination();
  const [action, setAction] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pickup-shop', 'scans', queryParams, action, from, to],
    queryFn: () => pickupShopsApi.scans({
      ...queryParams,
      action: action || undefined,
      from: from || undefined,
      to: to || undefined,
    }),
  });

  const rows = data?.data || [];
  const meta: any = data?.meta || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scan History"
        subtitle="Every intake, hand-over and stock action recorded at your counter."
      />

      <Card>
        <CardHeader>
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-end">
            <Select
              label="Action"
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setPage(1);
              }}
              options={ACTION_OPTIONS}
              className="sm:max-w-[190px]"
            />
            <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="sm:max-w-[180px]" />
            <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="sm:max-w-[180px]" />
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setAction('');
                setFrom('');
                setTo('');
                setPage(1);
              }}
            >
              Clear
            </Button>
          </div>
        </CardHeader>
        <CardContent padding={false}>
          {isLoading ? (
            <div className="flex justify-center py-12"><Spinner size="lg" /></div>
          ) : isError ? (
            <div className="py-12 text-center">
              <p className="text-sm text-muted-foreground">Scan history could not be loaded.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()}>Retry</Button>
            </div>
          ) : rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">No scans match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3 font-semibold">Action</th>
                    <th className="px-4 py-3 font-semibold">Tracking</th>
                    <th className="px-4 py-3 font-semibold">ID verified</th>
                    <th className="px-4 py-3 font-semibold">COD</th>
                    <th className="px-4 py-3 font-semibold">Scanned</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((scan: any) => {
                    const metaInfo = actionBadge[scan.action] || { label: scan.action, variant: 'amber' as const };
                    return (
                      <tr key={scan.id || scan._id} className="border-b border-border/60 last:border-0">
                        <td className="px-4 py-3"><Badge variant={metaInfo.variant}>{metaInfo.label}</Badge></td>
                        <td className="px-4 py-3 font-mono text-xs font-medium text-foreground">{scan.trackingNumber}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">
                          {scan.idVerified ? `${scan.idType || 'ID'} ${scan.idNumberMasked || ''}` : '—'}
                        </td>
                        <td className="px-4 py-3 text-foreground">{Number(scan.codAmount || 0) > 0 ? `৳${scan.codAmount}` : '—'}</td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{fmt(scan.scannedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Pagination
        page={Number(meta.page || page)}
        totalPages={Number(meta.totalPages || 1)}
        onPageChange={(next) => setPage(next)}
      />
    </div>
  );
}
