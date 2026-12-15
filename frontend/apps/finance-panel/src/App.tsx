import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@crosscart/auth';
import { useIsAuthenticated, useAuthLoading } from '@crosscart/hooks';
import { AppLayout, Spinner, ErrorBoundary, SelfProfilePage, NetworkPage, CodReconPage, WorkforcePage, PricingExtPage, RiskPage } from '@crosscart/ui';
import { UserRole } from '@crosscart/types';
import {
  LayoutDashboard, Wallet, Clock, History, Send, ListChecks,
  Percent, Building2, Truck, FileText, FilePlus, BarChart3,
  Receipt, HandCoins, Banknote, BadgeDollarSign, RotateCcw, BookOpen, Settings,
  GitCompare, ShieldCheck, CalendarClock, AlertTriangle, CalendarCheck2,
  GitBranch, Users, Tags, Gauge,
} from 'lucide-react';
import { sidebarSections } from './routes';
import Dashboard from './pages/Dashboard';
import Settlements from './pages/Settlements';
import SettlementDetail from './pages/SettlementDetail';
import PendingSettlements from './pages/PendingSettlements';
import SettlementHistory from './pages/SettlementHistory';
import SettlementDisputes from './pages/SettlementDisputes';
import CreatePayout from './pages/CreatePayout';
import PayoutHistory from './pages/PayoutHistory';
import CommissionRules from './pages/CommissionRules';
import MerchantCommissions from './pages/MerchantCommissions';
import RiderCommissions from './pages/RiderCommissions';
import Invoices from './pages/Invoices';
import GenerateInvoice from './pages/GenerateInvoice';
import Payments from './pages/Payments';
import Refunds from './pages/Refunds';
import ClaimPayouts from './pages/ClaimPayouts';
import WalletLedger from './pages/WalletLedger';
import MerchantWallets from './pages/MerchantWallets';
import Expenses from './pages/Expenses';
import Reconciliation from './pages/Reconciliation';
import AuditLog from './pages/AuditLog';
import ScheduledReports from './pages/ScheduledReports';
import GatewayReport from './pages/GatewayReport';
import FinancialReports from './pages/FinancialReports';
import TaxReports from './pages/TaxReports';
import RiderDeposits from './pages/RiderDeposits';
import RiderWithdrawals from './pages/RiderWithdrawals';
import Attendance from './pages/Attendance';
import Security from './pages/Security';
import Login from './pages/Login';
import NotFound from './pages/NotFound';

const iconMap: Record<string, React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard className="h-5 w-5" />,
  Wallet: <Wallet className="h-5 w-5" />,
  Clock: <Clock className="h-5 w-5" />,
  History: <History className="h-5 w-5" />,
  Send: <Send className="h-5 w-5" />,
  ListChecks: <ListChecks className="h-5 w-5" />,
  Percent: <Percent className="h-5 w-5" />,
  Building2: <Building2 className="h-5 w-5" />,
  Truck: <Truck className="h-5 w-5" />,
  FileText: <FileText className="h-5 w-5" />,
  FilePlus: <FilePlus className="h-5 w-5" />,
  BarChart3: <BarChart3 className="h-5 w-5" />,
  Receipt: <Receipt className="h-5 w-5" />,
  HandCoins: <HandCoins className="h-5 w-5" />,
  Banknote: <Banknote className="h-5 w-5" />,
  BadgeDollarSign: <BadgeDollarSign className="h-5 w-5" />,
  RotateCcw: <RotateCcw className="h-5 w-5" />,
  BookOpen: <BookOpen className="h-5 w-5" />,
  Settings: <Settings className="h-5 w-5" />,
  GitCompare: <GitCompare className="h-5 w-5" />,
  ShieldCheck: <ShieldCheck className="h-5 w-5" />,
  CalendarClock: <CalendarClock className="h-5 w-5" />,
  AlertTriangle: <AlertTriangle className="h-5 w-5" />,
  CalendarCheck2: <CalendarCheck2 className="h-5 w-5" />,
  GitBranch: <GitBranch className="h-5 w-5" />,
  Users: <Users className="h-5 w-5" />,
  Tags: <Tags className="h-5 w-5" />,
  Gauge: <Gauge className="h-5 w-5" />,
};

