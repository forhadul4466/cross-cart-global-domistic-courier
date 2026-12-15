import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@crosscart/auth';
import { useIsAuthenticated, useAuthLoading } from '@crosscart/hooks';
import { AppLayout, Spinner, SelfProfilePage, NetworkPage, LogisticsToolsPage } from '@crosscart/ui';
import { UserRole } from '@crosscart/types';
import {
  LayoutDashboard, ScanLine, ArrowDownToLine, ArrowUpFromLine, Package,
  FilePlus, FileText, ArrowDownToDot, ArrowUpFromDot, BarChart3, Bike, RotateCcw, Building2,
  Wallet, PackageSearch, History, Truck, Bell, Settings, CalendarCheck2, AlertTriangle,
} from 'lucide-react';
import { sidebarSections, protectedRoutes } from './routes';
import { HUB_STAFF, hasRole } from './lib/roles';
import HubSwitcher from './components/HubSwitcher';

import Dashboard from './pages/Dashboard';
import ScanParcels from './pages/ScanParcels';
import IncomingParcels from './pages/IncomingParcels';
import OutgoingParcels from './pages/OutgoingParcels';
import Inventory from './pages/Inventory';
import Returns from './pages/Returns';
import Exceptions from './pages/Exceptions';
import CreateManifest from './pages/CreateManifest';
import Manifests from './pages/Manifests';
import IncomingTransfers from './pages/IncomingTransfers';
import OutgoingTransfers from './pages/OutgoingTransfers';
import DockBoard from './pages/DockBoard';
import Riders from './pages/Riders';
import Attendance from './pages/Attendance';
import HubInfo from './pages/HubInfo';
import HubReports from './pages/HubReports';
import CodSummary from './pages/CodSummary';
import Deliveries from './pages/Deliveries';
import AuditLogs from './pages/AuditLogs';
import Pickups from './pages/Pickups';
import HubBookings from './pages/HubBookings';
import Notifications from './pages/Notifications';
import Login from './pages/Login';
import Security from './pages/Security';
import NotFound from './pages/NotFound';

const iconMap: Record<string, React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard className="h-5 w-5" />,
  ScanLine: <ScanLine className="h-5 w-5" />,
  ArrowDownToLine: <ArrowDownToLine className="h-5 w-5" />,
  ArrowUpFromLine: <ArrowUpFromLine className="h-5 w-5" />,
  Package: <Package className="h-5 w-5" />,
  RotateCcw: <RotateCcw className="h-5 w-5" />,
  FilePlus: <FilePlus className="h-5 w-5" />,
  FileText: <FileText className="h-5 w-5" />,
  ArrowDownToDot: <ArrowDownToDot className="h-5 w-5" />,
  ArrowUpFromDot: <ArrowUpFromDot className="h-5 w-5" />,
  BarChart3: <BarChart3 className="h-5 w-5" />,
  Wallet: <Wallet className="h-5 w-5" />,
  PackageSearch: <PackageSearch className="h-5 w-5" />,
  History: <History className="h-5 w-5" />,
  Truck: <Truck className="h-5 w-5" />,
  CalendarCheck2: <CalendarCheck2 className="h-5 w-5" />,
  AlertTriangle: <AlertTriangle className="h-5 w-5" />,
  Bell: <Bell className="h-5 w-5" />,
  Bike: <Bike className="h-5 w-5" />,
  Building2: <Building2 className="h-5 w-5" />,
  Settings: <Settings className="h-5 w-5" />,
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
  { icon: <ScanLine className="h-5 w-5" />, label: 'Scan', to: '/scan' },
  { icon: <ArrowDownToLine className="h-5 w-5" />, label: 'Incoming', to: '/incoming' },
  { icon: <Package className="h-5 w-5" />, label: 'Inventory', to: '/inventory' },
  { icon: <FileText className="h-5 w-5" />, label: 'Manifests', to: '/manifests' },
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

function hubEnterpriseRoute(path: string, element: React.ReactNode) {
  return (
    <Route
      key={path}
      path={path}
      element={
        <AuthGuard>
          <HubLayout>
            <RoleGuard allowedRoles={HUB_STAFF}>{element}</RoleGuard>
          </HubLayout>
        </AuthGuard>
      }
    />
  );
}

function HubLayout({ children }: { children: React.ReactNode }) {
  const user = useAuth((s) => s.user);

  const sections = React.useMemo(
    () =>
      sidebarConfig
        .map((section) => ({
          ...section,
          items: section.items.filter((item) => {
            const route = protectedRoutes.find((r) => r.path === item.to);
            return !route?.roles || hasRole(user, route.roles);
          }),
        }))
        .filter((section) => section.items.length > 0),
    [user],
  );

  return (
    <AppLayout sidebarSections={sections} appName="Cross Cart Hub" mobileNav={mobileNav} profilePath="/profile">
      <HubSwitcher />
      {children}
    </AppLayout>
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
      <Route
        path="/"
        element={
          <AuthGuard>
            <HubLayout>
              <Navigate to="/dashboard" replace />
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/profile"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <SelfProfilePage subtitle="Update your hub account details and password." />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/dashboard"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Dashboard />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/scan"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <ScanParcels />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/incoming"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <IncomingParcels />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/outgoing"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <OutgoingParcels />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/inventory"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Inventory />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/returns"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Returns />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/manifests/create"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <CreateManifest />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/manifests"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Manifests />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/dock"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <DockBoard />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/transfers/incoming"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <IncomingTransfers />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/transfers/outgoing"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <OutgoingTransfers />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/reports"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <HubReports />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/finance"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <CodSummary />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deliveries"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Deliveries />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/audit"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <AuditLogs />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pickups"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Pickups />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/exceptions"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Exceptions />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/bookings"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <HubBookings />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/notifications"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Notifications />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/riders"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Riders />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/attendance"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Attendance />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/hub-info"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <HubInfo />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/security"
        element={
          <AuthGuard>
            <HubLayout>
              <RoleGuard allowedRoles={HUB_STAFF}>
                <Security />
              </RoleGuard>
            </HubLayout>
          </AuthGuard>
        }
      />
      {hubEnterpriseRoute('/transfers', <NetworkPage initialTab="transfers" />)}
      {hubEnterpriseRoute('/hub-ops', <LogisticsToolsPage initialTab="hub" />)}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
