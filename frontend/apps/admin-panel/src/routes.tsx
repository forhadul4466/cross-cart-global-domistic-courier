import { UserRole } from '@crosscart/types';

export interface AdminRoute {
  path: string;
  label: string;
  roles?: UserRole[];
}

export const sidebarSections = [
  {
    label: 'Main',
    items: [
      { icon: 'Activity', label: 'Command Center', to: '/command-center' },
      { icon: 'Gauge', label: 'Ops Snapshot', to: '/ops-today' },
      { icon: 'LayoutDashboard', label: 'Dashboard', to: '/dashboard', exact: true },
    ],
  },
  {
    label: 'Management',
    items: [
      { icon: 'Users', label: 'Users', to: '/users' },
      { icon: 'Building2', label: 'Merchants', to: '/merchants' },
      { icon: 'Truck', label: 'Riders', to: '/riders' },
      { icon: 'Warehouse', label: 'Hubs', to: '/hubs' },
      { icon: 'MapPin', label: 'Lockers', to: '/lockers' },
      { icon: 'MapPin', label: 'Pickup Shops', to: '/pickup-shops' },
      { icon: 'CalendarCheck2', label: 'Locker Bookings', to: '/locker-bookings' },
    ],
  },
  {
    label: 'Enterprise',
    items: [
      { icon: 'Network', label: 'Organizations', to: '/organizations' },
      { icon: 'GitBranch', label: 'Franchises', to: '/franchises' },
      { icon: 'Building2', label: 'Branches', to: '/branches' },
      { icon: 'ArrowLeftRight', label: 'Transfers', to: '/transfers' },
      { icon: 'ShieldCheck', label: 'Roles & Permissions', to: '/access' },
      { icon: 'HandCoins', label: 'COD Reconciliation', to: '/cod-reconciliation' },
      { icon: 'Users', label: 'Workforce & Payroll', to: '/workforce' },
      { icon: 'Gauge', label: 'SLA & Fraud', to: '/risk' },
      { icon: 'Boxes', label: 'Inventory', to: '/inventory' },
      { icon: 'Tags', label: 'Zones & Surcharges', to: '/pricing-ext' },
      { icon: 'Wrench', label: 'Logistics Tools', to: '/logistics-tools' },
      { icon: 'KeyRound', label: 'Developer', to: '/developer' },
      { icon: 'Server', label: 'System Operations', to: '/system-ops' },
    ],
  },
  {
    label: 'Logistics',
    items: [
      { icon: 'Package', label: 'Parcels', to: '/parcels' },
      { icon: 'Box', label: 'Pickups', to: '/pickups' },
      { icon: 'Navigation', label: 'Deliveries', to: '/deliveries' },
      { icon: 'Undo2', label: 'Returns', to: '/returns' },
      { icon: 'FolderTree', label: 'Manifests', to: '/manifests' },
      { icon: 'Truck', label: 'Fleet & Vehicles', to: '/fleet' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { icon: 'DollarSign', label: 'Settlements', to: '/finance' },
      { icon: 'ShoppingCart', label: 'Pricing', to: '/pricing' },
      { icon: 'Wallet', label: 'Customer Wallets', to: '/customers/wallets' },
      { icon: 'DollarSign', label: 'Payments', to: '/payments' },
      { icon: 'Landmark', label: 'Withdrawals', to: '/withdrawals' },
      { icon: 'Wallet', label: 'Deposits', to: '/deposits' },
      { icon: 'Receipt', label: 'Invoices', to: '/invoices' },
      { icon: 'FileSignature', label: 'Contracts & Credit', to: '/contracts' },
      { icon: 'ShieldCheck', label: 'Pricing Governance', to: '/pricing-governance' },
      { icon: 'Percent', label: 'Commission', to: '/commission' },
      { icon: 'CreditCard', label: 'COD Pricing', to: '/cod-pricing' },
      { icon: 'Truck', label: 'Delivery Pricing', to: '/delivery-pricing' },
      { icon: 'Package', label: 'Parcel Pricing', to: '/parcel-pricing' },
    ],
  },
  {
    label: 'Customer Service',
    items: [
      { icon: 'LifeBuoy', label: 'Support', to: '/support' },
      { icon: 'ClipboardList', label: 'Claims', to: '/claims' },
      { icon: 'Bell', label: 'Notifications', to: '/notifications' },
      { icon: 'BookOpen', label: 'Knowledge Base', to: '/knowledge-base' },
      { icon: 'Megaphone', label: 'Site Content', to: '/news' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { icon: 'SlidersHorizontal', label: 'Automations', to: '/automations' },
      { icon: 'PlugZap', label: 'Integrations', to: '/integrations' },
      { icon: 'MessageSquare', label: 'SMS Operations', to: '/sms' },
      { icon: 'AlertTriangle', label: 'Exceptions', to: '/exceptions' },
      { icon: 'Settings', label: 'Settings', to: '/settings' },
      { icon: 'ClipboardList', label: 'Audit Log', to: '/audit' },
    ],
  },
  {
    label: 'System',
    items: [
      { icon: 'PlugZap', label: 'Integrations', to: '/system/integrations', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
      { icon: 'Inbox', label: 'Sandbox Outbox', to: '/system/sandbox-outbox', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
    ],
  },
  {
    label: 'Analytics',
    items: [
      { icon: 'BarChart3', label: 'Reports', to: '/reports' },
    ],
  },
  {
    label: 'Further',
    items: [
      { icon: 'MapPin', label: 'Locations', to: '/locations' },
      { icon: 'CalendarCheck2', label: 'Attendance', to: '/attendance', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
      { icon: 'User', label: 'Profile', to: '/profile' },
    ],
  },
];

/**
 * Route/role registry kept in one place for future role-aware routing.
 * NOTE: currently unused — `App.tsx` renders routes from its own tree and
 * only imports `sidebarSections` from this file. Labels below mirror the
 * sidebar entries (see `sidebarSections`).
 */
export const protectedRoutes = [
  { path: '/dashboard', label: 'Dashboard', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/ops-today', label: 'Ops Snapshot', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/users', label: 'Users', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/merchants', label: 'Merchants', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/riders', label: 'Riders', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/hubs', label: 'Hubs', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/lockers', label: 'Lockers', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/pickup-shops', label: 'Pickup Shops', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/locker-bookings', label: 'Locker Bookings', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/parcels', label: 'Parcels', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/pickups', label: 'Pickups', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/deliveries', label: 'Deliveries', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/returns', label: 'Returns', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER] },
  { path: '/manifests', label: 'Manifests', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/finance', label: 'Finance Hub', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/withdrawals', label: 'Withdrawals', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/deposits', label: 'Deposits', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/invoices', label: 'Invoices', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/contracts', label: 'Contracts & Credit', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.SUPPORT_MANAGER] },
  { path: '/pricing-governance', label: 'Pricing Governance', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.OPERATIONS_MANAGER, UserRole.SUPPORT_MANAGER] },
  { path: '/commission', label: 'Commission', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/support', label: 'Support', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT] },
  { path: '/notifications', label: 'Notifications', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/news', label: 'Site Content', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/knowledge-base', label: 'Knowledge Base', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT] },
  { path: '/pricing', label: 'Pricing', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/customers/wallets', label: 'Customer Wallets', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/automations', label: 'Automations', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/integrations', label: 'Integrations', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/system/integrations', label: 'System Integrations', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/system/sandbox-outbox', label: 'Sandbox Outbox', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/sms', label: 'SMS Operations', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/exceptions', label: 'Exceptions', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.SUPPORT_MANAGER] },
  { path: '/settings', label: 'Settings', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/audit', label: 'Audit Log', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/reports', label: 'Reports', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/locations', label: 'Locations', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/attendance', label: 'Attendance', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/cod-pricing', label: 'COD Pricing', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/delivery-pricing', label: 'Delivery Pricing', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/parcel-pricing', label: 'Parcel Pricing', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/profile', label: 'Profile', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
];
