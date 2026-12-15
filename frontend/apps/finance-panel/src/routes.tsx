import { UserRole } from '@crosscart/types';

export interface FinanceRoute {
  path: string;
  label: string;
  roles?: UserRole[];
}

export const sidebarSections = [
  {
    label: 'Overview',
    items: [
      { icon: 'LayoutDashboard', label: 'Dashboard', to: '/dashboard', exact: true },
    ],
  },
  {
    label: 'Settlements',
    items: [
      { icon: 'Wallet', label: 'All Settlements', to: '/settlements' },
      { icon: 'Clock', label: 'Pending Settlements', to: '/settlements/pending', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
      { icon: 'History', label: 'Settlement History', to: '/settlements/history' },
      { icon: 'AlertTriangle', label: 'Settlement Disputes', to: '/settlement-disputes' },
    ],
  },
  {
    label: 'Payouts',
    items: [
      { icon: 'Wallet', label: 'Create Settlement', to: '/payouts/create', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
      { icon: 'ListChecks', label: 'Process Settlements', to: '/payouts' },
    ],
  },
  {
    label: 'Commissions',
    items: [
      { icon: 'Percent', label: 'Commission Rules', to: '/commissions/rules', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
      { icon: 'Building2', label: 'Merchant Commissions', to: '/commissions/merchants' },
      { icon: 'Truck', label: 'Rider Commissions', to: '/commissions/riders' },
    ],
  },
  {
    label: 'Enterprise Finance',
    items: [
      { icon: 'HandCoins', label: 'COD Reconciliation', to: '/cod-reconciliation' },
      { icon: 'GitBranch', label: 'Franchise Settlements', to: '/franchises' },
      { icon: 'Users', label: 'Payroll', to: '/payroll', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
      { icon: 'Tags', label: 'Zones & Surcharges', to: '/zones-surcharges' },
      { icon: 'Gauge', label: 'SLA & Fraud', to: '/sla-risk', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
    ],
  },
  {
    label: 'Invoices',
    items: [
      { icon: 'FileText', label: 'All Invoices', to: '/invoices' },
      { icon: 'FilePlus', label: 'Generate Invoice', to: '/invoices/generate', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
    ],
  },
  {
    label: 'Payments',
    items: [
      { icon: 'BadgeDollarSign', label: 'Payments', to: '/payments' },
      { icon: 'RotateCcw', label: 'Refunds', to: '/refunds' },
      { icon: 'HandCoins', label: 'Claim Payouts', to: '/claims' },
      { icon: 'BookOpen', label: 'Wallet Ledger', to: '/wallets' },
      { icon: 'Wallet', label: 'Merchant Wallets', to: '/merchant-wallets' },
      { icon: 'Receipt', label: 'Expenses', to: '/expenses' },
      { icon: 'GitCompare', label: 'Reconciliation', to: '/reconciliation' },
    ],
  },
  {
    label: 'Reports',
    items: [
      { icon: 'BarChart3', label: 'Financial Reports', to: '/reports/financial', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
      { icon: 'Receipt', label: 'Tax Reports', to: '/reports/tax', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
      { icon: 'BarChart3', label: 'Gateway Report', to: '/reports/gateway', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
      { icon: 'CalendarClock', label: 'Scheduled Reports', to: '/reports/scheduled', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
    ],
  },
  {
    label: 'Rider Payments',
    items: [
      { icon: 'HandCoins', label: 'COD Deposits', to: '/rider-payments/deposits' },
      { icon: 'Banknote', label: 'Withdrawals', to: '/rider-payments/withdrawals' },
    ],
  },
  {
    label: 'Further',
    items: [
      { icon: 'CalendarCheck2', label: 'Attendance', to: '/attendance', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
      { icon: 'ShieldCheck', label: 'Audit Log', to: '/audit', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
      { icon: 'Settings', label: 'Security', to: '/security' },
    ],
  },
];

export const protectedRoutes = [
  { path: '/dashboard', label: 'Dashboard', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/settlements', label: 'All Settlements', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/settlements/pending', label: 'Pending Settlements', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/settlements/history', label: 'Settlement History', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/settlement-disputes', label: 'Settlement Disputes', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/payouts/create', label: 'Create Settlement', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/payouts', label: 'Process Settlements', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/commissions/rules', label: 'Commission Rules', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/commissions/merchants', label: 'Merchant Commissions', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/commissions/riders', label: 'Rider Commissions', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/invoices', label: 'All Invoices', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/invoices/generate', label: 'Generate Invoice', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/payments', label: 'Payments', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/refunds', label: 'Refunds', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/claims', label: 'Claim Payouts', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/wallets', label: 'Wallet Ledger', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/merchant-wallets', label: 'Merchant Wallets', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/expenses', label: 'Expenses', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/reconciliation', label: 'Reconciliation', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/audit', label: 'Audit Log', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/reports/scheduled', label: 'Scheduled Reports', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN] },
  { path: '/reports/gateway', label: 'Gateway Report', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/reports/financial', label: 'Financial Reports', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/reports/tax', label: 'Tax Reports', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
  { path: '/rider-payments/deposits', label: 'COD Deposits', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/rider-payments/withdrawals', label: 'Withdrawals', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/attendance', label: 'Attendance', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/security', label: 'Security', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/cod-reconciliation', label: 'COD Reconciliation', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/franchises', label: 'Franchise Settlements', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/payroll', label: 'Payroll', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/zones-surcharges', label: 'Zones & Surcharges', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT] },
  { path: '/sla-risk', label: 'SLA & Fraud', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER] },
];
