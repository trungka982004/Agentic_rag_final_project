'use client';

import { useEffect, useState, use } from 'react';
import { useWebSocket } from '@/hooks/useWebSocket';
import { useAuth } from '@/hooks/useAuth';
import { apiGetSession } from '@/services/api';
import ChatWindow from '@/components/ChatWindow';
import type { Message } from '@/types';

interface PageProps {
  params: Promise<{ session_id: string }>;
}

export default function SessionPage({ params }: PageProps) {
  const { session_id } = use(params);
  const { user } = useAuth();
  const [sessionTitle, setSessionTitle] = useState<string | undefined>(undefined);

  const {
    messages,
    isConnected,
    isThinking,
    sendMessage,
    loadHistory,
  } = useWebSocket(session_id);

  // Sync WebSocket connection status to ChatLayout's AppShell statusBadge
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('chat-ws-status', { detail: { isConnected } })
    );
  }, [isConnected]);

  // Load historical messages when switching sessions
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const session = await apiGetSession(session_id);
        if (!cancelled) {
          setSessionTitle(session.title);
          if (session.messages) {
            const history = session.messages.map((m: Message) => ({
              ...m,
              isStreaming: false as const,
            }));
            loadHistory(history);
          }
        }
      } catch {
        // session may not exist yet — OK
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [session_id, loadHistory]);

  return (
    <ChatWindow
      messages={messages}
      isConnected={isConnected}
      isThinking={isThinking}
      onSend={sendMessage}
      user={user}
      sessionTitle={sessionTitle}
    />
  );
}
