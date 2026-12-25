'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Cloud,
  FileText,
  FlaskConical,
  Library,
  Loader2,
  LogOut,
  MessageSquare,
  Moon,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import { useTheme } from '@/lib/theme';
import { clearUserScopedStorage } from '@/hooks/useAuth';
import {
  apiGetAiStatus,
  apiGetSystemConfig,
  apiUpdateSystemConfig,
} from '@/services/api';
import type { AiEngineMode, DualEngineStatus } from '@/types';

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
      !(pathname === '/settings/library' || pathname.startsWith('/settings/library/')) &&
      !(pathname === '/settings/profile' || pathname.startsWith('/settings/profile/'))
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

  const [strictOffline, setStrictOffline] = useState(false);
  const [engineMode, setEngineMode] = useState<AiEngineMode>('hybrid');
  const [aiStatus, setAiStatus] = useState<DualEngineStatus | null>(null);
  const [togglingOffline, setTogglingOffline] = useState(false);

  const syncAiEngineState = useCallback(async () => {
    if (typeof window === 'undefined' || !localStorage.getItem('access_token')) return;
    try {
      const [cfg, status] = await Promise.all([
        apiGetSystemConfig().catch(() => null),
        apiGetAiStatus().catch(() => null),
      ]);
      if (cfg) {
        setStrictOffline(Boolean(cfg.strict_offline_mode));
        if (
          cfg.ai_engine_mode === 'local' ||
          cfg.ai_engine_mode === 'hybrid' ||
          cfg.ai_engine_mode === 'cloud'
        ) {
          setEngineMode(cfg.ai_engine_mode);
        } else if (cfg.strict_offline_mode) {
          setEngineMode('local');
        }
      }
      if (status) {
        setAiStatus(status);
      }
    } catch {
      // Non-blocking background sync
    }
  }, []);

  useEffect(() => {
    let active = true;
    if (typeof window !== 'undefined' && localStorage.getItem('access_token')) {
      Promise.all([
        apiGetSystemConfig().catch(() => null),
        apiGetAiStatus().catch(() => null),
      ]).then(([cfg, status]) => {
        if (!active) return;
        if (cfg) {
          setStrictOffline(Boolean(cfg.strict_offline_mode));
          if (
            cfg.ai_engine_mode === 'local' ||
            cfg.ai_engine_mode === 'hybrid' ||
            cfg.ai_engine_mode === 'cloud'
          ) {
            setEngineMode(cfg.ai_engine_mode);
          } else if (cfg.strict_offline_mode) {
            setEngineMode('local');
          }
        }
        if (status) {
          setAiStatus(status);
        }
      });
    }
    const onConfigUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{
        strict_offline_mode?: boolean;
        ai_engine_mode?: AiEngineMode;
      }>).detail;
      if (detail) {
        if (typeof detail.strict_offline_mode === 'boolean') {
          setStrictOffline(detail.strict_offline_mode);
        }
        if (detail.ai_engine_mode) {
          setEngineMode(detail.ai_engine_mode);
        }
      }
      void syncAiEngineState();
    };
    window.addEventListener('scistudio:config-updated', onConfigUpdated);
    return () => {
      active = false;
      window.removeEventListener('scistudio:config-updated', onConfigUpdated);
    };
  }, [syncAiEngineState]);

  const handleToggleStrictOffline = async () => {
    if (togglingOffline) return;
    const nextOffline = !strictOffline;
    const nextMode: AiEngineMode = nextOffline ? 'local' : engineMode === 'local' ? 'hybrid' : engineMode;

    setTogglingOffline(true);
    setStrictOffline(nextOffline);
    setEngineMode(nextMode);
    try {
      await apiUpdateSystemConfig({
        strict_offline_mode: nextOffline,
        ai_engine_mode: nextMode,
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('scistudio:config-updated', {
            detail: {
              strict_offline_mode: nextOffline,
              ai_engine_mode: nextMode,
            },
          })
        );
      }
      void syncAiEngineState();
    } catch {
      // Revert optimistic update on failure
      setStrictOffline(!nextOffline);
    } finally {
      setTogglingOffline(false);
    }
  };

  const handleLogout = () => {
    if (onLogout) {
      onLogout();
      return;
    }
    clearUserScopedStorage();
    router.push('/login');
  };

  const isDark = mounted && theme === 'dark';
  const themeLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  const queueRunning = Number(aiStatus?.queue_stats?.running ?? 0);
  const queuePending = Number(aiStatus?.queue_stats?.pending ?? 0);
  const rerankerOn = aiStatus ? Boolean(aiStatus.reranker_enabled) : true;

  const enginePillLabel = strictOffline
    ? 'Nội bộ (Local Qwen)'
    : engineMode === 'cloud'
      ? 'Ưu tiên Cloud (Gemini)'
      : 'Hybrid (Qwen + Gemini)';

  const offlineToggleTitle = strictOffline
    ? 'Đang bật Chế độ Bảo mật Nội bộ (100% Local Qwen). Bấm để chuyển về Hybrid Song song.'
    : `Đang ở chế độ ${enginePillLabel}. Bấm 1 chạm để bật Chế độ Bảo mật Nội bộ (Strict Offline).`;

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

        {/* Bottom: 1-Click Strict Offline Toggle + Theme Toggle + Profile + Logout */}
        <div className="flex flex-col items-center gap-1 w-full px-1.5">
          <button
            type="button"
            onClick={() => void handleToggleStrictOffline()}
            disabled={togglingOffline}
            title={offlineToggleTitle}
            aria-label={offlineToggleTitle}
            aria-pressed={strictOffline}
            className={[
              'relative flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] transition-colors duration-150 cursor-pointer disabled:opacity-60',
              strictOffline
                ? 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
            ].join(' ')}
          >
            {togglingOffline ? (
              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden={true} />
            ) : strictOffline ? (
              <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden={true} />
            ) : engineMode === 'cloud' ? (
              <Cloud className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden={true} />
            ) : (
              <Sparkles className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden={true} />
            )}
            <span
              aria-hidden="true"
              className={[
                'absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full',
                strictOffline
                  ? 'bg-[var(--status-success)]'
                  : queueRunning > 0
                    ? 'bg-[var(--status-warning)]'
                    : 'bg-[var(--primary)]',
              ].join(' ')}
            />
          </button>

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
            aria-current={pathname.startsWith('/settings/profile') ? 'page' : undefined}
            className={[
              'relative flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] transition-colors duration-150',
              pathname.startsWith('/settings/profile')
                ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
            ].join(' ')}
          >
            {pathname.startsWith('/settings/profile') && (
              <span
                aria-hidden="true"
                className="absolute -left-1.5 top-2 bottom-2 w-0.5 rounded-r bg-[var(--secondary)]"
              />
            )}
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
              {/* 1-Click Strict Offline & Live Dual-Engine Status Pill */}
              <button
                type="button"
                onClick={() => void handleToggleStrictOffline()}
                disabled={togglingOffline}
                title={`${offlineToggleTitle} • Reranker: ${rerankerOn ? 'Bật' : 'Tắt'} • Hàng đợi: ${queueRunning} chạy / ${queuePending} chờ`}
                aria-label={offlineToggleTitle}
                aria-pressed={strictOffline}
                className={[
                  'hidden sm:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60',
                  strictOffline
                    ? 'border-[var(--status-success)]/35 bg-[var(--status-success-bg)] text-[var(--status-success)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:border-[var(--primary)]',
                ].join(' ')}
              >
                {togglingOffline ? (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden={true} />
                ) : strictOffline ? (
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden={true} />
                ) : engineMode === 'cloud' ? (
                  <Cloud className="h-3.5 w-3.5 shrink-0 text-[var(--secondary)]" strokeWidth={2} aria-hidden={true} />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--secondary)]" strokeWidth={2} aria-hidden={true} />
                )}
                <span className="max-w-[160px] truncate">{enginePillLabel}</span>
                {queueRunning > 0 && (
                  <span className="rounded-full bg-[var(--status-warning-bg)] px-1.5 py-0.2 text-[10px] font-mono text-[var(--status-warning)]">
                    {queueRunning}
                  </span>
                )}
              </button>

              {actions}

              {/* Mobile-only theme & logout controls */}
              <div className="flex md:hidden items-center gap-1 pl-1 border-l border-[var(--border-default)]">
                <button
                  type="button"
                  onClick={() => void handleToggleStrictOffline()}
                  disabled={togglingOffline}
                  aria-label={offlineToggleTitle}
                  aria-pressed={strictOffline}
                  className={[
                    'flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] cursor-pointer',
                    strictOffline
                      ? 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  {strictOffline ? (
                    <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden={true} />
                  ) : (
                    <Sparkles className="h-4 w-4" strokeWidth={1.75} aria-hidden={true} />
                  )}
                </button>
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
