import { UserRole } from '@crosscart/types';

/** Accounts allowed to open the rider panel (admins for support/testing). */
export const RIDER_ROLES = [UserRole.RIDER, UserRole.SUPER_ADMIN, UserRole.ADMIN];

export interface RiderRoute {
  path: string;
  label: string;
  roles?: UserRole[];
}

export const sidebarSections = [
  {
    label: 'Overview',
    items: [
      { icon: 'LayoutDashboard', label: 'Dashboard', to: '/dashboard', exact: true },
      { icon: 'MapPin', label: "Today's Route", to: '/route' },
      { icon: 'CalendarCheck2', label: 'Attendance', to: '/attendance' },
    ],
  },
  {
    label: 'Deliveries',
    items: [
      { icon: 'Package', label: 'My Deliveries', to: '/deliveries' },
      { icon: 'ClipboardList', label: 'Available Deliveries', to: '/deliveries/available' },
      { icon: 'History', label: 'Delivery History', to: '/deliveries/history' },
      { icon: 'RotateCcw', label: 'My Returns', to: '/returns' },
    ],
  },
  {
    label: 'Pickups',
    items: [
      { icon: 'ArrowUpToLine', label: 'My Pickups', to: '/pickups' },
      { icon: 'MapPin', label: 'Available Pickups', to: '/pickups/available' },
    ],
  },
  {
    label: 'Earnings',
    items: [
      { icon: 'DollarSign', label: "Today's Earnings", to: '/earnings/today' },
      { icon: 'BarChart3', label: 'Earnings History', to: '/earnings/history' },
      { icon: 'Wallet', label: 'Withdraw', to: '/earnings/withdraw' },
      { icon: 'HandCoins', label: 'Deposit COD', to: '/earnings/cod-deposit' },
      { icon: 'HandCoins', label: 'Cash Ledger', to: '/cash-ledger' },
    ],
  },
  {
    label: 'Profile',
    items: [
      { icon: 'User', label: 'My Profile', to: '/profile' },
      { icon: 'Bell', label: 'Notifications', to: '/notifications' },
      { icon: 'Settings', label: 'Settings', to: '/settings' },
    ],
  },
];

export const protectedRoutes = [
  { path: '/dashboard', label: 'Dashboard', roles: [UserRole.RIDER] },
  { path: '/route', label: "Today's Route", roles: [UserRole.RIDER] },
  { path: '/attendance', label: 'Attendance', roles: [UserRole.RIDER] },
  { path: '/deliveries', label: 'My Deliveries', roles: [UserRole.RIDER] },
  { path: '/deliveries/available', label: 'Available Deliveries', roles: [UserRole.RIDER] },
  { path: '/deliveries/history', label: 'Delivery History', roles: [UserRole.RIDER] },
  { path: '/returns', label: 'My Returns', roles: [UserRole.RIDER] },
  { path: '/deliveries/:id', label: 'Delivery Detail', roles: [UserRole.RIDER] },
  { path: '/pickups', label: 'My Pickups', roles: [UserRole.RIDER] },
  { path: '/pickups/available', label: 'Available Pickups', roles: [UserRole.RIDER] },
  { path: '/pickups/:id', label: 'Pickup Detail', roles: [UserRole.RIDER] },
  { path: '/earnings/today', label: "Today's Earnings", roles: [UserRole.RIDER] },
  { path: '/earnings/history', label: 'Earnings History', roles: [UserRole.RIDER] },
  { path: '/earnings/withdraw', label: 'Withdraw', roles: [UserRole.RIDER] },
  { path: '/earnings/cod-deposit', label: 'Deposit COD', roles: [UserRole.RIDER] },
  { path: '/cash-ledger', label: 'Cash Ledger', roles: [UserRole.RIDER] },
  { path: '/notifications', label: 'Notifications', roles: [UserRole.RIDER] },
  { path: '/profile', label: 'My Profile', roles: [UserRole.RIDER] },
  { path: '/settings', label: 'Settings', roles: [UserRole.RIDER] },
];
