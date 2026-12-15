import { UserRole } from '@crosscart/types';

export interface HubRoute {
  path: string;
  label: string;
  roles?: UserRole[];
}

const hubRoles = [UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPER_ADMIN, UserRole.ADMIN];

export const sidebarSections = [
  {
    label: 'Overview',
    items: [
      { icon: 'LayoutDashboard', label: 'Dashboard', to: '/dashboard', exact: true },
      { icon: 'ArrowDownToDot', label: 'Dock Board', to: '/dock' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { icon: 'ScanLine', label: 'Scan Parcels', to: '/scan' },
      { icon: 'ArrowDownToLine', label: 'Incoming Parcels', to: '/incoming' },
      { icon: 'ArrowUpFromLine', label: 'Outgoing Parcels', to: '/outgoing' },
      { icon: 'Package', label: 'Inventory', to: '/inventory' },
      { icon: 'RotateCcw', label: 'Returns', to: '/returns' },
      { icon: 'AlertTriangle', label: 'Exceptions', to: '/exceptions' },
    ],
  },
  {
    label: 'Manifests',
    items: [
      { icon: 'FilePlus', label: 'Create Manifest', to: '/manifests/create' },
      { icon: 'FileText', label: 'Manifests', to: '/manifests' },
    ],
  },
  {
    label: 'Transfers',
    items: [
      { icon: 'ArrowDownToDot', label: 'Incoming Transfers', to: '/transfers/incoming' },
      { icon: 'ArrowUpFromDot', label: 'Outgoing Transfers', to: '/transfers/outgoing' },
      { icon: 'Truck', label: 'Transfer Desk', to: '/transfers' },
    ],
  },
  {
    label: 'Reports',
    items: [
      { icon: 'PackageSearch', label: 'Hub Capacity & Count', to: '/hub-ops' },
      { icon: 'BarChart3', label: 'Hub Reports', to: '/reports' },
      { icon: 'Wallet', label: 'COD / Finance', to: '/finance' },
      { icon: 'PackageSearch', label: 'Deliveries', to: '/deliveries' },
      { icon: 'History', label: 'Audit Log', to: '/audit' },
    ],
  },
  {
    label: 'Requests',
    items: [
      { icon: 'Truck', label: 'Pickups', to: '/pickups' },
      { icon: 'CalendarCheck2', label: 'Bookings', to: '/bookings' },
      { icon: 'Bell', label: 'Notifications', to: '/notifications' },
    ],
  },
  {
    label: 'Team',
    items: [
      { icon: 'Bike', label: 'Riders', to: '/riders' },
      { icon: 'CalendarCheck2', label: 'Attendance', to: '/attendance' },
      { icon: 'Building2', label: 'Hub Info', to: '/hub-info' },
      { icon: 'Settings', label: 'Security', to: '/security' },
    ],
  },
];
export const protectedRoutes = [
  { path: '/dashboard', label: 'Dashboard', roles: hubRoles },
  { path: '/dock', label: 'Dock Board', roles: hubRoles },
  { path: '/scan', label: 'Scan Parcels', roles: hubRoles },
  { path: '/incoming', label: 'Incoming Parcels', roles: hubRoles },
  { path: '/outgoing', label: 'Outgoing Parcels', roles: hubRoles },
  { path: '/inventory', label: 'Inventory', roles: hubRoles },
  { path: '/returns', label: 'Returns', roles: hubRoles },
  { path: '/exceptions', label: 'Exceptions', roles: hubRoles },
  { path: '/manifests/create', label: 'Create Manifest', roles: hubRoles },
  { path: '/manifests', label: 'Manifests', roles: hubRoles },
  { path: '/transfers/incoming', label: 'Incoming Transfers', roles: hubRoles },
  { path: '/transfers/outgoing', label: 'Outgoing Transfers', roles: hubRoles },
  { path: '/transfers', label: 'Transfer Desk', roles: hubRoles },
  { path: '/hub-ops', label: 'Hub Capacity & Count', roles: hubRoles },
  { path: '/reports', label: 'Hub Reports', roles: hubRoles },
  { path: '/finance', label: 'COD / Finance', roles: hubRoles },
  { path: '/deliveries', label: 'Deliveries', roles: hubRoles },
  { path: '/audit', label: 'Audit Log', roles: hubRoles },
  { path: '/pickups', label: 'Pickups', roles: hubRoles },
  { path: '/bookings', label: 'Bookings', roles: hubRoles },
  { path: '/notifications', label: 'Notifications', roles: hubRoles },
  { path: '/riders', label: 'Riders', roles: hubRoles },
  { path: '/attendance', label: 'Attendance', roles: hubRoles },
  { path: '/hub-info', label: 'Hub Info', roles: hubRoles },
  { path: '/security', label: 'Security', roles: hubRoles },
];
