'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback, KeyboardEvent } from 'react';
import { usePathname } from 'next/navigation';
import {
  AlertCircle,
  BookOpen,
  FileText,
  FlaskConical,
  GitBranch,
  Globe,
  Layers,
  Loader2,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  RefreshCw,
  Send,
  Sigma,
  Sparkles,
  UploadCloud,
  WifiOff,
  X,
} from 'lucide-react';
import type { ActiveNode, DisplayMessage, User, ExportLink } from '@/types';
import type { WSConnectionStatus } from '@/hooks/useWebSocket';
import { apiGetSystemConfig, apiUploadDocument, extractApiError } from '@/services/api';
import { BUILTIN_DOMAINS } from './Sidebar';
import MessageBubble from './MessageBubble';
import AgentThoughtBar from './AgentThoughtBar';
import ScientificConsole from './ScientificConsole';
import AiResearchWorkbench, { type WorkbenchTab } from './chat/AiResearchWorkbench';

const SOFT_CHAR_LIMIT = 4000;
const WORKBENCH_OPEN_KEY = 'scistudio_chat_workbench_open';
const WORKBENCH_TAB_KEY = 'scistudio_chat_workbench_tab';
const PENDING_WORKBENCH_TAB_KEY = 'pending_workbench_tab';

function isValidWorkbenchTab(val: string | null): val is WorkbenchTab {
  return val === 'literature' || val === 'data' || val === 'workflow';
}

const SUGGESTIONS = [
  { icon: BookOpen, text: 'Explain quicksort algorithm and its time complexity' },
  { icon: Globe, text: 'Compare TCP and UDP for low-latency streaming' },
  { icon: GitBranch, text: 'Draw a microservices architecture using Mermaid' },
  { icon: Sigma, text: 'Solve differential equation dy/dx = 2x' },
];

function getDomainLabel(domainId: string): string {
  const clean = (domainId || 'all').toLowerCase().trim();
  const builtin = BUILTIN_DOMAINS.find((d) => d.id === clean);
  if (builtin) return builtin.label;
  return (clean.charAt(0).toUpperCase() + clean.slice(1)).replace(/_/g, ' ');
}

function getMessageNodes(msg: DisplayMessage): ActiveNode[] {
  const rec = msg as unknown as { activeNodes?: ActiveNode[] };
  return Array.isArray(rec.activeNodes) ? rec.activeNodes : [];
}

interface Props {
  messages: DisplayMessage[];
  isConnected: boolean;
  connectionStatus?: WSConnectionStatus;
  onReconnect?: () => void;
  isThinking: boolean;
  onSend: (text: string, selectedDoc?: string | null) => boolean | void;
  user: User | null;
  sessionTitle?: string;
}

