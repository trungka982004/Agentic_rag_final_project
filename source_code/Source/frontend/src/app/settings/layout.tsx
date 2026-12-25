'use client';

import React, { useEffect, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { AppShell } from '@/components/layout/AppShell';
import { Button } from '@/components/ui';
import {
  AlertCircle,
  Bookmark,
  GraduationCap,
  Library,
  LifeBuoy,
  Loader2,
  Quote,
  Settings,
  SlidersHorizontal,
  User,
} from 'lucide-react';

interface SettingsNavItem {
  label: string;
  href: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
}

interface SettingsNavGroup {
  group: string;
  items: SettingsNavItem[];
}

const SETTINGS_NAV: SettingsNavGroup[] = [
  {
    group: 'Corpus & Knowledge',
    items: [
      {
        label: 'Document Library',
        href: '/settings/library',
        subtitle: 'Manage PDF corpus & RAG knowledge bases',
        icon: Library,
      },
      {
        label: 'Scientific Citations',
        href: '/settings/citations',
        subtitle: 'Bibliography management & BibTeX / RIS export',
        icon: Quote,
      },
      {
        label: 'Snippets',
        href: '/settings/snippets',
        subtitle: 'Saved literature quotes & researcher notes',
        icon: Bookmark,
      },
    ],
  },
  {
    group: 'Workspace & Account',
    items: [
      {
        label: 'Profile',
        href: '/settings/profile',
        subtitle: 'Academic identity, research areas & security',
        icon: User,
      },
      {
        label: 'Academic Preferences',
        href: '/settings/academic',
        subtitle: 'Zotero, Mendeley, Google Scholar & ORCID sync',
        icon: GraduationCap,
      },
      {
        label: 'System Config',
        href: '/settings/config',
        subtitle: 'LLM parameters, RAG performance & offline mode',
        icon: SlidersHorizontal,
      },
      {
        label: 'General & Theme',
        href: '/settings',
        subtitle: 'Workspace overview, appearance & chat exports',
        icon: Settings,
      },
      {
        label: 'Support',
        href: '/settings/support',
        subtitle: 'FAQs, documentation & technical assistance',
        icon: LifeBuoy,
      },
    ],
  },
];

function getActivePageMeta(pathname: string): { title: string; subtitle: string } {
  for (const section of SETTINGS_NAV) {
    for (const item of section.items) {
      if (pathname === item.href) {
        return { title: item.label, subtitle: item.subtitle };
      }
    }
  }
  return {
    title: 'Settings & Knowledge',
    subtitle: 'Manage corpus, preferences and workspace configuration',
  };
}

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, authError, logout, refetch } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || '/settings';
  const mobileTabRefs = useRef<Record<string, HTMLAnchorElement | null>>({});

  useEffect(() => {
    if (!loading && !user && !authError) {
      router.replace('/login');
    }
  }, [loading, user, authError, router]);

  // U-04: Auto-scroll active settings tab into view on narrow/768px viewports
  useEffect(() => {
    const activeEl = mobileTabRefs.current[pathname];
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }, [pathname]);

  if (loading) {
    return (
      <div className="flex h-dvh w-full items-center justify-center gap-2.5 bg-[var(--bg-canvas)] text-sm text-[var(--text-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />
        <span>Loading workspace...</span>
      </div>
    );
  }

  if (!user && authError) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] px-4 text-center">
        <AlertCircle className="h-6 w-6 text-[var(--status-danger)]" strokeWidth={1.75} aria-hidden="true" />
        <p className="text-sm text-[var(--text-primary)]">{authError}</p>
        <Button variant="primary" size="sm" onClick={() => void refetch()}>
          Retry Connection
        </Button>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex h-dvh w-full items-center justify-center gap-2.5 bg-[var(--bg-canvas)] text-sm text-[var(--text-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />
        <span>Redirecting to sign in...</span>
      </div>
    );
  }

  const pageMeta = getActivePageMeta(pathname);

  return (
    <AppShell
      fullBleed={false}
      title={pageMeta.title}
      subtitle={pageMeta.subtitle}
      userEmail={user.email}
      onLogout={logout}
    >
      <div className="mx-auto flex w-full max-w-7xl flex-col lg:flex-row gap-6 px-4 py-6 md:px-6">
        {/* Secondary Settings Navigation */}
        <aside
          aria-label="Settings and knowledge navigation"
          className="w-full lg:w-60 lg:shrink-0"
        >
          {/* Mobile / Tablet horizontal scroll pills */}
          <nav
            aria-label="Settings tabs"
            className="flex lg:hidden items-center gap-1.5 overflow-x-auto pb-2 border-b border-[var(--border-default)] scroll-smooth"
          >
            {SETTINGS_NAV.flatMap((section) => section.items).map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  ref={(el) => {
                    mobileTabRefs.current[item.href] = el;
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={[
                    'inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap',
                    active
                      ? 'bg-[var(--primary-fixed)] text-[var(--secondary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden={true} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Desktop 2-group vertical nav */}
          <nav className="hidden lg:flex flex-col gap-5 sticky top-6 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-1)]">
            {SETTINGS_NAV.map((section) => (
              <div key={section.group} className="space-y-1">
                <div className="px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  {section.group}
                </div>
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      className={[
                        'flex items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-xs font-medium transition-colors',
                        active
                          ? 'bg-[var(--primary-fixed)] text-[var(--secondary)] font-semibold'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                      ].join(' ')}
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden={true} />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>
        </aside>

        {/* Active Settings Sub-page */}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </AppShell>
  );
}
