import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { pickupShopsApi } from '@crosscart/api-client';
import { usePagination } from '@crosscart/hooks';
import {
  Badge, Button, Card, CardContent, CardHeader, Input, PageHeader, Pagination, Spinner, toast,
} from '@crosscart/ui';
import { differenceInCalendarDays, format } from 'date-fns';
import { PackageCheck, Search } from 'lucide-react';

function fmt(value?: string | null) {
  if (!value) return '—';
  try {
    return format(new Date(value), 'dd MMM yyyy');
  } catch {
    return '—';
  }
}

export default function Stock() {
  const { page, setPage, queryParams } = usePagination();
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['pickup-shop', 'stock', queryParams, search],
    queryFn: () => pickupShopsApi.stock({ ...queryParams, search: search || undefined }),
  });

  const { data: shopData } = useQuery({
    queryKey: ['pickup-shop', 'me'],
    queryFn: () => pickupShopsApi.me(),
  });

  const maxHoldDays = Number(shopData?.shop?.maxHoldDays || 7);
  const rows = data?.data || [];
  const meta: any = data?.meta || {};

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parcels in Stock"
        subtitle={`${meta.total ?? rows.length} parcel(s) waiting for collection · hold limit ${maxHoldDays} days`}
      />

      <Card>
        <CardHeader>
          <form onSubmit={submitSearch} className="flex w-full flex-col gap-2 sm:flex-row sm:items-end">
            <Input
              label="Search stock"
              placeholder="Tracking number, recipient name or phone"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              icon={<Search className="h-4 w-4" />}
              className="sm:max-w-md"
            />
            <div className="flex gap-2">
              <Button type="submit" variant="outline">Search</Button>
              {search && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setSearchInput('');
                    setSearch('');
                    setPage(1);
                  }}
                >
                  Clear
                </Button>
              )}
            </div>
          </form>
        </CardHeader>
        <CardContent padding={false}>
          {isLoading ? (
            <div className="flex justify-center py-12"><Spinner size="lg" /></div>
          ) : isError ? (
            <div className="py-12 text-center">
              <p className="text-sm text-muted-foreground">Stock could not be loaded.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => refetch()}>Retry</Button>
            </div>
          ) : rows.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-foreground">No parcels in stock</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {search ? 'No parcel matches this search.' : 'Received parcels will appear here.'}
              </p>
              <Link to="/intake" className="mt-4 inline-block">
                <Button size="sm" variant="outline">Receive a parcel</Button>
              </Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3 font-semibold">Tracking</th>
                    <th className="px-4 py-3 font-semibold">Recipient</th>
                    <th className="px-4 py-3 font-semibold">Received</th>
                    <th className="px-4 py-3 font-semibold">Age</th>
                    <th className="px-4 py-3 font-semibold">COD</th>
                    <th className="px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((parcel: any) => {
                    const age = parcel.pickupShopIntakeAt
                      ? differenceInCalendarDays(new Date(), new Date(parcel.pickupShopIntakeAt))
                      : 0;
                    const urgent = age >= maxHoldDays - 1;
                    const codDue = parcel.paymentMethod === 'COD' && parcel.paymentStatus !== 'PAID';
                    return (
                      <tr key={parcel.id} className="border-b border-border/60 last:border-0">
                        <td className="px-4 py-3">
                          <p className="font-mono text-xs font-medium text-foreground">{parcel.trackingNumber}</p>
                          <p className="text-xs text-muted-foreground">{parcel.recipientDistrict || parcel.recipientCity}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-foreground">{parcel.recipientName}</p>
                          <p className="text-xs text-muted-foreground">{parcel.recipientPhone}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted-foreground">{fmt(parcel.pickupShopIntakeAt)}</td>
                        <td className="px-4 py-3">
                          <Badge variant={urgent ? 'amber' : 'gray'}>{age} day{age === 1 ? '' : 's'}</Badge>
                        </td>
                        <td className="px-4 py-3 text-foreground">
                          {codDue ? `৳${parcel.codAmount}` : <span className="text-xs text-muted-foreground">Prepaid</span>}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link to={`/collect?tracking=${encodeURIComponent(parcel.trackingNumber)}`}>
                            <Button size="sm" variant="outline" icon={<PackageCheck className="h-4 w-4" />}>
                              Hand over
                            </Button>
                          </Link>
                        </td>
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
