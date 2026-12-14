'use client';
import React, { useState, useRef, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { cn } from '@crosscart/utils';
import {
  Bell, LogOut, Menu, X, ChevronLeft, ChevronRight,
} from 'lucide-react';
import { useAuth } from '@crosscart/auth';
import { notificationsApi } from '@crosscart/api-client';
import { useQuery } from '@tanstack/react-query';
import { Avatar } from '../primitives/avatar';
import { Badge } from '../primitives/badge';
import { ThemeToggle } from '../theme';
import { LanguageToggle, useI18n } from '../i18n';

interface SidebarItemProps {
  icon: React.ReactNode;
  label: string;
  to: string;
  badge?: number;
  exact?: boolean;
  onClick?: () => void;
}

export const SidebarItem = ({ icon, label, to, badge, exact, onClick }: SidebarItemProps) => {
  const location = useLocation();
  const { t } = useI18n();
  const isActive = exact ? location.pathname === to : location.pathname.startsWith(to);

  return (
    <NavLink
      to={to}
      onClick={onClick}
      className={({ isActive: linkActive }) => cn(
        'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors',
        (exact ? location.pathname === to : linkActive || location.pathname.startsWith(to))
          ? 'bg-primary/10 text-primary'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground',
      )}
    >
      <span className="flex-shrink-0 w-5 h-5">{icon}</span>
      <span className="flex-1 truncate">{t(label)}</span>
      {badge ? <Badge variant="blue">{badge}</Badge> : null}
    </NavLink>
  );
};

interface SidebarSection {
  label: string;
  items: SidebarItemProps[];
}

interface SidebarProps {
  sections: SidebarSection[];
  appName?: string;
  appLogo?: React.ReactNode;
  collapsed?: boolean;
  mobileOpen?: boolean;
  onToggleCollapse?: () => void;
  onMobileClose?: () => void;
  profilePath?: string;
}

export const Sidebar = ({ sections, appName = 'Cross Cart', appLogo, collapsed, mobileOpen, onToggleCollapse, onMobileClose, profilePath }: SidebarProps) => {
  const user = useAuth((s) => s.user);

  const renderContent = (isMobile: boolean) => (
    <>
      <div className="flex items-center justify-between h-16 px-4 border-b border-border">
        <div className="flex min-w-0 items-center gap-3">
          {collapsed ? (
            appLogo || <img src="/logo-mark.png" alt="Cross Cart" className="h-8 w-8 shrink-0 object-contain" />
          ) : (
            <div className="flex min-w-0 flex-col">
              {appLogo || (
                <img
                  src="/LOGO_TYPE_MAIN.png"
                  alt="Cross Cart"
                  className="h-7 w-auto max-w-[150px] object-contain object-left"
                />
              )}
              <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {appName}
              </span>
            </div>
          )}
        </div>
        {isMobile ? (
          <button onClick={onMobileClose} aria-label="Close navigation" className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground">
            <X className="h-4 w-4" />
          </button>
        ) : (
          <button onClick={onToggleCollapse} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="p-1.5 rounded-lg hover:bg-accent text-muted-foreground">
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-6">
        {sections.map((section, i) => (
          <div key={i}>
            {!collapsed && <p className="px-3 mb-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">{section.label}</p>}
            <div className="space-y-1">
              {section.items.map((item, j) => (
                <SidebarItem key={j} {...item} onClick={isMobile ? onMobileClose : undefined} />
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-border">
        {user && (
          profilePath ? (
            <NavLink
              to={profilePath}
              onClick={isMobile ? onMobileClose : undefined}
              className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-accent"
            >
              <Avatar src={user.avatarUrl} fallback={user.fullName} size="sm" />
              {!collapsed && (
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{user.fullName}</p>
                  <p className="text-xs text-muted-foreground truncate capitalize">{user.role?.toLowerCase()}</p>
                </div>
              )}
            </NavLink>
          ) : (
            <div className="flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-accent cursor-pointer">
              <Avatar src={user.avatarUrl} fallback={user.fullName} size="sm" />
              {!collapsed && (
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">{user.fullName}</p>
                  <p className="text-xs text-muted-foreground truncate capitalize">{user.role?.toLowerCase()}</p>
                </div>
              )}
            </div>
          )
        )}
      </div>
    </>
  );

  return (
    <>
      <aside
        className={cn(
          'hidden lg:flex fixed left-0 top-0 h-full bg-card border-r border-border flex-col transition-all duration-300 z-40',
          collapsed ? 'w-[72px]' : 'w-[280px]',
        )}
      >
        {renderContent(false)}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 bg-black/50 z-40 lg:hidden" onClick={onMobileClose} />
      )}

      <aside
        className={cn(
          'lg:hidden fixed left-0 top-0 h-full bg-card border-r border-border flex-col transition-transform duration-300 z-50',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
          'w-[280px] flex',
        )}
      >
        {renderContent(true)}
      </aside>
    </>
  );
};

interface HeaderProps {
  title?: string;
  actions?: React.ReactNode;
  search?: React.ReactNode;
  onMenuToggle?: () => void;
  notificationsPath?: string;
  profilePath?: string;
  settingsPath?: string;
}

/** Local unread-count poll — kept here so @crosscart/ui does not depend on
 * @crosscart/hooks (hooks depends on ui for toasts; a cycle breaks turbo). */
function useUnreadCount() {
  return useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: () => notificationsApi.unreadCount(),
    refetchInterval: 30000,
  });
}

/** Minimal shadcn-style dropdown menu (Radix-free to keep the bundle small). */
function HeaderDropdown({ trigger, children, align = 'end' }: { trigger: React.ReactNode; children: React.ReactNode; align?: 'start' | 'end' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((v) => !v)} className="flex items-center outline-none">
        {trigger}
      </button>
      {open && (
        <div
          className={cn(
            'absolute top-full z-50 mt-2 min-w-[10rem] overflow-hidden rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg',
            align === 'end' ? 'right-0' : 'left-0',
          )}
          role="menu"
          onClick={() => setOpen(false)}
        >
          {children}
        </div>
      )}
    </div>
  );
}

const menuItemCls = 'w-full cursor-pointer select-none rounded-lg px-2 py-1.5 text-left text-sm outline-none transition-colors hover:bg-accent hover:text-accent-foreground';

export const Header = ({ title, actions, search, onMenuToggle, notificationsPath, profilePath, settingsPath }: HeaderProps) => {
  const unreadCount = useUnreadCount();
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();
  const { t } = useI18n();

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-6">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <button onClick={onMenuToggle} aria-label="Open navigation" className="lg:hidden shrink-0 rounded-lg p-2 hover:bg-accent">
          <Menu className="h-5 w-5" />
        </button>
        {title && <h1 className="truncate text-base font-semibold text-foreground sm:text-xl">{t(title)}</h1>}
        {search ? <div className="hidden min-w-0 flex-1 px-2 md:block">{search}</div> : null}
      </div>
      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {actions}
        <ThemeToggle />
        <LanguageToggle />
        <HeaderDropdown
          trigger={
            <span className="relative block p-2 rounded-lg hover:bg-accent" aria-label="Notifications">
              <Bell className="h-5 w-5 text-muted-foreground" />
              {unreadCount.data?.count ? (
                <span className="absolute -top-0.5 -right-0.5 bg-destructive text-destructive-foreground text-[10px] rounded-full w-4 h-4 flex items-center justify-center">
                  {unreadCount.data.count > 9 ? '9+' : unreadCount.data.count}
                </span>
              ) : null}
            </span>
          }
        >
          <button className={menuItemCls} role="menuitem" onClick={() => notificationsPath && navigate(notificationsPath)}>
            {t('View All')}
          </button>
        </HeaderDropdown>
        <HeaderDropdown
          trigger={<span className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-accent" aria-label="Account menu"><Avatar src={user?.avatarUrl} fallback={user?.fullName || 'U'} size="sm" /></span>}
        >
          <button className={menuItemCls} role="menuitem" onClick={() => profilePath && navigate(profilePath)}>{t('Profile')}</button>
          <button className={menuItemCls} role="menuitem" onClick={() => settingsPath && navigate(settingsPath)}>{t('Settings')}</button>
          <button className={cn(menuItemCls, 'text-destructive hover:bg-destructive/10')} role="menuitem" onClick={() => logout()}>{t('Log Out')}</button>
        </HeaderDropdown>
      </div>
    </header>
  );
};

export interface MobileNavItem {
  icon: React.ReactNode;
  label: string;
  to: string;
  exact?: boolean;
}

interface AppLayoutProps {
  children: React.ReactNode;
  sidebarSections: SidebarSection[];
  appName?: string;
  appLogo?: React.ReactNode;
  search?: React.ReactNode;
  notificationsPath?: string;
  profilePath?: string;
  settingsPath?: string;
  mobileNav?: MobileNavItem[];
}

export const AppLayout = ({ children, sidebarSections, appName, appLogo, search, notificationsPath, profilePath, settingsPath, mobileNav }: AppLayoutProps) => {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { t } = useI18n();

  return (
    <div className="min-h-screen bg-muted/40">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[200] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        {t('Skip to content')}
      </a>
      <Sidebar
        sections={sidebarSections}
        appName={appName}
        appLogo={appLogo}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onToggleCollapse={() => setCollapsed(!collapsed)}
        onMobileClose={() => setMobileOpen(false)}
        profilePath={profilePath}
      />

      <div
        className={cn(
          'transition-all duration-300',
          collapsed ? 'lg:pl-[72px]' : 'lg:pl-[280px]',
        )}
      >
        <Header
          onMenuToggle={() => setMobileOpen(!mobileOpen)}
          search={search}
          notificationsPath={notificationsPath}
          profilePath={profilePath}
          settingsPath={settingsPath}
        />
        <main id="main-content" tabIndex={-1} className={cn('p-4 sm:p-6', mobileNav?.length ? 'pb-24 lg:pb-6' : 'pb-6')}>{children}</main>
      </div>

      {mobileNav && mobileNav.length > 0 && (
        <nav aria-label="Primary" className="lg:hidden fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t border-border bg-card pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(0,0,0,0.04)]">
          {mobileNav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.exact}
              className={({ isActive }) =>
                cn(
                  'flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium transition-colors',
                  isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              <span className="[&>svg]:h-5 [&>svg]:w-5">{item.icon}</span>
              <span className="max-w-full truncate leading-none">{item.label}</span>
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
};
