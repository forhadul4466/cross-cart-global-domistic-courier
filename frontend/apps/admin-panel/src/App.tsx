import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@crosscart/auth';
import { useIsAuthenticated, useAuthLoading, useIsSetupComplete } from '@crosscart/hooks';
import {
  AppLayout, Spinner, NetworkPage, AccessPage, CodReconPage, WorkforcePage, RiskPage,
  InventoryPage, DeveloperPage, PricingExtPage, SystemOpsPage, LogisticsToolsPage,
} from '@crosscart/ui';
import { isRoleAtLeast } from '@crosscart/permissions';
import { UserRole } from '@crosscart/types';
import {
  LayoutDashboard, Users, Building2, Truck, Warehouse,
  DollarSign, Settings, ClipboardList, BarChart3,
  Package, ShoppingCart, Box, Navigation, LifeBuoy, Bell,
  MapPin, Undo2, FolderTree, Landmark, Wallet, Receipt, Percent, BookOpen,
  Megaphone, SlidersHorizontal, CreditCard, Activity, User, AlertTriangle, PlugZap, MessageSquare, Gauge, CalendarCheck2, Inbox,
  Network, GitBranch, ArrowLeftRight, ShieldCheck, HandCoins, Boxes, Tags, Wrench, KeyRound, Server,
} from 'lucide-react';
import { sidebarSections } from './routes';
import { RealtimeSync } from './components/RealtimeSync';
import { GlobalSearch } from './components/GlobalSearch';

import Dashboard from './pages/Dashboard';
import CommandCenter from './pages/CommandCenter';
import UsersPage from './pages/Users';
import UserDetail from './pages/UserDetail';
import Merchants from './pages/Merchants';
import MerchantDetail from './pages/MerchantDetail';
import Riders from './pages/Riders';
import RiderDetail from './pages/RiderDetail';
import Hubs from './pages/Hubs';
import HubDetail from './pages/HubDetail';
import Lockers from './pages/Lockers';
import LockerBookings from './pages/LockerBookings';
import PickupShops from './pages/PickupShops';
import Pricing from './pages/Pricing';
import CustomerWallets from './pages/CustomerWallets';
import SettingsPage from './pages/Settings';
import Automations from './pages/Automations';
import Integrations from './pages/Integrations';
import SmsOperations from './pages/SmsOperations';
import SystemIntegrations from './pages/SystemIntegrations';
import SandboxOutbox from './pages/SandboxOutbox';
import OpsToday from './pages/OpsToday';
import Exceptions from './pages/Exceptions';
import AuditLog from './pages/AuditLog';
import Reports from './pages/Reports';
import Profile from './pages/Profile';
import Login from './pages/Login';
import Setup from './pages/Setup';
import VerifyEmail from './pages/VerifyEmail';
import NotFound from './pages/NotFound';
import Parcels from './pages/Parcels';
import ParcelDetail from './pages/ParcelDetail';
import Pickups from './pages/Pickups';
import PickupDetail from './pages/PickupDetail';
import Deliveries from './pages/Deliveries';
import DeliveryDetail from './pages/DeliveryDetail';
import Returns from './pages/Returns';
import ReturnDetail from './pages/ReturnDetail';
import Claims from './pages/Claims';
import Fleet from './pages/Fleet';
import Contracts from './pages/Contracts';
import PricingGovernance from './pages/PricingGovernance';
import Manifests from './pages/Manifests';
import ManifestDetail from './pages/ManifestDetail';
import Withdrawals from './pages/Withdrawals';
import WithdrawalDetail from './pages/WithdrawalDetail';
import Deposits from './pages/Deposits';
import DepositDetail from './pages/DepositDetail';
import Invoices from './pages/Invoices';
import InvoiceDetail from './pages/InvoiceDetail';
import SettlementDetail from './pages/SettlementDetail';
import RefundDetail from './pages/RefundDetail';
import PaymentDetail from './pages/PaymentDetail';
import CommissionRules from './pages/CommissionRules';
import KnowledgeBase from './pages/KnowledgeBase';
import Finance from './pages/Finance';
import Payments from './pages/Payments';
import Support from './pages/Support';
import SupportTicketDetail from './pages/SupportTicketDetail';
import Notifications from './pages/Notifications';
import News from './pages/News';
import Locations from './pages/Locations';
import CODPricing from './pages/CODPricing';
import DeliveryPricing from './pages/DeliveryPricing';
import ParcelPricing from './pages/ParcelPricing';
import Attendance from './pages/Attendance';

