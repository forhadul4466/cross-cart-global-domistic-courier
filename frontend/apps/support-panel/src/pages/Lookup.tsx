import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { customerWalletApi, financeApi, parcelsApi } from '@crosscart/api-client';
import {
  PageHeader, Card, CardContent, Badge, Button, Input, Tabs, TabList, Tab, TabPanel, StatCard, toast,
} from '@crosscart/ui';
import {
  AlertCircle, MapPin, Package, Search, User, Wallet,
} from 'lucide-react';
import { format } from 'date-fns';

const money = (value: unknown) => `৳${Number(value ?? 0).toLocaleString('en-BD')}`;
const when = (value: unknown) => (value ? format(new Date(String(value)), 'MMM d, yyyy HH:mm') : '—');

const statusVariant = (status?: string) => {
  if (!status) return 'gray';
  if (['DELIVERED', 'COMPLETED', 'PAID'].includes(status)) return 'green';
  if (['FAILED_DELIVERY', 'CANCELLED', 'RETURNED', 'REJECTED'].includes(status)) return 'red';
  if (['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'PICKED_UP', 'ASSIGNED'].includes(status)) return 'blue';
  return 'amber';
};

export default function Lookup() {
  const [tab, setTab] = useState('parcel');
  const [parcelTerm, setParcelTerm] = useState('');
  const [parcelQuery, setParcelQuery] = useState('');
  const [walletKind, setWalletKind] = useState<'merchant' | 'customer'>('merchant');
  const [walletId, setWalletId] = useState('');
  const [walletQuery, setWalletQuery] = useState('');

  const { data: parcelData, isLoading: parcelsLoading, isError: parcelsError, refetch: refetchParcels } = useQuery({
    queryKey: ['support-lookup-parcels', parcelQuery],
    queryFn: () => parcelsApi.list({ search: parcelQuery, limit: 10 }),
    enabled: !!parcelQuery,
  });

  const { data: merchantWallet, isLoading: merchantWalletLoading, isError: merchantWalletError, refetch: refetchMerchantWallet } = useQuery({
    queryKey: ['support-lookup-merchant-wallet', walletQuery],
    queryFn: () => financeApi.getMerchantWallet(walletQuery),
    enabled: !!walletQuery && walletKind === 'merchant',
  });

  const { data: customerWallet, isLoading: customerWalletLoading, isError: customerWalletError, refetch: refetchCustomerWallet } = useQuery({
    queryKey: ['support-lookup-customer-wallet', walletQuery],
    queryFn: () => customerWalletApi.getWallet(walletQuery),
    enabled: !!walletQuery && walletKind === 'customer',
  });

  const parcels: any[] = parcelData?.data ?? [];

  const runParcelSearch = () => {
    const term = parcelTerm.trim();
    if (!term) {
      toast.error('Enter a tracking number, phone or recipient name');
      return;
    }
    setParcelQuery(term);
  };

  const runWalletSearch = () => {
    const id = walletId.trim();
    if (!id) {
      toast.error(`Enter a ${walletKind === 'merchant' ? 'merchant' : 'customer'} ID`);
      return;
    }
    setWalletQuery(id);
  };

  const merchant: any = merchantWallet?.merchant ?? (merchantWallet as any)?.data?.merchant ?? null;
  const merchantBalance = merchantWallet?.balance ?? (merchantWallet as any)?.data?.balance ?? 0;
  const customer: any = customerWallet?.user ?? (customerWallet as any)?.data?.user ?? null;
  const customerBalance = customerWallet?.balance ?? (customerWallet as any)?.data?.balance ?? 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parcel & Wallet Lookup"
        subtitle="Answer “where is my parcel” and “what is my balance” tickets without leaving the support panel"
      />

      <Tabs value={tab} onValueChange={setTab}>
        <TabList>
          <Tab value="parcel">Parcel Lookup</Tab>
          <Tab value="wallet">Wallet Lookup</Tab>
        </TabList>

        <TabPanel value="parcel">
          <div className="space-y-4">
            <Card>
              <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Input
                    label="Tracking number, phone or recipient"
                    value={parcelTerm}
                    onChange={(event) => setParcelTerm(event.target.value)}
                    onKeyDown={(event) => { if (event.key === 'Enter') runParcelSearch(); }}
                    placeholder="e.g. CC123456789 or 017XXXXXXXX"
                  />
                </div>
                <Button icon={<Search className="h-4 w-4" />} onClick={runParcelSearch}>Search</Button>
              </CardContent>
            </Card>

            {parcelsLoading ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Searching parcels…</p>
            ) : parcelsError ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                  <AlertCircle className="h-8 w-8 text-red-400" />
                  <p className="text-sm text-muted-foreground">Parcel search failed.</p>
                  <Button variant="outline" onClick={() => refetchParcels()}>Retry</Button>
                </CardContent>
              </Card>
            ) : !parcelQuery ? (
              <p className="py-8 text-center text-sm text-muted-foreground">Search by tracking number, recipient phone or name.</p>
            ) : parcels.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No parcels matched “{parcelQuery}”.</p>
            ) : (
              <div className="space-y-3">
                {parcels.map((parcel) => (
                  <Card key={parcel.id}>
                    <CardContent className="space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-mono text-sm font-semibold text-primary">{parcel.trackingNumber}</p>
                          <p className="text-xs text-muted-foreground">
                            {parcel.recipientName || 'Recipient'} · {parcel.recipientPhone || '—'}
                          </p>
                        </div>
                        <Badge variant={statusVariant(parcel.status) as any}>{parcel.status}</Badge>
                      </div>
                      <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                        <div>
                          <p className="text-xs text-muted-foreground">Merchant</p>
                          <p className="text-foreground">{parcel.merchant?.companyName || parcel.merchantId || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">COD / charge</p>
                          <p className="text-foreground">{money(parcel.codAmount)} / {money(parcel.deliveryCharge)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Created</p>
                          <p className="text-foreground">{when(parcel.createdAt)}</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-1 text-xs text-muted-foreground">
                        <MapPin className="mt-0.5 h-3 w-3 flex-shrink-0 text-muted-foreground" />
                        <span>{[parcel.recipientAddress, parcel.recipientCity, parcel.recipientDistrict].filter(Boolean).join(', ') || 'No address'}</span>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </TabPanel>

        <TabPanel value="wallet">
          <div className="space-y-4">
            <Card>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant={walletKind === 'merchant' ? 'primary' : 'outline'}
                    onClick={() => { setWalletKind('merchant'); setWalletQuery(''); }}
                  >
                    Merchant wallet
                  </Button>
                  <Button
                    size="sm"
                    variant={walletKind === 'customer' ? 'primary' : 'outline'}
                    onClick={() => { setWalletKind('customer'); setWalletQuery(''); }}
                  >
                    Customer wallet
                  </Button>
                </div>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <Input
                      label={walletKind === 'merchant' ? 'Merchant ID' : 'Customer user ID'}
                      value={walletId}
                      onChange={(event) => setWalletId(event.target.value)}
                      onKeyDown={(event) => { if (event.key === 'Enter') runWalletSearch(); }}
                      placeholder={walletKind === 'merchant' ? 'Merchant ID from the ticket' : 'User ID from the ticket'}
                    />
                  </div>
                  <Button icon={<Search className="h-4 w-4" />} onClick={runWalletSearch}>Look up</Button>
                </div>
              </CardContent>
            </Card>

            {walletKind === 'merchant' && walletQuery ? (
              merchantWalletLoading ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Loading wallet…</p>
              ) : merchantWalletError ? (
                <Card>
                  <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                    <AlertCircle className="h-8 w-8 text-red-400" />
                    <p className="text-sm text-muted-foreground">Merchant wallet not found.</p>
                    <Button variant="outline" onClick={() => refetchMerchantWallet()}>Retry</Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <StatCard label="Wallet balance" value={money(merchantBalance)} icon={<Wallet className="h-5 w-5" />} />
                    <StatCard label="Pending" value={money(merchantWallet?.pendingBalance)} icon={<Package className="h-5 w-5" />} />
                    <StatCard label="Lifetime charges" value={money(merchantWallet?.totalCharges)} icon={<User className="h-5 w-5" />} />
                  </div>
                  <Card>
                    <CardContent className="space-y-2">
                      <p className="font-semibold text-foreground">{merchant?.companyName || 'Merchant'}</p>
                      <p className="text-sm text-muted-foreground">{merchant?.phone || '—'} · {merchant?.email || '—'}</p>
                      <p className="text-xs text-muted-foreground">Last transaction: {when(merchantWallet?.lastTransactionAt)}</p>
                    </CardContent>
                  </Card>
                </div>
              )
            ) : walletKind === 'customer' && walletQuery ? (
              customerWalletLoading ? (
                <p className="py-8 text-center text-sm text-muted-foreground">Loading wallet…</p>
              ) : customerWalletError ? (
                <Card>
                  <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                    <AlertCircle className="h-8 w-8 text-red-400" />
                    <p className="text-sm text-muted-foreground">Customer wallet not found.</p>
                    <Button variant="outline" onClick={() => refetchCustomerWallet()}>Retry</Button>
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <StatCard label="Wallet balance" value={money(customerBalance)} icon={<Wallet className="h-5 w-5" />} />
                    <StatCard label="Customer" value={customer?.fullName || customer?.phone || '—'} icon={<User className="h-5 w-5" />} />
                  </div>
                  <Card>
                    <CardContent className="space-y-1">
                      <p className="text-sm text-muted-foreground">{customer?.phone || '—'} · {customer?.email || '—'}</p>
                      <p className="text-xs text-muted-foreground">Read-only view. Use Finance to adjust or refund.</p>
                    </CardContent>
                  </Card>
                </div>
              )
            ) : (
              <p className="py-8 text-center text-sm text-muted-foreground">
                Enter a merchant or customer ID to view their wallet balance.
              </p>
            )}
          </div>
        </TabPanel>
      </Tabs>
    </div>
  );
}
