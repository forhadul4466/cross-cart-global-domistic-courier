import React from 'react';
import {
  useMyAttendance,
  useMyAttendanceSummary,
  useAttendanceCheckIn,
  useAttendanceCheckOut,
} from '@crosscart/hooks';
import { AttendanceView } from '@crosscart/ui';

export default function Attendance() {
  const { data: history, isLoading } = useMyAttendance({ limit: 31 });
  const { data: summary } = useMyAttendanceSummary();
  const checkIn = useAttendanceCheckIn();
  const checkOut = useAttendanceCheckOut();

  return (
    <AttendanceView
      history={history?.data ?? []}
      summary={summary}
      isLoading={isLoading}
      isCheckingIn={checkIn.isPending}
      isCheckingOut={checkOut.isPending}
      onCheckIn={(location) => checkIn.mutateAsync(location).then(() => undefined)}
      onCheckOut={(location) => checkOut.mutateAsync(location).then(() => undefined)}
    />
  );
}
