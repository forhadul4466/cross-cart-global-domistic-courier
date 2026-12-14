import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@crosscart/auth';
import { useIsAuthenticated, useAuthLoading } from '@crosscart/hooks';
import { AppLayout, Spinner, ErrorBoundary, SelfProfilePage } from '@crosscart/ui';
import { UserRole } from '@crosscart/types';
import {
  LayoutDashboard, ScanLine, PackageCheck, Boxes, ClipboardList, History, Users, Settings,
} from 'lucide-react';
import { sidebarSections, SHOP_ROLES, SHOP_MANAGER_ROLES } from './routes';

import Dashboard from './pages/Dashboard';
import Intake from './pages/Intake';
import Collect from './pages/Collect';
import Stock from './pages/Stock';
import Collections from './pages/Collections';
import Scans from './pages/Scans';
import Staff from './pages/Staff';
import ShopSettings from './pages/ShopSettings';
import Login from './pages/Login';
import NotFound from './pages/NotFound';

const iconMap: Record<string, React.ReactNode> = {
  LayoutDashboard: <LayoutDashboard className="h-5 w-5" />,
  ScanLine: <ScanLine className="h-5 w-5" />,
  PackageCheck: <PackageCheck className="h-5 w-5" />,
  Boxes: <Boxes className="h-5 w-5" />,
  ClipboardList: <ClipboardList className="h-5 w-5" />,
  History: <History className="h-5 w-5" />,
  Users: <Users className="h-5 w-5" />,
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
  { icon: <ScanLine className="h-5 w-5" />, label: 'Receive', to: '/intake' },
  { icon: <PackageCheck className="h-5 w-5" />, label: 'Hand Over', to: '/collect' },
  { icon: <Boxes className="h-5 w-5" />, label: 'Stock', to: '/stock' },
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
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <h2 className="text-xl font-semibold text-foreground">Not available for your role</h2>
      <p className="text-sm text-muted-foreground mt-1 max-w-md">
        Your account does not have access to this section. Contact an administrator if you believe this is a mistake.
      </p>
    </div>
  );
}

function ShopLayout({ children }: { children: React.ReactNode }) {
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
    <AppLayout sidebarSections={sections} appName="Pickup Shop" mobileNav={nav} profilePath="/profile">
      <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
    </AppLayout>
  );
}

function Protected({ roles, children }: { roles: UserRole[]; children: React.ReactNode }) {
  return (
    <AuthGuard>
      <ShopLayout>
        <RoleGuard allowedRoles={roles}>{children}</RoleGuard>
      </ShopLayout>
    </AuthGuard>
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
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/dashboard" element={<Protected roles={SHOP_ROLES}><Dashboard /></Protected>} />
      <Route path="/intake" element={<Protected roles={SHOP_ROLES}><Intake /></Protected>} />
      <Route path="/collect" element={<Protected roles={SHOP_ROLES}><Collect /></Protected>} />
      <Route path="/stock" element={<Protected roles={SHOP_ROLES}><Stock /></Protected>} />
      <Route path="/collections" element={<Protected roles={SHOP_ROLES}><Collections /></Protected>} />
      <Route path="/scans" element={<Protected roles={SHOP_ROLES}><Scans /></Protected>} />
      <Route path="/staff" element={<Protected roles={SHOP_ROLES}><Staff /></Protected>} />
      <Route path="/settings" element={<Protected roles={SHOP_MANAGER_ROLES}><ShopSettings /></Protected>} />
      <Route
        path="/profile"
        element={(
          <Protected roles={SHOP_ROLES}>
            <SelfProfilePage subtitle="Update your shop account details and password." />
          </Protected>
        )}
      />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
