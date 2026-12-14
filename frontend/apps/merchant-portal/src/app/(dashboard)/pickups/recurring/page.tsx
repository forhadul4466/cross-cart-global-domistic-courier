'use client';

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { pickupsApi } from '@crosscart/api-client';
import { toast } from '@crosscart/ui';
import { formatDateTime } from '@crosscart/utils';
import { useMyStores } from '@crosscart/hooks';
import { CalendarClock, Pause, Play, Plus, RotateCcw, Store, Trash2, Truck } from 'lucide-react';
import { useMerchantVerification } from '@/components/useMerchantVerification';
import { PendingApprovalBanner } from '@/components/PendingApprovalBanner';

type Frequency = 'DAILY' | 'WEEKLY' | 'MONTHLY';

const WEEKDAYS = [
  { value: 0, label: 'Sun' },
  { value: 1, label: 'Mon' },
  { value: 2, label: 'Tue' },
  { value: 3, label: 'Wed' },
  { value: 4, label: 'Thu' },
  { value: 5, label: 'Fri' },
  { value: 6, label: 'Sat' },
];

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: 'bg-green-50 text-green-700 border-green-200',
  PAUSED: 'bg-amber-50 text-amber-700 border-amber-200',
  COMPLETED: 'bg-ink-100 text-ink-600 border-ink-200',
  CANCELLED: 'bg-red-50 text-red-600 border-red-200',
};

