import { useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Bell,
  BookOpenText,
  CalendarClock,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  GraduationCap,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Target,
  Timer,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useTheme } from '../context/ThemeContext.jsx';
import { useNotificationsQuery } from '../hooks/useNotifications.js';
import { VerifyEmailBanner } from '../components/auth/VerifyEmailBanner.jsx';
import { cn, getInitials } from '../utils/format.js';

export const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/notes-chat', label: 'My Notes & AI Chat', icon: BookOpenText },
  { to: '/mcqs', label: 'MCQ Quiz', icon: ListChecks },
  { to: '/summaries', label: 'Summaries', icon: FileText },
  { to: '/flashcards', label: 'Flashcards', icon: Layers },
  { to: '/assignments', label: 'Assignments', icon: ClipboardCheck },
  { to: '/exams', label: 'Exam Timetable', icon: CalendarClock },
  { to: '/attendance', label: 'Attendance', icon: CheckSquare },
  { to: '/study-planner', label: 'Study Planner', icon: Timer },
  { to: '/planning', label: 'Exam Planner', icon: Target },
  { to: '/past-papers', label: 'Past Papers', icon: FileText },
  { to: '/mock-tests', label: 'Mock Tests', icon: Sparkles },
  { to: '/notifications', label: 'Notifications', icon: Bell, showBadge: true },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/admin', label: 'Admin', icon: ShieldCheck, adminOnly: true },
];

const SIDEBAR_STORAGE_KEY = 'campusos.sidebar.collapsed';
const DRAWER_FOCUSABLE =
  'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

function getPageTitle(pathname) {
  const exact = NAV_ITEMS.find((item) =>
    item.end ? pathname === item.to : pathname.startsWith(item.to),
  );
  return exact?.label || 'CampusOS';
}

