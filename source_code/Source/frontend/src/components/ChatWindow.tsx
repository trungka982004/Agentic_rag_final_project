'use client';

import React, { useEffect, useMemo, useRef, useState, useCallback, KeyboardEvent } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileText,
  GitBranch,
  Globe,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Send,
  Sigma,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import type { DisplayMessage, User, ExportLink } from '@/types';
import { apiUploadDocument } from '@/services/api';
import MessageBubble from './MessageBubble';
import AgentThoughtBar from './AgentThoughtBar';
import ScientificConsole from './ScientificConsole';

const SUGGESTIONS = [
  { icon: BookOpen, text: 'Explain quicksort algorithm and its time complexity' },
  { icon: Globe, text: 'Compare TCP and UDP for low-latency streaming' },
  { icon: GitBranch, text: 'Draw a microservices architecture using Mermaid' },
  { icon: Sigma, text: 'Solve differential equation $\\frac{dy}{dx} = 2x$' },
];

interface Props {
  messages: DisplayMessage[];
  isConnected: boolean;
  isThinking: boolean;
  onSend: (text: string, selectedDoc?: string | null) => void;
  user: User | null;
  sessionTitle?: string;
}

export default function ChatWindow({
  messages,
  isConnected,
  isThinking,
  onSend,
}: Props) {
  const [input, setInput] = useState('');
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [exportLinkOverrides, setExportLinkOverrides] = useState<Record<string, ExportLink[]>>({});
  const [uploadingFile, setUploadingFile] = useState(false);
  const [attachedFile, setAttachedFile] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [consoleOpen, setConsoleOpen] = useState(true);

  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Listen for document attachment event from Sidebar
  useEffect(() => {
    const handleAttach = (e: Event) => {
      const customEvent = e as CustomEvent<{ name?: string }>;
      if (customEvent.detail?.name) {
        const fileName = customEvent.detail.name;
        setUploadError(null);
        setAttachedFile(fileName);
        setInput((prev) => {
          const base = prev.trim();
          if (base) return `${base} (related to document ${fileName})`;
          return `Summarize document ${fileName} for me.`;
        });
        textareaRef.current?.focus();
      }
    };
    window.addEventListener('attach-document-to-chat', handleAttach);
    return () => {
      window.removeEventListener('attach-document-to-chat', handleAttach);
    };
  }, []);

  const uploadPdfFile = useCallback(async (file: File) => {
    setUploadError(null);
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Only PDF files (.pdf) are supported.');
      return;
    }
    setUploadingFile(true);
    setAttachedFile(null);
    try {
      const activeDomain =
        (typeof window !== 'undefined' ? window.localStorage.getItem('active_domain') : '') || 'it';
      await apiUploadDocument(file, activeDomain);
      setAttachedFile(file.name);
      setInput((prev) => {
        const base = prev.trim();
        if (base) return `${base} (related to document ${file.name})`;
        return `Summarize document ${file.name} for me.`;
      });
      window.dispatchEvent(new Event('document-uploaded'));
    } catch (err) {
      console.error(err);
      setUploadError('Document upload failed. Please try again.');
    } finally {
      setUploadingFile(false);
    }
  }, []);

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
    if (!text || isThinking || !isConnected) return;
    onSend(text, attachedFile);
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
        setAttachedFile(internalFileName);
        setInput((prev) => {
          const base = prev.trim();
          if (base) return `${base} (related to document ${internalFileName})`;
          return `Summarize document ${internalFileName} for me.`;
        });
        textareaRef.current?.focus();
        return;
      }

      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        await uploadPdfFile(files[0]);
      }
    },
    [uploadPdfFile]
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

  return (
    <div className="flex h-full w-full min-h-0 overflow-hidden bg-[var(--bg-canvas)]">
      {/* Center Column: Research Conversation */}
      <div
        className="relative flex min-w-0 flex-1 flex-col overflow-hidden"
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {/* Console Toggle Floating Action (Desktop/Tablet) */}
        <div className="pointer-events-none absolute right-4 top-3 z-20 hidden lg:flex">
          <button
            type="button"
            onClick={() => setConsoleOpen((prev) => !prev)}
            aria-label={consoleOpen ? 'Hide scientific console' : 'Show scientific console'}
            title={consoleOpen ? 'Hide scientific console' : 'Show scientific console'}
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)]/95 px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] shadow-[var(--shadow-1)] backdrop-blur-sm transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {consoleOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span>Console</span>
          </button>
        </div>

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
        <div className={['min-h-0 flex-1 overflow-y-auto', isEmpty ? 'p-0' : 'px-4 py-5 md:px-6'].join(' ')}>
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
                  Query indexed academic papers, verify formulas, generate Mermaid architecture diagrams, or run Python analysis.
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
              {localMessages.map((msg, i) => (
                <div key={msg.id ?? i} className="animate-fade-up">
                  {msg.isStreaming && msg.activeNodes && msg.activeNodes.length > 0 && (
                    <AgentThoughtBar nodes={msg.activeNodes} isStreaming={msg.isStreaming} />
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
              ))}

              {isThinking && (
                <div className="my-2 flex items-center gap-2.5" aria-live="polite" aria-label="Assistant is thinking">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--primary-fixed-dim)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
                    <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5">
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                    <span className="typing-dot" />
                  </div>
                </div>
              )}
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
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" strokeWidth={1.75} aria-hidden="true" />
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
                  onClick={() => setAttachedFile(null)}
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
                    : 'Reconnecting to research engine...'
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

            {!isConnected && (
              <p className="mt-2 text-center text-xs text-[var(--status-warning)]">
                Connection interrupted. Attempting to reconnect automatically...
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Right Column: Scientific Console */}
      {consoleOpen && (
        <div className="hidden h-full w-[380px] shrink-0 lg:block">
          <ScientificConsole
            selectedMessage={selectedMessage}
            onUpdateMessageLinks={handleUpdateMessageLinks}
            allMessages={localMessages}
          />
        </div>
      )}
    </div>
  );
}
