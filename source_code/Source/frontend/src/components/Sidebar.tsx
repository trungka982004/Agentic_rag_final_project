'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  FolderOpen,
  GitMerge,
  Loader2,
  MessageSquare,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ChatSession, User } from '@/types';
import type { WorkbenchTab } from './chat/AiResearchWorkbench';
import {
  apiCreateSession,
  apiDeleteSession,
  apiListDocuments,
  apiRenameSession,
  apiUploadDocument,
  extractApiError,
  type DocumentInfo,
} from '@/services/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Skeleton } from '@/components/ui';

export const BUILTIN_DOMAINS: { id: string; label: string }[] = [
  { id: 'all', label: 'All Domains (Auto)' },
  { id: 'it', label: 'Computer Science' },
  { id: 'math', label: 'Mathematics' },
  { id: 'physics', label: 'Physics' },
  { id: 'electronics', label: 'Electronics' },
  { id: 'medicine', label: 'Medicine' },
  { id: 'economics', label: 'Economics' },
  { id: 'law', label: 'Law' },
  { id: 'agriculture', label: 'Agriculture' },
];

const BUILTIN_DOMAIN_IDS = new Set(BUILTIN_DOMAINS.map((d) => d.id));

interface Props {
  sessions: ChatSession[];
  user: User | null;
  onLogout: () => void;
  onSessionCreated: (session: ChatSession) => void;
  onSessionDeleted: (id: string) => void;
  onSessionRenamed?: (id: string, title: string) => void;
  isLoading?: boolean;
  /** Optional mobile drawer close callback */
  onClose?: () => void;
}