export default function ChatWindow({
  messages,
  isConnected,
  connectionStatus,
  onReconnect,
  isThinking,
  onSend,
}: Props) {
  const pathname = usePathname() || '';
  const currentSessionId = pathname.startsWith('/chat/')
    ? pathname.split('/chat/')[1]?.split('/')[0]
    : undefined;

  const [input, setInput] = useState('');
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [exportLinkOverrides, setExportLinkOverrides] = useState<Record<string, ExportLink[]>>({});
  const [uploadingFile, setUploadingFile] = useState(false);
  const [attachedFile, setAttachedFile] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(true);
  const [mobileConsoleOpen, setMobileConsoleOpen] = useState(false);

  // AI Research Workbench mode state (persists across F5 reload for WorkflowRun tracking)
  const [workbenchState, setWorkbenchState] = useState<{ open: boolean; tab: WorkbenchTab }>(() => {
    if (typeof window !== 'undefined') {
      const pending = window.sessionStorage.getItem(PENDING_WORKBENCH_TAB_KEY);
      if (isValidWorkbenchTab(pending)) {
        window.sessionStorage.removeItem(PENDING_WORKBENCH_TAB_KEY);
        window.sessionStorage.setItem(WORKBENCH_OPEN_KEY, '1');
        window.sessionStorage.setItem(WORKBENCH_TAB_KEY, pending);
        return { open: true, tab: pending };
      }
      const savedOpen = window.sessionStorage.getItem(WORKBENCH_OPEN_KEY) === '1';
      const savedTab = window.sessionStorage.getItem(WORKBENCH_TAB_KEY);
      return {
        open: savedOpen,
        tab: isValidWorkbenchTab(savedTab) ? savedTab : 'literature',
      };
    }
    return { open: false, tab: 'literature' };
  });

  const workbenchOpen = workbenchState.open;
  const workbenchTab = workbenchState.tab;

  const setWorkbenchOpen = useCallback((open: boolean) => {
    setWorkbenchState((prev) => ({ ...prev, open }));
  }, []);

  const setWorkbenchTab = useCallback((tab: WorkbenchTab) => {
    setWorkbenchState({ open: true, tab });
  }, []);

  // Sync workbench open/tab state to sessionStorage & notify Sidebar active highlight
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.sessionStorage.setItem(WORKBENCH_OPEN_KEY, workbenchOpen ? '1' : '0');
    window.sessionStorage.setItem(WORKBENCH_TAB_KEY, workbenchTab);
    window.dispatchEvent(
      new CustomEvent('ai-workbench-state-changed', {
        detail: { open: workbenchOpen, tab: workbenchTab },
      })
    );
  }, [workbenchOpen, workbenchTab]);

  // Listen for Sidebar quick-launch workbench events
  useEffect(() => {
    const onOpenWorkbench = (e: Event) => {
      const custom = e as CustomEvent<{ tab?: string }>;
      const requestedTab = custom.detail?.tab ?? null;
      if (isValidWorkbenchTab(requestedTab)) {
        setWorkbenchState({ open: true, tab: requestedTab });
      } else {
        setWorkbenchState((prev) => ({ ...prev, open: true }));
      }
    };
    window.addEventListener('open-ai-workbench', onOpenWorkbench);
    return () => window.removeEventListener('open-ai-workbench', onOpenWorkbench);
  }, []);

  // Active domain & Offline mode indicator state (U-05)
  const [activeDomain, setActiveDomain] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem('active_domain') || 'all';
    }
    return 'all';
  });
  const [strictOfflineMode, setStrictOfflineMode] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Synchronous send guard against rapid double/triple clicks (C-10)
  const isSendingRef = useRef(false);
  const prevThinkingRef = useRef(isThinking);

  // Track auto-inserted attachment prompt so clicking twice doesn't duplicate and X removes it cleanly (U-09)
  const attachedFileRef = useRef<string | null>(null);
  useEffect(() => {
    attachedFileRef.current = attachedFile;
  }, [attachedFile]);

  // Reset synchronous send guard once response completes or socket disconnects
  useEffect(() => {
    if ((prevThinkingRef.current && !isThinking) || !isConnected) {
      isSendingRef.current = false;
    }
    prevThinkingRef.current = isThinking;
  }, [isThinking, isConnected]);

  // Fetch strict_offline_mode setting for Offline Mode badge (U-05)
  useEffect(() => {
    let cancelled = false;
    apiGetSystemConfig()
      .then((cfg) => {
        if (!cancelled) {
          setStrictOfflineMode(Boolean(cfg?.strict_offline_mode));
        }
      })
      .catch(() => {
        // Non-fatal if settings endpoint unavailable
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep activeDomain badge synced with Sidebar selector changes (U-05)
  useEffect(() => {
    const onDomainChange = (e: Event) => {
      const custom = e as CustomEvent<{ domain?: string }>;
      if (custom.detail?.domain) {
        setActiveDomain(custom.detail.domain);
      }
    };
    window.addEventListener('active-domain-changed', onDomainChange);
    return () => window.removeEventListener('active-domain-changed', onDomainChange);
  }, []);

  const attachDocumentWithPrompt = useCallback((fileName: string) => {
    setUploadError(null);

    // Prevent duplicate prompt injection when clicking the same PDF twice (U-09)
    if (attachedFileRef.current === fileName) {
      textareaRef.current?.focus();
      return;
    }

    const previousFile = attachedFileRef.current;
    setAttachedFile(fileName);

    setInput((prev) => {
      let cleaned = prev;

      // Remove prior auto-inserted phrase if switching attached files
      if (previousFile) {
        const prevFull = `Summarize document ${previousFile} for me.`;
        const prevSuffix = ` (related to document ${previousFile})`;
        if (cleaned.trim() === prevFull) {
          cleaned = '';
        } else if (cleaned.includes(prevSuffix)) {
          cleaned = cleaned.replace(prevSuffix, '').trim();
        }
      }

      const base = cleaned.trim();
      if (!base) {
        return `Summarize document ${fileName} for me.`;
      }
      if (base.toLowerCase().includes(fileName.toLowerCase())) {
        return base;
      }
      return `${base} (related to document ${fileName})`;
    });

    textareaRef.current?.focus();
  }, []);

  const handleDetachFile = useCallback(() => {
    const fileToRemove = attachedFileRef.current;
    setAttachedFile(null);
    if (!fileToRemove) return;

    // Remove auto-inserted PDF prompt phrase cleanly when user clicks X (U-09)
    setInput((prev) => {
      const fullPhrase = `Summarize document ${fileToRemove} for me.`;
      const suffixPhrase = ` (related to document ${fileToRemove})`;
      if (prev.trim() === fullPhrase) {
        return '';
      }
      if (prev.includes(suffixPhrase)) {
        return prev.replace(suffixPhrase, '').trim();
      }
      return prev;
    });
  }, []);

  // Listen for document attachment event from Sidebar
  useEffect(() => {
    const handleAttach = (e: Event) => {
      const customEvent = e as CustomEvent<{ name?: string }>;
      if (customEvent.detail?.name) {
        attachDocumentWithPrompt(customEvent.detail.name);
      }
    };
    window.addEventListener('attach-document-to-chat', handleAttach);
    return () => {
      window.removeEventListener('attach-document-to-chat', handleAttach);
    };
  }, [attachDocumentWithPrompt]);

  const uploadPdfFile = useCallback(
    async (file: File) => {
      setUploadError(null);
      if (!file.name.toLowerCase().endsWith('.pdf')) {
        setUploadError('Only PDF files (.pdf) are supported.');
        return;
      }
      setUploadingFile(true);
      try {
        const storedDomain =
          (typeof window !== 'undefined' ? window.localStorage.getItem('active_domain') : '') ||
          'it';
        const uploadDomain = storedDomain === 'all' ? 'it' : storedDomain;
        await apiUploadDocument(file, uploadDomain);
        attachDocumentWithPrompt(file.name);
        window.dispatchEvent(new Event('document-uploaded'));
      } catch (err) {
        console.error(err);
        setUploadError(extractApiError(err, 'Document upload failed. Please try again.'));
      } finally {
        setUploadingFile(false);
      }
    },
    [attachDocumentWithPrompt]
  );

  const handleChatFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    await uploadPdfFile(files[0]);
    e.target.value = '';
  };

  const localMessages = useMemo(
    () =>
      messages.map((m) => {
        if (m.id && exportLinkOverrides[m.id]) {
          const links = exportLinkOverrides[m.id];
          return {
            ...m,
            export_links: links,
            exportLinks: links,
          };
        }
        return m;
      }),
    [messages, exportLinkOverrides]
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
  }, [input]);

  const handleSend = useCallback(() => {
    const text = input.trim();
    // Synchronous guard prevents rapid double/triple clicks from sending duplicates (C-10)
    if (!text || isThinking || !isConnected || isSendingRef.current) return;

    isSendingRef.current = true;
    const sent = onSend(text, attachedFile);
    if (sent === false) {
      isSendingRef.current = false;
      return;
    }

    setInput('');
    setAttachedFile(null);
    setUploadError(null);
  }, [input, isThinking, isConnected, onSend, attachedFile]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      setUploadError(null);

      const internalFileName = e.dataTransfer.getData('text/plain');
      if (internalFileName && internalFileName.toLowerCase().endsWith('.pdf')) {
        attachDocumentWithPrompt(internalFileName);
        return;
      }

      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        await uploadPdfFile(files[0]);
      }
    },
    [attachDocumentWithPrompt, uploadPdfFile]
  );

  const handleKey = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  const handleUpdateMessageLinks = useCallback((msgId: string, links: ExportLink[]) => {
    setExportLinkOverrides((prev) => ({
      ...prev,
      [msgId]: links,
    }));
  }, []);

  const agentMessages = localMessages.filter((m) => m.role === 'agent');
  const lastAgentMessage = agentMessages[agentMessages.length - 1] || null;
  const selectedMessage = selectedMessageId
    ? localMessages.find((m) => m.id === selectedMessageId) || null
    : lastAgentMessage;

  const isEmpty = localMessages.length === 0;
  const canSend = Boolean(input.trim()) && !isThinking && isConnected;
  const isOverSoftLimit = input.length > SOFT_CHAR_LIMIT;
  const showCharCounter = input.length > 1500;

  return (
    <div className="flex h-full min-h-0 w-full overflow-hidden bg-[var(--bg-canvas)]">
      {/* Center Column: Research Conversation */}
      <div
        className="relative flex min-w-0 flex-1 flex-col overflow-hidden"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Non-overlapping Chat Utility Header: Mode Switcher + Active Domain + Offline Mode + Console Toggle (U-05, M-06, M-07) */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)]/80 px-4 py-2 backdrop-blur-sm">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {/* Mode Switcher: Research Chat vs AI Research Workbench */}
            <div
              role="group"
              aria-label="Chế độ làm việc"
              className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5"
            >
              <button
                type="button"
                onClick={() => setWorkbenchOpen(false)}
                aria-pressed={!workbenchOpen}
                className={[
                  'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                  !workbenchOpen
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-[var(--shadow-1)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                <MessageSquare className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Hỏi đáp nghiên cứu</span>
              </button>
              <button
                type="button"
                onClick={() => setWorkbenchOpen(true)}
                aria-pressed={workbenchOpen}
                className={[
                  'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer',
                  workbenchOpen
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow-[var(--shadow-1)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                <FlaskConical className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Trợ lý nghiên cứu AI</span>
              </button>
            </div>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]">
              <Layers className="h-3 w-3 shrink-0 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">Domain: {getDomainLabel(activeDomain)}</span>
            </span>

            {strictOfflineMode && (
              <span
                title="Strict Offline Mode is enabled in Settings: local corpus only, web search & external exports disabled."
                className="inline-flex items-center gap-1 rounded-full border border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--status-warning)]"
              >
                <WifiOff className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Offline Mode</span>
              </span>
            )}
          </div>

          {!workbenchOpen && (
            <div className="flex shrink-0 items-center gap-1.5">
              {/* Desktop Console Toggle (>= 1024px) */}
              <button
                type="button"
                onClick={() => setConsoleOpen((prev) => !prev)}
                aria-label={consoleOpen ? 'Hide scientific console' : 'Show scientific console'}
                title={consoleOpen ? 'Hide scientific console' : 'Show scientific console'}
                className="hidden lg:inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                {consoleOpen ? (
                  <PanelRightClose className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <PanelRightOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>Console</span>
              </button>

              {/* Tablet/Mobile Slide-Over Console Toggle (< 1024px, M-06) */}
              <button
                type="button"
                onClick={() => setMobileConsoleOpen(true)}
                aria-label="Open scientific console"
                title="Open scientific console"
                className="inline-flex lg:hidden items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <PanelRightOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Console</span>
              </button>
            </div>
          )}
        </div>

        {/* AI Research Workbench Mode */}
        {workbenchOpen ? (
          <AiResearchWorkbench
            activeDomain={activeDomain}
            sessionId={currentSessionId}
            activeTab={workbenchTab}
            onTabChange={setWorkbenchTab}
            onReturnToChat={() => setWorkbenchOpen(false)}
          />
        ) : (
          <>

        {/* Drag-and-Drop PDF Overlay */}
        {isDragging && (
          <div className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center rounded-[var(--radius-lg)] border-2 border-dashed border-[var(--secondary)] bg-[var(--bg-surface)]/90 px-6 text-center backdrop-blur-sm">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
              <UploadCloud className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <h3 className="mb-1 text-base font-semibold text-[var(--text-primary)]">
              Drop PDF document to attach
            </h3>
            <p className="max-w-xs text-xs leading-relaxed text-[var(--text-secondary)]">
              Drag from your Scientific Library or drop a local PDF file to index and query it.
            </p>
          </div>
        )}

        {/* Message List / Empty State */}
        <div
          className={['min-h-0 flex-1 overflow-y-auto', isEmpty ? 'p-0' : 'px-4 py-5 md:px-6'].join(
            ' '
          )}
        >
          {isEmpty ? (
            <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center gap-6 px-6 py-10 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-lg)] border border-[var(--primary-fixed-dim)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
                <Sparkles className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
              </div>

              <div className="space-y-2">
                <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                  SciStudio Research Assistant
                </h2>
                <p className="mx-auto max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
                  Query indexed academic papers across 8 disciplines, verify formulas, synthesize literature, or generate Mermaid architecture diagrams.
                </p>
              </div>

              <div className="grid w-full max-w-xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => {
                  const Icon = s.icon;
                  return (
                    <button
                      key={s.text}
                      type="button"
                      onClick={() => {
                        setInput(s.text);
                        textareaRef.current?.focus();
                      }}
                      className="group flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-3 text-left transition-colors duration-150 hover:border-[var(--secondary)] hover:bg-[var(--primary-fixed)] cursor-pointer"
                    >
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors group-hover:bg-[var(--bg-surface)] group-hover:text-[var(--secondary)]">
                        <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <span className="text-xs font-medium leading-relaxed text-[var(--text-primary)]">
                        {s.text}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="mx-auto flex max-w-[820px] flex-col gap-1.5">
              {localMessages.map((msg, i) => {
                const msgNodes = getMessageNodes(msg);
                return (
                  <div key={msg.id ?? i} className="animate-fade-up">
                    {/* Keep completed reasoning steps visible as collapsible summary after streaming (H-09) */}
                    {msg.role === 'agent' && msgNodes.length > 0 && (
                      <AgentThoughtBar nodes={msgNodes} isStreaming={Boolean(msg.isStreaming)} />
                    )}
                    <MessageBubble
                      message={msg}
                      isSelected={msg.id === selectedMessage?.id}
                      onSelect={() => {
                        if (msg.role === 'agent' && msg.id) {
                          setSelectedMessageId(msg.id);
                        }
                      }}
                    />
                  </div>
                );
              })}

              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Sticky Composer */}
        <div
          className={[
            'shrink-0 bg-[var(--bg-canvas)] px-4 pb-4 pt-3 md:px-6',
            isEmpty ? '' : 'border-t border-[var(--border-default)]',
          ].join(' ')}
        >
          <div className="mx-auto max-w-[820px]">
            {/* Upload / Attachment / Error Chips */}
            {uploadingFile && (
              <div className="mb-2 inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--status-warning)]/30 bg-[var(--status-warning-bg)] px-3 py-1.5 text-xs font-medium text-[var(--status-warning)]">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                <span>Uploading and indexing PDF document...</span>
              </div>
            )}

            {uploadError && (
              <div
                role="alert"
                className="mb-2 inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3 py-1.5 text-xs font-medium text-[var(--status-danger)]"
              >
                <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{uploadError}</span>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  aria-label="Dismiss upload error"
                  className="ml-1 hover:opacity-75 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            )}

            {attachedFile && (
              <div className="mb-2 inline-flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-3 py-1.5 text-xs font-medium text-[var(--status-success)]">
                <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="max-w-[280px] truncate">{attachedFile}</span>
                <span className="opacity-80">(Attached)</span>
                <button
                  type="button"
                  onClick={handleDetachFile}
                  aria-label={`Remove attached file ${attachedFile}`}
                  className="ml-0.5 rounded p-0.5 transition-colors hover:bg-[var(--status-success)]/15 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Input Container */}
            <div className="flex items-end gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2.5 shadow-[var(--shadow-1)] transition-colors focus-within:border-[var(--ring-focus)] focus-within:ring-2 focus-within:ring-[var(--ring-focus)]/20">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingFile || !isConnected}
                aria-label="Attach PDF document"
                title="Attach PDF document"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                <Paperclip className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>

              <input
                ref={fileInputRef}
                id="chat-file-upload"
                type="file"
                accept=".pdf"
                className="hidden"
                disabled={uploadingFile || !isConnected}
                onChange={handleChatFileUpload}
              />

              <textarea
                id="chat-input"
                ref={textareaRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKey}
                placeholder={
                  isConnected
                    ? 'Ask a research question... (Enter to send, Shift+Enter for new line)'
                    : connectionStatus === 'disconnected'
                      ? 'Disconnected from research engine.'
                      : 'Connecting to research engine...'
                }
                aria-label="Research message input"
                rows={1}
                disabled={!isConnected}
                className="max-h-40 min-h-[28px] flex-1 resize-none border-0 bg-transparent py-1 font-sans text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none disabled:opacity-60"
              />

              <button
                id="chat-send-btn"
                type="button"
                onClick={handleSend}
                disabled={!canSend}
                aria-label="Send message"
                title="Send message"
                className={[
                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] transition-colors',
                  canSend
                    ? 'bg-[var(--primary)] text-[var(--on-primary)] hover:bg-[var(--primary-hover)] cursor-pointer'
                    : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] opacity-60 cursor-not-allowed',
                ].join(' ')}
              >
                <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            {/* Soft character limit warning (M-09) */}
            {showCharCounter && (
              <div
                role={isOverSoftLimit ? 'alert' : 'status'}
                className={[
                  'mt-1.5 flex items-center justify-between text-[11px]',
                  isOverSoftLimit
                    ? 'font-medium text-[var(--status-warning)]'
                    : 'text-[var(--text-secondary)]',
                ].join(' ')}
              >
                <span>
                  {isOverSoftLimit
                    ? 'Long prompt may exceed the model context window — consider summarizing or attaching a PDF.'
                    : 'Approaching recommended prompt length'}
                </span>
                <span className="shrink-0 font-mono">
                  {input.length.toLocaleString()} / {SOFT_CHAR_LIMIT.toLocaleString()}
                </span>
              </div>
            )}

            {/* Honest Connection Status Banner */}
            {!isConnected && (
              <div className="mt-2 flex items-center justify-center gap-2 text-xs text-[var(--status-warning)]">
                <span>
                  {connectionStatus === 'disconnected'
                    ? 'Connection lost. Reconnect attempts exhausted.'
                    : connectionStatus === 'connecting'
                      ? 'Connecting to research engine...'
                      : 'Connection interrupted. Attempting to reconnect...'}
                </span>
                {connectionStatus === 'disconnected' && onReconnect && (
                  <button
                    type="button"
                    onClick={onReconnect}
                    className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
          </>
        )}
      </div>

      {/* Right Column: Desktop Scientific Console (>= 1024px, shown in Chat mode) */}
      {!workbenchOpen && consoleOpen && (
        <div className="hidden h-full w-[380px] shrink-0 lg:block">
          <ScientificConsole
            selectedMessage={selectedMessage}
            onUpdateMessageLinks={handleUpdateMessageLinks}
            allMessages={localMessages}
          />
        </div>
      )}

      {/* Slide-Over Scientific Console Drawer for Tablet/Mobile (< 1024px, M-06) */}
      {!workbenchOpen && mobileConsoleOpen && (
        <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={() => setMobileConsoleOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-full max-w-[380px] shadow-[var(--shadow-2)]">
            <ScientificConsole
              selectedMessage={selectedMessage}
              onUpdateMessageLinks={handleUpdateMessageLinks}
              allMessages={localMessages}
              onClose={() => setMobileConsoleOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
