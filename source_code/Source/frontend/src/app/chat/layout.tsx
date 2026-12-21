'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { FileText, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { apiListSessions, apiCreateSession } from '@/services/api';
import type { ChatSession } from '@/types';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Skeleton, SkeletonText } from '@/components/ui';
import Sidebar from '@/components/Sidebar';

function ChatContentSkeleton() {
  return (
    <div className="flex h-full flex-1 flex-col gap-4 bg-[var(--bg-canvas)] p-6">
      <div className="mx-auto w-full max-w-[820px] space-y-4">
        <Skeleton height={28} width="40%" rounded="md" />
        <SkeletonText lines={4} />
        <Skeleton height={96} rounded="lg" />
      </div>
    </div>
  );
}

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || '';

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [wsConnected, setWsConnected] = useState<boolean>(true);

  // Auth guard
  useEffect(() => {
    if (!loading && !user) router.replace('/login');
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    apiListSessions()
      .then((data) => {
        if (!cancelled) setSessions(data);
      })
      .catch(() => {
        /* interceptor handles 401 */
      })
      .finally(() => {
        if (!cancelled) setSessionsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleSessionCreated = useCallback((s: ChatSession) => {
    setSessions((prev) => (prev.some((item) => item.id === s.id) ? prev : [s, ...prev]));
  }, []);

  const handleSessionDeleted = useCallback((id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
  }, []);

  // Listen for session creation events triggered from child pages (e.g. /chat empty state)
  useEffect(() => {
    const onCreated = (e: Event) => {
      const custom = e as CustomEvent<ChatSession>;
      if (custom.detail?.id) {
        handleSessionCreated(custom.detail);
      }
    };
    window.addEventListener('chat-session-created', onCreated);
    return () => window.removeEventListener('chat-session-created', onCreated);
  }, [handleSessionCreated]);

  // Listen for live WebSocket connection status from /chat/[session_id]
  useEffect(() => {
    const onWsStatus = (e: Event) => {
      const custom = e as CustomEvent<{ isConnected?: boolean }>;
      if (typeof custom.detail?.isConnected === 'boolean') {
        setWsConnected(custom.detail.isConnected);
      }
    };
    window.addEventListener('chat-ws-status', onWsStatus);
    return () => window.removeEventListener('chat-ws-status', onWsStatus);
  }, []);

  const isWsConnected = pathname === '/chat' ? true : wsConnected;

  const handleNewSession = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    try {
      const session = await apiCreateSession('New Conversation');
      handleSessionCreated(session);
      router.push(`/chat/${session.id}`);
    } catch (err) {
      console.error(err);
    } finally {
      setCreating(false);
    }
  }, [creating, handleSessionCreated, router]);

  if (loading || !user) {
    return (
      <div className="flex h-dvh w-full bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <div className="hidden md:flex w-14 shrink-0 flex-col items-center gap-3 border-r border-[var(--border-default)] bg-[var(--bg-surface)] py-3">
          <Skeleton width={36} height={36} rounded="md" />
          <Skeleton width={36} height={36} rounded="md" />
          <Skeleton width={36} height={36} rounded="md" />
        </div>
        <div className="hidden md:flex w-[260px] shrink-0 flex-col gap-3 border-r border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <Skeleton height={34} rounded="sm" />
          <Skeleton height={84} rounded="md" />
          <SkeletonText lines={5} />
        </div>
        <div className="flex flex-1 flex-col">
          <div className="flex h-12 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4">
            <Skeleton width={160} height={18} rounded="sm" />
            <Skeleton width={120} height={28} rounded="sm" />
          </div>
          <ChatContentSkeleton />
        </div>
      </div>
    );
  }

  const currentSessionId = pathname.startsWith('/chat/') ? pathname.split('/chat/')[1] : undefined;
  const activeSession = currentSessionId
    ? sessions.find((s) => s.id === currentSessionId)
    : undefined;
  const pageTitle = activeSession?.title || 'Research Chat';

  return (
    <AppShell
      fullBleed={true}
      title={pageTitle}
      subtitle="Agentic RAG"
      userEmail={user.email}
      onLogout={logout}
      statusBadge={
        <Badge variant={isWsConnected ? 'success' : 'warning'} size="sm" dot>
          {isWsConnected ? 'Connected' : 'Reconnecting'}
        </Badge>
      }
      leftSlot={
        <>
          {/* Desktop sidebar toggle */}
          <button
            type="button"
            onClick={() => setSidebarOpen((prev) => !prev)}
            aria-label={sidebarOpen ? 'Collapse sessions sidebar' : 'Expand sessions sidebar'}
            aria-expanded={sidebarOpen}
            title={sidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            className="hidden md:flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {sidebarOpen ? (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>

          {/* Mobile sidebar drawer toggle */}
          <button
            type="button"
            onClick={() => setMobileSidebarOpen((prev) => !prev)}
            aria-label={mobileSidebarOpen ? 'Close sessions menu' : 'Open sessions menu'}
            aria-expanded={mobileSidebarOpen}
            className="flex md:hidden h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {mobileSidebarOpen ? (
              <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </>
      }
      actions={
        <div className="flex items-center gap-1.5">
          <Button
            variant="primary"
            size="sm"
            loading={creating}
            onClick={handleNewSession}
            leftIcon={<Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <span className="hidden sm:inline">New Chat</span>
            <span className="sm:hidden">New</span>
          </Button>
          <Link
            href="/studio"
            className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)] hover:border-[var(--text-secondary)]"
          >
            <FileText className="h-3.5 w-3.5 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
            <span>Open Studio</span>
          </Link>
        </div>
      }
    >
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Desktop Collapsible 260px Sidebar */}
        {sidebarOpen && (
          <div className="hidden md:flex h-full shrink-0">
            <Sidebar
              sessions={sessions}
              user={user}
              onLogout={logout}
              onSessionCreated={handleSessionCreated}
              onSessionDeleted={handleSessionDeleted}
              isLoading={sessionsLoading}
            />
          </div>
        )}

        {/* Mobile Drawer Sidebar */}
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-40 flex md:hidden">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
              onClick={() => setMobileSidebarOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex h-full">
              <Sidebar
                sessions={sessions}
                user={user}
                onLogout={logout}
                onSessionCreated={handleSessionCreated}
                onSessionDeleted={handleSessionDeleted}
                isLoading={sessionsLoading}
                onClose={() => setMobileSidebarOpen(false)}
              />
            </div>
          </div>
        )}

        {/* Active Chat Route */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <Suspense fallback={<ChatContentSkeleton />}>{children}</Suspense>
        </div>
      </div>
    </AppShell>
  );
}
