/** A single attendance row as stored by the rider/staff attendance services. */
export interface AttendanceRecordLike {
  status?: string;
  checkIn?: Date | string | null;
  checkOut?: Date | string | null;
}

export interface AttendanceSummary {
  totalDays: number;
  completedDays: number;
  presentDays: number;
  absentDays: number;
  leaveDays: number;
  attendanceRate: number;
  workedMinutes: number;
  workedHours: number;
  averageHoursPerDay: number;
  statusCounts: Record<string, number>;
}

/**
 * Shared attendance math for rider and staff self-service summaries. Keeping
 * this in one place means every panel reports the same rate and worked hours.
 */
export function summarizeAttendance(
  records: AttendanceRecordLike[],
  from: Date,
  to: Date,
): AttendanceSummary {
  let workedMinutes = 0;
  let completedDays = 0;
  const statusCounts: Record<string, number> = {};

  for (const record of records) {
    const status = String(record.status || 'PRESENT');
    statusCounts[status] = (statusCounts[status] || 0) + 1;
    if (record.checkIn && record.checkOut) {
      completedDays += 1;
      workedMinutes += Math.max(
        0,
        Math.round(
          (new Date(record.checkOut).getTime() - new Date(record.checkIn).getTime()) / 60000,
        ),
      );
    }
  }

  const days = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / 86400000));

  return {
    totalDays: records.length,
    completedDays,
    presentDays: statusCounts.PRESENT || 0,
    absentDays: statusCounts.ABSENT || 0,
    leaveDays: statusCounts.LEAVE || 0,
    attendanceRate: Math.round(((statusCounts.PRESENT || 0) / days) * 1000) / 10,
    workedMinutes,
    workedHours: Math.round((workedMinutes / 60) * 10) / 10,
    averageHoursPerDay: completedDays
      ? Math.round((workedMinutes / 60 / completedDays) * 10) / 10
      : 0,
    statusCounts,
  };
}