export function AppLayout() {
  const location = useLocation();
  const { user, profile, logout } = useAuth();
  const { theme, palette, toggleTheme } = useTheme();
  const isAdmin = profile?.role === 'admin';
  const { data: notifData } = useNotificationsQuery(
    { page: 1, limit: 1, unreadOnly: true },
    { enabled: !isAdmin },
  );
  const unreadCount = notifData?.unreadCount ?? 0;

  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const mobileMenuBtnRef = useRef(null);
  const mobileDrawerRef = useRef(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        return;
      }
      if (event.key === 'Tab' && mobileDrawerRef.current) {
        const focusable = Array.from(
          mobileDrawerRef.current.querySelectorAll(DRAWER_FOCUSABLE),
        ).filter((el) => {
          const style = window.getComputedStyle(el);
          return style.display !== 'none' && style.visibility !== 'hidden';
        });
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = window.setTimeout(() => {
      mobileDrawerRef.current?.querySelector('button')?.focus();
    }, 0);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      mobileMenuBtnRef.current?.focus();
    };
  }, [mobileOpen]);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  const displayName = profile?.name || user?.displayName || user?.email || 'Student';
  const displaySubtitle = profile?.course || user?.email || '';
  const initials = getInitials(displayName, user?.email);
  const pageTitle = getPageTitle(location.pathname);

  const isAdminRoute =
    location.pathname === '/admin' || location.pathname.startsWith('/admin/');

  // Automatically route admins directly into the Admin Console without rendering student pages.
  if (isAdmin && !isAdminRoute) {
    return <Navigate to="/admin" replace />;
  }

  const visibleNavItems = NAV_ITEMS.filter((item) =>
    isAdmin ? Boolean(item.adminOnly) : !item.adminOnly,
  );

  function renderNavLinks(isCompact) {
    return (
      <nav
        aria-label="Main navigation"
        className="cb-scroll flex-1 space-y-1 overflow-y-auto px-3 py-4"
      >
        {visibleNavItems.map(({ to, label, icon: Icon, end, showBadge }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            title={isCompact ? label : undefined}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 rounded-full px-3.5 py-2.5 text-[13.5px] font-semibold transition-all duration-200',
                isCompact && 'justify-center px-2',
                isActive
                  ? 'bg-[var(--cb-pill)] text-[var(--cb-on-pill)] shadow-[var(--cb-shadow-lift)]'
                  : 'text-[var(--cb-muted)] hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]',
              )
            }
          >
            <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            {!isCompact && <span className="truncate">{label}</span>}
            {showBadge && unreadCount > 0 && (
              <span
                aria-label={`${unreadCount} unread notifications`}
                className={cn(
                  'inline-flex min-w-5 items-center justify-center rounded-full bg-[var(--cb-down)] px-1.5 py-0.5 text-[10px] font-bold text-white',
                  isCompact ? 'absolute right-1.5 top-1.5 h-4 min-w-4 px-1' : 'ml-auto',
                )}
              >
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
    );
  }

  return (
    <div
      data-theme={theme}
      data-palette={palette}
      className="cb cb-app relative isolate flex min-h-screen overflow-x-clip bg-[var(--cb-bg)] text-[var(--cb-text)] transition-colors duration-300"
    >
      {/* Ambient Corbel mesh background */}
      <div className="cb-mesh pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>

      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop Glass Sidebar */}
      <aside
        className={cn(
          'hidden md:sticky md:top-0 md:flex md:h-screen md:shrink-0 md:flex-col md:p-3 transition-[width] duration-200',
          collapsed ? 'w-[92px]' : 'w-[264px]',
        )}
      >
        <div className="cb-pane flex h-full flex-col overflow-hidden rounded-[26px]">
          <div
            className={cn(
              'flex h-16 items-center border-b border-[var(--cb-line)] px-4',
              collapsed ? 'justify-center' : 'justify-between',
            )}
          >
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[13px] bg-[var(--cb-pill)] text-[var(--cb-on-pill)] shadow-md">
                <GraduationCap className="h-5 w-5" aria-hidden="true" />
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-bold tracking-[-0.02em] text-[var(--cb-text)]">
                    CampusOS
                  </p>
                  <p className="cb-faint truncate text-[11px]">
                    {isAdmin ? 'Admin Console' : 'Student Workspace'}
                  </p>
                </div>
              )}
            </div>
            {!collapsed && (
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label="Collapse sidebar"
                aria-expanded={!collapsed}
                className="cb-muted cursor-pointer rounded-full p-1.5 hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          {renderNavLinks(collapsed)}

          <div className="border-t border-[var(--cb-line)] p-3">
            {collapsed && (
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label="Expand sidebar"
                aria-expanded={!collapsed}
                className="cb-muted mb-2 flex w-full cursor-pointer items-center justify-center rounded-full py-2 hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <div
              className={cn(
                'cb-well flex items-center gap-2.5 rounded-[18px] p-2',
                collapsed && 'justify-center',
              )}
            >
              <div
                className="cb-av h-8 w-8 shrink-0 text-xs"
                style={{ '--h': '206' }}
                aria-hidden="true"
              >
                {initials}
              </div>
              {!collapsed && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-[var(--cb-text)]">
                    {displayName}
                  </p>
                  {displaySubtitle && (
                    <p className="cb-faint truncate text-[11px]">{displaySubtitle}</p>
                  )}
                </div>
              )}
              {!collapsed && (
                <button
                  type="button"
                  onClick={logout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="cb-muted cursor-pointer rounded-full p-1.5 hover:bg-[var(--cb-surface-2)] hover:text-[var(--cb-down)]"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>
            {collapsed && (
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                title="Sign out"
                className="cb-muted mt-2 flex w-full cursor-pointer items-center justify-center rounded-full py-2 hover:bg-[var(--cb-well)] hover:text-[var(--cb-down)]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          id="mobile-nav-drawer"
          className="fixed inset-0 z-50 md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="absolute inset-0 bg-slate-950/65 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            ref={mobileDrawerRef}
            className="cb-float relative z-10 flex h-full w-72 max-w-[82vw] flex-col text-[var(--cb-text)]"
          >
            <div className="flex h-16 items-center justify-between border-b border-[var(--cb-line)] px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-[13px] bg-[var(--cb-pill)] text-[var(--cb-on-pill)]">
                  <GraduationCap className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-sm font-bold">CampusOS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="cb-muted cursor-pointer rounded-full p-1.5 hover:bg-[var(--cb-well)] hover:text-[var(--cb-text)]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {renderNavLinks(false)}
            <div className="border-t border-[var(--cb-line)] p-3">
              <button
                type="button"
                onClick={logout}
                className="cb-muted flex w-full cursor-pointer items-center gap-2.5 rounded-full px-3 py-2.5 text-sm font-semibold hover:bg-[var(--cb-well)] hover:text-[var(--cb-down)]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 px-4 pt-3 sm:px-6">
          <div className="cb-pane flex h-14 items-center justify-between gap-3 rounded-full px-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <button
                ref={mobileMenuBtnRef}
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open navigation menu"
                aria-expanded={mobileOpen}
                aria-controls="mobile-nav-drawer"
                className="cb-well cursor-pointer rounded-full p-2 text-[var(--cb-text)] md:hidden"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
              <h1 className="truncate text-[16px] font-bold tracking-[-0.02em] text-[var(--cb-text)] sm:text-[18px]">
                {pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => toggleTheme(e.currentTarget)}
                aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
                className="cb-well flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[var(--cb-text)] transition-colors hover:bg-[var(--cb-glass-3)]"
              >
                {theme === 'dark' ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>

              {!isAdmin && (
                <NavLink
                  to="/notifications"
                  aria-label={
                    unreadCount > 0
                      ? `Notifications (${unreadCount} unread)`
                      : 'Notifications'
                  }
                  className="cb-well relative flex h-9 w-9 items-center justify-center rounded-full text-[var(--cb-text)] transition-colors hover:bg-[var(--cb-glass-3)]"
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--cb-down)] px-1 text-[10px] font-bold text-white"
                    >
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </NavLink>
              )}

              {isAdmin ? (
                <div className="cb-well hidden h-9 items-center gap-2 rounded-full pl-1.5 pr-3 text-xs font-semibold text-[var(--cb-text)] sm:inline-flex">
                  <span className="cb-av h-6 w-6 text-[10px]" style={{ '--h': '260' }} aria-hidden="true">
                    {initials}
                  </span>
                  <span className="max-w-[120px] truncate">{displayName}</span>
                </div>
              ) : (
                <NavLink
                  to="/settings"
                  aria-label="Account settings"
                  className="cb-well hidden h-9 items-center gap-2 rounded-full pl-1.5 pr-3 text-xs font-semibold text-[var(--cb-text)] transition-colors hover:bg-[var(--cb-glass-3)] sm:inline-flex"
                >
                  <span className="cb-av h-6 w-6 text-[10px]" style={{ '--h': '206' }} aria-hidden="true">
                    {initials}
                  </span>
                  <span className="max-w-[120px] truncate">{displayName}</span>
                </NavLink>
              )}
            </div>
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-7" tabIndex={-1}>
          <div className="mx-auto w-full max-w-[1440px] space-y-4">
            <VerifyEmailBanner />
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
