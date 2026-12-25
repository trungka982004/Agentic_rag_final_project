'use client';

import { useState, useCallback, useMemo } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileText,
  Info,
  Loader2,
  Network,
  Quote,
  Search,
  Share2,
  Table2,
  X,
} from 'lucide-react';
import type { DisplayMessage, ExportLink, StructuredCitation } from '@/types';
import api, { apiFetchBlobUrl, extractApiError } from '@/services/api';
import { Badge, Button, type BadgeVariant } from '@/components/ui';
import { getMessageExportLinks, normalizeExportLinks } from './MessageBubble';

const MermaidRenderer = dynamic(() => import('./MermaidRenderer'), { ssr: false });

interface Props {
  selectedMessage: DisplayMessage | null;
  onUpdateMessageLinks: (messageId: string, links: ExportLink[]) => void;
  allMessages?: DisplayMessage[];
  /** Optional close handler when rendered inside a mobile/tablet drawer */
  onClose?: () => void;
}

interface ResolvedCitation {
  id: string;
  title: string;
  docName?: string;
  domain?: string;
  page?: number;
  snippet?: string;
  url?: string;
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

/**
 * Extracts structured citations from message payload, falling back to real citation
 * patterns ([Title, p.X], (filename.pdf), blockquotes, external links) without hardcoded demo regexes (H-11).
 */
function extractCitations(message: DisplayMessage | null): ResolvedCitation[] {
  if (!message) return [];

  const results: ResolvedCitation[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: Omit<ResolvedCitation, 'id'>) => {
    const key = (item.docName || item.url || item.title || item.snippet || '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    results.push({ ...item, id: `cite-${results.length}-${key.slice(0, 24)}` });
  };

  // 1. Prefer structured citations emitted by backend WS/DB
  type RawCitationEntry = StructuredCitation & { raw?: string };
  const rec = message as unknown as {
    citations?: Array<RawCitationEntry | string>;
    sources?: Array<RawCitationEntry | string>;
    flags?: {
      citations?: Array<RawCitationEntry | string>;
      sources?: Array<RawCitationEntry | string>;
    };
  };
  const structuredList: Array<RawCitationEntry | string> =
    rec.citations ?? rec.sources ?? rec.flags?.citations ?? rec.flags?.sources ?? [];

  if (Array.isArray(structuredList) && structuredList.length > 0) {
    for (const raw of structuredList) {
      if (!raw) continue;
      if (typeof raw === 'string') {
        const text = raw.trim();
        if (!text) continue;
        const pdfMatch = text.match(/([\w.\- ]+\.pdf)/i);
        const pageMatch = text.match(/\bp\.?\s*(\d+)\b/i);
        pushUnique({
          title: pdfMatch ? pdfMatch[1].trim() : text,
          docName: pdfMatch ? pdfMatch[1].trim() : undefined,
          page: pageMatch ? Number(pageMatch[1]) : undefined,
          snippet: text,
        });
      } else if (typeof raw === 'object') {
        const docName = raw.doc_name?.trim();
        const title = raw.title?.trim() || docName || raw.url || raw.raw?.trim() || 'Referenced Source';
        pushUnique({
          title,
          docName,
          domain: raw.domain?.trim(),
          page: typeof raw.page === 'number' ? raw.page : undefined,
          snippet: raw.snippet?.trim() || raw.raw?.trim(),
          url: raw.url?.trim(),
        });
      }
    }
    return results;
  }

  // 2. Fallback parser for real citation markers in message markdown
  const content = message.content || '';
  if (!content) return [];

  // Strip fenced code blocks so code comments aren't mistaken for citations
  const prose = content.replace(/```[\s\S]*?```/g, '');

  // 2a. Bracketed citations with page or PDF: [Title, p. 12] or [Source: file.pdf, p. 3]
  const bracketRe = /\[(?:Source:\s*)?([^\]\n]{3,140}?)(?:,\s*p\.?\s*(\d+))?\]/gi;
  let bm: RegExpExecArray | null;
  while ((bm = bracketRe.exec(prose)) !== null) {
    const inside = bm[1].trim();
    const pageNum = bm[2] ? Number(bm[2]) : undefined;
    const isPdf = /\.pdf$/i.test(inside) || /\.pdf\b/i.test(inside);
    // Avoid matching plain markdown links [text](url) unless it's a PDF or has page
    const afterChar = prose[bm.index + bm[0].length];
    if (afterChar === '(' && !isPdf && !pageNum) continue;
    if (isPdf || pageNum !== undefined) {
      const pdfMatch = inside.match(/([\w.\-()]+\.pdf)/i);
      pushUnique({
        title: inside,
        docName: pdfMatch ? pdfMatch[1] : undefined,
        page: pageNum,
      });
    }
  }

  // 2b. Explicit PDF filenames in parentheses or backticks: (paper.pdf), `paper.pdf`
  const pdfFileRe = /(?:^|[\s(`"'])([\w\-().]+\.pdf)(?:[\s)`"',;:]|$)/gi;
  let pm: RegExpExecArray | null;
  while ((pm = pdfFileRe.exec(prose)) !== null) {
    const fileName = pm[1].trim();
    if (fileName.length > 4) {
      pushUnique({
        title: fileName,
        docName: fileName,
      });
    }
  }

  // 2c. External markdown reference links [Title](https://...)
  const linkRe = /\[([^\]\n]{3,120})\]\((https?:\/\/[^\s)]+)\)/g;
  let lm: RegExpExecArray | null;
  while ((lm = linkRe.exec(prose)) !== null) {
    const title = lm[1].trim();
    const url = lm[2].trim();
    if (url.includes('docs.google.com') || url.includes('sheets.google.com')) continue;
    pushUnique({
      title,
      url,
    });
  }

  // 2d. Quoted evidence lines (> ...)
  const lines = prose.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('>') || trimmed.startsWith('»')) {
      const quoteText = trimmed.replace(/^[>»]\s*/, '').trim();
      if (quoteText.length > 18) {
        const pdfMatch = quoteText.match(/([\w\-().]+\.pdf)/i);
        const pageMatch = quoteText.match(/\bp\.?\s*(\d+)\b/i);
        pushUnique({
          title: pdfMatch ? pdfMatch[1] : quoteText.slice(0, 72) + (quoteText.length > 72 ? '…' : ''),
          docName: pdfMatch ? pdfMatch[1] : undefined,
          page: pageMatch ? Number(pageMatch[1]) : undefined,
          snippet: quoteText,
        });
      }
    }
  }

