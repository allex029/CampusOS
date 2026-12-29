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
  Settings,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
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
      <nav aria-label="Main navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {visibleNavItems.map(({ to, label, icon: Icon, end, showBadge }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            title={isCompact ? label : undefined}
            className={({ isActive }) =>
              cn(
                'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                isCompact && 'justify-center px-2',
                isActive
                  ? 'bg-gradient-to-r from-[#3b82f6]/20 to-[#8b5cf6]/15 text-white border border-blue-500/30'
                  : 'text-slate-400 border border-transparent hover:bg-[#17233d] hover:text-slate-100',
              )
            }
          >
            <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
            {!isCompact && <span className="truncate">{label}</span>}
            {showBadge && unreadCount > 0 && (
              <span
                aria-label={`${unreadCount} unread notifications`}
                className={cn(
                  'inline-flex min-w-5 items-center justify-center rounded-full bg-[#8b5cf6] px-1.5 py-0.5 text-[10px] font-semibold text-white',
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
    <div className="flex min-h-screen overflow-x-clip bg-[#0b1120] text-slate-100">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden md:flex md:flex-col md:border-r md:border-slate-700/40 md:bg-[#111a2e] transition-[width] duration-200 shrink-0',
          collapsed ? 'w-[72px]' : 'w-60',
        )}
      >
        <div
          className={cn(
            'flex h-16 items-center border-b border-slate-700/40 px-4',
            collapsed ? 'justify-center' : 'justify-between',
          )}
        >
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#3b82f6] to-[#8b5cf6] text-white shadow-md shadow-blue-950/50">
              <GraduationCap className="h-5 w-5" aria-hidden="true" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-white">CampusOS</p>
                <p className="truncate text-[10px] text-slate-400">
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
              className="rounded-lg p-1.5 text-slate-400 hover:bg-[#17233d] hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {renderNavLinks(collapsed)}

        <div className="border-t border-slate-700/40 p-3">
          {collapsed && (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Expand sidebar"
              aria-expanded={!collapsed}
              className="mb-2 flex w-full items-center justify-center rounded-lg py-2 text-slate-400 hover:bg-[#17233d] hover:text-white"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <div
            className={cn(
              'flex items-center gap-2.5 rounded-xl bg-[#0b1120]/70 p-2',
              collapsed && 'justify-center',
            )}
          >
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/20 text-xs font-semibold text-blue-300"
              aria-hidden="true"
            >
              {initials}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-white">{displayName}</p>
                {displaySubtitle && (
                  <p className="truncate text-[11px] text-slate-400">{displaySubtitle}</p>
                )}
              </div>
            )}
            {!collapsed && (
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                title="Sign out"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-rose-300"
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
              className="mt-2 flex w-full items-center justify-center rounded-lg py-2 text-slate-400 hover:bg-slate-800 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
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
            className="absolute inset-0 bg-slate-950/75 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside
            ref={mobileDrawerRef}
            className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col border-r border-slate-700/50 bg-[#111a2e] shadow-2xl"
          >
            <div className="flex h-16 items-center justify-between border-b border-slate-700/40 px-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#3b82f6] to-[#8b5cf6] text-white">
                  <GraduationCap className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-sm font-bold text-white">CampusOS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-[#17233d] hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {renderNavLinks(false)}
            <div className="border-t border-slate-700/40 p-3">
              <button
                type="button"
                onClick={logout}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-300 hover:bg-[#17233d] hover:text-rose-300"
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
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-700/40 bg-[#0b1120]/90 px-4 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              ref={mobileMenuBtnRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              className="rounded-lg border border-slate-700/50 bg-[#111a2e] p-2 text-slate-300 hover:text-white md:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <h1 className="truncate text-base font-semibold text-white sm:text-lg">{pageTitle}</h1>
          </div>

          <div className="flex items-center gap-2">
            {!isAdmin && (
              <NavLink
                to="/notifications"
                aria-label={
                  unreadCount > 0
                    ? `Notifications (${unreadCount} unread)`
                    : 'Notifications'
                }
                className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700/50 bg-[#111a2e] text-slate-300 hover:bg-[#17233d] hover:text-white"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#8b5cf6] px-1 text-[10px] font-semibold text-white"
                  >
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </NavLink>
            )}
            {isAdmin ? (
              <div className="hidden h-9 items-center gap-2 rounded-lg border border-slate-700/50 bg-[#111a2e] px-2.5 text-xs font-medium text-slate-200 sm:inline-flex">
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-md bg-violet-500/20 text-[10px] font-bold text-violet-300"
                  aria-hidden="true"
                >
                  {initials}
                </span>
                <span className="max-w-[120px] truncate">{displayName}</span>
              </div>
            ) : (
              <NavLink
                to="/settings"
                aria-label="Account settings"
                className="hidden h-9 items-center gap-2 rounded-lg border border-slate-700/50 bg-[#111a2e] px-2.5 text-xs font-medium text-slate-200 hover:bg-[#17233d] sm:inline-flex"
              >
                <span
                  className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-500/20 text-[10px] font-bold text-blue-300"
                  aria-hidden="true"
                >
                  {initials}
                </span>
                <span className="max-w-[120px] truncate">{displayName}</span>
              </NavLink>
            )}
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-7" tabIndex={-1}>
          <div className="mx-auto w-full max-w-7xl space-y-4">
            <VerifyEmailBanner />
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
