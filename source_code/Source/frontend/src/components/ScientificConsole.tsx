'use client';

import { useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import {
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileText,
  Info,
  Network,
  Quote,
  Search,
  Share2,
  Table2,
  X,
} from 'lucide-react';
import type { DisplayMessage, ExportLink } from '@/types';
import api from '@/services/api';
import { Badge, Button, type BadgeVariant } from '@/components/ui';
import { normalizeExportLinks } from './MessageBubble';

const MermaidRenderer = dynamic(() => import('./MermaidRenderer'), { ssr: false });

interface Props {
  selectedMessage: DisplayMessage | null;
  onUpdateMessageLinks: (messageId: string, links: ExportLink[]) => void;
  allMessages?: DisplayMessage[];
}

function extractMermaid(content: string): string | null {
  const m = content.match(/```mermaid\s*([\s\S]*?)\s*```/);
  return m ? m[1].trim() : null;
}

function extractAllMermaid(content: string): string[] {
  const re = /```mermaid\s*([\s\S]*?)\s*```/g;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    const c = m[1].trim();
    if (c) out.push(c);
  }
  return out;
}

const DIAGRAM_TYPES: Record<string, { label: string; variant: BadgeVariant }> = {
  graph: { label: 'Flowchart', variant: 'secondary' },
  flowchart: { label: 'Flowchart', variant: 'secondary' },
  sequencediagram: { label: 'Sequence', variant: 'citation' },
  classdiagram: { label: 'Class', variant: 'success' },
  erdiagram: { label: 'ER', variant: 'warning' },
  gantt: { label: 'Gantt', variant: 'warning' },
  statediagram: { label: 'State', variant: 'success' },
  pie: { label: 'Pie', variant: 'citation' },
  mindmap: { label: 'Mind Map', variant: 'secondary' },
  gitgraph: { label: 'Git Graph', variant: 'default' },
};