function todayString() {
  return new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export default function RecurringPickupsPage() {
  const queryClient = useQueryClient();
  const { isVerified, status } = useMerchantVerification();
  const { data: stores = [] } = useMyStores();
  const [form, setForm] = useState({
    storeId: '',
    frequency: 'WEEKLY' as Frequency,
    daysOfWeek: [1, 2, 3, 4, 5] as number[],
    dayOfMonth: '1',
    pickupTimeSlot: '09:00-12:00',
    startDate: todayString(),
    endDate: '',
    notes: '',
  });
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    if (!stores?.length || form.storeId) return;
    const preferred = (stores as any[]).find((store) => store.isDefault) || stores[0];
    if (preferred) setForm((current) => ({ ...current, storeId: preferred.id }));
  }, [stores, form.storeId]);

  const schedulesQuery = useQuery({
    queryKey: ['pickup-schedules'],
    queryFn: () => pickupsApi.schedules({ limit: 100 }),
  });

  const schedules: any[] = schedulesQuery.data?.data ?? [];
  const selectedStore = useMemo(
    () => (stores as any[]).find((store) => store.id === form.storeId),
    [stores, form.storeId],
  );

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['pickup-schedules'] });

  const createMutation = useMutation({
    mutationFn: () =>
      pickupsApi.createSchedule({
        storeId: form.storeId,
        frequency: form.frequency,
        daysOfWeek: form.frequency === 'WEEKLY' ? form.daysOfWeek : [],
        dayOfMonth: form.frequency === 'MONTHLY' ? Number(form.dayOfMonth) : undefined,
        pickupTimeSlot: form.pickupTimeSlot,
        startDate: form.startDate,
        ...(form.endDate ? { endDate: form.endDate } : {}),
        notes: form.notes.trim() || undefined,
      }),
    onSuccess: () => {
      toast.success('Recurring pickup created', 'The scheduler will create pickup requests automatically.');
      setShowForm(false);
      void invalidate();
    },
    onError: (error: any) =>
      toast.error('Could not create schedule', error?.response?.data?.message || 'Please try again'),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, next }: { id: string; next: string }) => pickupsApi.setScheduleStatus(id, next),
    onSuccess: () => {
      toast.success('Schedule updated');
      void invalidate();
    },
    onError: (error: any) =>
      toast.error('Could not update schedule', error?.response?.data?.message || 'Please try again'),
  });

  const toggleDay = (day: number) => {
    setForm((current) => ({
      ...current,
      daysOfWeek: current.daysOfWeek.includes(day)
        ? current.daysOfWeek.filter((value) => value !== day)
        : [...current.daysOfWeek, day].sort(),
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm font-medium text-brand-600">Pickups</p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink-900">Recurring Pickups</h1>
          <p className="mt-1 text-sm text-ink-500">
            Daily, weekly or monthly collection schedules for your stores.
          </p>
        </div>
        <button type="button" className="mp-btn-primary" onClick={() => setShowForm((value) => !value)}>
          <Plus className="h-4 w-4" /> {showForm ? 'Close' : 'New Schedule'}
        </button>
      </div>

      <PendingApprovalBanner status={status} />

      {showForm && isVerified ? (
        <div className="mp-card space-y-4 p-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-600">
              <CalendarClock className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-ink-900">New recurring schedule</h3>
              <p className="text-xs text-ink-500">A normal pickup request is created at each run time.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mp-label">Store</label>
              <select
                className="mp-input"
                value={form.storeId}
                onChange={(event) => setForm({ ...form, storeId: event.target.value })}
              >
                <option value="">Select a store</option>
                {(stores as any[]).map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mp-label">Frequency</label>
              <select
                className="mp-input"
                value={form.frequency}
                onChange={(event) => setForm({ ...form, frequency: event.target.value as Frequency })}
              >
                <option value="DAILY">Every day</option>
                <option value="WEEKLY">Every week</option>
                <option value="MONTHLY">Every month</option>
              </select>
            </div>
            <div>
              <label className="mp-label">Pickup time slot</label>
              <input
                className="mp-input"
                value={form.pickupTimeSlot}
                onChange={(event) => setForm({ ...form, pickupTimeSlot: event.target.value })}
                placeholder="09:00-12:00"
              />
            </div>
            <div>
              <label className="mp-label">Start date</label>
              <input
                type="date"
                className="mp-input"
                value={form.startDate}
                min={todayString()}
                onChange={(event) => setForm({ ...form, startDate: event.target.value })}
              />
            </div>
            <div>
              <label className="mp-label">End date (optional)</label>
              <input
                type="date"
                className="mp-input"
                value={form.endDate}
                min={form.startDate}
                onChange={(event) => setForm({ ...form, endDate: event.target.value })}
              />
            </div>
            {form.frequency === 'MONTHLY' ? (
              <div>
                <label className="mp-label">Day of month</label>
                <input
                  type="number"
                  className="mp-input"
                  min={1}
                  max={28}
                  value={form.dayOfMonth}
                  onChange={(event) => setForm({ ...form, dayOfMonth: event.target.value })}
                />
              </div>
            ) : null}
          </div>

          {form.frequency === 'WEEKLY' ? (
            <div>
              <label className="mp-label">Days of week</label>
              <div className="flex flex-wrap gap-2">
                {WEEKDAYS.map((day) => (
                  <button
                    key={day.value}
                    type="button"
                    onClick={() => toggleDay(day.value)}
                    className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                      form.daysOfWeek.includes(day.value)
                        ? 'border-brand-600 bg-brand-50 text-brand-700'
                        : 'border-ink-200 text-ink-500 hover:bg-ink-50'
                    }`}
                  >
                    {day.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div>
            <label className="mp-label">Notes (optional)</label>
            <textarea
              className="mp-input min-h-[82px]"
              value={form.notes}
              onChange={(event) => setForm({ ...form, notes: event.target.value })}
              placeholder="Gate code, contact person, special instructions…"
            />
          </div>

          {selectedStore ? (
            <p className="flex items-center gap-2 text-xs text-ink-500">
              <Store className="h-3.5 w-3.5" /> Pickup from {selectedStore.name} · {selectedStore.address}
            </p>
          ) : null}

          <button
            type="button"
            className="mp-btn-primary"
            disabled={!form.storeId || createMutation.isPending}
            onClick={() => createMutation.mutate()}
          >
            {createMutation.isPending ? 'Creating…' : 'Create schedule'}
          </button>
        </div>
      ) : null}

      {schedulesQuery.isLoading ? (
        <div className="mp-card p-6 text-sm text-ink-500">Loading schedules…</div>
      ) : schedules.length === 0 ? (
        <div className="mp-card px-6 py-16 text-center">
          <CalendarClock className="mx-auto mb-3 h-12 w-12 text-ink-200" />
          <p className="text-sm text-ink-500">
            No recurring pickups yet. Create a schedule so your stores are collected automatically.
          </p>
        </div>
      ) : (
        <div className="grid gap-3">
          {schedules.map((schedule) => (
            <div key={schedule.id} className="mp-card p-5">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <Truck className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-ink-900">
                        {schedule.storeName || schedule.senderName || 'Pickup schedule'}
                      </h3>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                          STATUS_STYLES[schedule.status] || STATUS_STYLES.COMPLETED
                        }`}
                      >
                        {schedule.status}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-ink-500">
                      {schedule.frequency === 'WEEKLY'
                        ? `Weekly · ${(schedule.daysOfWeek || [])
                            .map((day: number) => WEEKDAYS.find((item) => item.value === day)?.label)
                            .filter(Boolean)
                            .join(', ')}`
                        : schedule.frequency === 'MONTHLY'
                          ? `Monthly · day ${schedule.dayOfMonth}`
                          : 'Every day'}{' '}
                      · {schedule.pickupTimeSlot}
                    </p>
                    <p className="mt-1 text-xs text-ink-400">
                      Next run: {schedule.nextRunAt ? formatDateTime(schedule.nextRunAt) : '—'} · Runs:{' '}
                      {schedule.runCount ?? 0}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {schedule.status === 'ACTIVE' ? (
                    <button
                      type="button"
                      className="mp-btn-secondary"
                      onClick={() => statusMutation.mutate({ id: schedule.id, next: 'PAUSED' })}
                    >
                      <Pause className="h-4 w-4" /> Pause
                    </button>
                  ) : null}
                  {schedule.status === 'PAUSED' ? (
                    <button
                      type="button"
                      className="mp-btn-secondary"
                      onClick={() => statusMutation.mutate({ id: schedule.id, next: 'ACTIVE' })}
                    >
                      <Play className="h-4 w-4" /> Resume
                    </button>
                  ) : null}
                  {['ACTIVE', 'PAUSED'].includes(schedule.status) ? (
                    <button
                      type="button"
                      className="mp-btn-ghost text-red-600"
                      onClick={() => statusMutation.mutate({ id: schedule.id, next: 'CANCELLED' })}
                    >
                      <Trash2 className="h-4 w-4" /> Cancel
                    </button>
                  ) : null}
                </div>
              </div>
              {schedule.notes ? <p className="mt-3 text-sm text-ink-500">{schedule.notes}</p> : null}
            </div>
          ))}
        </div>
      )}

      <p className="flex items-center gap-2 text-xs text-ink-400">
        <RotateCcw className="h-3.5 w-3.5" /> Recurring pickups are generated by the API scheduler every few
        minutes.
      </p>
    </div>
  );
}