const sidebarConfig = sidebarSections.map((section) => ({
  ...section,
  items: section.items.map((item) => ({
    ...item,
    icon: iconMap[item.icon] || <LayoutDashboard className="h-5 w-5" />,
  })),
}));

const mobileNav = [
  { icon: <LayoutDashboard className="h-5 w-5" />, label: 'Home', to: '/dashboard', exact: true },
  { icon: <ListChecks className="h-5 w-5" />, label: 'Settlements', to: '/settlements' },
  { icon: <Send className="h-5 w-5" />, label: 'Payouts', to: '/payouts' },
  { icon: <FileText className="h-5 w-5" />, label: 'Invoices', to: '/invoices' },
  { icon: <Percent className="h-5 w-5" />, label: 'Rules', to: '/commissions/rules' },
];

function AuthGuard({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useIsAuthenticated();
  const isLoading = useAuthLoading();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/50">
        <Spinner size="lg" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}

function RoleGuard({ children, allowedRoles }: { children: React.ReactNode; allowedRoles: UserRole[] }) {
  const user = useAuth((s) => s.user);
  if (!user) return null;
  if (allowedRoles.includes(user.role)) return <>{children}</>;
  return <Navigate to="/dashboard" replace />;
}

function FinanceLayout({ children }: { children: React.ReactNode }) {
  const user = useAuth((s) => s.user);
  const location = useLocation();
  const allowed = (roles?: UserRole[]) => !roles || !user || roles.includes(user.role);

  const sections = sidebarConfig
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => allowed((item as { roles?: UserRole[] }).roles)),
    }))
    .filter((section) => section.items.length > 0);
  const nav = mobileNav.filter((item) => allowed((item as { roles?: UserRole[] }).roles));

  return (
    <AppLayout sidebarSections={sections} appName="Cross Cart Finance" mobileNav={nav} profilePath="/profile">
      <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
    </AppLayout>
  );
}

export default function App() {
  const loadUser = useAuth((s) => s.loadUser);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  const financeRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT];
  const managerRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER];
  const adminRoles = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <AuthGuard>
            <FinanceLayout>
              <Navigate to="/dashboard" replace />
            </FinanceLayout>
          </AuthGuard>
        }
      />
      <Route path="/dashboard" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><Dashboard /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/profile" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><SelfProfilePage subtitle="Update your finance account details and password." /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/settlements" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><Settlements /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/settlements/:id" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><SettlementDetail /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/settlements/pending" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={managerRoles}><PendingSettlements /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/settlements/history" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><SettlementHistory /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/settlement-disputes" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><SettlementDisputes /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/payouts/create" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={managerRoles}><CreatePayout /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/payouts" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><PayoutHistory /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/commissions/rules" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={managerRoles}><CommissionRules /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/commissions/merchants" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><MerchantCommissions /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/commissions/riders" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><RiderCommissions /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/invoices" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><Invoices /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/payments" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><Payments /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/refunds" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><Refunds /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/claims" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><ClaimPayouts /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/wallets" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><WalletLedger /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/merchant-wallets" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><MerchantWallets /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/expenses" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><Expenses /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/reconciliation" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><Reconciliation /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/audit" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={managerRoles}><AuditLog /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/reports/scheduled" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={adminRoles}><ScheduledReports /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/reports/gateway" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={managerRoles}><GatewayReport /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/invoices/generate" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={managerRoles}><GenerateInvoice /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/reports/financial" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={managerRoles}><FinancialReports /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/reports/tax" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={managerRoles}><TaxReports /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/rider-payments/deposits" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><RiderDeposits /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/rider-payments/withdrawals" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><RiderWithdrawals /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/attendance" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><Attendance /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/security" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><Security /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/cod-reconciliation" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><CodReconPage /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/franchises" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><NetworkPage initialTab="franchises" /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/payroll" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><WorkforcePage initialTab="payroll" /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/zones-surcharges" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><PricingExtPage /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="/sla-risk" element={<AuthGuard><FinanceLayout><RoleGuard allowedRoles={financeRoles}><RiskPage /></RoleGuard></FinanceLayout></AuthGuard>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