function getDiagramType(code: string): { label: string; variant: BadgeVariant } {
  const first = code.trim().split(/[\s\n(]/)[0].toLowerCase().replace(/-/g, '');
  return DIAGRAM_TYPES[first] ?? { label: 'Diagram', variant: 'default' };
}

interface DiagramEntry {
  code: string;
  messageId?: string;
  userQuestion: string;
  diagramType: { label: string; variant: BadgeVariant };
  timestamp?: string;
}

export default function ScientificConsole({
  selectedMessage,
  onUpdateMessageLinks,
  allMessages = [],
}: Props) {
  const [tabState, setTabState] = useState<{
    tab: 'citations' | 'knowledge_map' | 'export';
    forCount: number;
  } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [expandedState, setExpandedState] = useState<{ idx: number | null; forCount: number }>({
    idx: null,
    forCount: allMessages.length,
  });
  const [searchState, setSearchState] = useState<{ query: string; forCount: number }>({
    query: '',
    forCount: allMessages.length,
  });

  const allDiagrams: DiagramEntry[] = [];
  for (let i = 0; i < allMessages.length; i++) {
    const msg = allMessages[i];
    if (msg.role !== 'agent' || !msg.content) continue;
    const codes = extractAllMermaid(msg.content);
    if (codes.length === 0) continue;
    let userQ = '';
    for (let j = i - 1; j >= 0; j--) {
      if (allMessages[j].role === 'user' && allMessages[j].content) {
        userQ = allMessages[j].content.trim();
        break;
      }
    }
    codes.forEach((code) =>
      allDiagrams.push({
        code,
        messageId: msg.id,
        userQuestion: userQ,
        diagramType: getDiagramType(code),
        timestamp: msg.created_at,
      })
    );
  }

  const mmdCode = selectedMessage?.content ? extractMermaid(selectedMessage.content) : null;
  const defaultTab: 'citations' | 'knowledge_map' =
    allDiagrams.length > 0 || mmdCode ? 'knowledge_map' : 'citations';
  const activeTab =
    tabState && tabState.forCount === allMessages.length ? tabState.tab : defaultTab;
  const setActiveTab = useCallback(
    (tab: 'citations' | 'knowledge_map' | 'export') => {
      setTabState({ tab, forCount: allMessages.length });
    },
    [allMessages.length]
  );

  const expandedIdx =
    expandedState.forCount === allMessages.length ? expandedState.idx : null;
  const searchQuery =
    searchState.forCount === allMessages.length ? searchState.query : '';

  const setSearchQuery = useCallback(
    (query: string) => {
      setSearchState({ query, forCount: allMessages.length });
    },
    [allMessages.length]
  );

  const toggleExpand = useCallback(
    (idx: number) => {
      setExpandedState((prev) => {
        const current = prev.forCount === allMessages.length ? prev.idx : null;
        return { idx: current === idx ? null : idx, forCount: allMessages.length };
      });
    },
    [allMessages.length]
  );

  const filteredDiagrams = searchQuery.trim()
    ? allDiagrams.filter(
        (d) =>
          d.userQuestion.toLowerCase().includes(searchQuery.toLowerCase()) ||
          d.diagramType.label.toLowerCase().includes(searchQuery.toLowerCase())
      )
    : allDiagrams;

  if (!selectedMessage && allDiagrams.length === 0) {
    return (
      <aside
        aria-label="Scientific console"
        className="flex h-full flex-col items-center justify-center gap-3 border-l border-[var(--border-default)] bg-[var(--bg-surface)] px-6 text-center"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
          <Info className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Scientific Console</h3>
          <p className="max-w-[240px] text-xs leading-relaxed text-[var(--text-secondary)]">
            Select an assistant response to inspect extracted citations, Mermaid diagrams, and export links.
          </p>
        </div>
      </aside>
    );
  }

  const citationsList: string[] = [];
  if (selectedMessage?.content) {
    const lines = selectedMessage.content.split('\n');
    lines.forEach((line) => {
      if (line.startsWith('>') || line.startsWith('»')) {
        citationsList.push(line.replace(/^[>»]\s*/, '').trim());
      }
      const citationMatches = line.match(/\[\d+\]|Vaswani|Devlin|Lewis|Attention/gi);
      if (
        citationMatches &&
        line.length > 20 &&
        !line.startsWith('>') &&
        !line.startsWith('»') &&
        !line.includes('```')
      ) {
        citationsList.push(line.trim());
      }
    });
  }

  const exportLinks = normalizeExportLinks(
    selectedMessage
      ? selectedMessage.isStreaming
        ? selectedMessage.exportLinks
        : selectedMessage.export_links
      : undefined
  );

  const handleExport = async () => {
    if (isExporting || !selectedMessage?.id) return;
    setIsExporting(true);
    setExportError(null);

    try {
      const res = await api.post(`/api/ws/messages/${selectedMessage.id}/export`);
      const links = normalizeExportLinks(res.data.export_links);
      onUpdateMessageLinks(selectedMessage.id, links);
      setActiveTab('export');
    } catch (err: unknown) {
      console.error(err);
      const detail =
        typeof err === 'object' &&
        err !== null &&
        'response' in err &&
        typeof (err as { response?: { data?: { detail?: string } } }).response?.data?.detail === 'string'
          ? (err as { response?: { data?: { detail?: string } } }).response?.data?.detail
          : null;
      setExportError(
        detail || 'Could not export document. Please check your Google Workspace credentials.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <aside
      aria-label="Scientific console"
      className="flex h-full flex-col border-l border-[var(--border-default)] bg-[var(--bg-surface)]"
    >
      {/* Tab Bar */}
      <div
        role="tablist"
        aria-label="Console views"
        className="flex shrink-0 items-center gap-1 border-b border-[var(--border-default)] px-3 py-2.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'citations'}
          onClick={() => setActiveTab('citations')}
          className={[
            'flex flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
            activeTab === 'citations'
              ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
          ].join(' ')}
        >
          <Quote className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Citations</span>
          <span className="font-mono text-[10.5px] opacity-80">({citationsList.length})</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'knowledge_map'}
          onClick={() => setActiveTab('knowledge_map')}
          className={[
            'flex flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
            activeTab === 'knowledge_map'
              ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
          ].join(' ')}
        >
          <Network className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Maps</span>
          {allDiagrams.length > 0 && (
            <span className="font-mono text-[10.5px] opacity-80">({allDiagrams.length})</span>
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'export'}
          onClick={() => setActiveTab('export')}
          className={[
            'flex flex-1 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
            activeTab === 'export'
              ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
          ].join(' ')}
        >
          <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>Publish</span>
          {exportLinks.length > 0 && (
            <CheckCircle2
              className="h-3 w-3 shrink-0 text-[var(--status-success)]"
              strokeWidth={2}
              aria-hidden="true"
            />
          )}
        </button>
      </div>

      {/* Tab Content */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {activeTab === 'citations' && (
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Original Citations &amp; Document Sources
            </h4>

            {citationsList.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-6 text-center text-xs text-[var(--text-secondary)]">
                No direct citations detected in this response.
              </div>
            ) : (
              <div className="space-y-2.5">
                {citationsList.map((cite, index) => (
                  <div
                    key={index}
                    className="rounded-r-[var(--radius-sm)] border-l-[3px] border-[var(--accent-citation)] bg-[var(--accent-citation-bg)] px-3 py-2.5 font-serif text-[13.5px] leading-relaxed text-[var(--text-primary)]"
                  >
                    {cite}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'knowledge_map' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Architecture &amp; Flow Diagrams
              </h4>
              {allDiagrams.length > 0 && (
                <Badge variant="default" size="sm">
                  {allDiagrams.length} {allDiagrams.length === 1 ? 'diagram' : 'diagrams'}
                </Badge>
              )}
            </div>

            {allDiagrams.length > 1 && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  aria-label="Search diagrams"
                  placeholder="Filter by question or type..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-7 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--ring-focus)] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear diagram filter"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {allDiagrams.length === 0 ? (
              <div className="flex flex-col items-center gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-8 text-center text-xs text-[var(--text-secondary)]">
                <Network className="h-5 w-5 opacity-70" strokeWidth={1.75} aria-hidden="true" />
                <span>No diagrams generated yet. Ask the assistant to draw a Mermaid diagram.</span>
              </div>
            ) : filteredDiagrams.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--text-secondary)]">
                No matching diagrams found.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredDiagrams.map((diagram, idx) => {
                  const isExpanded = expandedIdx === idx;
                  const dt = diagram.diagramType;
                  const questionTitle = diagram.userQuestion
                    ? diagram.userQuestion.length > 72
                      ? diagram.userQuestion.slice(0, 72) + '…'
                      : diagram.userQuestion
                    : `Diagram #${idx + 1}`;
                  const timeLabel = diagram.timestamp
                    ? new Date(diagram.timestamp).toLocaleString('en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                        day: '2-digit',
                        month: '2-digit',
                      })
                    : '';

                  return (
                    <div
                      key={idx}
                      className={[
                        'overflow-hidden rounded-[var(--radius-md)] border bg-[var(--bg-canvas)] transition-shadow',
                        isExpanded
                          ? 'border-[var(--secondary)] shadow-[var(--shadow-2)]'
                          : 'border-[var(--border-default)]',
                      ].join(' ')}
                    >
                      <button
                        type="button"
                        onClick={() => toggleExpand(idx)}
                        aria-expanded={isExpanded}
                        className={[
                          'flex w-full items-start gap-2 px-3 py-2.5 text-left transition-colors cursor-pointer',
                          isExpanded
                            ? 'border-b border-[var(--border-default)] bg-[var(--primary-fixed)]'
                            : 'hover:bg-[var(--bg-subtle)]',
                        ].join(' ')}
                      >
                        <Badge variant={dt.variant} size="sm" className="mt-0.5 shrink-0">
                          {dt.label}
                        </Badge>
                        <div className="min-w-0 flex-1">
                          <div className="break-words text-xs font-semibold leading-snug text-[var(--text-primary)]">
                            {questionTitle}
                          </div>
                          {timeLabel && (
                            <div className="mt-0.5 text-[10.5px] text-[var(--text-secondary)]">
                              {timeLabel}
                            </div>
                          )}
                        </div>
                        <ChevronDown
                          className={[
                            'mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150',
                            isExpanded ? 'rotate-180' : '',
                          ].join(' ')}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </button>

                      {!isExpanded && (
                        <div
                          onClick={() => toggleExpand(idx)}
                          className="relative max-h-[112px] cursor-pointer overflow-hidden bg-[var(--bg-surface)]"
                        >
                          <div className="pointer-events-none min-w-[340px] origin-top-left scale-[0.65] p-2.5">
                            <MermaidRenderer chart={diagram.code} />
                          </div>
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-x-0 bottom-0 h-9 bg-gradient-to-t from-[var(--bg-surface)] to-transparent"
                          />
                        </div>
                      )}

                      {isExpanded && (
                        <div className="overflow-x-auto bg-[var(--bg-surface)] p-3">
                          <MermaidRenderer chart={diagram.code} />
                          <details className="mt-3">
                            <summary className="cursor-pointer select-none text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                              View Mermaid Source
                            </summary>
                            <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-2.5 font-mono text-[11px] text-[var(--text-primary)]">
                              {diagram.code}
                            </pre>
                          </details>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'export' && (
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Publish to Google Workspace
            </h4>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Export this research response—including generated Mermaid diagrams and tables—directly to Google Docs or Google Sheets.
            </p>

            {exportLinks.length > 0 ? (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--status-success)]">
                  <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>Successfully published</span>
                </div>

                {exportLinks.map((link, i) => {
                  const isDocs = link.type === 'google_docs';
                  return (
                    <a
                      key={i}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={[
                        'flex items-center justify-between rounded-[var(--radius-sm)] px-3.5 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90',
                        isDocs
                          ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                          : 'border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] text-[var(--status-success)]',
                      ].join(' ')}
                    >
                      <span className="flex items-center gap-2">
                        {isDocs ? (
                          <FileText className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <Table2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        )}
                        <span>{link.title}</span>
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.75} aria-hidden="true" />
                    </a>
                  );
                })}

                <Button
                  variant="outline"
                  size="sm"
                  fullWidth
                  onClick={handleExport}
                  loading={isExporting}
                  className="mt-2"
                >
                  Re-export new document
                </Button>
              </div>
            ) : (
              <div className="pt-1 space-y-2.5">
                <Button
                  variant="primary"
                  size="md"
                  fullWidth
                  onClick={handleExport}
                  loading={isExporting}
                  disabled={!selectedMessage?.id}
                  leftIcon={<Share2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  {isExporting ? 'Publishing to Google Workspace...' : 'Export to Google Docs & Sheets'}
                </Button>

                {exportError && (
                  <div
                    role="alert"
                    className="rounded-[var(--radius-sm)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3 py-2 text-xs leading-relaxed text-[var(--status-danger)]"
                  >
                    {exportError}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
