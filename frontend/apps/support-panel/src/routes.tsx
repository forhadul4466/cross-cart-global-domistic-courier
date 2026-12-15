import { UserRole } from '@crosscart/types';

export interface SupportRoute {
  path: string;
  label: string;
  roles?: UserRole[];
}

export const sidebarSections = [
  {
    label: 'Overview',
    items: [
      { icon: 'LayoutDashboard', label: 'Dashboard', to: '/dashboard', exact: true },
      { icon: 'Search', label: 'Parcel & Wallet Lookup', to: '/lookup' },
    ],
  },
  {
    label: 'Tickets',
    items: [
      { icon: 'ClipboardList', label: 'All Tickets', to: '/tickets' },
      { icon: 'ClipboardList', label: 'Open Tickets', to: '/tickets/open' },
      { icon: 'ClipboardList', label: 'My Tickets', to: '/tickets/my' },
      { icon: 'AlertTriangle', label: 'Negative Feedback', to: '/feedback/negative' },
      { icon: 'AlertTriangle', label: 'Exceptions', to: '/exceptions' },
      { icon: 'ClipboardList', label: 'Create Ticket', to: '/tickets/create' },
    ],
  },
  {
    label: 'Disputes',
    items: [
      { icon: 'AlertTriangle', label: 'All Disputes', to: '/disputes' },
      { icon: 'AlertTriangle', label: 'Open Disputes', to: '/disputes/open' },
      { icon: 'ClipboardList', label: 'Parcel Claims', to: '/claims' },
    ],
  },
  {
    label: 'Escalations',
    items: [
      { icon: 'ArrowUpCircle', label: 'Escalated', to: '/escalated', roles: [UserRole.SUPPORT_MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      { icon: 'ArrowUpCircle', label: 'Level 2 Support', to: '/escalations/level2', roles: [UserRole.SUPPORT_MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
    ],
  },
  {
    label: 'Knowledge',
    items: [
      { icon: 'BookOpen', label: 'Knowledge Base', to: '/knowledge' },
      { icon: 'BookOpen', label: 'Articles', to: '/knowledge/articles' },
    ],
  },
  {
    label: 'Finance',
    items: [
      // Global /pricing CRUD is SUPER_ADMIN/ADMIN-only on the backend.
      { icon: 'CreditCard', label: 'COD Pricing', to: '/cod-pricing', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      { icon: 'Truck', label: 'Delivery Pricing', to: '/delivery-pricing', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      // Audience rules allow support + finance view, finance/support write.
      { icon: 'Percent', label: 'Parcel Pricing', to: '/pricing/parcel', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
      // Global /pricing CRUD is SUPER_ADMIN/ADMIN-only on the backend.
      { icon: 'DollarSign', label: 'Pricing Rules', to: '/pricing/rules', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      // /finance/* reads are admin + finance roles; writes exclude support.
      { icon: 'Percent', label: 'Commission Rules', to: '/finance/commission-rules', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.FINANCE_MANAGER] },
      { icon: 'Wallet', label: 'Payments', to: '/payments', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
      { icon: 'Receipt', label: 'Settlements', to: '/settlements', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
      { icon: 'FileText', label: 'Invoices', to: '/invoices', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
    ],
  },
  {
    label: 'Risk & Evidence',
    items: [
      { icon: 'Gauge', label: 'SLA & Fraud', to: '/risk' },
      { icon: 'Paperclip', label: 'Claim Evidence', to: '/claim-tools' },
    ],
  },
  {
    label: 'Further',
    items: [
      { icon: 'Warehouse', label: 'Locker Setup', to: '/lockers', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      { icon: 'BarChart3', label: 'Support Reports', to: '/reports', roles: [UserRole.SUPPORT_MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      // Address hierarchy is public, but writes are SUPER_ADMIN/ADMIN-only.
      { icon: 'MapPin', label: 'Locations', to: '/locations', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      { icon: 'CalendarCheck2', label: 'Attendance', to: '/attendance', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
      { icon: 'Settings', label: 'Security', to: '/security' },
    ],
  },
];

export const protectedRoutes = [
  { path: '/dashboard', label: 'Dashboard', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/lookup', label: 'Parcel & Wallet Lookup', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/tickets', label: 'All Tickets', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/tickets/open', label: 'Open Tickets', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/tickets/my', label: 'My Tickets', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/tickets/create', label: 'Create Ticket', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/exceptions', label: 'Exceptions', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/tickets/:id', label: 'Ticket Detail', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/disputes', label: 'All Disputes', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/disputes/open', label: 'Open Disputes', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/escalated', label: 'Escalated', roles: [UserRole.SUPPORT_MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/escalations/level2', label: 'Level 2 Support', roles: [UserRole.SUPPORT_MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/knowledge', label: 'Knowledge Base', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/knowledge/articles', label: 'Articles', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/knowledge/articles/:id', label: 'Article Detail', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/knowledge/articles/:id/edit', label: 'Edit Article', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/lockers', label: 'Locker Setup', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/reports', label: 'Support Reports', roles: [UserRole.SUPPORT_MANAGER, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/locations', label: 'Locations', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/risk', label: 'SLA & Fraud', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/claim-tools', label: 'Claim Evidence', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  // Keep route guards aligned with the backend gates so users never see a
  // page that 403s on every call.
  { path: '/cod-pricing', label: 'COD Pricing', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/delivery-pricing', label: 'Delivery Pricing', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/pricing/parcel', label: 'Parcel Pricing', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/pricing/rules', label: 'Pricing Rules', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/finance/commission-rules', label: 'Commission Rules', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/payments', label: 'Payments', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/settlements', label: 'Settlements', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/invoices', label: 'Invoices', roles: [UserRole.ADMIN, UserRole.SUPER_ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/attendance', label: 'Attendance', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
  { path: '/security', label: 'Security', roles: [UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.ADMIN, UserRole.SUPER_ADMIN] },
];
