import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@crosscart/auth';
import { useIsAuthenticated, useAuthLoading } from '@crosscart/hooks';
import { AppLayout, Spinner, ErrorBoundary, SelfProfilePage, RiskPage, LogisticsToolsPage } from '@crosscart/ui';
import { UserRole } from '@crosscart/types';
import {
  LayoutDashboard, ClipboardList, AlertTriangle, ArrowUpCircle, BookOpen, BarChart3, MapPin,
  DollarSign, Percent, CreditCard, Truck, Wallet, Receipt, FileText, Search, CalendarCheck2,
  Warehouse, Gauge, Paperclip,
} from 'lucide-react';
import { sidebarSections } from './routes';

import Dashboard from './pages/Dashboard';
import Tickets from './pages/Tickets';
import OpenTickets from './pages/OpenTickets';
import MyTickets from './pages/MyTickets';
import TicketDetail from './pages/TicketDetail';
import NegativeFeedback from './pages/NegativeFeedback';
import CreateTicket from './pages/CreateTicket';
import Lookup from './pages/Lookup';
import Exceptions from './pages/Exceptions';
import Disputes from './pages/Disputes';
import OpenDisputes from './pages/OpenDisputes';
import Claims from './pages/Claims';
import Escalated from './pages/Escalated';
import Level2Support from './pages/Level2Support';
import KnowledgeBase from './pages/KnowledgeBase';
import Articles from './pages/Articles';
import ArticleDetail from './pages/ArticleDetail';
import SupportReports from './pages/SupportReports';
import Login from './pages/Login';
import NotFound from './pages/NotFound';
import Locations from './pages/Locations';
import Lockers from './pages/Lockers';
import CODPricing from './pages/CODPricing';
import DeliveryPricing from './pages/DeliveryPricing';
import Security from './pages/Security';
import Payments from './pages/Payments';
import Settlements from './pages/Settlements';
import Invoices from './pages/Invoices';
import ParcelPricing from './pages/ParcelPricing';
import PricingRules from './pages/PricingRules';
import CommissionRules from './pages/CommissionRules';
import Attendance from './pages/Attendance';
import { RealtimeTickets } from './components/RealtimeTickets';

const iconMap: Record<string, React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard className="h-5 w-5" />,
  ClipboardList: <ClipboardList className="h-5 w-5" />,
  AlertTriangle: <AlertTriangle className="h-5 w-5" />,
  ArrowUpCircle: <ArrowUpCircle className="h-5 w-5" />,
  BookOpen: <BookOpen className="h-5 w-5" />,
  BarChart3: <BarChart3 className="h-5 w-5" />,
  MapPin: <MapPin className="h-5 w-5" />,
  DollarSign: <DollarSign className="h-5 w-5" />,
  Percent: <Percent className="h-5 w-5" />,
  CreditCard: <CreditCard className="h-5 w-5" />,
  Truck: <Truck className="h-5 w-5" />,
  Wallet: <Wallet className="h-5 w-5" />,
  Receipt: <Receipt className="h-5 w-5" />,
  FileText: <FileText className="h-5 w-5" />,
  Search: <Search className="h-5 w-5" />,
  CalendarCheck2: <CalendarCheck2 className="h-5 w-5" />,
  Warehouse: <Warehouse className="h-5 w-5" />,
  Gauge: <Gauge className="h-5 w-5" />,
  Paperclip: <Paperclip className="h-5 w-5" />,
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
  { icon: <ClipboardList className="h-5 w-5" />, label: 'Tickets', to: '/tickets' },
  { icon: <AlertTriangle className="h-5 w-5" />, label: 'Disputes', to: '/disputes' },
  { icon: <ClipboardList className="h-5 w-5" />, label: 'Claims', to: '/claims' },
  { icon: <ArrowUpCircle className="h-5 w-5" />, label: 'Escalated', to: '/escalated', roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER] },
  { icon: <BookOpen className="h-5 w-5" />, label: 'Knowledge', to: '/knowledge' },
];


const SUPPORT_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT];
// Pricing / commission configuration is also opened to finance managers.
const FINANCE_ROLES = [...SUPPORT_ROLES, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT];
// Backend finance reads (payments, settlements, invoices, commission rules)
// only accept these roles; support agents would receive 403 on every call.
const FINANCE_VIEW_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT];
const SUPPORT_MANAGER_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER];
const ADMIN_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN];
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
  // Redirecting to /dashboard would loop when it is itself role-guarded —
  // send the user somewhere informative instead.
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <h2 className="text-xl font-semibold text-foreground">Not available for your role</h2>
      <p className="text-sm text-muted-foreground mt-1 max-w-md">
        Your account does not have access to this section. Contact an administrator if you believe this is a mistake.
      </p>
    </div>
  );
}

function SupportLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const user = useAuth((s) => s.user);
  const allowed = (roles?: UserRole[]) => !roles || !user || roles.includes(user.role);

  const sections = sidebarConfig
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => allowed((item as { roles?: UserRole[] }).roles)),
    }))
    .filter((section) => section.items.length > 0);
  const nav = mobileNav.filter((item) => allowed((item as { roles?: UserRole[] }).roles));

  return (
    <AppLayout sidebarSections={sections} appName="Cross Cart Support" mobileNav={nav} profilePath="/profile">
      <RealtimeTickets />
      <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
    </AppLayout>
  );
}

function supportRoute(path: string, element: React.ReactNode, roles: UserRole[] = SUPPORT_ROLES) {
  return (
    <Route
      key={path}
      path={path}
      element={
        <AuthGuard>
          <SupportLayout>
            <RoleGuard allowedRoles={roles}>{element}</RoleGuard>
          </SupportLayout>
        </AuthGuard>
      }
    />
  );
}

export default function App() {
  const loadUser = useAuth((s) => s.loadUser);

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <AuthGuard>
            <SupportLayout>
              <Navigate to="/dashboard" replace />
            </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/profile"
        element={
          <AuthGuard>
            <SupportLayout>
              <RoleGuard allowedRoles={SUPPORT_ROLES}>
                <SelfProfilePage subtitle="Update your support account details and password." />
              </RoleGuard>
            </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/dashboard"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <Dashboard />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/lookup"
        element={
          <AuthGuard>
            <SupportLayout>
              <RoleGuard allowedRoles={SUPPORT_ROLES}>
                <Lookup />
              </RoleGuard>
            </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/tickets"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <Tickets />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/tickets/open"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <OpenTickets />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/tickets/my"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <MyTickets />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/tickets/:id"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <TicketDetail />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/feedback/negative"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <NegativeFeedback />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/tickets/create"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <CreateTicket />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/exceptions"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <Exceptions />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/disputes"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <Disputes />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/claims"
        element={
          <AuthGuard>
            <SupportLayout>
              <RoleGuard allowedRoles={SUPPORT_ROLES}>
                <Claims />
              </RoleGuard>
            </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/disputes/open"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <OpenDisputes />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/escalated"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_MANAGER_ROLES}>
                  <Escalated />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/escalations/level2"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_MANAGER_ROLES}>
                  <Level2Support />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/knowledge"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <KnowledgeBase />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/knowledge/articles"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <Articles />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/knowledge/articles/:id"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <ArticleDetail />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/knowledge/articles/:id/edit"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <Articles />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/reports"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_MANAGER_ROLES}>
                  <SupportReports />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/locations"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={ADMIN_ROLES}>
                  <Locations />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/lockers"
        element={
          <AuthGuard>
            <SupportLayout>
              <RoleGuard allowedRoles={SUPPORT_ROLES}>
                <Lockers />
              </RoleGuard>
            </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/cod-pricing"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={ADMIN_ROLES}>
                  <CODPricing />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/delivery-pricing"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={ADMIN_ROLES}>
                  <DeliveryPricing />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pricing/parcel"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={FINANCE_ROLES}>
                  <ParcelPricing />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pricing/rules"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={ADMIN_ROLES}>
                  <PricingRules />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/finance/commission-rules"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={FINANCE_VIEW_ROLES}>
                  <CommissionRules />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/payments"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={FINANCE_VIEW_ROLES}>
                  <Payments />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/settlements"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={FINANCE_VIEW_ROLES}>
                  <Settlements />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/invoices"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={FINANCE_VIEW_ROLES}>
                  <Invoices />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/security"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <Security />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/attendance"
        element={
          <AuthGuard>
            <SupportLayout>
                <RoleGuard allowedRoles={SUPPORT_ROLES}>
                  <Attendance />
                </RoleGuard>
              </SupportLayout>
          </AuthGuard>
        }
      />
      {supportRoute('/risk', <RiskPage />)}
      {supportRoute('/claim-tools', <LogisticsToolsPage initialTab="claims" />)}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
