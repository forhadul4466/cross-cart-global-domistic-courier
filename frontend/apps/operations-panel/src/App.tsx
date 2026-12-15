import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@crosscart/auth';
import { useIsAuthenticated, useAuthLoading } from '@crosscart/hooks';
import { AppLayout, Spinner, Button, ErrorBoundary, SelfProfilePage, NetworkPage, LogisticsToolsPage, InventoryPage, RiskPage } from '@crosscart/ui';
import { UserRole } from '@crosscart/types';
import {
  LayoutDashboard, Package, Truck, ScanLine,
  CalendarPlus, MapPin, ListOrdered, FileText, History, Settings,
  RotateCcw, RefreshCw, CalendarCheck2, ArrowLeftRight, Wrench, Boxes, Gauge,
} from 'lucide-react';
import { sidebarSections } from './routes';

import Dashboard from './pages/Dashboard';
import Parcels from './pages/Parcels';
import ParcelDetail from './pages/ParcelDetail';
import ScanParcels from './pages/ScanParcels';
import Pickups from './pages/Pickups';
import SchedulePickup from './pages/SchedulePickup';
import ActiveDeliveries from './pages/ActiveDeliveries';
import DeliveryQueue from './pages/DeliveryQueue';
import Manifests from './pages/Manifests';
import ManifestHistory from './pages/ManifestHistory';
import Returns from './pages/Returns';
import ReturnProcessing from './pages/ReturnProcessing';
import Attendance from './pages/Attendance';
import Security from './pages/Security';
import Login from './pages/Login';
import NotFound from './pages/NotFound';

const iconMap: Record<string, React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard className="h-5 w-5" />,
  Package: <Package className="h-5 w-5" />,
  Truck: <Truck className="h-5 w-5" />,
  ScanLine: <ScanLine className="h-5 w-5" />,
  CalendarPlus: <CalendarPlus className="h-5 w-5" />,
  MapPin: <MapPin className="h-5 w-5" />,
  ListOrdered: <ListOrdered className="h-5 w-5" />,
  FileText: <FileText className="h-5 w-5" />,
  History: <History className="h-5 w-5" />,
  RotateCcw: <RotateCcw className="h-5 w-5" />,
  RefreshCw: <RefreshCw className="h-5 w-5" />,
  CalendarCheck2: <CalendarCheck2 className="h-5 w-5" />,
  Settings: <Settings className="h-5 w-5" />,
  ArrowLeftRight: <ArrowLeftRight className="h-5 w-5" />,
  Wrench: <Wrench className="h-5 w-5" />,
  Boxes: <Boxes className="h-5 w-5" />,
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
  { icon: <Package className="h-5 w-5" />, label: 'Parcels', to: '/parcels' },
  { icon: <ScanLine className="h-5 w-5" />, label: 'Scan', to: '/scan' },
  { icon: <Truck className="h-5 w-5" />, label: 'Pickups', to: '/pickups' },
  { icon: <MapPin className="h-5 w-5" />, label: 'Deliveries', to: '/deliveries' },
];

const OPERATIONS_ROLES = [UserRole.SUPER_ADMIN, UserRole.ADMIN, UserRole.HUB_MANAGER, UserRole.HUB_OPERATOR];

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

function RoleGuard({ children }: { children: React.ReactNode }) {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();

  if (!user) return null;

  if (!OPERATIONS_ROLES.includes(user.role)) {
    // Redirecting to /dashboard here would loop forever: every guarded route
    // renders this same guard. Show a terminal message instead.
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="max-w-md text-center">
          <h2 className="text-xl font-semibold text-foreground">Access denied</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            This panel is only available to operations staff (admin, hub manager
            or hub operator). Sign in with an operations account to continue.
          </p>
          <Button
            variant="primary"
            className="mt-5"
            onClick={async () => {
              await logout();
              navigate('/login', { replace: true });
            }}
          >
            Sign in with another account
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

function opsRoute(path: string, element: React.ReactNode) {
  return (
    <Route
      key={path}
      path={path}
      element={
        <AuthGuard>
          <OpsLayout>
            <RoleGuard>{element}</RoleGuard>
          </OpsLayout>
        </AuthGuard>
      }
    />
  );
}

function OpsLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  return (
    <AppLayout sidebarSections={sidebarConfig} appName="Cross Cart Operations" mobileNav={mobileNav} profilePath="/profile">
      <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
    </AppLayout>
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
            <OpsLayout>
              <Navigate to="/dashboard" replace />
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/profile"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <SelfProfilePage subtitle="Update your operations account details and password." />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/dashboard"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <Dashboard />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/parcels"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <Parcels />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/parcels/:id"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <ParcelDetail />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/scan"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <ScanParcels />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pickups"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <Pickups />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pickups/schedule"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <SchedulePickup />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deliveries"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <ActiveDeliveries />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deliveries/queue"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <DeliveryQueue />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/manifests"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <Manifests />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/manifests/history"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <ManifestHistory />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/returns"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <Returns />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/returns/processing"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <ReturnProcessing />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/attendance"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <Attendance />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/security"
        element={
          <AuthGuard>
            <OpsLayout>
              <RoleGuard>
                <Security />
              </RoleGuard>
            </OpsLayout>
          </AuthGuard>
        }
      />
      {opsRoute('/transfers', <NetworkPage initialTab="transfers" />)}
      {opsRoute('/logistics-tools', <LogisticsToolsPage />)}
      {opsRoute('/inventory', <InventoryPage />)}
      {opsRoute('/risk', <RiskPage />)}
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
