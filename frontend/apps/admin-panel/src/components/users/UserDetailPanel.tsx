import { useMemo, useState } from 'react';
import type React from 'react';
import { Avatar, Badge, Button, DataTable, EmptyState, Pagination, Skeleton, StatCard, Tab, TabList, TabPanel, Tabs } from '@crosscart/ui';
import { useAuth } from '@crosscart/auth';
import { usePagination, useUser, useUserActivity, useUserAttendance, useUserAttendanceSummary } from '@crosscart/hooks';
import { UserRole } from '@crosscart/types';
import { cn } from '@crosscart/utils';
import { createColumnHelper } from '@tanstack/react-table';
import { format } from 'date-fns';
import {
  Ban, CalendarCheck2, CheckCircle2, ChevronDown, ChevronUp, CircleSlash, Clock, Edit3, KeyRound, Shield, Trash2, TrendingUp, XCircle, CheckCircle,
} from 'lucide-react';
import { UserAction } from './UserRowMenu';
import { UserActionDialogs, DialogTarget } from './UserActionDialogs';
import { canManageUser } from './useUserMutations';
import {
  formatDateTime,
  formatLastLogin,
  formatRole,
  getInitials,
  permissionAction,
  roleBadgeVariant,
} from './user-utils';
import { usePermissionsCatalog, groupPermissions, ROLE_LABELS } from '../permissions';

interface UserDetailPanelProps {
  userId: string;
  /** `drawer` is the compact right-side panel; `page` is the full-screen view. */
  variant: 'drawer' | 'page';
  onDeleted?: () => void;
}

type TabKey = 'overview' | 'activity' | 'attendance' | 'permissions';

const EXCLUDED_ATTENDANCE_ROLES: string[] = [
  UserRole.CUSTOMER,
  UserRole.MERCHANT,
  UserRole.MERCHANT_STAFF,
];

const attendanceHelper = createColumnHelper<any>();

const attendanceColumns = [
  attendanceHelper.accessor('date', {
    header: 'Date',
    cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'MMM d, yyyy') : '—'),
  }),
  attendanceHelper.accessor('checkIn', {
    header: 'Check In',
    cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'h:mm a') : '—'),
  }),
  attendanceHelper.accessor('checkOut', {
    header: 'Check Out',
    cell: (info) => (info.getValue() ? format(new Date(info.getValue()), 'h:mm a') : '—'),
  }),
  attendanceHelper.accessor('workedMinutes', {
    header: 'Hours',
    cell: (info) => {
      const minutes = Number(info.getValue() || 0);
      return minutes > 0 ? `${Math.round((minutes / 60) * 10) / 10}h` : '—';
    },
  }),
  attendanceHelper.accessor('status', {
    header: 'Status',
    cell: (info) => <Badge variant={info.getValue() === 'PRESENT' ? 'green' : 'blue'}>{String(info.getValue() || '—').replace(/_/g, ' ')}</Badge>,
  }),
  attendanceHelper.accessor('notes', {
    header: 'Notes',
    cell: (info) => info.getValue() || '—',
  }),
];

