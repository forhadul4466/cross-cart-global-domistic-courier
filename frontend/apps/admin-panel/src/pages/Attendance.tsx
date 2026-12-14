import React, { useState } from 'react';
import {
  useStaffAttendance,
  useStaffAttendanceSummary,
  useStaffCheckIn,
  useStaffCheckOut,
} from '@crosscart/hooks';
import { AttendanceView, PageHeader, Tab, TabList, TabPanel, Tabs } from '@crosscart/ui';
import TeamAttendance from '../components/attendance/TeamAttendance';

type TabKey = 'me' | 'team';

export default function Attendance() {
  const [tab, setTab] = useState<TabKey>('me');
  const { data: history, isLoading } = useStaffAttendance({ limit: 31 });
  const { data: summary } = useStaffAttendanceSummary();
  const checkIn = useStaffCheckIn();
  const checkOut = useStaffCheckOut();

  return (
    <div className="space-y-4">
      <PageHeader
        title="Attendance"
        subtitle="Your shift and every staff member / rider attendance record"
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as TabKey)}>
        <TabList>
          <Tab value="me">My Attendance</Tab>
          <Tab value="team">Team Attendance</Tab>
        </TabList>

        <TabPanel value="me">
          <AttendanceView
            showHeader={false}
            history={history?.data ?? []}
            summary={summary}
            isLoading={isLoading}
            isCheckingIn={checkIn.isPending}
            isCheckingOut={checkOut.isPending}
            onCheckIn={(location) => checkIn.mutateAsync(location).then(() => undefined)}
            onCheckOut={(location) => checkOut.mutateAsync(location).then(() => undefined)}
          />
        </TabPanel>

        <TabPanel value="team">
          {tab === 'team' ? <TeamAttendance /> : null}
        </TabPanel>
      </Tabs>
    </div>
  );
}
