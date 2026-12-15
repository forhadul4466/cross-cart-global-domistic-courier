import { UserRole } from '@crosscart/types';

export const sidebarSections = [
  {
    label: 'Overview',
    items: [
      { icon: 'LayoutDashboard', label: 'Dashboard', to: '/dashboard', exact: true },
    ],
  },
  {
    label: 'Parcels',
    items: [
      { icon: 'Package', label: 'All Parcels', to: '/parcels' },
      { icon: 'ScanLine', label: 'Scan Parcels', to: '/scan' },
    ],
  },
  {
    label: 'Pickups',
    items: [
      { icon: 'Truck', label: 'Pickup Requests', to: '/pickups' },
      { icon: 'CalendarPlus', label: 'Schedule Pickup', to: '/pickups/schedule' },
    ],
  },
  {
    label: 'Deliveries',
    items: [
      { icon: 'MapPin', label: 'Active Deliveries', to: '/deliveries' },
      { icon: 'ListOrdered', label: 'Delivery Queue', to: '/deliveries/queue' },
    ],
  },
  {
    label: 'Manifests',
    items: [
      { icon: 'FileText', label: 'Create Manifest', to: '/manifests' },
      { icon: 'History', label: 'Manifest History', to: '/manifests/history' },
    ],
  },
  {
    label: 'Returns',
    items: [
      { icon: 'RotateCcw', label: 'Return Requests', to: '/returns' },
      { icon: 'RefreshCw', label: 'Return Processing', to: '/returns/processing' },
    ],
  },
  {
    label: 'Enterprise',
    items: [
      { icon: 'ArrowLeftRight', label: 'Transfers', to: '/transfers' },
      { icon: 'Wrench', label: 'Logistics Tools', to: '/logistics-tools' },
      { icon: 'Boxes', label: 'Inventory', to: '/inventory' },
      { icon: 'Gauge', label: 'SLA & Fraud', to: '/risk' },
    ],
  },
  {
    label: 'Further',
    items: [
      { icon: 'CalendarCheck2', label: 'Attendance', to: '/attendance' },
      { icon: 'Settings', label: 'Security', to: '/security' },
    ],
  },
];

export const protectedRoutes = [
  { path: '/dashboard', label: 'Dashboard', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/parcels', label: 'All Parcels', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/scan', label: 'Scan Parcels', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/pickups', label: 'Pickup Requests', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/pickups/schedule', label: 'Schedule Pickup', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/deliveries', label: 'Active Deliveries', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/deliveries/queue', label: 'Delivery Queue', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/manifests', label: 'Create Manifest', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/manifests/history', label: 'Manifest History', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/returns', label: 'Return Requests', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/returns/processing', label: 'Return Processing', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/attendance', label: 'Attendance', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/security', label: 'Security', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/transfers', label: 'Transfers', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/logistics-tools', label: 'Logistics Tools', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/inventory', label: 'Inventory', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR] },
  { path: '/risk', label: 'SLA & Fraud', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.HUB_MANAGER] },
];
