import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  CircleUser,
  Globe,
  LogOut,
  Menu,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { useToast } from '../../context/ToastContext';
import { useNotifications } from '../../hooks/useNotifications';
import { formatDateTime, initials } from '../../lib/format';
import { getErrorMessage } from '../../lib/api';
import { cn } from '../../lib/utils';
import { Badge, EmptyState, Spinner } from '../ui';
import { NAV_SECTIONS } from './navigation';
import type { Languages } from '../../i18n/messages';

/* -------------------------------------------------------------------------- */
/* Sidebar                                                                     */
/* -------------------------------------------------------------------------- */

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { can, canAny } = useAuth();
  const { t } = useLanguage();

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-3 border-b border-surface-border px-5">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-lg font-bold text-white">
          +
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-800">{t('app.name')}</p>
          <p className="truncate text-xs text-slate-400">{t('app.shortName')}</p>
        </div>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto p-3">
        {NAV_SECTIONS.map((section) => {
          const items = section.items.filter(
            (item) => can('*') || canAny(item.permissions),
          );
          if (items.length === 0) return null;
          return (
            <div key={section.labelKey}>
              <p className="px-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                {t(section.labelKey)}
              </p>
              <ul className="space-y-1">
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.to}>
                      <NavLink
                        to={item.to}
                        end={item.end}
                        onClick={onNavigate}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition',
                            isActive
                              ? 'bg-brand-50 text-brand-700'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-800',
                          )
                        }
                      >
                        <Icon className="h-5 w-5 shrink-0" />
                        <span className="truncate">{t(item.labelKey)}</span>
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-surface-border p-3 text-xs text-slate-400">
        <p>{t('app.shortName')}</p>
        <p>v0.1.0</p>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Notifications                                                               */
/* -------------------------------------------------------------------------- */

function NotificationBell() {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { notifications, unread, isLoading, error, refetch, markRead, markAllRead } = useNotifications({
    pageSize: 8,
  });

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="relative flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
        aria-label={t('notifications.title')}
      >
        <Bell className="h-5 w-5" />
        {unread > 0 ? (
          <span className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-danger-500 px-1 text-[10px] font-bold text-white">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute end-0 z-40 mt-2 w-80 overflow-hidden rounded-2xl border border-surface-border bg-white shadow-pop">
          <div className="flex items-center justify-between border-b border-surface-border px-4 py-3">
            <span className="text-sm font-semibold text-slate-800">{t('notifications.title')}</span>
            <button
              type="button"
              className="text-xs text-brand-600 hover:underline disabled:opacity-50"
              onClick={() => markAllRead.mutate()}
              disabled={markAllRead.isPending || unread === 0}
            >
              {t('action.markAllRead')}
            </button>
          </div>

          <div className="max-h-80 overflow-y-auto">
            {isLoading ? (
              <div className="flex justify-center py-8">
                <Spinner />
              </div>
            ) : error ? (
              <div className="px-4 py-8 text-center text-sm text-danger-700">
                <p>{getErrorMessage(error)}</p>
                <button type="button" className="mt-2 text-brand-600 hover:underline" onClick={() => refetch()}>
                  {t('action.retry')}
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <EmptyState title={t('notifications.empty')} />
            ) : (
              <ul className="divide-y divide-surface-border">
                {notifications.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!item.isRead) markRead.mutate(item.id);
                      }}
                      className={cn(
                        'flex w-full flex-col gap-1 px-4 py-3 text-start hover:bg-surface-muted/50',
                        !item.isRead && 'bg-brand-50/40',
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-slate-800">{item.title}</span>
                        {!item.isRead ? <Badge tone="brand">{t('notifications.unread')}</Badge> : null}
                      </span>
                      {item.body ? <span className="line-clamp-2 text-xs text-slate-500">{item.body}</span> : null}
                      <span className="text-[11px] text-slate-400">{formatDateTime(item.createdAt)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* User menu                                                                   */
/* -------------------------------------------------------------------------- */

function UserMenu() {
  const { user, logout, logoutEverywhere } = useAuth();
  const { t } = useLanguage();
  const toast = useToast();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  async function handleLogout(everywhere: boolean) {
    setBusy(true);
    try {
      if (everywhere) await logoutEverywhere();
      else await logout();
      navigate('/login', { replace: true });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-2 rounded-xl px-2 py-1.5 text-start hover:bg-slate-100"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-700">
          {initials(user?.fullName ?? '')}
        </span>
        <span className="hidden min-w-0 flex-col sm:flex">
          <span className="truncate text-sm font-medium text-slate-800">{user?.fullName}</span>
          <span className="truncate text-xs text-slate-400">{user?.role.label}</span>
        </span>
        <ChevronDown className="h-4 w-4 text-slate-400" />
      </button>

      {open ? (
        <div className="absolute end-0 z-40 mt-2 w-56 overflow-hidden rounded-2xl border border-surface-border bg-white py-1 shadow-pop">
          <div className="border-b border-surface-border px-4 py-2">
            <p className="truncate text-sm font-medium text-slate-800">{user?.fullName}</p>
            <p className="truncate text-xs text-slate-400">@{user?.username}</p>
          </div>
          <button
            type="button"
            className="flex w-full items-center gap-2 px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
            onClick={() => {
              setOpen(false);
              navigate('/profile');
            }}
          >
            <CircleUser className="h-4 w-4" />
            {t('nav.profile')}
          </button>
          <button
            type="button"
            disabled={busy}
            className="flex w-full items-center gap-2 px-4 py-2 text-sm text-slate-600 hover:bg-slate-100 disabled:opacity-50"
            onClick={() => handleLogout(false)}
          >
            <LogOut className="h-4 w-4" />
            {t('action.logout')}
          </button>
          <button
            type="button"
            disabled={busy}
            className="flex w-full items-center gap-2 px-4 py-2 text-sm text-danger-600 hover:bg-danger-50 disabled:opacity-50"
            onClick={() => handleLogout(true)}
          >
            <LogOut className="h-4 w-4" />
            {t('profile.revokeAll')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Language switcher                                                           */
/* -------------------------------------------------------------------------- */

function LanguageSwitcher() {
  const { language, setLanguage, availableLanguages } = useLanguage();

  return (
    <label className="relative flex items-center gap-1 rounded-xl px-2 py-1.5 text-slate-500 hover:bg-slate-100">
      <Globe className="h-5 w-5" />
      <select
        value={language}
        onChange={(event) => setLanguage(event.target.value as Languages)}
        className="cursor-pointer appearance-none bg-transparent pe-4 text-sm text-slate-600 focus:outline-none"
        aria-label="Language"
      >
        {availableLanguages.map((option) => (
          <option key={option.code} value={option.code}>
            {option.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute end-1 h-3.5 w-3.5 text-slate-400" />
    </label>
  );
}

/* -------------------------------------------------------------------------- */
/* AppLayout                                                                   */
/* -------------------------------------------------------------------------- */

export function AppLayout() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  function handleSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const term = search.trim();
    if (!term) return;
    navigate(`/patients?search=${encodeURIComponent(term)}`);
  }

  return (
    <div className="flex min-h-screen bg-surface-muted">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-e border-surface-border bg-surface lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile sidebar */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} aria-hidden />
          <div className="absolute inset-y-0 start-0 w-64 bg-surface shadow-pop">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="absolute end-2 top-2 rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              aria-label={t('action.close')}
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent onNavigate={() => setMobileOpen(false)} />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-surface-border bg-surface px-3 sm:px-5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label={t('action.search')}
          >
            <Menu className="h-5 w-5" />
          </button>

          <form onSubmit={handleSearchSubmit} className="relative hidden max-w-md flex-1 md:block">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('action.searchPlaceholder')}
              className="input ps-9"
              aria-label={t('action.search')}
            />
          </form>

          <div className="ms-auto flex items-center gap-1">
            <LanguageSwitcher />
            <NotificationBell />
            <UserMenu />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
