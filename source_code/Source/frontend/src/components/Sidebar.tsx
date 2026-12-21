'use client';

import React, { useState, useCallback, useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  FolderOpen,
  Loader2,
  MessageSquare,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ChatSession, User } from '@/types';
import {
  apiCreateSession,
  apiDeleteSession,
  apiListDocuments,
  apiUploadDocument,
  type DocumentInfo,
} from '@/services/api';
import { formatRelativeTime } from '@/lib/utils';
import { Badge, Button, Skeleton } from '@/components/ui';

interface Props {
  sessions: ChatSession[];
  user: User | null;
  onLogout: () => void;
  onSessionCreated: (session: ChatSession) => void;
  onSessionDeleted: (id: string) => void;
  isLoading?: boolean;
  /** Optional mobile drawer close callback */
  onClose?: () => void;
}

export default function Sidebar({
  sessions,
  onSessionCreated,
  onSessionDeleted,
  isLoading,
  onClose,
}: Props) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [creating, setCreating] = useState(false);
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [selectedDomain, setSelectedDomain] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.localStorage.getItem('active_domain') || 'it';
    }
    return 'it';
  });
  const [customDomains, setCustomDomains] = useState<{ id: string; label: string }[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('custom_domains');
        if (saved) return JSON.parse(saved);
      } catch {
        // Ignore malformed localStorage
      }
    }
    return [];
  });
  const [uploading, setUploading] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showAllChats, setShowAllChats] = useState(false);

  // Sync selectedDomain to localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('active_domain', selectedDomain);
    }
  }, [selectedDomain]);

  const applyDocuments = useCallback((data: DocumentInfo[]) => {
    setDocuments(data);

    const defaults = ['it', 'math', 'physics', 'electronics'];
    const detectedCustoms: { id: string; label: string }[] = [];
    data.forEach((doc) => {
      const domainId = doc.author.toLowerCase();
      const isDefault = defaults.includes(domainId);
      if (!isDefault && !detectedCustoms.some((d) => d.id === domainId)) {
        const rawLabel = doc.author;
        const label = (rawLabel.charAt(0) + rawLabel.slice(1).toLowerCase()).replace(/_/g, ' ');
        detectedCustoms.push({ id: domainId, label });
      }
    });

    if (detectedCustoms.length > 0) {
      setCustomDomains((prev) => {
        const combined = [...prev];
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
      .catch((e) => console.error(e));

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
      setUploading(true);
      setUploadNotice(null);
      try {
        for (const file of files) {
          await apiUploadDocument(file, selectedDomain);
        }
        setUploadNotice({
          type: 'success',
          text: `Uploaded ${files.length} ${files.length === 1 ? 'document' : 'documents'}. Indexing in background.`,
        });
        await fetchDocs();
        window.dispatchEvent(new Event('document-uploaded'));
      } catch (err) {
        console.error(err);
        setUploadNotice({ type: 'error', text: 'Document upload failed.' });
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

  const handleDelete = useCallback(
    async (e: React.MouseEvent, id: string) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        await apiDeleteSession(id);
        onSessionDeleted(id);
        if (pathname.includes(id)) router.push('/chat');
      } catch (e) {
        console.error(e);
      }
    },
    [onSessionDeleted, pathname, router]
  );

  const currentSessionId = pathname.split('/chat/')[1];
  const filteredDocs = documents.filter(
    (doc) => doc.author.toLowerCase() === selectedDomain.toLowerCase()
  );

  return (
    <aside
      aria-label="Research sessions and corpus"
      className="flex h-full w-[260px] shrink-0 flex-col overflow-hidden border-r border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
    >
      {/* Panel Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-default)] px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <FolderOpen className="h-4 w-4 shrink-0 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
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

      {/* Primary CTA */}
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
          New Conversation
        </Button>
      </div>

      {/* Scrollable Body */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 space-y-5">
        {/* Corpus Upload + Domain Selector */}
        <section aria-label="Scientific corpus" className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Scientific Library
            </h2>
            <select
              aria-label="Active research domain"
              value={selectedDomain}
              onChange={async (e) => {
                setSelectedDomain(e.target.value);
                await fetchDocs();
              }}
              className="max-w-[128px] cursor-pointer rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
            >
              <option value="it">Computer Science</option>
              <option value="math">Mathematics</option>
              <option value="physics">Physics</option>
              <option value="electronics">Electronics</option>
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
                handleUploadFiles(e.dataTransfer.files);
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
                <span className="text-xs font-medium text-[var(--text-secondary)]">Uploading PDF...</span>
              </>
            ) : (
              <>
                <Upload className="h-4 w-4 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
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
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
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

          {/* Document List */}
          {filteredDocs.length === 0 ? (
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
                      'sidebar-bookcase-item flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-2 text-xs transition-colors select-none',
                      isReady ? 'cursor-grab hover:border-[var(--secondary)] hover:bg-[var(--bg-subtle)]' : 'cursor-wait opacity-80',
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
                    <Badge variant={isReady ? 'success' : 'warning'} size="sm" className="shrink-0 px-1.5 py-0 text-[10px]">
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
        <section aria-label="Chat history" className="space-y-2 border-t border-[var(--border-default)] pt-4">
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
              {(showAllChats ? sessions : sessions.slice(0, 6)).map((session) => {
                const active = session.id === currentSessionId;
                return (
                  <div key={session.id} className="group relative">
                    <Link
                      href={`/chat/${session.id}`}
                      onClick={() => onClose?.()}
                      aria-current={active ? 'page' : undefined}
                      className={[
                        'flex items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 pr-8 text-left transition-colors',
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
                            active ? 'font-semibold text-[var(--secondary)]' : 'font-medium text-[var(--text-primary)]',
                          ].join(' ')}
                        >
                          {session.title || 'New Conversation'}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {formatRelativeTime(session.updated_at)}
                        </div>
                      </div>
                    </Link>

                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, session.id)}
                      aria-label={`Delete conversation ${session.title || 'New Conversation'}`}
                      title="Delete conversation"
                      className={[
                        'absolute right-1.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-opacity hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] cursor-pointer',
                        active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
                      ].join(' ')}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </button>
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
                      <span>Show all ({sessions.length - 6} more)</span>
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
