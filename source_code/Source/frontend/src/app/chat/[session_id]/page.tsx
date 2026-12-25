'use client';

import { useEffect, useState, use, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FileX2, Plus } from 'lucide-react';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useAuth } from '@/hooks/useAuth';
import { apiCreateSession, apiGetSession } from '@/services/api';
import ChatWindow from '@/components/ChatWindow';
import { Button, Skeleton, SkeletonText } from '@/components/ui';
import type { Message } from '@/types';

interface PageProps {
  params: Promise<{ session_id: string }>;
}

type SessionLoadState = 'loading' | 'ready' | 'not_found';

export default function SessionPage({ params }: PageProps) {
  const { session_id } = use(params);
  const { user } = useAuth();
  const router = useRouter();

  const [sessionState, setSessionState] = useState<{
    sessionId: string;
    loadState: SessionLoadState;
    title?: string;
  }>({ sessionId: '', loadState: 'loading' });
  const [creatingNew, setCreatingNew] = useState(false);

  const loadState: SessionLoadState =
    sessionState.sessionId === session_id ? sessionState.loadState : 'loading';
  const sessionTitle =
    sessionState.sessionId === session_id ? sessionState.title : undefined;

  // Only open WebSocket once initial session fetch confirms the session exists (H-07)
  const activeWsSessionId = loadState === 'ready' ? session_id : null;

  const {
    messages,
    isConnected,
    connectionStatus,
    sessionError,
    isThinking,
    sendMessage,
    loadHistory,
    reconnect,
  } = useWebSocket(activeWsSessionId);

  // Sync honest WebSocket connection status to ChatLayout's AppShell statusBadge (U-07, H-07)
  useEffect(() => {
    const reportedStatus =
      loadState === 'not_found'
        ? 'not_found'
        : loadState === 'loading'
          ? 'connecting'
          : connectionStatus;
    window.dispatchEvent(
      new CustomEvent('chat-ws-status', {
        detail: { isConnected: loadState === 'ready' && isConnected, status: reportedStatus },
      })
    );
  }, [isConnected, connectionStatus, loadState]);

  // Listen for live title updates for this session (H-12)
  useEffect(() => {
    const onTitleUpdated = (e: Event) => {
      const custom = e as CustomEvent<{ session_id?: string; title?: string }>;
      if (custom.detail?.session_id === session_id && custom.detail?.title) {
        const updatedTitle = custom.detail.title;
        setSessionState((prev) =>
          prev.sessionId === session_id ? { ...prev, title: updatedTitle } : prev
        );
      }
    };
    window.addEventListener('chat-session-title-updated', onTitleUpdated);
    return () => window.removeEventListener('chat-session-title-updated', onTitleUpdated);
  }, [session_id]);

  // Load historical messages and validate session ownership/existence before connecting WS (H-07)
  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const session = await apiGetSession(session_id);
        if (!cancelled) {
          const history = (session.messages ?? []).map((m: Message) => ({
            ...m,
            isStreaming: false as const,
          }));
          loadHistory(history);
          setSessionState({
            sessionId: session_id,
            loadState: 'ready',
            title: session.title,
          });
        }
      } catch {
        if (cancelled) return;
        loadHistory([]);
        // Stop WS reconnect loop on missing, invalid UUID, or forbidden session (H-07)
        setSessionState({
          sessionId: session_id,
          loadState: 'not_found',
        });
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [session_id, loadHistory]);

  const handleStartNewChat = useCallback(async () => {
    if (creatingNew) return;
    setCreatingNew(true);
    try {
      const session = await apiCreateSession('New Conversation');
      window.dispatchEvent(new CustomEvent('chat-session-created', { detail: session }));
      router.push(`/chat/${session.id}`);
    } catch (err) {
      console.error(err);
    } finally {
      setCreatingNew(false);
    }
  }, [creatingNew, router]);

  // Show clean empty state if initial fetch failed (404/422/403) OR WS closed with 1008 not_found (H-07)
  if (loadState === 'not_found' || connectionStatus === 'not_found') {
    return (
      <div className="flex flex-1 flex-col items-center justify-center bg-[var(--bg-canvas)] px-6 py-12 text-center">
        <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-1)]">
          <div className="flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] text-[var(--status-danger)]">
            <FileX2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Session not found or deleted
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {sessionError ||
                'This research conversation does not exist, may have been deleted, or you do not have access to it.'}
            </p>
          </div>
          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            <Button
              variant="primary"
              size="sm"
              loading={creatingNew}
              onClick={handleStartNewChat}
              leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Start New Chat
            </Button>
            <Link
              href="/chat"
              className="inline-flex h-8 items-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
            >
              Back to Chat
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (loadState === 'loading') {
    return (
      <div className="flex h-full flex-1 flex-col gap-4 bg-[var(--bg-canvas)] p-6">
        <div className="mx-auto w-full max-w-[820px] space-y-4">
          <Skeleton height={28} width="35%" rounded="md" />
          <SkeletonText lines={4} />
          <Skeleton height={96} rounded="lg" />
        </div>
      </div>
    );
  }

  return (
    <ChatWindow
      messages={messages}
      isConnected={isConnected}
      connectionStatus={connectionStatus}
      onReconnect={reconnect}
      isThinking={isThinking}
      onSend={sendMessage}
      user={user}
      sessionTitle={sessionTitle}
    />
  );
}