const iconMap: Record<string, React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard className="h-5 w-5" />,
  Activity: <Activity className="h-5 w-5" />,
  Users: <Users className="h-5 w-5" />,
  Building2: <Building2 className="h-5 w-5" />,
  Truck: <Truck className="h-5 w-5" />,
  Warehouse: <Warehouse className="h-5 w-5" />,
  DollarSign: <DollarSign className="h-5 w-5" />,
  Settings: <Settings className="h-5 w-5" />,
  ClipboardList: <ClipboardList className="h-5 w-5" />,
  BarChart3: <BarChart3 className="h-5 w-5" />,
  Package: <Package className="h-5 w-5" />,
  ShoppingCart: <ShoppingCart className="h-5 w-5" />,
  Box: <Box className="h-5 w-5" />,
  Navigation: <Navigation className="h-5 w-5" />,
  LifeBuoy: <LifeBuoy className="h-5 w-5" />,
  Bell: <Bell className="h-5 w-5" />,
  MapPin: <MapPin className="h-5 w-5" />,
  Undo2: <Undo2 className="h-5 w-5" />,
  FolderTree: <FolderTree className="h-5 w-5" />,
  Landmark: <Landmark className="h-5 w-5" />,
  Wallet: <Wallet className="h-5 w-5" />,
  Receipt: <Receipt className="h-5 w-5" />,
  Percent: <Percent className="h-5 w-5" />,
  BookOpen: <BookOpen className="h-5 w-5" />,
  Megaphone: <Megaphone className="h-5 w-5" />,
  SlidersHorizontal: <SlidersHorizontal className="h-5 w-5" />,
  CreditCard: <CreditCard className="h-5 w-5" />,
  User: <User className="h-5 w-5" />,
  AlertTriangle: <AlertTriangle className="h-5 w-5" />,
  PlugZap: <PlugZap className="h-5 w-5" />,
  MessageSquare: <MessageSquare className="h-5 w-5" />,
  Gauge: <Gauge className="h-5 w-5" />,
  CalendarCheck2: <CalendarCheck2 className="h-5 w-5" />,
  Inbox: <Inbox className="h-5 w-5" />,
  Network: <Network className="h-5 w-5" />,
  GitBranch: <GitBranch className="h-5 w-5" />,
  ArrowLeftRight: <ArrowLeftRight className="h-5 w-5" />,
  ShieldCheck: <ShieldCheck className="h-5 w-5" />,
  HandCoins: <HandCoins className="h-5 w-5" />,
  Boxes: <Boxes className="h-5 w-5" />,
  Tags: <Tags className="h-5 w-5" />,
  Wrench: <Wrench className="h-5 w-5" />,
  KeyRound: <KeyRound className="h-5 w-5" />,
  Server: <Server className="h-5 w-5" />,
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
  { icon: <Package className="h-5 w-5" />, label: 'Parcels', to: '/parcels' },
  { icon: <Warehouse className="h-5 w-5" />, label: 'Hubs', to: '/hubs' },
  { icon: <Users className="h-5 w-5" />, label: 'Merchants', to: '/merchants' },
  { icon: <Settings className="h-5 w-5" />, label: 'Settings', to: '/settings' },
];

function AuthGuard({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useIsAuthenticated();
  const isLoading = useAuthLoading();
  const location = useLocation();
  const { data: setupData, isLoading: setupLoading } = useIsSetupComplete();

  if (isLoading || setupLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted">
        <Spinner size="lg" />
      </div>
    );
  }

  // If system is not initialized, redirect to setup
  if (setupData && !setupData.initialized) {
    return <Navigate to="/setup" replace />;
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

function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppLayout sidebarSections={sidebarConfig} appName="Cross Cart Admin" mobileNav={mobileNav} search={<GlobalSearch />} profilePath="/profile" settingsPath="/settings">
      <RealtimeSync />
      {children}
    </AppLayout>
  );
}

const ENTERPRISE_ROLES: UserRole[] = [
  UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN,
  UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR,
  UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT,
];

function adminEnterpriseRoute(path: string, element: React.ReactNode, roles: UserRole[] = ENTERPRISE_ROLES) {
  return (
    <Route
      key={path}
      path={path}
      element={
        <AuthGuard>
          <AdminLayout>
            <RoleGuard allowedRoles={roles}>{element}</RoleGuard>
          </AdminLayout>
        </AuthGuard>
      }
    />
  );
}

