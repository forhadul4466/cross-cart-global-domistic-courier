import { useMemo } from 'react';
import { Avatar, Badge, DataTable } from '@crosscart/ui';
import { ColumnDef, createColumnHelper } from '@tanstack/react-table';
import { UserRowMenu, UserAction } from './UserRowMenu';
import {
  formatDate,
  formatLastLogin,
  formatRole,
  getInitials,
  roleBadgeVariant,
} from './user-utils';
import { canManageUser } from './useUserMutations';

export interface UserRow {
  id: string;
  fullName: string;
  phone: string;
  email?: string | null;
  role: string;
  isActive: boolean;
  isVerified: boolean;
  avatarUrl?: string | null;
  hubId?: string | null;
  createdAt: string;
  lastLoginAt?: string | null;
}

interface UsersTableProps {
  users: UserRow[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  hasFilters: boolean;
  actor: { id?: string; role?: string } | undefined;
  hubName: (hubId?: string | null) => string | null;
  selectedId?: string | null;
  onOpen: (user: UserRow) => void;
  onAction: (user: UserRow, action: UserAction) => void;
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
}

const columnHelper = createColumnHelper<UserRow>();

function StatusBadge({ isActive }: { isActive: boolean }) {
  return <Badge variant={isActive ? 'green' : 'gray'}>{isActive ? 'Active' : 'Inactive'}</Badge>;
}

function VerifiedBadge({ isVerified }: { isVerified: boolean }) {
  return <Badge variant={isVerified ? 'green' : 'amber'}>{isVerified ? 'Verified' : 'Unverified'}</Badge>;
}

/** Users list on the shared DataTable: same table, footer and mobile cards as every other list page. */
export function UsersTable(props: UsersTableProps) {
  const {
    users, isLoading, isError, onRetry, hasFilters, actor, hubName, selectedId, onOpen, onAction,
    page, limit, total, onPageChange, onLimitChange,
  } = props;

  const actionMenu = (user: UserRow) => {
    const gate = canManageUser(actor, user);
    return (
      <UserRowMenu
        label={user.fullName}
        isActive={user.isActive}
        isSelf={String(actor?.id) === String(user.id)}
        canManage={gate.manage}
        protectedReason={gate.reason}
        onAction={(action) => onAction(user, action)}
      />
    );
  };

  const columns = useMemo<ColumnDef<UserRow, any>[]>(() => [
    columnHelper.display({
      id: 'avatar',
      header: () => <span className="sr-only">Avatar</span>,
      cell: ({ row }) => (
        <Avatar src={row.original.avatarUrl || undefined} fallback={getInitials(row.original.fullName)} size="sm" />
      ),
      meta: { className: 'w-14' },
    }),
    columnHelper.accessor('fullName', {
      header: 'Full name',
      cell: ({ row }) => (
        <>
          <p className="font-medium text-foreground">{row.original.fullName}</p>
          <p className="text-xs text-muted-foreground lg:hidden">{row.original.phone}</p>
        </>
      ),
    }),
    columnHelper.accessor('phone', {
      header: 'Phone',
      cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
      meta: { className: 'hidden lg:table-cell' },
    }),
    columnHelper.accessor('email', {
      header: 'Email',
      cell: ({ getValue }) => (
        <span className="block max-w-[220px] truncate text-muted-foreground">{getValue() || '—'}</span>
      ),
      meta: { className: 'hidden xl:table-cell' },
    }),
    columnHelper.accessor('role', {
      header: 'Role',
      cell: ({ getValue }) => <Badge variant={roleBadgeVariant(getValue())}>{formatRole(getValue())}</Badge>,
    }),
    columnHelper.display({
      id: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge isActive={row.original.isActive} />
          <VerifiedBadge isVerified={row.original.isVerified} />
        </div>
      ),
    }),
    columnHelper.accessor('createdAt', {
      header: 'Joined',
      cell: ({ getValue }) => <span className="text-muted-foreground">{formatDate(getValue())}</span>,
      meta: { className: 'hidden lg:table-cell' },
    }),
    columnHelper.accessor((row) => hubName(row.hubId) || '—', {
      id: 'hub',
      header: 'Hub / location',
      cell: ({ getValue }) => <span className="text-muted-foreground">{getValue()}</span>,
      meta: { className: 'hidden xl:table-cell' },
    }),
    columnHelper.accessor('lastLoginAt', {
      header: 'Last login',
      cell: ({ getValue }) => <span className="text-muted-foreground">{formatLastLogin(getValue())}</span>,
      meta: { className: 'hidden lg:table-cell' },
    }),
    columnHelper.display({
      id: 'actions',
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row }) => actionMenu(row.original),
      meta: { className: 'w-16 text-right' },
    }),
  // actionMenu reads only actor and onAction, which are listed below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [actor, hubName, onAction]);

  return (
    <DataTable
      columns={columns}
      data={users}
      isLoading={isLoading}
      isError={isError}
      onRetry={onRetry}
      errorTitle="Could not load users"
      errorMessage="Check your connection and try again."
      emptyMessage={hasFilters ? 'No users match these filters' : 'No users yet'}
      emptyDescription={hasFilters ? 'Try a different search or clear the filters.' : 'Invite the first user to get started.'}
      page={page}
      total={total}
      pageSize={limit}
      pageSizeOptions={[10, 20, 50]}
      onPageChange={onPageChange}
      onPageSizeChange={onLimitChange}
      itemLabel="users"
      onRowClick={onOpen}
      getRowClassName={(user) => (selectedId === user.id ? 'bg-soft-green' : undefined)}
      renderMobileCard={(user) => {
        const hub = hubName(user.hubId);
        return (
          <div className="flex items-start gap-3">
            <Avatar src={user.avatarUrl || undefined} fallback={getInitials(user.fullName)} size="md" />
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-medium text-foreground">{user.fullName}</p>
                  <p className="truncate text-sm text-muted-foreground">{user.phone}</p>
                </div>
                <div onClick={(e) => e.stopPropagation()}>{actionMenu(user)}</div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Badge variant={roleBadgeVariant(user.role)}>{formatRole(user.role)}</Badge>
                <StatusBadge isActive={user.isActive} />
                <VerifiedBadge isVerified={user.isVerified} />
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Hub / location</dt>
                <dd className="truncate text-right text-foreground">{hub || '—'}</dd>
                <dt className="text-muted-foreground">Last login</dt>
                <dd className="text-right text-foreground">{formatLastLogin(user.lastLoginAt)}</dd>
              </dl>
            </div>
          </div>
        );
      }}
    />
  );
}
