'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { HelpCircle, SquarePen } from 'lucide-react';
import type { User } from '@/types';
import { Badge } from '@/components/ui';

interface Props {
  user: User | null;
  title?: string;
  isConnected?: boolean;
  sessionId?: string;
}

export default function TopBar({ user, title, isConnected }: Props) {
  const pathname = usePathname() || '';
  const isChat = pathname.startsWith('/chat');
  const isSettings = pathname.startsWith('/settings');

  const initial =
    user?.profile?.name?.[0]?.toUpperCase() || user?.email?.[0]?.toUpperCase() || 'U';

  return (
    <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4">
      {/* Left: Title & Connection */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {title && (
          <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
            {title}
          </div>
        )}
        {isConnected !== undefined && (
          <Badge variant={isConnected ? 'success' : 'warning'} size="sm" dot>
            {isConnected ? 'Connected' : 'Reconnecting'}
          </Badge>
        )}
      </div>

      {/* Center: Navigation Tabs */}
      <nav aria-label="Workspace tabs" className="flex h-full items-stretch gap-1">
        <Link
          href="/chat"
          className={[
            'flex items-center border-b-2 px-3 text-xs font-semibold transition-colors',
            isChat
              ? 'border-[var(--secondary)] text-[var(--secondary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
          ].join(' ')}
        >
          Research Chat
        </Link>
        <Link
          href="/settings"
          className={[
            'flex items-center border-b-2 px-3 text-xs font-semibold transition-colors',
            isSettings
              ? 'border-[var(--secondary)] text-[var(--secondary)]'
              : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
          ].join(' ')}
        >
          Settings
        </Link>
      </nav>

      {/* Right: Actions & Profile */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          id="topbar-help-btn"
          type="button"
          title="Help"
          aria-label="Help"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <HelpCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <Link
          id="topbar-edit-btn"
          href="/studio"
          title="Open Studio"
          aria-label="Open Studio"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          <SquarePen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </Link>
        <Link
          href="/settings/profile"
          aria-label="User profile"
          className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-[var(--border-default)] bg-[var(--primary)] text-xs font-bold text-[var(--on-primary)]"
        >
          {user?.profile?.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.profile.avatar_url}
              alt="User avatar"
              className="h-full w-full object-cover"
            />
          ) : (
            initial
          )}
        </Link>
      </div>
    </header>
  );
}
