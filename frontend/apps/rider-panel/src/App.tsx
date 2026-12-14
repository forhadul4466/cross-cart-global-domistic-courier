import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@crosscart/auth';
import { useIsAuthenticated, useAuthLoading } from '@crosscart/hooks';
import { AppLayout, Button, Spinner, ErrorBoundary } from '@crosscart/ui';
import { UserRole } from '@crosscart/types';
import {
  LayoutDashboard, Package, ClipboardList, History, ArrowUpToLine,
  MapPin, DollarSign, BarChart3, Wallet, User, Settings, HandCoins,
  CalendarCheck2, Bell, RotateCcw,
} from 'lucide-react';
import { RIDER_ROLES, sidebarSections } from './routes';
import { LocationBroadcaster } from './components/LocationBroadcaster';
import { NotificationCenter } from './components/NotificationCenter';
import { SyncStatus } from './components/SyncStatus';

import Dashboard from './pages/Dashboard';
import MyDeliveries from './pages/MyDeliveries';
import AvailableDeliveries from './pages/AvailableDeliveries';
import DeliveryHistory from './pages/DeliveryHistory';
import DeliveryDetail from './pages/DeliveryDetail';
import MyReturns from './pages/MyReturns';
import MyPickups from './pages/MyPickups';
import AvailablePickups from './pages/AvailablePickups';
import PickupDetail from './pages/PickupDetail';
import TodayEarnings from './pages/TodayEarnings';
import EarningsHistory from './pages/EarningsHistory';
import Withdraw from './pages/Withdraw';
import CODDeposit from './pages/CODDeposit';
import CashLedger from './pages/CashLedger';
import TodayRoute from './pages/TodayRoute';
import Attendance from './pages/Attendance';
import Profile from './pages/Profile';
import SettingsPage from './pages/Settings';
import Notifications from './pages/Notifications';
import Login from './pages/Login';
import NotFound from './pages/NotFound';

const iconMap: Record<string, React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard className="h-5 w-5" />,
  Package: <Package className="h-5 w-5" />,
  ClipboardList: <ClipboardList className="h-5 w-5" />,
  History: <History className="h-5 w-5" />,
  RotateCcw: <RotateCcw className="h-5 w-5" />,
  ArrowUpToLine: <ArrowUpToLine className="h-5 w-5" />,
  MapPin: <MapPin className="h-5 w-5" />,
  DollarSign: <DollarSign className="h-5 w-5" />,
  BarChart3: <BarChart3 className="h-5 w-5" />,
  Wallet: <Wallet className="h-5 w-5" />,
  HandCoins: <HandCoins className="h-5 w-5" />,
  CalendarCheck2: <CalendarCheck2 className="h-5 w-5" />,
  Bell: <Bell className="h-5 w-5" />,
  User: <User className="h-5 w-5" />,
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
  { icon: <Package className="h-5 w-5" />, label: 'Deliveries', to: '/deliveries' },
  { icon: <ArrowUpToLine className="h-5 w-5" />, label: 'Pickups', to: '/pickups' },
  { icon: <Wallet className="h-5 w-5" />, label: 'Earnings', to: '/earnings/today' },
  { icon: <User className="h-5 w-5" />, label: 'Profile', to: '/profile' },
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
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();

  // A persisted session can briefly have a token before the profile is
  // restored; send the user back to login instead of rendering a blank page.
  if (!user) return <Navigate to="/login" replace />;

  if (!allowedRoles.includes(user.role)) {
    // Redirecting to /dashboard here would loop forever: every guarded route
    // renders this same guard. Show a terminal message instead.
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="max-w-md text-center">
          <h2 className="text-xl font-semibold text-foreground">Access denied</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            This panel is only available to riders (or an admin account supporting them). You are signed in as{' '}
            <span className="font-medium text-foreground">{user.role.replace(/_/g, ' ').toLowerCase()}</span>.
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

function RiderLayout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  return (
    <AppLayout
      sidebarSections={sidebarConfig}
      appName="Cross Cart Rider"
      notificationsPath="/notifications"
      profilePath="/profile"
      settingsPath="/settings"
      mobileNav={mobileNav}
    >
      <LocationBroadcaster />
      <NotificationCenter />
      <div className="flex justify-end px-1"><SyncStatus /></div>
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
            <RiderLayout>
              <Navigate to="/dashboard" replace />
            </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/dashboard"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <Dashboard />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/route"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <TodayRoute />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/attendance"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <Attendance />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deliveries"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <MyDeliveries />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deliveries/available"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <AvailableDeliveries />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deliveries/history"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <DeliveryHistory />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/deliveries/:id"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <DeliveryDetail />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/returns"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <MyReturns />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pickups"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <MyPickups />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pickups/available"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <AvailablePickups />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/pickups/:id"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <PickupDetail />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/earnings/today"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <TodayEarnings />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/earnings/history"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <EarningsHistory />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/earnings/withdraw"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <Withdraw />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/earnings/cod-deposit"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <CODDeposit />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/cash-ledger"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <CashLedger />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/profile"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <Profile />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/settings"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <SettingsPage />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route
        path="/notifications"
        element={
          <AuthGuard>
            <RiderLayout>
                <RoleGuard allowedRoles={RIDER_ROLES}>
                  <Notifications />
                </RoleGuard>
              </RiderLayout>
          </AuthGuard>
        }
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
