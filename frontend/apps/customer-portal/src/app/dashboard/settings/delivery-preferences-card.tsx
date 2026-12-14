'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pickupShopsApi } from '@crosscart/api-client';
import { customerApi } from '@/lib/api';
import { Loader2, MapPin, Save, ShieldCheck } from 'lucide-react';

type Preference = 'DOOR' | 'SAFE_PLACE' | 'NEIGHBOUR' | 'PICKUP_SHOP';

const PREFERENCES: Array<{ value: Preference; label: string; helper: string }> = [
  { value: 'DOOR', label: 'Doorstep', helper: 'Hand the parcel to me at the door.' },
  { value: 'SAFE_PLACE', label: 'Safe place', helper: 'Leave it in a secure spot with instructions.' },
  { value: 'NEIGHBOUR', label: 'Neighbour', helper: 'Deliver to a neighbour who has agreed.' },
  { value: 'PICKUP_SHOP', label: 'Pickup shop', helper: 'Collect it from a nearby shop.' },
];

export function DeliveryPreferencesCard() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['customer-delivery-preferences'],
    queryFn: () => customerApi.getDeliveryPreferences(),
  });
  const { data: shopsPage } = useQuery({
    queryKey: ['customer-pickup-shops'],
    queryFn: () => pickupShopsApi.list({ limit: 100 }),
  });
  const shops: any[] = shopsPage?.data ?? [];

  const [form, setForm] = useState({
    preference: 'DOOR' as Preference,
    safePlaceInstructions: '',
    preferredNeighbourName: '',
    preferredNeighbourPhone: '',
    neighbourConsent: false,
    preferredPickupShopId: '',
    defaultInstructions: '',
    avoidTimeSlots: '',
    notifyPush: true,
    notifySms: true,
    notifyEmail: true,
    language: 'en' as 'en' | 'bn',
  });
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!data || hydrated) return;
    setForm({
      preference: (data.preference || 'DOOR') as Preference,
      safePlaceInstructions: data.safePlaceInstructions || '',
      preferredNeighbourName: data.preferredNeighbourName || '',
      preferredNeighbourPhone: data.preferredNeighbourPhone || '',
      neighbourConsent: Boolean(data.preferredNeighbourConsentAt),
      preferredPickupShopId: data.preferredPickupShopId || '',
      defaultInstructions: data.defaultInstructions || '',
      avoidTimeSlots: Array.isArray(data.avoidTimeSlots) ? data.avoidTimeSlots.join(', ') : '',
      notifyPush: data.notifications?.push !== false,
      notifySms: data.notifications?.sms !== false,
      notifyEmail: data.notifications?.email !== false,
      language: data.language === 'bn' ? 'bn' : 'en',
    });
    setHydrated(true);
  }, [data, hydrated]);

  const mutation = useMutation({
    mutationFn: () =>
      customerApi.updateDeliveryPreferences({
        preference: form.preference,
        safePlaceInstructions: form.safePlaceInstructions.trim() || undefined,
        preferredNeighbourName: form.preferredNeighbourName.trim() || undefined,
        preferredNeighbourPhone: form.preferredNeighbourPhone.trim() || undefined,
        neighbourConsent: form.neighbourConsent,
        preferredPickupShopId: form.preferredPickupShopId || undefined,
        defaultInstructions: form.defaultInstructions.trim() || undefined,
        avoidTimeSlots: form.avoidTimeSlots
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        language: form.language,
        notifications: {
          push: form.notifyPush,
          sms: form.notifySms,
          email: form.notifyEmail,
        },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customer-delivery-preferences'] });
    },
  });

  if (isLoading) {
    return <div className="pn-card p-6 text-sm text-warm-400">Loading delivery preferences…</div>;
  }

  return (
    <div className="pn-card p-6 space-y-5">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-pn-50 text-pn-600">
          <ShieldCheck className="h-5 w-5" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-warm-900">Delivery preferences</h2>
          <p className="text-sm text-warm-400">
            Defaults for parcels addressed to you. Individual parcels can still be changed until they go out for delivery.
          </p>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {PREFERENCES.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setForm({ ...form, preference: item.value })}
            className={`rounded-xl border p-3 text-left transition-colors ${
              form.preference === item.value
                ? 'border-pn-600 bg-pn-50'
                : 'border-warm-200 hover:bg-warm-50'
            }`}
          >
            <p className="text-sm font-semibold text-warm-900">{item.label}</p>
            <p className="mt-0.5 text-xs text-warm-400">{item.helper}</p>
          </button>
        ))}
      </div>

      {form.preference === 'SAFE_PLACE' ? (
        <div>
          <label className="pn-label">Safe place instructions</label>
          <textarea
            className="pn-input min-h-[82px]"
            value={form.safePlaceInstructions}
            onChange={(event) => setForm({ ...form, safePlaceInstructions: event.target.value })}
            placeholder="e.g. Leave in the meter box beside the gate"
          />
        </div>
      ) : null}

      {form.preference === 'NEIGHBOUR' ? (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="pn-label">Neighbour name</label>
              <input
                className="pn-input"
                value={form.preferredNeighbourName}
                onChange={(event) => setForm({ ...form, preferredNeighbourName: event.target.value })}
              />
            </div>
            <div>
              <label className="pn-label">Neighbour phone</label>
              <input
                className="pn-input"
                value={form.preferredNeighbourPhone}
                onChange={(event) => setForm({ ...form, preferredNeighbourPhone: event.target.value })}
                placeholder="01XXXXXXXXX"
              />
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm text-warm-600">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={form.neighbourConsent}
              onChange={(event) => setForm({ ...form, neighbourConsent: event.target.checked })}
            />
            My neighbour agreed that their name and phone can be shared for deliveries.
          </label>
        </div>
      ) : null}

      {form.preference === 'PICKUP_SHOP' ? (
        <div>
          <label className="pn-label">Preferred pickup shop</label>
          {shops.length === 0 ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700">
              No active pickup shops are available right now.
            </p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {shops.map((shop) => (
                <button
                  key={shop.id}
                  type="button"
                  onClick={() => setForm({ ...form, preferredPickupShopId: shop.id })}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    form.preferredPickupShopId === shop.id
                      ? 'border-pn-600 bg-pn-50'
                      : 'border-warm-200 hover:bg-warm-50'
                  }`}
                >
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-warm-900">
                    <MapPin className="h-3.5 w-3.5" /> {shop.name}
                  </p>
                  <p className="mt-0.5 text-xs text-warm-400">
                    {[shop.address, shop.city, shop.district].filter(Boolean).join(', ')}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="pn-label">Default delivery instructions</label>
          <input
            className="pn-input"
            value={form.defaultInstructions}
            onChange={(event) => setForm({ ...form, defaultInstructions: event.target.value })}
            placeholder="e.g. Call before arriving"
          />
        </div>
        <div>
          <label className="pn-label">Avoid time slots (optional)</label>
          <input
            className="pn-input"
            value={form.avoidTimeSlots}
            onChange={(event) => setForm({ ...form, avoidTimeSlots: event.target.value })}
            placeholder="e.g. 12:00-14:00, 15:00-16:00"
          />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="pn-label">Language</label>
          <select
            className="pn-input"
            value={form.language}
            onChange={(event) => setForm({ ...form, language: event.target.value as 'en' | 'bn' })}
          >
            <option value="en">English</option>
            <option value="bn">বাংলা</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-4 sm:justify-end">
          {[
            { key: 'notifyPush' as const, label: 'Push' },
            { key: 'notifySms' as const, label: 'SMS' },
            { key: 'notifyEmail' as const, label: 'Email' },
          ].map((item) => (
            <label key={item.key} className="flex items-center gap-2 text-sm text-warm-600">
              <input
                type="checkbox"
                checked={form[item.key]}
                onChange={(event) => setForm({ ...form, [item.key]: event.target.checked })}
              />
              {item.label}
            </label>
          ))}
        </div>
      </div>

      <button
        type="button"
        className="pn-btn-primary"
        disabled={mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        {mutation.isPending ? 'Saving…' : 'Save preferences'}
      </button>
    </div>
  );
}