export function UserDetailPanel({ userId, variant, onDeleted }: UserDetailPanelProps) {
  const actor = useAuth((s) => s.user);
  const { data: user, isLoading, isError, refetch } = useUser(userId);
  const [tab, setTab] = useState<TabKey>('overview');
  const [pendingAction, setPendingAction] = useState<UserAction | null>(null);

  if (isLoading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }

  if (isError || !user) {
    return (
      <EmptyState
        title={isError ? 'Could not load this user' : 'User not found'}
        description={isError ? 'Check your connection and try again.' : 'The account may have been removed.'}
        action={isError ? <Button variant="outline" onClick={() => refetch()}>Try again</Button> : undefined}
      />
    );
  }

  const gate = canManageUser(actor, user);
  const isSelf = String(actor?.id) === String(user.id);
  const hasAttendance = !EXCLUDED_ATTENDANCE_ROLES.includes(user.role);
  const activeTab: TabKey = !hasAttendance && tab === 'attendance' ? 'overview' : tab;
  const target: DialogTarget = {
    id: String(user.id),
    fullName: user.fullName,
    phone: user.phone,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    hubId: user.hubId,
  };

  const handleAction = (action: UserAction) => setPendingAction(action);
  const closeDialog = () => setPendingAction(null);

  // Cancel only closes the dialog; a saved delete is the only path that leaves.
  const doneDialog = () => {
    const finished = pendingAction;
    setPendingAction(null);
    if (finished === 'delete') onDeleted?.();
  };

  return (
    <div className={cn('space-y-5', variant === 'drawer' && 'pb-6')}>
      {/* Profile header */}
      <section className="rounded-xl border border-border bg-card p-4 shadow-card md:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          <Avatar src={user.avatarUrl || undefined} fallback={getInitials(user.fullName)} size="xl" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-heading text-xl font-bold text-foreground">{user.fullName}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{user.phone}</p>
            <p className="truncate text-sm text-muted-foreground">{user.email || 'No email on file'}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge variant={roleBadgeVariant(user.role)}>{ROLE_LABELS[user.role] || formatRole(user.role)}</Badge>
              <Badge variant={user.isActive ? 'green' : 'gray'}>{user.isActive ? 'Active' : 'Inactive'}</Badge>
              <Badge variant={user.isVerified ? 'green' : 'amber'}>{user.isVerified ? 'Email verified' : 'Not verified'}</Badge>
            </div>
          </div>
        </div>

        {/* Quick actions */}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border pt-4 sm:flex sm:flex-wrap">
          <QuickAction label="Edit" icon={<Edit3 className="h-4 w-4" />} disabled={!gate.manage} reason={gate.reason} onClick={() => handleAction('edit')} />
          <QuickAction label="Reset password" icon={<KeyRound className="h-4 w-4" />} disabled={!gate.manage} reason={gate.reason} onClick={() => handleAction('reset')} />
          <QuickAction label="Change role" icon={<Shield className="h-4 w-4" />} disabled={!gate.manage || isSelf} reason={isSelf ? 'This is your own account' : gate.reason} onClick={() => handleAction('role')} />
          <QuickAction
            label={user.isActive ? 'Deactivate' : 'Activate'}
            icon={user.isActive ? <Ban className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            disabled={!gate.manage || (isSelf && user.isActive)}
            reason={isSelf && user.isActive ? 'You cannot deactivate your own account' : gate.reason}
            onClick={() => handleAction('toggle')}
          />
          <QuickAction
            label="Delete"
            danger
            icon={<Trash2 className="h-4 w-4" />}
            disabled={!gate.manage || isSelf}
            reason={isSelf ? 'You cannot delete your own account' : gate.reason}
            onClick={() => handleAction('delete')}
          />
        </div>
      </section>

      <Tabs value={activeTab} onValueChange={(k) => setTab(k as TabKey)}>
        <TabList>
          <Tab value="overview">Overview</Tab>
          <Tab value="activity">Activity log</Tab>
          {hasAttendance && <Tab value="attendance">Attendance</Tab>}
          <Tab value="permissions">Permissions</Tab>
        </TabList>

        <TabPanel value="overview">
          <OverviewTab user={user} />
        </TabPanel>
        <TabPanel value="activity">
          <ActivityTab userId={String(user.id)} />
        </TabPanel>
        {hasAttendance && (
          <TabPanel value="attendance">
            {activeTab === 'attendance' ? <AttendanceTab userId={String(user.id)} /> : null}
          </TabPanel>
        )}
        <TabPanel value="permissions">
          <PermissionsTab role={user.role} directGrants={user.permissions ?? []} />
        </TabPanel>
      </Tabs>

      <UserActionDialogs
        target={pendingAction ? target : null}
        action={pendingAction}
        onClose={closeDialog}
        onDone={doneDialog}
      />
    </div>
  );
}

function QuickAction({
  label, icon, onClick, disabled, reason, danger,
}: { label: string; icon: React.ReactNode; onClick: () => void; disabled?: boolean; reason?: string; danger?: boolean }) {
  return (
    <Button
      variant={danger ? 'outline' : 'outline'}
      size="sm"
      icon={icon}
      onClick={onClick}
      isDisabled={disabled}
      title={disabled && reason ? reason : undefined}
      className={cn('justify-center', danger && 'text-destructive hover:bg-destructive/10 hover:text-destructive')}
    >
      {label}
    </Button>
  );
}

function Field({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-background p-3">
      <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className={cn('mt-1 break-words text-sm text-foreground', mono && 'font-mono text-xs')}>{children}</dd>
    </div>
  );
}

function OverviewTab({ user }: { user: any }) {
  const hubLabel = user.hub
    ? `${user.hub.name}${user.hub.code ? ` (${user.hub.code})` : ''}`
    : null;
  return (
    <dl className="grid grid-cols-1 gap-3 pt-4 sm:grid-cols-2">
      <Field label="User ID" mono>{user.id}</Field>
      <Field label="Full name">{user.fullName}</Field>
      <Field label="Phone number">{user.phone}</Field>
      <Field label="Email">{user.email || '—'}</Field>
      <Field label="Email verification">
        <span className="inline-flex items-center gap-1.5">
          {user.isVerified ? <CheckCircle className="h-4 w-4 text-success" /> : <Clock className="h-4 w-4 text-warning" />}
          {user.isVerified ? `Verified${user.emailVerifiedAt ? ` on ${formatDateTime(user.emailVerifiedAt)}` : ''}` : 'Not verified'}
        </span>
      </Field>
      <Field label="Account status">
        <span className="inline-flex items-center gap-1.5">
          {user.isActive ? <CheckCircle className="h-4 w-4 text-success" /> : <CircleSlash className="h-4 w-4 text-muted-foreground" />}
          {user.isActive ? 'Active' : 'Inactive'}
        </span>
      </Field>
      <Field label="User role">{ROLE_LABELS[user.role] || formatRole(user.role)}</Field>
      <Field label="Two-factor authentication">{user.twoFactorEnabled ? 'Enabled' : 'Not enabled'}</Field>
      <Field label="Joined">{formatDateTime(user.createdAt)}</Field>
      <Field label="Last login">
        {user.lastLoginAt ? (
          <>
            {formatDateTime(user.lastLoginAt)}
            <span className="block text-xs text-muted-foreground">{formatLastLogin(user.lastLoginAt)}</span>
          </>
        ) : 'Never signed in'}
      </Field>
      <Field label="Assigned hub">{hubLabel || '—'}</Field>
      <Field label="Created by">
        {user.createdBy?.fullName
          ? <>{user.createdBy.fullName}<span className="block text-xs text-muted-foreground">{formatRole(user.createdBy.role)}</span></>
          : 'Not recorded (self-registered or created before auditing)'}
      </Field>
      <Field label="Updated at">{formatDateTime(user.updatedAt)}</Field>
    </dl>
  );
}

function ActivityTab({ userId }: { userId: string }) {
  const [page, setPage] = useState(1);
  const limit = 10;
  const { data, isLoading, isError, refetch } = useUserActivity(userId, { page, limit });
  const rows: any[] = data?.data ?? [];
  const meta = data?.meta;

  if (isLoading) {
    return (
      <div className="space-y-3 pt-4">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
      </div>
    );
  }
  if (isError) {
    return (
      <div className="pt-4">
        <EmptyState title="Could not load activity" description="Try again in a moment." action={<Button variant="outline" onClick={() => refetch()}>Try again</Button>} />
      </div>
    );
  }
  if (rows.length === 0) {
    return (
      <div className="pt-4">
        <EmptyState icon={<Clock className="h-6 w-6 text-muted-foreground" />} title="No activity yet" description="Sign-ins and account changes for this user will appear here." />
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-4">
      <ol className="relative space-y-3 border-l border-border pl-5">
        {rows.map((row) => (
          <ActivityItem key={row.id} row={row} />
        ))}
      </ol>
      {meta && meta.totalPages > 1 && (
        <div className="flex justify-center">
          <Pagination page={page} totalPages={meta.totalPages} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
}

function ActivityItem({ row }: { row: any }) {
  const [open, setOpen] = useState(false);
  const failed = row.status === 'FAILURE';
  return (
    <li className="relative rounded-xl border border-border bg-card p-3 shadow-card">
      <span
        className={cn(
          'absolute -left-[31px] top-4 flex h-4 w-4 items-center justify-center rounded-full bg-card',
        )}
        aria-hidden
      >
        {failed ? <XCircle className="h-4 w-4 text-destructive" /> : <CheckCircle2 className="h-4 w-4 text-primary" />}
      </span>

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{row.description}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            by {row.actor?.fullName || 'System'}{row.actor?.role ? ` · ${formatRole(row.actor.role)}` : ''}
          </p>
        </div>
        <Badge variant={failed ? 'red' : 'green'}>{failed ? 'Denied' : 'Success'}</Badge>
      </div>

      <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-xs sm:grid-cols-3">
        <div className="flex gap-1.5"><dt className="text-muted-foreground">When</dt><dd className="text-foreground">{formatDateTime(row.timestamp)}</dd></div>
        <div className="flex gap-1.5"><dt className="text-muted-foreground">IP</dt><dd className="font-mono text-foreground">{row.ipAddress || '—'}</dd></div>
        <div className="flex min-w-0 gap-1.5"><dt className="text-muted-foreground">Request</dt><dd className="truncate font-mono text-foreground">{row.requestId || '—'}</dd></div>
      </dl>

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-brand-green"
      >
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        Technical details
      </button>
      {open && (
        <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-muted p-3 text-xs text-foreground">
          {JSON.stringify({ action: row.action, resourceType: row.resourceType, resourceId: row.resourceId, details: row.technical }, null, 2)}
        </pre>
      )}
    </li>
  );
}

function AttendanceTab({ userId }: { userId: string }) {
  const { page, setPage, queryParams } = usePagination(1, 10);
  const { data, isLoading, isError, refetch } = useUserAttendance(userId, queryParams);
  const { data: summary } = useUserAttendanceSummary(userId);

  return (
    <div className="space-y-4 pt-4">
      <div className="grid grid-cols-2 gap-3">
        <StatCard
          label="Attendance Rate"
          value={`${summary?.attendanceRate ?? 0}%`}
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <StatCard
          label="Present Days"
          value={summary?.presentDays ?? 0}
          icon={<CalendarCheck2 className="h-5 w-5" />}
        />
        <StatCard
          label="Worked Hours"
          value={`${summary?.workedHours ?? 0}h`}
          icon={<Clock className="h-5 w-5" />}
        />
        <StatCard
          label="Avg Hours / Day"
          value={`${summary?.averageHoursPerDay ?? 0}h`}
          icon={<CheckCircle2 className="h-5 w-5" />}
        />
      </div>

      <div>
        <p className="mb-2 text-xs text-muted-foreground">Current month</p>
        <DataTable
          columns={attendanceColumns}
          data={data?.data ?? []}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => refetch()}
          total={data?.meta?.total}
          page={page}
          onPageChange={setPage}
          itemLabel="attendance records"
          emptyMessage="No attendance records yet"
          emptyDescription="Check-ins for this user will appear here."
        />
      </div>
    </div>
  );
}

function PermissionsTab({ role, directGrants }: { role: string; directGrants: string[] }) {
  const { data: catalog, isLoading, isError } = usePermissionsCatalog();

  const model = useMemo(() => {
    if (!catalog) return null;
    const base = catalog.rolePermissions[role] ?? [];
    const all = catalog.systemPermissions;
    const baseSet = new Set(base.includes('*') ? all : base);
    const directSet = new Set(directGrants);
    const groups = groupPermissions(all).map((g) => ({
      name: g.group,
      items: g.items.map((perm) => ({
        perm,
        action: permissionAction(perm),
        granted: baseSet.has(perm) || directSet.has(perm),
        source: directSet.has(perm) ? 'direct' as const : baseSet.has(perm) ? 'role' as const : null,
      })),
    }));
    const grantedCount = groups.reduce((n, g) => n + g.items.filter((i) => i.granted).length, 0);
    const accessibleModules = groups.filter((g) => g.items.some((i) => i.granted)).map((g) => g.name);
    return { groups, grantedCount, total: all.length, accessibleModules };
  }, [catalog, role, directGrants]);

  if (isLoading) {
    return <div className="space-y-3 pt-4"><Skeleton className="h-24 w-full rounded-xl" /><Skeleton className="h-40 w-full rounded-xl" /></div>;
  }
  if (isError || !model) {
    return <div className="pt-4"><EmptyState title="Could not load permissions" description="The permission catalog is unavailable right now." /></div>;
  }

  return (
    <div className="space-y-4 pt-4">
      <div className="rounded-xl border border-border bg-background p-4">
        <p className="text-sm text-foreground">
          <span className="font-semibold">{model.grantedCount}</span> of {model.total} permissions granted to{' '}
          <span className="font-medium">{ROLE_LABELS[role] || formatRole(role)}</span>.
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Permissions follow the role. Changing the role updates what this user can access; direct grants are read-only here.
        </p>
        <div className="mt-3">
          <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Accessible modules</p>
          <div className="flex flex-wrap gap-1.5">
            {model.accessibleModules.length === 0
              ? <span className="text-sm text-muted-foreground">None</span>
              : model.accessibleModules.map((m) => <Badge key={m} variant="green" className="capitalize">{m}</Badge>)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {model.groups.map((group) => {
          const granted = group.items.filter((i) => i.granted).length;
          return (
            <div key={group.name} className="rounded-xl border border-border bg-card p-3 shadow-card">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-sm font-semibold capitalize text-foreground">{group.name}</p>
                <span className="text-xs text-muted-foreground">{granted}/{group.items.length}</span>
              </div>
              <ul className="space-y-1.5">
                {group.items.map((item) => (
                  <li key={item.perm} className="flex items-center justify-between gap-2 text-sm">
                    <span className={cn('capitalize', item.granted ? 'text-foreground' : 'text-muted-foreground')}>{item.action}</span>
                    {item.granted ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                        <CheckCircle className="h-3.5 w-3.5" />
                        {item.source === 'direct' ? 'Granted directly' : 'Granted'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <XCircle className="h-3.5 w-3.5" />
                        Denied
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
