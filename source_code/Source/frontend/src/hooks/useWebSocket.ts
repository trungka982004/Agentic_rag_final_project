'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { buildWsUrl } from '@/services/api';
import type { WSEvent, ActiveNode, ExportLink, DisplayMessage, StructuredCitation } from '@/types';

export type ChatSendFn = (question: string, selectedDoc?: string | null) => boolean;

export type WSConnectionStatus =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'not_found'
  | 'unauthorized';

export type ChatCitation = StructuredCitation & {
  raw?: string;
};

type ExtendedWSEvent = Omit<WSEvent, 'citations'> & {
  session_id?: string;
  citations?: Array<ChatCitation | string>;
  sources?: Array<ChatCitation | string>;
};

const MAX_RECONNECT_ATTEMPTS = 3;

function parseRawExportLinks(rawLinks: unknown): ExportLink[] {
  if (!rawLinks) return [];
  if (Array.isArray(rawLinks)) {
    return rawLinks
      .map((item): ExportLink | null => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as Record<string, unknown>;
        const url = typeof rec.url === 'string' ? rec.url : '';
        if (!url) return null;
        const title =
          typeof rec.title === 'string' && rec.title
            ? rec.title
            : rec.type === 'google_sheets'
              ? 'Open in Google Sheets'
              : 'Open in Google Docs';
        const type: ExportLink['type'] =
          rec.type === 'google_sheets' || title.toLowerCase().includes('sheet')
            ? 'google_sheets'
            : 'google_docs';
        return { type, url, title };
      })
      .filter((x): x is ExportLink => x !== null);
  }
  if (typeof rawLinks === 'object') {
    const rec = rawLinks as Record<string, unknown>;
    const list: ExportLink[] = [];
    const docUrl =
      (typeof rec.docs === 'string' && rec.docs) ||
      (typeof rec.google_docs === 'string' && rec.google_docs) ||
      '';
    if (docUrl) {
      list.push({
        type: 'google_docs',
        url: docUrl,
        title: 'Open in Google Docs',
      });
    }
    const sheetUrl =
      (typeof rec.sheets === 'string' && rec.sheets) ||
      (typeof rec.google_sheets === 'string' && rec.google_sheets) ||
      '';
    if (sheetUrl) {
      list.push({
        type: 'google_sheets',
        url: sheetUrl,
        title: 'Open in Google Sheets',
      });
    }
    return list;
  }
  return [];
}

function normalizeIncomingCitations(raw: unknown): ChatCitation[] {
  if (!Array.isArray(raw)) return [];
  const results: ChatCitation[] = [];
  for (const item of raw) {
    if (typeof item === 'string' && item.trim()) {
      results.push({ title: item.trim(), raw: item.trim() });
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const pageVal =
        typeof rec.page === 'number'
          ? rec.page
          : typeof rec.page === 'string' && /^\d+$/.test(rec.page)
            ? Number(rec.page)
            : undefined;
      results.push({
        title: typeof rec.title === 'string' ? rec.title : undefined,
        doc_name:
          typeof rec.doc_name === 'string'
            ? rec.doc_name
            : typeof rec.source === 'string'
              ? rec.source
              : typeof rec.filename === 'string'
                ? rec.filename
                : undefined,
        domain: typeof rec.domain === 'string' ? rec.domain : undefined,
        page: pageVal,
        snippet:
          typeof rec.snippet === 'string'
            ? rec.snippet
            : typeof rec.excerpt === 'string'
              ? rec.excerpt
              : typeof rec.content === 'string'
                ? rec.content
                : undefined,
        url: typeof rec.url === 'string' ? rec.url : undefined,
        raw: typeof rec.raw === 'string' ? rec.raw : undefined,
      });
    }
  }
  return results;
}

