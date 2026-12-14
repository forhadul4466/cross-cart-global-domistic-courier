import React from 'react';
import {
  useStaffAttendance,
  useStaffAttendanceSummary,
  useStaffCheckIn,
  useStaffCheckOut,
} from '@crosscart/hooks';
import { AttendanceView } from '@crosscart/ui';

export default function Attendance() {
  const { data: history, isLoading } = useStaffAttendance({ limit: 31 });
  const { data: summary } = useStaffAttendanceSummary();
  const checkIn = useStaffCheckIn();
  const checkOut = useStaffCheckOut();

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
