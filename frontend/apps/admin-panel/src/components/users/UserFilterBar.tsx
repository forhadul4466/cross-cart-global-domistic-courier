import { FilterBar } from '@crosscart/ui';
import { UserRole } from '@crosscart/types';
import { formatRole, JoinedPreset } from './user-utils';

export type StatusFilter = 'all' | 'active' | 'inactive';

export interface UserFilterState {
  role: string;
  status: StatusFilter;
  hubId: string;
  joined: JoinedPreset;
}

export const EMPTY_USER_FILTERS: UserFilterState = {
  role: '',
  status: 'all',
  hubId: '',
  joined: 'all',
};

interface UserFilterBarProps {
  filters: UserFilterState;
  onFiltersChange: (next: UserFilterState) => void;
  /** Raw search text; the parent debounces the request. */
  searchText: string;
  onSearchTextChange: (text: string) => void;
  hubOptions: { value: string; label: string }[];
}

const ROLE_OPTIONS = [
  { value: '', label: 'All roles' },
  ...Object.values(UserRole).map((role) => ({ value: role, label: formatRole(role) })),
];

const STATUS_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
];

const JOINED_OPTIONS = [
  { value: 'all', label: 'Joined: any time' },
  { value: 'today', label: 'Joined today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '90d', label: 'Last 90 days' },
];

export function countActiveFilters(filters: UserFilterState, searchText: string) {
  return [
    searchText.trim() !== '',
    filters.role !== '',
    filters.status !== 'all',
    filters.hubId !== '',
    filters.joined !== 'all',
  ].filter(Boolean).length;
}

/** Users filters on the shared FilterBar, so the layout matches every other list page. */
export function UserFilterBar({ filters, onFiltersChange, searchText, onSearchTextChange, hubOptions }: UserFilterBarProps) {
  const clearAll = () => {
    onSearchTextChange('');
    onFiltersChange({ ...EMPTY_USER_FILTERS });
  };

  return (
    <FilterBar
      searchPlaceholder="Search by name, phone, or email"
      searchValue={searchText}
      onSearchChange={onSearchTextChange}
      filters={[
        {
          key: 'role',
          label: 'All roles',
          type: 'select',
          placeholder: '',
          value: filters.role,
          options: ROLE_OPTIONS,
          onChange: (value) => onFiltersChange({ ...filters, role: value }),
        },
        {
          key: 'status',
          label: 'All statuses',
          type: 'select',
          placeholder: '',
          value: filters.status,
          options: STATUS_OPTIONS,
          onChange: (value) => onFiltersChange({ ...filters, status: value as StatusFilter }),
        },
        {
          key: 'hub',
          label: 'All hubs & locations',
          type: 'select',
          placeholder: '',
          value: filters.hubId,
          options: [{ value: '', label: 'All hubs & locations' }, ...hubOptions],
          onChange: (value) => onFiltersChange({ ...filters, hubId: value }),
        },
        {
          key: 'joined',
          label: 'Joined: any time',
          type: 'select',
          placeholder: '',
          value: filters.joined,
          options: JOINED_OPTIONS,
          onChange: (value) => onFiltersChange({ ...filters, joined: value as JoinedPreset }),
        },
      ]}
      onClearFilters={clearAll}
      activeFilterCount={countActiveFilters(filters, searchText)}
    />
  );
}