export default function App() {
  const loadUser = useAuth((s) => s.loadUser);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    loadUser();
  }, [loadUser]);

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/setup" element={<Setup />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route
        path="/"
        element={
          <AuthGuard>
            <AdminLayout>
              <Navigate to="/dashboard" replace />
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/command-center"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <CommandCenter />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/dashboard"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN, UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER]}>
                <Dashboard />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/users"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <UsersPage />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/users/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <UserDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/merchants"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Merchants />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/merchants/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <MerchantDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/riders"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Riders />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/riders/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <RiderDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/hubs"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Hubs />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/hubs/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <HubDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/lockers"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Lockers />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pickup-shops"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <PickupShops />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/locker-bookings"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <LockerBookings />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pricing"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT]}>
                <Pricing />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/customers/wallets"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT]}>
                <CustomerWallets />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/settings"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <SettingsPage />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/automations"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Automations />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/integrations"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Integrations />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/system/integrations"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <SystemIntegrations />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/system/sandbox-outbox"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <SandboxOutbox />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/ops-today"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <OpsToday />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/sms"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <SmsOperations />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/exceptions"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.SUPPORT_MANAGER]}>
                <Exceptions />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/audit"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <AuditLog />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/reports"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <Reports />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/locations"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Locations />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/parcels"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Parcels />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/parcels/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <ParcelDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pickups"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Pickups />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pickups/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <PickupDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deliveries"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Deliveries />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deliveries/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <DeliveryDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/returns"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER]}>
                <Returns />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/returns/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER]}>
                <ReturnDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/claims"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER]}>
                <Claims />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/fleet"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR]}>
                <Fleet />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/contracts"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.SUPPORT_MANAGER]}>
                <Contracts />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pricing-governance"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.OPERATIONS_MANAGER, UserRole.SUPPORT_MANAGER]}>
                <PricingGovernance />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/manifests"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Manifests />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/manifests/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <ManifestDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/withdrawals"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <Withdrawals />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/withdrawals/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <WithdrawalDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deposits"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <Deposits />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deposits/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <DepositDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/invoices"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <Invoices />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/invoices/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <InvoiceDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/commission"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <CommissionRules />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/knowledge-base"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT]}>
                <KnowledgeBase />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/finance"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <Finance />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/finance/settlements/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <SettlementDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/finance/refunds/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <RefundDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/payments"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Payments />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/payments/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <PaymentDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/support"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT]}>
                <Support />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/support/:id"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT]}>
                <SupportTicketDetail />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/notifications"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Notifications />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/news"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <News />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/cod-pricing"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <CODPricing />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/delivery-pricing"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <DeliveryPricing />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/parcel-pricing"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER]}>
                <ParcelPricing />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/profile"
        element={
          <AuthGuard>
            <AdminLayout>
              <Profile />
            </AdminLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/attendance"
        element={
          <AuthGuard>
            <AdminLayout>
              <RoleGuard allowedRoles={[UserRole.SUPER_ADMIN, UserRole.ADMIN]}>
                <Attendance />
              </RoleGuard>
            </AdminLayout>
          </AuthGuard>
        }
      />
      {adminEnterpriseRoute('/organizations', <NetworkPage initialTab="organizations" />)}
      {adminEnterpriseRoute('/franchises', <NetworkPage initialTab="franchises" />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN, UserRole.OPERATIONS_MANAGER, UserRole.FINANCE_MANAGER])}
      {adminEnterpriseRoute('/branches', <NetworkPage initialTab="branches" />)}
      {adminEnterpriseRoute('/transfers', <NetworkPage initialTab="transfers" />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN, UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.OPERATIONS_MANAGER])}
      {adminEnterpriseRoute('/access', <AccessPage />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN])}
      {adminEnterpriseRoute('/cod-reconciliation', <CodReconPage />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.OPERATIONS_MANAGER, UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER])}
      {adminEnterpriseRoute('/workforce', <WorkforcePage />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN, UserRole.BRANCH_MANAGER, UserRole.OPERATIONS_MANAGER, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT])}
      {adminEnterpriseRoute('/risk', <RiskPage />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.OPERATIONS_MANAGER, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER])}
      {adminEnterpriseRoute('/inventory', <InventoryPage />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.FRANCHISE_ADMIN, UserRole.BRANCH_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.OPERATIONS_MANAGER, UserRole.FINANCE_MANAGER])}
      {adminEnterpriseRoute('/pricing-ext', <PricingExtPage />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.FINANCE_MANAGER, UserRole.FINANCE_AGENT, UserRole.OPERATIONS_MANAGER])}
      {adminEnterpriseRoute('/logistics-tools', <LogisticsToolsPage />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.OPERATIONS_MANAGER, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR, UserRole.SUPPORT_MANAGER, UserRole.SUPPORT_AGENT, UserRole.FINANCE_MANAGER])}
      {adminEnterpriseRoute('/developer', <DeveloperPage />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN])}
      {adminEnterpriseRoute('/system-ops', <SystemOpsPage />, [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.ORGANIZATION_ADMIN, UserRole.OPERATIONS_MANAGER])}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
