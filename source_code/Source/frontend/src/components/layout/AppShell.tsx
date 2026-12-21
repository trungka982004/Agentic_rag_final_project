'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  FileText,
  FlaskConical,
  Library,
  LogOut,
  MessageSquare,
  Moon,
  Settings,
  Sun,
  User,
} from 'lucide-react';
import { useTheme } from '@/lib/theme';

export interface AppShellNavItem {
  id: 'chat' | 'studio' | 'analysis' | 'library' | 'settings';
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
}

export const APP_SHELL_NAV_ITEMS: AppShellNavItem[] = [
  { id: 'chat', label: 'Chat', href: '/chat', icon: MessageSquare },
  { id: 'studio', label: 'Studio', href: '/studio', icon: FileText },
  { id: 'analysis', label: 'Analysis', href: '/analysis', icon: BarChart3 },
  { id: 'library', label: 'Library', href: '/settings/library', icon: Library },
  { id: 'settings', label: 'Settings', href: '/settings', icon: Settings },
];

export interface AppShellProps {
  /** Contextual TopBar primary title */
  title?: React.ReactNode;
  /** Contextual TopBar secondary subtitle */
  subtitle?: React.ReactNode;
  /** Contextual TopBar status pill/badge */
  statusBadge?: React.ReactNode;
  /** Contextual TopBar right-side action buttons */
  actions?: React.ReactNode;
  /** Optional left slot inside TopBar (e.g., mobile sidebar toggle) */
  leftSlot?: React.ReactNode;
  /** Hide the 48px Contextual TopBar when a view provides its own header */
  hideTopBar?: boolean;
  /**
   * When true (default), main content area fills remaining height with overflow-hidden
   * (ideal for split-pane IDEs like /chat and /studio).
   * When false, main content area scrolls vertically (ideal for /analysis and /settings).
   */
  fullBleed?: boolean;
  /** Optional user email/label shown in profile tooltip */
  userEmail?: string;
  /** Optional custom logout handler; defaults to clearing access_token and routing to /login */
  onLogout?: () => void;
  children: React.ReactNode;
}

function isNavItemActive(pathname: string, item: AppShellNavItem): boolean {
  if (item.id === 'library') {
    return pathname === '/settings/library' || pathname.startsWith('/settings/library/');
  }
  if (item.id === 'settings') {
    return (
      (pathname === '/settings' || pathname.startsWith('/settings/')) &&
      !(pathname === '/settings/library' || pathname.startsWith('/settings/library/'))
    );
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function AppShell({
  title,
  subtitle,
  statusBadge,
  actions,
  leftSlot,
  hideTopBar = false,
  fullBleed = true,
  userEmail,
  onLogout,
  children,
}: AppShellProps) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const { theme, toggleTheme, mounted } = useTheme();

  const handleLogout = () => {
    if (onLogout) {
      onLogout();
      return;
    }
    try {
      window.localStorage.removeItem('access_token');
    } catch {
      // Ignore storage errors
    }
    router.push('/login');
  };

  const isDark = mounted && theme === 'dark';
  const themeLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop 56px Primary Icon Rail */}
      <aside
        aria-label="Primary workspace navigation"
        className="hidden md:flex w-14 shrink-0 flex-col items-center justify-between border-r border-[var(--border-default)] bg-[var(--bg-surface)] py-2.5 z-30"
      >
        {/* Top: Brand + Primary Nav */}
        <div className="flex flex-col items-center gap-2 w-full">
          <Link
            href="/chat"
            aria-label="SciStudio Home"
            title="SciStudio"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] bg-[var(--primary)] text-[var(--on-primary)] shadow-[var(--shadow-1)] transition-opacity hover:opacity-90"
          >
            <FlaskConical className="h-4 w-4" strokeWidth={1.75} aria-hidden={true} />
          </Link>

          <div className="my-1 h-px w-7 bg-[var(--border-default)]" aria-hidden="true" />

          <nav className="flex flex-col items-center gap-1 w-full px-1.5" aria-label="Workspace modules">
            {APP_SHELL_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavItemActive(pathname, item);
              return (
                <Link
                  key={item.id}
                  href={item.href}
                  title={item.label}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  className={[
                    'relative flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] transition-colors duration-150',
                    active
                      ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute -left-1.5 top-2 bottom-2 w-0.5 rounded-r bg-[var(--secondary)]"
                    />
                  )}
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden={true} />
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom: Theme Toggle + Profile + Logout */}
        <div className="flex flex-col items-center gap-1 w-full px-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            title={themeLabel}
            aria-label={themeLabel}
            className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors duration-150 cursor-pointer"
          >
            {isDark ? (
              <Sun className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden={true} />
            ) : (
              <Moon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden={true} />
            )}
          </button>

          <Link
            href="/settings/profile"
            title={userEmail ? `Profile (${userEmail})` : 'Profile'}
            aria-label={userEmail ? `Profile (${userEmail})` : 'Profile'}
            className={[
              'flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] transition-colors duration-150',
              pathname.startsWith('/settings/profile')
                ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
            ].join(' ')}
          >
            <User className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden={true} />
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] text-[var(--text-secondary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] transition-colors duration-150 cursor-pointer"
          >
            <LogOut className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden={true} />
          </button>
        </div>
      </aside>

      {/* Main Column: Contextual 48px TopBar + Content + Mobile Bottom Nav */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {!hideTopBar && (
          <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 md:px-4 z-20">
            <div className="flex min-w-0 items-center gap-2.5">
              {leftSlot && <div className="flex shrink-0 items-center">{leftSlot}</div>}

              {/* Compact brand mark visible only on mobile */}
              <Link
                href="/chat"
                aria-label="SciStudio Home"
                className="flex md:hidden h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary)] text-[var(--on-primary)]"
              >
                <FlaskConical className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden={true} />
              </Link>

              <div className="flex min-w-0 items-center gap-2">
                {title && (
                  <div className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                    {title}
                  </div>
                )}
                {subtitle && (
                  <div className="hidden sm:block truncate text-xs text-[var(--text-secondary)] border-l border-[var(--border-default)] pl-2">
                    {subtitle}
                  </div>
                )}
                {statusBadge && <div className="hidden sm:flex shrink-0 items-center">{statusBadge}</div>}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {actions}

              {/* Mobile-only theme & logout controls */}
              <div className="flex md:hidden items-center gap-1 pl-1 border-l border-[var(--border-default)]">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={themeLabel}
                  className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {isDark ? (
                    <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden={true} />
                  ) : (
                    <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden={true} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] cursor-pointer"
                >
                  <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden={true} />
                </button>
              </div>
            </div>
          </header>
        )}

        <main
          className={[
            'flex-1 min-h-0 min-w-0',
            fullBleed ? 'overflow-hidden flex flex-col' : 'overflow-y-auto',
          ].join(' ')}
        >
          {children}
        </main>

        {/* Mobile Bottom Navigation */}
        <nav
          aria-label="Mobile workspace navigation"
          className="flex md:hidden h-14 shrink-0 items-center justify-around border-t border-[var(--border-default)] bg-[var(--bg-surface)] px-1 z-30"
        >
          {APP_SHELL_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(pathname, item);
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={[
                  'flex flex-1 flex-col items-center justify-center gap-0.5 py-1 rounded-[var(--radius-sm)] text-[10px] font-medium transition-colors',
                  active
                    ? 'text-[var(--secondary)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden={true} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

export default AppShell;
