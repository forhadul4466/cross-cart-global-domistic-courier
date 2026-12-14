import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { pickupShopsApi } from '@crosscart/api-client';
import { usePagination } from '@crosscart/hooks';
import {
  Badge, Button, Card, CardContent, CardHeader, Input, PageHeader, Pagination, Spinner,
} from '@crosscart/ui';
import { format } from 'date-fns';

function fmt(value?: string | null, pattern = 'dd MMM yyyy, hh:mm a') {
  if (!value) return '—';
  try {
    return format(new Date(value), pattern);
  } catch {
    return '—';
  }
}

export default function Collections() {
  const { page, setPage, queryParams } = usePagination();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pickup-shop', 'collections', queryParams, from, to],
    queryFn: () => pickupShopsApi.collections({
      ...queryParams,
      from: from || undefined,
      to: to || undefined,
    }),
  });

  const rows = data?.data || [];
  const meta: any = data?.meta || {};

  return (
    <div className="space-y-6">
      <PageHeader
        title="Collections"
        subtitle="Parcels handed over to recipients at this counter."
      />

      <Card>
        <CardHeader>
          <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-end">
            <Input label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="sm:max-w-[180px]" />
            <Input label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="sm:max-w-[180px]" />
            <div className="flex gap-2 pb-0.5">
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setFrom('');
                  setTo('');
                  setPage(1);
                }}
              >
                Clear
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent padding={false}>
          {isLoading ? (
            <div className="flex justify-center py-12"><Spinner size="lg" /></div>
          ) : isError ? (
            <div className="py-12 text-center">
              <p className="text-sm text-muted-foreground">Collections could not be loaded.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()}>Retry</Button>
            </div>
          ) : rows.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted-foreground">
              No parcels have been collected{from || to ? ' in this date range' : ' yet'}.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3 font-semibold">Tracking</th>
                    <th className="px-4 py-3 font-semibold">Recipient</th>
                    <th className="px-4 py-3 font-semibold">Collected</th>
                    <th className="px-4 py-3 font-semibold">COD</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((parcel: any) => (
                    <tr key={parcel.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3 font-mono text-xs font-medium text-foreground">{parcel.trackingNumber}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground">{parcel.recipientName}</p>
                        <p className="text-xs text-muted-foreground">{parcel.recipientPhone}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">{fmt(parcel.pickupShopCollectedAt)}</td>
                      <td className="px-4 py-3 text-foreground">
                        {Number(parcel.codAmount || 0) > 0 && parcel.paymentStatus === 'PAID'
                          ? `৳${parcel.codAmount}`
                          : '—'}
                      </td>
                      <td className="px-4 py-3"><Badge variant="green">Collected</Badge></td>
                    </tr>
                  ))}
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