export function useWebSocket(sessionId: string | null) {
  const ws = useRef<WebSocket | null>(null);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [wsState, setWsState] = useState<{
    sessionId: string | null;
    isConnected: boolean;
    connectionStatus: WSConnectionStatus;
    sessionError: string | null;
    isThinking: boolean;
  }>({
    sessionId,
    isConnected: false,
    connectionStatus: sessionId ? 'connecting' : 'idle',
    sessionError: null,
    isThinking: false,
  });
  const [reconnectTrigger, setReconnectTrigger] = useState(0);

  const isCurrentSession = wsState.sessionId === sessionId;
  const isConnected = isCurrentSession ? wsState.isConnected : false;
  const connectionStatus: WSConnectionStatus = !sessionId
    ? 'idle'
    : isCurrentSession
      ? wsState.connectionStatus
      : 'connecting';
  const sessionError = isCurrentSession ? wsState.sessionError : null;
  const isThinking = isCurrentSession ? wsState.isThinking : false;

  // Synchronous send guard (C-10) & reconnect counter (H-07)
  const isSendingRef = useRef(false);
  const reconnectAttemptsRef = useRef(0);
  const prevSessionIdRef = useRef<string | null>(sessionId);

  // Streaming accumulator refs
  const streamContentRef = useRef('');
  const streamNodesRef = useRef<ActiveNode[]>([]);
  const streamLinksRef = useRef<ExportLink[]>([]);

  const resetStream = useCallback(() => {
    streamContentRef.current = '';
    streamNodesRef.current = [];
    streamLinksRef.current = [];
  }, []);

  // Patch the last streaming message in state
  const patchStreaming = useCallback(
    (
      content: string,
      nodes: ActiveNode[],
      links: ExportLink[],
      done = false,
      messageId?: string
    ) => {
      setMessages((prev) => {
        const copy = [...prev];
        const last = copy[copy.length - 1];
        if (last && 'isStreaming' in last && last.isStreaming) {
          copy[copy.length - 1] = {
            ...last,
            id: messageId ?? last.id,
            content,
            activeNodes: nodes,
            exportLinks: links,
            export_links: links,
            isStreaming: !done,
          } as DisplayMessage;
        }
        return copy;
      });
    },
    []
  );

  const handleEvent = useCallback(
    (raw: string) => {
      let event: ExtendedWSEvent;
      try {
        event = JSON.parse(raw) as ExtendedWSEvent;
      } catch {
        return;
      }

      switch (event.type) {
        case 'status':
          break;

        case 'title_updated': {
          const newTitle = typeof event.title === 'string' ? event.title.trim() : '';
          const targetSessionId =
            typeof event.session_id === 'string' && event.session_id
              ? event.session_id
              : sessionId;
          if (newTitle && targetSessionId && typeof window !== 'undefined') {
            window.dispatchEvent(
              new CustomEvent('chat-session-title-updated', {
                detail: { session_id: targetSessionId, title: newTitle },
              })
            );
          }
          break;
        }

        case 'node_update': {
          const nodeName = (event.node ?? '').trim();
          if (!nodeName) break;
          // Mark all previous steps as 'done' before setting the latest step as 'running' (H-09)
          const completedPrev: ActiveNode[] = streamNodesRef.current
            .filter((n) => n.name !== nodeName)
            .map((n) => ({ ...n, status: 'done' as const }));
          streamNodesRef.current = [...completedPrev, { name: nodeName, status: 'running' }];
          patchStreaming(
            streamContentRef.current,
            [...streamNodesRef.current],
            [...streamLinksRef.current]
          );
          break;
        }

        case 'token': {
          streamContentRef.current += event.content ?? '';
          patchStreaming(
            streamContentRef.current,
            [...streamNodesRef.current],
            [...streamLinksRef.current]
          );
          break;
        }

        case 'export_link': {
          const link: ExportLink = {
            type: (event.link_type ?? 'google_docs') as ExportLink['type'],
            url: event.url ?? '',
            title:
              event.link_title ||
              (event.link_type === 'google_sheets'
                ? 'Open in Google Sheets'
                : 'Open in Google Docs'),
          };
          if (link.url) {
            streamLinksRef.current = [...streamLinksRef.current, link];
            patchStreaming(
              streamContentRef.current,
              [...streamNodesRef.current],
              [...streamLinksRef.current]
            );
          }
          break;
        }

        case 'final_answer': {
          const finalContent = event.content ?? streamContentRef.current;
          const parsedLinks = parseRawExportLinks(event.export_links);
          const finalLinks = parsedLinks.length > 0 ? parsedLinks : [...streamLinksRef.current];

          // Mark all reasoning steps as done on completion (H-09)
          const completedNodes: ActiveNode[] = streamNodesRef.current.map((n) => ({
            ...n,
            status: 'done' as const,
          }));

          // Extract structured citations if provided by backend (H-11)
          const citations = normalizeIncomingCitations(event.citations ?? event.sources);

          // Forward correction metadata so MessageBubble can display "Interpreted query" (M-09)
          const correctionMeta = {
            original_question: event.original_question ?? null,
            corrected_question: event.corrected_question ?? null,
          };

          setMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            if (last && 'isStreaming' in last && last.isStreaming) {
              copy[copy.length - 1] = {
                ...last,
                id: event.id ?? last.id,
                content: finalContent,
                activeNodes: completedNodes,
                export_links: finalLinks,
                exportLinks: finalLinks,
                citations: citations.length > 0 ? citations : undefined,
                flags: event.flags,
                isStreaming: false,
                ...correctionMeta,
              } as DisplayMessage;
            }
            return copy;
          });

          setWsState((prev) => ({ ...prev, sessionId, isThinking: false }));
          isSendingRef.current = false;
          resetStream();
          break;
        }

        case 'error': {
          const completedNodes: ActiveNode[] = streamNodesRef.current.map((n) => ({
            ...n,
            status: 'done' as const,
          }));
          patchStreaming(
            `❌ **Error:** ${event.message ?? 'Unknown error'}`,
            completedNodes,
            [...streamLinksRef.current],
            true
          );
          setWsState((prev) => ({ ...prev, sessionId, isThinking: false }));
          isSendingRef.current = false;
          resetStream();
          break;
        }
      }
    },
    [patchStreaming, resetStream, sessionId]
  );

  // Connect / reconnect when sessionId or reconnectTrigger changes
  useEffect(() => {
    if (prevSessionIdRef.current !== sessionId) {
      prevSessionIdRef.current = sessionId;
      reconnectAttemptsRef.current = 0;
      isSendingRef.current = false;
    }

    if (!sessionId) {
      return;
    }

    let active = true;
    let reconnectTimeoutId: ReturnType<typeof setTimeout> | null = null;

    const url = buildWsUrl(sessionId);
    const socket = new WebSocket(url);
    ws.current = socket;

    socket.onopen = () => {
      if (active) {
        reconnectAttemptsRef.current = 0;
        setWsState((prev) => ({
          ...prev,
          sessionId,
          isConnected: true,
          connectionStatus: 'connected',
          sessionError: null,
        }));
      }
    };

    socket.onclose = (event) => {
      if (!active) return;

      isSendingRef.current = false;

      // Code 1008: Policy Violation (invalid/expired token OR deleted/forbidden session)
      if (event.code === 1008) {
        const reason = (event.reason || '').toLowerCase();
        const isAuthFailure =
          reason.includes('token') ||
          reason.includes('unauth') ||
          reason.includes('expired');

        if (isAuthFailure) {
          setWsState({
            sessionId,
            isConnected: false,
            isThinking: false,
            connectionStatus: 'unauthorized',
            sessionError: 'Authentication expired. Please sign in again.',
          });
          if (typeof window !== 'undefined') {
            localStorage.removeItem('access_token');
            window.location.href = '/login';
          }
          return;
        }

        // Stop reconnect loop for missing / forbidden session (H-07)
        setWsState({
          sessionId,
          isConnected: false,
          isThinking: false,
          connectionStatus: 'not_found',
          sessionError: event.reason || 'This session was not found or has been deleted.',
        });
        return;
      }

      // Clean normal close
      if (event.code === 1000) {
        setWsState((prev) => ({
          ...prev,
          sessionId,
          isConnected: false,
          isThinking: false,
          connectionStatus: 'disconnected',
        }));
        return;
      }

      // Stop infinite reconnect spam after MAX_RECONNECT_ATTEMPTS (H-07)
      if (reconnectAttemptsRef.current >= MAX_RECONNECT_ATTEMPTS) {
        setWsState({
          sessionId,
          isConnected: false,
          isThinking: false,
          connectionStatus: 'disconnected',
          sessionError:
            'Unable to connect to this research session. It may have been deleted or the server is unreachable.',
        });
        return;
      }

      reconnectAttemptsRef.current += 1;
      setWsState((prev) => ({
        ...prev,
        sessionId,
        isConnected: false,
        isThinking: false,
        connectionStatus: 'reconnecting',
      }));
      const delayMs = 2000 * Math.pow(2, reconnectAttemptsRef.current - 1);
      reconnectTimeoutId = setTimeout(() => {
        if (active) {
          setReconnectTrigger((c) => c + 1);
        }
      }, delayMs);
    };

    socket.onerror = () => {
      if (active) {
        setWsState((prev) => ({ ...prev, sessionId, isConnected: false }));
      }
    };

    socket.onmessage = (e) => {
      if (active) {
        handleEvent(e.data);
      }
    };

    return () => {
      active = false;
      isSendingRef.current = false;
      socket.close(1000);
      ws.current = null;
      if (reconnectTimeoutId) clearTimeout(reconnectTimeoutId);
    };
  }, [sessionId, reconnectTrigger, handleEvent]);

  const reconnect = useCallback(() => {
    if (!sessionId) return;
    reconnectAttemptsRef.current = 0;
    setWsState({
      sessionId,
      isConnected: false,
      isThinking: false,
      connectionStatus: 'connecting',
      sessionError: null,
    });
    setReconnectTrigger((c) => c + 1);
  }, [sessionId]);

  const sendMessage = useCallback<ChatSendFn>(
    (question: string, selectedDoc?: string | null) => {
      const trimmed = question.trim();
      if (!trimmed) return false;
      // Synchronous guard against rapid double/triple clicks (C-10)
      if (isSendingRef.current) return false;
      if (!ws.current || ws.current.readyState !== WebSocket.OPEN) return false;

      isSendingRef.current = true;

      const userMsg: DisplayMessage = {
        id: crypto.randomUUID(),
        session_id: sessionId ?? '',
        role: 'user',
        content: trimmed,
        created_at: new Date().toISOString(),
      };

      const agentMsg = {
        role: 'agent' as const,
        content: '',
        activeNodes: [],
        exportLinks: [],
        export_links: [],
        isStreaming: true as const,
      } as DisplayMessage;

      setMessages((prev) => [...prev, userMsg, agentMsg]);
      setWsState((prev) => ({ ...prev, sessionId, isThinking: true }));
      resetStream();

      const activeDomain =
        (typeof window !== 'undefined' ? window.localStorage.getItem('active_domain') : '') ||
        'all';

      try {
        ws.current.send(
          JSON.stringify({
            question: trimmed,
            domain: activeDomain,
            selected_doc: selectedDoc || null,
          })
        );
        return true;
      } catch {
        isSendingRef.current = false;
        setWsState((prev) => ({ ...prev, sessionId, isThinking: false }));
        return false;
      }
    },
    [sessionId, resetStream]
  );

  const loadHistory = useCallback((history: DisplayMessage[]) => {
    setMessages(history);
  }, []);

  return {
    messages,
    isConnected,
    connectionStatus,
    sessionError,
    isThinking,
    sendMessage,
    loadHistory,
    reconnect,
  };
}
