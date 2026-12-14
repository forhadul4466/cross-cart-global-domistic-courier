'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { publicPricingApi } from '@crosscart/api-client';
import { Banknote, Scale } from 'lucide-react';
import { Card, Button, Input, Select, SmartAddressInput, Spinner, type AddressSelection } from '@crosscart/ui';

/**
 * Public rate calculator. Uses the unauthenticated `/public/pricing/quote`
 * endpoint — visitors don't need an account, and merchants see their exact
 * rates inside the portal after login.
 */
export default function PricingPage() {
  const [weight, setWeight] = React.useState('2');
  const [destination, setDestination] = React.useState<AddressSelection | null>(null);
  const [codAmount, setCodAmount] = React.useState('');
  const [serviceType, setServiceType] = React.useState('STANDARD');
  const [submitted, setSubmitted] = React.useState(false);

  const { data: quote, isLoading: quoteLoading, refetch } = useQuery({
    queryKey: ['public-pricing-quote', weight, destination?.areaId, destination?.districtName, codAmount, serviceType],
    queryFn: () => publicPricingApi.quote({
      weight: Number(weight) || 0,
      district: destination?.districtName || undefined,
      areaId: destination?.areaId || undefined,
      codAmount: codAmount ? Number(codAmount) : undefined,
      serviceType,
    }),
    enabled: submitted && !!weight,
  });

  const charges = quote?.charges;

  return (
    <div className="container-custom py-16 max-w-5xl mx-auto">
      <h1 className="text-3xl font-bold text-navy-900 mb-4">Pricing & Rate Calculator</h1>
      <p className="text-lg text-slate-600 mb-8">Transparent, zone-based pricing across all of Bangladesh.</p>

      <div className="card p-8 mb-12">
        <h2 className="text-xl font-bold text-navy-900 mb-6">Calculate Your Rate</h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="flex items-center gap-1 text-sm font-medium text-slate-700 mb-2"><Scale className="h-4 w-4" /> Weight (kg)</label>
            <Input type="number" value={weight} onChange={(e) => setWeight(e.target.value)} className="w-full" />
          </div>
          <div>
            <SmartAddressInput
              label="Destination area"
              placeholder="e.g. Banani, Dhanmondi or 1213"
              helperText="Search an area, thana, district or postal code."
              selectedLabel={
                destination
                  ? [destination.areaName, destination.thanaName, destination.districtName]
                      .filter(Boolean)
                      .join(', ')
                  : undefined
              }
              onChange={(selection) => setDestination(selection)}
            />
          </div>
          <div>
            <label className="flex items-center gap-1 text-sm font-medium text-slate-700 mb-2"><Banknote className="h-4 w-4" /> COD amount (optional)</label>
            <Input type="number" value={codAmount} onChange={(e) => setCodAmount(e.target.value)} placeholder="0" className="w-full" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Service Type</label>
            <Select value={serviceType} onChange={(e) => setServiceType(e.target.value)} className="w-full">
              <option value="STANDARD">Standard</option>
              <option value="EXPRESS">Express</option>
              <option value="SAME_DAY">Same Day</option>
              <option value="NEXT_DAY">Next Day</option>
              <option value="ECONOMY">Economy</option>
            </Select>
          </div>
        </div>
        <Button
          onClick={() => {
            setSubmitted(true);
            refetch();
          }}
          className="mt-6"
          disabled={quoteLoading || !weight}
        >
          {quoteLoading ? <Spinner size="sm" /> : 'Calculate Rate'}
        </Button>

        {charges && (
          <div className="mt-6 p-6 rounded-lg bg-primary-50 border border-primary-200">
            <h3 className="font-bold text-navy-900 mb-2">Estimated Rate</h3>
            <p className="text-3xl font-bold text-primary">৳{(charges.totalCharge ?? 0).toLocaleString()}</p>
            <p className="text-sm text-slate-600 mt-1">
              Delivery: ৳{(charges.deliveryCharge ?? 0).toLocaleString()}
              {charges.codFee ? ` + COD fee: ৳${charges.codFee.toLocaleString()}` : ''}
              {charges.vatAmount ? ` + VAT: ৳${charges.vatAmount.toLocaleString()}` : ''}
            </p>
            {quote?.weight?.billableKg != null && (
              <p className="text-xs text-slate-500 mt-1">Billable weight: {quote.weight.billableKg} kg (volumetric weight applied where larger)</p>
            )}
            {quote?.estimated && (
              <p className="text-xs text-amber-600 mt-1">Estimated — the destination could not be mapped to a zone; the final charge is confirmed at booking.</p>
            )}
          </div>
        )}
      </div>

      <Card className="p-6">
        <h2 className="text-xl font-bold text-navy-900 mb-2">Merchant rates</h2>
        <p className="text-sm text-slate-600">
          Business customers get volume-based rates, per-zone overrides and COD pricing tailored to their account.
          Register a merchant account to see your exact rates inside the merchant portal.
        </p>
      </Card>
    </div>
  );
}