export default function Sidebar({
  sessions,
  onSessionCreated,
  onSessionDeleted,
  onSessionRenamed,
  isLoading,
  onClose,
}: Props) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [creating, setCreating] = useState(false);
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [docsLoading, setDocsLoading] = useState(true);
  const [selectedDomain, setSelectedDomain] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem('active_domain') || 'all';
    }
    return 'all';
  });
  const [customDomains, setCustomDomains] = useState<{ id: string; label: string }[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('custom_domains');
        if (saved) {
          const parsed = JSON.parse(saved) as { id: string; label: string }[];
          if (Array.isArray(parsed)) {
            return parsed.filter((d) => d?.id && !BUILTIN_DOMAIN_IDS.has(d.id.toLowerCase()));
          }
        }
      } catch {
        // Ignore malformed localStorage
      }
    }
    return [];
  });
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showAllChats, setShowAllChats] = useState(false);

  // Inline rename state (H-12)
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [savingRename, setSavingRename] = useState(false);

  // Inline delete confirmation state (M-08)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Active AI Workbench tool highlight (synced with ChatWindow)
  const [activeWorkbench, setActiveWorkbench] = useState<{ open: boolean; tab: WorkbenchTab }>({
    open: false,
    tab: 'literature',
  });
  const [openingWorkbench, setOpeningWorkbench] = useState<WorkbenchTab | null>(null);

  useEffect(() => {
    const onWorkbenchState = (e: Event) => {
      const custom = e as CustomEvent<{ open?: boolean; tab?: WorkbenchTab }>;
      if (typeof custom.detail?.open === 'boolean' && custom.detail?.tab) {
        setActiveWorkbench({ open: custom.detail.open, tab: custom.detail.tab });
      }
    };
    window.addEventListener('ai-workbench-state-changed', onWorkbenchState);
    return () => window.removeEventListener('ai-workbench-state-changed', onWorkbenchState);
  }, []);

  // Sync selectedDomain to localStorage and notify ChatWindow/ChatLayout (C-08, U-05)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('active_domain', selectedDomain);
      window.dispatchEvent(
        new CustomEvent('active-domain-changed', { detail: { domain: selectedDomain } })
      );
    }
  }, [selectedDomain]);

  const applyDocuments = useCallback((data: DocumentInfo[]) => {
    setDocuments(data);

    const detectedCustoms: { id: string; label: string }[] = [];
    data.forEach((doc) => {
      const domainId = (doc.author || '').toLowerCase().trim();
      if (domainId && !BUILTIN_DOMAIN_IDS.has(domainId) && !detectedCustoms.some((d) => d.id === domainId)) {
        const rawLabel = doc.author;
        const label = (rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1).toLowerCase()).replace(/_/g, ' ');
        detectedCustoms.push({ id: domainId, label });
      }
    });

    if (detectedCustoms.length > 0) {
      setCustomDomains((prev) => {
        const combined = prev.filter((d) => !BUILTIN_DOMAIN_IDS.has(d.id.toLowerCase()));
        detectedCustoms.forEach((dc) => {
          if (!combined.some((c) => c.id === dc.id)) {
            combined.push(dc);
          }
        });
        if (typeof window !== 'undefined') {
          window.localStorage.setItem('custom_domains', JSON.stringify(combined));
        }
        return combined;
      });
    }
  }, []);

  const fetchDocs = useCallback(async () => {
    try {
      const data = await apiListDocuments();
      applyDocuments(data);
    } catch (e) {
      console.error(e);
    }
  }, [applyDocuments]);

  useEffect(() => {
    let cancelled = false;
    apiListDocuments()
      .then((data) => {
        if (!cancelled) applyDocuments(data);
      })
      .catch((e) => console.error(e))
      .finally(() => {
        if (!cancelled) setDocsLoading(false);
      });

    const handleDocUploaded = () => {
      void fetchDocs();
    };
    window.addEventListener('document-uploaded', handleDocUploaded);
    return () => {
      cancelled = true;
      window.removeEventListener('document-uploaded', handleDocUploaded);
    };
  }, [applyDocuments, fetchDocs]);

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith('.pdf'));
      if (files.length === 0) {
        setUploadNotice({ type: 'error', text: 'Only .pdf files are supported.' });
        return;
      }
      const targetDomain = selectedDomain === 'all' ? 'it' : selectedDomain;
      setUploading(true);
      setUploadNotice(null);
      try {
        for (const file of files) {
          await apiUploadDocument(file, targetDomain);
        }
        const domainSuffix = selectedDomain === 'all' ? ' to Computer Science' : '';
        setUploadNotice({
          type: 'success',
          text: `Uploaded ${files.length} ${files.length === 1 ? 'document' : 'documents'}${domainSuffix}. Indexing in background.`,
        });
        await fetchDocs();
        window.dispatchEvent(new Event('document-uploaded'));
      } catch (err) {
        console.error(err);
        setUploadNotice({ type: 'error', text: extractApiError(err, 'Document upload failed.') });
      } finally {
        setUploading(false);
      }
    },
    [selectedDomain, fetchDocs]
  );

  const handleNewSession = useCallback(async () => {
    if (creating) return;
    setCreating(true);
    try {
      const session = await apiCreateSession('New Conversation');
      onSessionCreated(session);
      router.push(`/chat/${session.id}`);
      onClose?.();
    } catch (e) {
      console.error(e);
    } finally {
      setCreating(false);
    }
  }, [creating, onSessionCreated, router, onClose]);

  const startRename = useCallback((e: React.MouseEvent, session: ChatSession) => {
    e.preventDefault();
    e.stopPropagation();
    setConfirmDeleteId(null);
    setEditingSessionId(session.id);
    setEditingTitle(session.title || 'New Conversation');
  }, []);

  const cancelRename = useCallback(() => {
    setEditingSessionId(null);
    setEditingTitle('');
  }, []);

  const submitRename = useCallback(
    async (sessionId: string) => {
      const trimmed = editingTitle.trim();
      if (!trimmed || savingRename) {
        cancelRename();
        return;
      }
      setSavingRename(true);
      try {
        await apiRenameSession(sessionId, trimmed);
        onSessionRenamed?.(sessionId, trimmed);
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('chat-session-title-updated', {
              detail: { session_id: sessionId, title: trimmed },
            })
          );
        }
        setEditingSessionId(null);
        setEditingTitle('');
      } catch (err) {
        console.error('Rename session failed:', err);
        setUploadNotice({
          type: 'error',
          text: extractApiError(err, 'Could not rename conversation.'),
        });
      } finally {
        setSavingRename(false);
      }
    },
    [editingTitle, savingRename, cancelRename, onSessionRenamed]
  );

  const handleConfirmDelete = useCallback(
    async (e: React.MouseEvent, id: string) => {
      e.preventDefault();
      e.stopPropagation();
      if (deletingId) return;
      setDeletingId(id);
      try {
        await apiDeleteSession(id);
        onSessionDeleted(id);
        setConfirmDeleteId(null);
        if (pathname.includes(id)) router.push('/chat');
      } catch (err) {
        console.error(err);
      } finally {
        setDeletingId(null);
      }
    },
    [deletingId, onSessionDeleted, pathname, router]
  );

  const currentSessionId = pathname.startsWith('/chat/')
    ? pathname.split('/chat/')[1]?.split('/')[0]
    : undefined;

  const handleOpenWorkbenchTool = useCallback(
    async (tab: WorkbenchTab) => {
      if (currentSessionId) {
        window.dispatchEvent(new CustomEvent('open-ai-workbench', { detail: { tab } }));
        onClose?.();
        return;
      }

      if (openingWorkbench) return;
      setOpeningWorkbench(tab);
      try {
        if (typeof window !== 'undefined') {
          window.sessionStorage.setItem('pending_workbench_tab', tab);
        }
        if (sessions.length > 0) {
          router.push(`/chat/${sessions[0].id}`);
          onClose?.();
        } else {
          const session = await apiCreateSession('Khảo sát & Phân tích AI');
          onSessionCreated(session);
          router.push(`/chat/${session.id}`);
          onClose?.();
        }
      } catch (err) {
        console.error(err);
      } finally {
        setOpeningWorkbench(null);
      }
    },
    [currentSessionId, openingWorkbench, sessions, router, onSessionCreated, onClose]
  );

  const filteredDocs =
    selectedDomain === 'all'
      ? documents
      : documents.filter((doc) => doc.author.toLowerCase() === selectedDomain.toLowerCase());

  // Always keep the active session visible even if it falls outside the top 6 (U-08)
  const visibleSessions = (() => {
    if (showAllChats || sessions.length <= 6) return sessions;
    const topSix = sessions.slice(0, 6);
    if (!currentSessionId || topSix.some((s) => s.id === currentSessionId)) {
      return topSix;
    }
    const activeOutside = sessions.find((s) => s.id === currentSessionId);
    return activeOutside ? [...topSix, activeOutside] : topSix;
  })();

  const hiddenCount = Math.max(0, sessions.length - visibleSessions.length);

  return (
    <aside
      aria-label="Research sessions and corpus"
      className="flex h-full w-[260px] shrink-0 flex-col overflow-hidden border-r border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
    >
      {/* Panel Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-default)] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <FolderOpen
            className="h-4 w-4 shrink-0 text-[var(--secondary)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="truncate text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Sessions &amp; Corpus
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] md:hidden cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Primary CTA (Unified label "+ New Chat", U-08) */}
      <div className="shrink-0 border-b border-[var(--border-default)] p-3">
        <Button
          id="new-chat-btn"
          variant="primary"
          size="sm"
          fullWidth
          loading={creating}
          onClick={handleNewSession}
          leftIcon={<Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
        >
          New Chat
        </Button>
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 py-3">
        {/* AI Research Workbench Quick Tools (Spec §1.3, §3.2, §3.3, §4.4) */}
        <section aria-label="Công cụ hỗ trợ nghiên cứu AI" className="space-y-1.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Công cụ nghiên cứu AI
          </h2>
          <div className="space-y-1">
            {(
              [
                {
                  tab: 'literature' as WorkbenchTab,
                  title: 'Khảo sát & Khoảng trống',
                  desc: 'So sánh bài báo & gợi ý dàn ý',
                  icon: BookOpen,
                },
                {
                  tab: 'data' as WorkbenchTab,
                  title: 'Phân tích số liệu',
                  desc: 'Excel/CSV, thống kê & biểu đồ',
                  icon: BarChart3,
                },
                {
                  tab: 'workflow' as WorkbenchTab,
                  title: 'Điều phối nghiên cứu',
                  desc: 'Lập kế hoạch & duyệt sang Soạn thảo',
                  icon: GitMerge,
                },
              ] as const
            ).map((tool) => {
              const Icon = tool.icon;
              const isSelected = Boolean(
                currentSessionId && activeWorkbench.open && activeWorkbench.tab === tool.tab
              );
              const isLaunching = openingWorkbench === tool.tab;
              return (
                <button
                  key={tool.tab}
                  type="button"
                  disabled={Boolean(openingWorkbench)}
                  onClick={() => void handleOpenWorkbenchTool(tool.tab)}
                  className={[
                    'flex w-full items-start gap-2.5 rounded-[var(--radius-sm)] border px-2.5 py-2 text-left transition-colors cursor-pointer disabled:opacity-60',
                    isSelected
                      ? 'border-[var(--secondary)] bg-[var(--primary-fixed)] text-[var(--secondary)]'
                      : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--secondary)] hover:bg-[var(--bg-subtle)]',
                  ].join(' ')}
                >
                  <span className="mt-0.5 shrink-0">
                    {isLaunching ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Icon
                        className={[
                          'h-3.5 w-3.5',
                          isSelected ? 'text-[var(--secondary)]' : 'text-[var(--text-secondary)]',
                        ].join(' ')}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold leading-snug">{tool.title}</div>
                    <div className="truncate text-[10.5px] text-[var(--text-secondary)]">
                      {tool.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Corpus Upload + Domain Selector */}
        <section
          aria-label="Scientific corpus"
          className="space-y-2.5 border-t border-[var(--border-default)] pt-4"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Scientific Library
              </h2>
              {!docsLoading && (
                <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                  {filteredDocs.length}
                </span>
              )}
            </div>
            {/* Full-width domain selector so "All Domains (Auto)" & "Computer Science" never clip (C-08, U-05) */}
            <select
              aria-label="Active research domain"
              value={selectedDomain}
              onChange={async (e) => {
                setSelectedDomain(e.target.value);
                await fetchDocs();
              }}
              className="w-full cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
            >
              {BUILTIN_DOMAINS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
              {customDomains.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>

          {/* Compact PDF Dropzone */}
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload PDF research document"
            onClick={() => !uploading && fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (!uploading && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              if (!uploading && e.dataTransfer.files?.length) {
                void handleUploadFiles(e.dataTransfer.files);
              }
            }}
            className={[
              'flex flex-col items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-dashed px-3 py-3 text-center transition-colors',
              uploading ? 'cursor-wait opacity-70' : 'cursor-pointer',
              isDragOver
                ? 'border-[var(--secondary)] bg-[var(--primary-fixed)]'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--secondary)] hover:bg-[var(--bg-subtle)]',
            ].join(' ')}
          >
            {uploading ? (
              <>
                <Loader2
                  className="h-4 w-4 animate-spin text-[var(--secondary)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Uploading PDF...
                </span>
              </>
            ) : (
              <>
                <Upload
                  className="h-4 w-4 text-[var(--secondary)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="text-xs font-medium text-[var(--text-primary)]">
                  Upload PDF to corpus
                </span>
                <span className="text-[10.5px] text-[var(--text-secondary)]">
                  Click or drop .pdf files
                </span>
              </>
            )}
            <input
              ref={fileInputRef}
              id="sidebar-file-upload"
              type="file"
              multiple
              accept=".pdf"
              className="hidden"
              disabled={uploading}
              onChange={async (e) => {
                if (e.target.files && e.target.files.length > 0) {
                  await handleUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
          </div>

          {/* Inline Upload / Status Notice */}
          {uploadNotice && (
            <div
              role={uploadNotice.type === 'error' ? 'alert' : 'status'}
              className={[
                'flex items-start justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-[11px] leading-snug',
                uploadNotice.type === 'success'
                  ? 'bg-[var(--status-success-bg)] text-[var(--status-success)]'
                  : uploadNotice.type === 'error'
                    ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
                    : 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
              ].join(' ')}
            >
              <span className="flex items-start gap-1.5">
                {uploadNotice.type === 'success' && (
                  <CheckCircle2
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
                <span>{uploadNotice.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setUploadNotice(null)}
                aria-label="Dismiss notice"
                className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
              >
                <X className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Document List with Loading Skeleton (U-07) */}
          {docsLoading ? (
            <div className="space-y-1.5" aria-label="Loading corpus documents">
              {Array.from({ length: 3 }).map((_, idx) => (
                <Skeleton key={idx} height={34} rounded="sm" />
              ))}
            </div>
          ) : filteredDocs.length === 0 ? (
            <p className="py-2 text-center text-xs text-[var(--text-secondary)]">
              No documents in this domain yet.
            </p>
          ) : (
            <div className="space-y-1.5">
              {filteredDocs.slice(0, 5).map((doc) => {
                const isReady = doc.status === 'done';
                return (
                  <div
                    key={doc.id}
                    draggable={isReady}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', doc.name);
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    onClick={() => {
                      if (isReady) {
                        window.dispatchEvent(
                          new CustomEvent('attach-document-to-chat', { detail: { name: doc.name } })
                        );
                        onClose?.();
                      } else {
                        setUploadNotice({
                          type: 'info',
                          text: `"${doc.name}" is still indexing. Please wait a moment.`,
                        });
                      }
                    }}
                    title={
                      isReady
                        ? 'Click to attach or drag into chat'
                        : 'Document is currently indexing...'
                    }
                    className={[
                      'sidebar-bookcase-item flex select-none items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs transition-colors',
                      isReady
                        ? 'cursor-grab hover:border-[var(--secondary)] hover:bg-[var(--bg-subtle)]'
                        : 'cursor-wait opacity-80',
                    ].join(' ')}
                  >
                    <FileText
                      className="h-3.5 w-3.5 shrink-0 text-[var(--status-danger)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate font-medium text-[var(--text-primary)]">
                      {doc.name}
                    </span>
                    <Badge
                      variant={isReady ? 'success' : 'warning'}
                      size="sm"
                      className="shrink-0 px-1.5 py-0 text-[10px]"
                    >
                      {isReady ? 'AI' : '...'}
                    </Badge>
                  </div>
                );
              })}

              {filteredDocs.length > 5 && (
                <Link
                  href="/settings/library"
                  onClick={() => onClose?.()}
                  className="flex items-center justify-center gap-1 py-1 text-xs font-medium text-[var(--secondary)] hover:underline"
                >
                  <span>View all ({filteredDocs.length}) in Library</span>
                  <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
        </section>

        {/* Chat History */}
        <section
          aria-label="Chat history"
          className="space-y-2 border-t border-[var(--border-default)] pt-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Chat History
            </h2>
            {sessions.length > 0 && (
              <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                {sessions.length}
              </span>
            )}
          </div>

          {isLoading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} height={38} rounded="sm" />
              ))}
            </div>
          ) : sessions.length === 0 ? (
            <p className="py-3 text-center text-xs text-[var(--text-secondary)]">
              No conversations yet.
            </p>
          ) : (
            <div className="space-y-1">
              {visibleSessions.map((session) => {
                const active = session.id === currentSessionId;
                const isEditing = editingSessionId === session.id;
                const isConfirmingDelete = confirmDeleteId === session.id;
                const isDeleting = deletingId === session.id;

                if (isEditing) {
                  return (
                    <div
                      key={session.id}
                      className="flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--ring-focus)] bg-[var(--bg-canvas)] px-2 py-1.5"
                    >
                      <input
                        type="text"
                        autoFocus
                        maxLength={255}
                        aria-label="Rename conversation"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void submitRename(session.id);
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            cancelRename();
                          }
                        }}
                        disabled={savingRename}
                        className="min-w-0 flex-1 bg-transparent text-xs font-medium text-[var(--text-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={savingRename}
                        onClick={() => void submitRename(session.id)}
                        aria-label="Save conversation name"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--status-success)] hover:bg-[var(--status-success-bg)] cursor-pointer"
                      >
                        {savingRename ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} aria-hidden="true" />
                        ) : (
                          <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={savingRename}
                        onClick={cancelRename}
                        aria-label="Cancel rename"
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      </button>
                    </div>
                  );
                }

                if (isConfirmingDelete) {
                  return (
                    <div
                      key={session.id}
                      role="alertdialog"
                      aria-label={`Confirm delete ${session.title || 'New Conversation'}`}
                      className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--status-danger)]/40 bg-[var(--status-danger-bg)] px-2.5 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-[var(--status-danger)]">
                        Delete chat?
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={(e) => void handleConfirmDelete(e, session.id)}
                          className="rounded-[var(--radius-sm)] bg-[var(--status-danger)] px-2 py-0.5 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-60 cursor-pointer"
                        >
                          {isDeleting ? 'Deleting...' : 'Delete'}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setConfirmDeleteId(null);
                          }}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={session.id} className="group relative">
                    <Link
                      href={`/chat/${session.id}`}
                      onClick={() => onClose?.()}
                      aria-current={active ? 'page' : undefined}
                      className={[
                        'flex items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 pr-14 text-left transition-colors',
                        active
                          ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                      ].join(' ')}
                    >
                      <MessageSquare
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className={[
                            'truncate text-[13px] leading-snug',
                            active
                              ? 'font-semibold text-[var(--secondary)]'
                              : 'font-medium text-[var(--text-primary)]',
                          ].join(' ')}
                        >
                          {session.title || 'New Conversation'}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {formatRelativeTime(session.updated_at)}
                        </div>
                      </div>
                    </Link>

                    {/* Rename & Delete Actions */}
                    <div
                      className={[
                        'absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5 transition-opacity',
                        active
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100',
                      ].join(' ')}
                    >
                      <button
                        type="button"
                        onClick={(e) => startRename(e, session)}
                        aria-label={`Rename conversation ${session.title || 'New Conversation'}`}
                        title="Rename conversation"
                        className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditingSessionId(null);
                          setConfirmDeleteId(session.id);
                        }}
                        aria-label={`Delete conversation ${session.title || 'New Conversation'}`}
                        title="Delete conversation"
                        className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}

              {sessions.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllChats((prev) => !prev)}
                  className="flex w-full items-center justify-center gap-1 rounded-[var(--radius-sm)] py-1.5 text-xs font-medium text-[var(--secondary)] transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  {showAllChats ? (
                    <>
                      <span>Show less</span>
                      <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </>
                  ) : (
                    <>
                      <span>Show all ({hiddenCount} more)</span>
                      <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