  return results;
}

export default function ScientificConsole({
  selectedMessage,
  onUpdateMessageLinks,
  allMessages = [],
  onClose,
}: Props) {
  const [tabState, setTabState] = useState<{
    tab: 'citations' | 'knowledge_map' | 'export';
    forCount: number;
  } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [expandedCiteId, setExpandedCiteId] = useState<string | null>(null);
  const [openingPdfId, setOpeningPdfId] = useState<string | null>(null);
  const [pdfOpenError, setPdfOpenError] = useState<string | null>(null);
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

  const citationsList = useMemo(() => extractCitations(selectedMessage), [selectedMessage]);
  const exportLinks = getMessageExportLinks(selectedMessage);

  // Authenticated PDF blob fetch so clicking a cited PDF never hits 401 (H-11)
  const handleOpenPdf = useCallback(async (cite: ResolvedCitation) => {
    if (!cite.docName) return;
    setPdfOpenError(null);
    setOpeningPdfId(cite.id);

    const activeDomain =
      typeof window !== 'undefined' ? window.localStorage.getItem('active_domain') : null;
    const candidateDomains = Array.from(
      new Set(
        [
          cite.domain,
          activeDomain && activeDomain !== 'all' ? activeDomain : null,
          'it',
          'physics',
          'math',
          'electronics',
          'medicine',
          'law',
          'economics',
          'agriculture',
        ].filter((d): d is string => Boolean(d))
      )
    );

    try {
      let blobUrl: string | null = null;
      for (const dom of candidateDomains) {
        try {
          blobUrl = await apiFetchBlobUrl(
            `/api/documents/${encodeURIComponent(dom)}/${encodeURIComponent(cite.docName)}/pdf`
          );
          if (blobUrl) break;
        } catch {
          // Try next candidate domain if not in this one
        }
      }

      if (blobUrl) {
        const targetUrl = cite.page ? `${blobUrl}#page=${cite.page}` : blobUrl;
        window.open(targetUrl, '_blank', 'noopener,noreferrer');
        window.setTimeout(() => URL.revokeObjectURL(blobUrl!), 60_000);
      } else {
        setPdfOpenError(`Could not locate "${cite.docName}" in the indexed corpus.`);
      }
    } finally {
      setOpeningPdfId(null);
    }
  }, []);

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
      setExportError(
        extractApiError(
          err,
          'Could not export document. Please check your Google Workspace credentials.'
        )
      );
    } finally {
      setIsExporting(false);
    }
  };

  if (!selectedMessage && allDiagrams.length === 0) {
    return (
      <aside
        aria-label="Scientific console"
        className="relative flex h-full flex-col items-center justify-center gap-3 border-l border-[var(--border-default)] bg-[var(--bg-surface)] px-6 text-center"
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scientific console"
            className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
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

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scientific console"
            className="ml-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Tab Content */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {activeTab === 'citations' && (
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Original Citations &amp; Document Sources
            </h4>

            {pdfOpenError && (
              <div
                role="alert"
                className="flex items-start justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
              >
                <span className="flex items-start gap-1.5">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span>{pdfOpenError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPdfOpenError(null)}
                  aria-label="Dismiss citation error"
                  className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            )}

            {citationsList.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-6 text-center text-xs text-[var(--text-secondary)]">
                No direct citations detected in this response.
              </div>
            ) : (
              <div className="space-y-2.5">
                {citationsList.map((cite) => {
                  const isExpanded = expandedCiteId === cite.id;
                  const isOpening = openingPdfId === cite.id;
                  const hasDetails = Boolean(cite.snippet || cite.docName || cite.url);

                  return (
                    <div
                      key={cite.id}
                      className="overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-default)] border-l-[3px] border-l-[var(--accent-citation)] bg-[var(--accent-citation-bg)] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCiteId((prev) => (prev === cite.id ? null : cite.id))
                        }
                        aria-expanded={isExpanded}
                        className="flex w-full items-start justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-subtle)]/40 cursor-pointer"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="break-words font-sans text-xs font-semibold leading-snug text-[var(--text-primary)]">
                            {cite.title}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {cite.domain && (
                              <Badge variant="default" size="sm">
                                {cite.domain.toUpperCase()}
                              </Badge>
                            )}
                            {cite.page !== undefined && (
                              <Badge variant="citation" size="sm">
                                p. {cite.page}
                              </Badge>
                            )}
                          </div>
                        </div>
                        {hasDetails && (
                          <ChevronDown
                            className={[
                              'mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)] transition-transform duration-150',
                              isExpanded ? 'rotate-180' : '',
                            ].join(' ')}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        )}
                      </button>

                      {isExpanded && (
                        <div className="space-y-2.5 border-t border-[var(--border-default)]/70 bg-[var(--bg-surface)]/80 px-3 py-2.5">
                          {cite.snippet && (
                            <p className="font-serif text-[13px] leading-relaxed text-[var(--text-primary)]">
                              {cite.snippet}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-2">
                            {cite.docName && (
                              <button
                                type="button"
                                disabled={isOpening}
                                onClick={() => void handleOpenPdf(cite)}
                                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--primary)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--on-primary)] transition-opacity hover:opacity-90 disabled:opacity-60 cursor-pointer"
                              >
                                {isOpening ? (
                                  <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} aria-hidden="true" />
                                ) : (
                                  <FileText className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                                )}
                                <span>{isOpening ? 'Opening PDF...' : 'Open PDF'}</span>
                              </button>
                            )}

                            {cite.url && (
                              <a
                                href={cite.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--secondary)] transition-colors hover:bg-[var(--bg-subtle)]"
                              >
                                <span>Open Source</span>
                                <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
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
              <div className="space-y-2.5 pt-1">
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
