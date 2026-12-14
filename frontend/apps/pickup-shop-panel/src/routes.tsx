import { UserRole } from '@crosscart/types';

export const SHOP_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.PICKUP_SHOP_MANAGER,
  UserRole.PICKUP_SHOP_STAFF,
];

export const SHOP_MANAGER_ROLES = [
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
  UserRole.PICKUP_SHOP_MANAGER,
];

export const sidebarSections = [
  {
    label: 'Overview',
    items: [
      { icon: 'LayoutDashboard', label: 'Dashboard', to: '/dashboard', exact: true },
      { icon: 'ScanLine', label: 'Receive Parcel', to: '/intake' },
      { icon: 'PackageCheck', label: 'Hand Over Parcel', to: '/collect' },
    ],
  },
  {
    label: 'Stock',
    items: [
      { icon: 'Boxes', label: 'Parcels in Stock', to: '/stock' },
      { icon: 'ClipboardList', label: 'Collections', to: '/collections' },
      { icon: 'History', label: 'Scan History', to: '/scans' },
    ],
  },
  {
    label: 'Shop',
    items: [
      { icon: 'Users', label: 'Staff', to: '/staff' },
      {
        icon: 'Settings',
        label: 'Shop Settings',
        to: '/settings',
        roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.PICKUP_SHOP_MANAGER],
      },
    ],
  },
];

export const protectedRoutes = [
  { path: '/dashboard', label: 'Dashboard', roles: SHOP_ROLES },
  { path: '/intake', label: 'Receive Parcel', roles: SHOP_ROLES },
  { path: '/collect', label: 'Hand Over Parcel', roles: SHOP_ROLES },
  { path: '/stock', label: 'Parcels in Stock', roles: SHOP_ROLES },
  { path: '/collections', label: 'Collections', roles: SHOP_ROLES },
  { path: '/scans', label: 'Scan History', roles: SHOP_ROLES },
  { path: '/staff', label: 'Staff', roles: SHOP_ROLES },
  { path: '/settings', label: 'Shop Settings', roles: SHOP_MANAGER_ROLES },
  { path: '/profile', label: 'My Profile', roles: SHOP_ROLES },
];
