'use client';
import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import { CalendarCheck2, Clock, CheckCircle2, LogIn, LogOut, TrendingUp } from 'lucide-react';
import { PageHeader } from './page-header';
import { Card, CardHeader, CardContent } from '../primitives/card';
import { StatCard } from '../data-display/stat-card';
import { Button } from '../primitives/button';
import { Badge } from '../primitives/badge';
import { Spinner } from '../primitives/spinner';
import { EmptyState } from '../primitives/empty-state';
import { toast } from '../feedback/toast';

export interface AttendanceLocation {
  latitude: number;
  longitude: number;
}

export interface AttendanceViewProps {
  history: any[];
  summary: any;
  isLoading?: boolean;
  isCheckingIn?: boolean;
  isCheckingOut?: boolean;
  onCheckIn: (location?: AttendanceLocation) => Promise<void>;
  onCheckOut: (location?: AttendanceLocation) => Promise<void>;
  subtitle?: string;
  /** Hide the built-in PageHeader when the caller renders its own. */
  showHeader?: boolean;
}

const getCurrentPosition = (): Promise<AttendanceLocation | null> =>
  new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000 },
    );
  });

const statusVariant: Record<string, 'green' | 'red' | 'yellow' | 'blue' | 'gray'> = {
  PRESENT: 'green',
  ABSENT: 'red',
  LEAVE: 'yellow',
  HALF_DAY: 'blue',
};

/**
 * Shared attendance screen used by the rider app and every back-office panel.
 * The caller supplies the history/summary data and check-in/check-out actions,
 * so the UI stays identical while the API differs (rider vs staff).
 */
export function AttendanceView({
  history,
  summary,
  isLoading,
  isCheckingIn,
  isCheckingOut,
  onCheckIn,
  onCheckOut,
  subtitle,
  showHeader = true,
}: AttendanceViewProps) {
  const [locating, setLocating] = useState(false);

  const todayKey = format(new Date(), 'yyyy-MM-dd');
  const records = history ?? [];
  const todayRecord = useMemo(
    () => records.find((record: any) => record.date && format(new Date(record.date), 'yyyy-MM-dd') === todayKey),
    [records, todayKey],
  );

  const captureLocation = async (): Promise<AttendanceLocation | null> => {
    setLocating(true);
    try {
      return await getCurrentPosition();
    } finally {
      setLocating(false);
    }
  };

  const handleCheckIn = async () => {
    try {
      const location = await captureLocation();
      await onCheckIn(location ?? undefined);
      toast.success('Checked in', 'Have a safe shift.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to check in');
    }
  };

  const handleCheckOut = async () => {
    try {
      const location = await captureLocation();
      await onCheckOut(location ?? undefined);
      toast.success('Checked out', 'Attendance recorded.');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to check out');
    }
  };

  if (isLoading) {
    return <div className="flex h-96 items-center justify-center"><Spinner size="lg" /></div>;
  }

  const checkedIn = Boolean(todayRecord?.checkIn);
  const checkedOut = Boolean(todayRecord?.checkOut);
  const busy = Boolean(isCheckingIn || isCheckingOut || locating);

  return (
    <div className="space-y-4">
      {showHeader && (
        <PageHeader
          title="Attendance"
          subtitle={subtitle ?? `Shift check-in for ${format(new Date(), 'MMMM d, yyyy')}`}
        />
      )}

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-foreground">Today's Shift</h3>
            <Badge variant={checkedIn ? 'green' : 'gray'}>
              {checkedIn ? 'Checked in' : 'Not checked in'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-border p-4">
              <p className="flex items-center gap-1 text-xs font-medium uppercase text-muted-foreground">
                <LogIn className="h-3.5 w-3.5" /> Check in
              </p>
              <p className="mt-1 text-lg font-semibold text-foreground">
                {todayRecord?.checkIn ? format(new Date(todayRecord.checkIn), 'hh:mm a') : '—'}
              </p>
              {todayRecord?.locationCheckIn ? (
                <p className="mt-1 truncate text-xs text-muted-foreground">{todayRecord.locationCheckIn}</p>
              ) : null}
            </div>
            <div className="rounded-lg border border-border p-4">
              <p className="flex items-center gap-1 text-xs font-medium uppercase text-muted-foreground">
                <LogOut className="h-3.5 w-3.5" /> Check out
              </p>
              <p className="mt-1 text-lg font-semibold text-foreground">
                {todayRecord?.checkOut ? format(new Date(todayRecord.checkOut), 'hh:mm a') : '—'}
              </p>
              {todayRecord?.locationCheckOut ? (
                <p className="mt-1 truncate text-xs text-muted-foreground">{todayRecord.locationCheckOut}</p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              variant="primary"
              className="flex-1"
              icon={<LogIn className="h-4 w-4" />}
              loading={busy}
              disabled={checkedIn}
              onClick={handleCheckIn}
            >
              Check In
            </Button>
            <Button
              variant="outline"
              className="flex-1"
              icon={<LogOut className="h-4 w-4" />}
              loading={busy}
              disabled={!checkedIn || checkedOut}
              onClick={handleCheckOut}
            >
              Check Out
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Location is optional. Grant browser location access to record where the shift started and ended.
          </p>
        </CardContent>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <StatCard
          label="Attendance Rate"
          value={`${summary?.attendanceRate ?? 0}%`}
          icon={<TrendingUp className="h-5 w-5" />}
          trend={summary?.attendanceRate != null ? (summary.attendanceRate >= 75 ? 'up' : 'down') : undefined}
        />
        <StatCard
          label="Present Days"
          value={summary?.presentDays ?? 0}
          icon={<CalendarCheck2 className="h-5 w-5" />}
        />
        <StatCard
          label="Hours This Month"
          value={`${summary?.workedHours ?? 0}h`}
          icon={<Clock className="h-5 w-5" />}
        />
        <StatCard
          label="Avg Hours / Day"
          value={`${summary?.averageHoursPerDay ?? 0}h`}
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
      </div>

      <Card padding={false}>
        <CardHeader className="border-b border-border p-4">
          <h3 className="font-semibold text-foreground">Recent Attendance</h3>
          <p className="text-xs text-muted-foreground">Last 31 days</p>
        </CardHeader>
        <CardContent className="p-0">
          {records.length === 0 ? (
            <EmptyState
              title="No attendance yet"
              description="Check in when your shift starts and your history will appear here."
            />
          ) : (
            <div className="divide-y divide-border">
              {records.map((record: any) => (
                <div key={record.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {record.date ? format(new Date(record.date), 'EEE, MMM d, yyyy') : '—'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      In {record.checkIn ? format(new Date(record.checkIn), 'hh:mm a') : '—'}
                      {' · '}Out {record.checkOut ? format(new Date(record.checkOut), 'hh:mm a') : '—'}
                      {record.workedMinutes ? ` · ${Math.round((record.workedMinutes / 60) * 10) / 10}h` : ''}
                    </p>
                  </div>
                  <Badge variant={statusVariant[record.status] || 'gray'}>
                    {String(record.status || 'PRESENT').replace(/_/g, ' ')}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
