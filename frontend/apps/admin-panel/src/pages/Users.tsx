import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Drawer, PageHeader } from '@crosscart/ui';
import { useDebounce, useHubs, useUsers } from '@crosscart/hooks';
import { UserPlus } from 'lucide-react';
import { UserStatsCards } from '../components/users/UserStatsCards';
import { EMPTY_USER_FILTERS, UserFilterBar, UserFilterState, countActiveFilters } from '../components/users/UserFilterBar';
import { UsersTable, UserRow } from '../components/users/UsersTable';
import { UserDetailPanel } from '../components/users/UserDetailPanel';
import { UserActionDialogs, InviteUserDialog, DialogTarget } from '../components/users/UserActionDialogs';
import { UserAction } from '../components/users/UserRowMenu';
import { joinedPresetRange, useMinWidth } from '../components/users/user-utils';
import { useAuth } from '@crosscart/auth';

export default function Users() {
  const navigate = useNavigate();
  const actor = useAuth((s) => s.user);
  const isTabletUp = useMinWidth(768);

  const [searchText, setSearchText] = useState('');
  const search = useDebounce(searchText);
  const [filters, setFilters] = useState<UserFilterState>(EMPTY_USER_FILTERS);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [dialog, setDialog] = useState<{ target: DialogTarget; action: UserAction } | null>(null);

  // Memoized so the query key stays stable between renders.
  const joinedRange = useMemo(() => joinedPresetRange(filters.joined), [filters.joined]);

  const params = useMemo(() => ({
    page,
    limit,
    search: search.trim() || undefined,
    role: filters.role || undefined,
    isActive: filters.status === 'all' ? undefined : filters.status === 'active',
    hubId: filters.hubId || undefined,
    ...joinedRange,
  }), [page, limit, search, filters.role, filters.status, filters.hubId, joinedRange]);

  const { data, isLoading, isError, refetch } = useUsers(params);
  const { data: hubsData } = useHubs({ limit: 200 });

  const hubNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const h of hubsData?.data ?? []) map[h.id] = h.name;
    return map;
  }, [hubsData]);

  const hubOptions = useMemo(
    () => (hubsData?.data ?? []).map((h: any) => ({ value: h.id, label: h.district ? `${h.name} — ${h.district}` : h.name })),
    [hubsData],
  );

  const rows = (data?.data ?? []) as UserRow[];
  const meta = data?.meta;
  const total = meta?.total ?? 0;
  const totalPages = meta?.totalPages ?? 0;
  const hasFilters = countActiveFilters(filters, searchText) > 0;

  const updateFilters = (next: UserFilterState) => {
    setFilters(next);
    setPage(1);
  };

  const onSearchTextChange = (text: string) => {
    setSearchText(text);
    setPage(1);
  };

  const onAction = (user: UserRow, action: UserAction) => {
    if (action === 'view') {
      if (isTabletUp) setSelectedId(user.id);
      else navigate(`/users/${user.id}`);
      return;
    }
    setDialog({ target: { ...user, email: user.email ?? null, hubId: user.hubId ?? null }, action });
  };

  const onOpen = (user: UserRow) => {
    if (isTabletUp) setSelectedId(user.id);
    else navigate(`/users/${user.id}`);
  };

  return (
    <div className="space-y-5 md:space-y-6">
      <PageHeader
        title="Users"
        subtitle="Manage all platform users"
        actions={
          <Button variant="primary" icon={<UserPlus className="h-4 w-4" />} onClick={() => setInviteOpen(true)}>
            Invite user
          </Button>
        }
      />

      <UserStatsCards />

      <UserFilterBar
        filters={filters}
        onFiltersChange={updateFilters}
        searchText={searchText}
        onSearchTextChange={onSearchTextChange}
        hubOptions={hubOptions}
      />

      <UsersTable
        users={rows}
        isLoading={isLoading}
        isError={isError}
        onRetry={() => refetch()}
        hasFilters={hasFilters}
        actor={actor ?? undefined}
        hubName={(id) => (id ? hubNames[id] ?? null : null)}
        selectedId={selectedId}
        onOpen={onOpen}
        onAction={onAction}
        page={page}
        limit={limit}
        total={total}
        totalPages={totalPages}
        onPageChange={setPage}
        onLimitChange={(next) => {
          setLimit(next);
          setPage(1);
        }}
      />

      {/* Right-side details drawer (tablet and desktop). Mobile opens the full page. */}
      <Drawer
        open={!!selectedId}
        onClose={() => setSelectedId(null)}
        title="User details"
        width="min(600px, 100vw)"
      >
        {selectedId && (
          <UserDetailPanel
            userId={selectedId}
            variant="drawer"
            onDeleted={() => setSelectedId(null)}
          />
        )}
      </Drawer>

      <UserActionDialogs
        target={dialog?.target ?? null}
        action={dialog?.action ?? null}
        onClose={() => setDialog(null)}
        onDone={() => {
          if (dialog?.action === 'delete' && selectedId === dialog.target.id) setSelectedId(null);
          setDialog(null);
        }}
      />

      <InviteUserDialog open={inviteOpen} onClose={() => setInviteOpen(false)} />
    </div>
  );
}
