'use client';

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useStudioStore } from '@/lib/studioStore';
import { BoundingBoxHighlighter } from './BoundingBoxHighlighter';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  FileText,
  AlertCircle,
  Loader2,
  CheckCircle2,
  ShieldAlert,
  ExternalLink,
  BookOpen,
} from 'lucide-react';
import axios from 'axios';

interface SpanData {
  id: string;
  doc_name: string;
  page_number: number;
  bbox: [number, number, number, number];
  raw_text: string;
  span_index: number;
}

/**
 * Resolve domain and filename from an optional pdf_source_path string.
 * Supports "domain/file.pdf", "domain::file.pdf", or plain "file.pdf".
 */
function parsePdfSource(
  rawPath: string | undefined,
  fallbackDomain: string
): { domain: string; docName: string } | null {
  if (!rawPath || !rawPath.trim()) return null;
  const trimmed = rawPath.trim();
  if (trimmed.includes('::')) {
    const [dom, name] = trimmed.split('::', 2);
    if (name.trim()) return { domain: dom.trim() || fallbackDomain, docName: name.trim() };
  }
  const normalized = trimmed.replace(/\\/g, '/');
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return {
      domain: parts[parts.length - 2] || fallbackDomain,
      docName: parts[parts.length - 1],
    };
  }
  return { domain: fallbackDomain, docName: parts[0] || trimmed };
}

export const SplitPDFViewer: React.FC = () => {
  const { activeCitation, currentProject, references, setZone3Tab } = useStudioStore();

  const [pageOverride, setPageOverride] = useState<{ sourceKey: string; page: number } | null>(null);
  const [totalPagesState, setTotalPagesState] = useState<{ sourceKey: string; count: number } | null>(null);
  const [zoom, setZoom] = useState<number>(100);
  const [spansState, setSpansState] = useState<{
    key: string;
    spans: SpanData[];
    autoBbox: [number, number, number, number] | null;
    loading: boolean;
  }>({ key: '', spans: [], autoBbox: null, loading: false });

  const [imageState, setImageState] = useState<{
    key: string;
    blobUrl: string | null;
    error: string | null;
    loading: boolean;
  }>({ key: '', blobUrl: null, error: null, loading: false });

  const [rawOpenError, setRawOpenError] = useState<string | null>(null);
  const [openingRawPdf, setOpeningRawPdf] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
  const defaultDomain = currentProject?.primary_domain || 'it';

  // Determine whether the active citation exists in the project's bibliography (H-17)
  const matchedReference = useMemo(() => {
    if (!activeCitation?.bibtexKey) return null;
    return references.find((r) => r.bibtex_key === activeCitation.bibtexKey) || null;
  }, [activeCitation, references]);

  const isMissingFromBib = Boolean(activeCitation?.bibtexKey && !matchedReference);

  // Purely derived PDF source from activeCitation or first reference with pdf_source_path (fixes C-13)
  const resolvedSource = useMemo(() => {
    if (activeCitation) {
      const sourcePath = activeCitation.pdfName || matchedReference?.pdf_source_path;
      const parsed = parsePdfSource(sourcePath, activeCitation.domain || defaultDomain);
      if (parsed) {
        return {
          domain: parsed.domain,
          docName: parsed.docName as string | null,
          initialPage: activeCitation.page && activeCitation.page >= 1 ? activeCitation.page : 1,
          sourceError: null as string | null,
        };
      }
      return {
        domain: activeCitation.domain || defaultDomain,
        docName: null as string | null,
        initialPage: 1,
        sourceError: isMissingFromBib
          ? `Citation key "\\cite{${activeCitation.bibtexKey}}" is not in this project's Bibliography.`
          : `Reference "@${activeCitation.bibtexKey}" has no linked PDF source file yet.`,
      };
    }

    const firstWithPdf = references.find((r) => Boolean(r.pdf_source_path?.trim()));
    if (firstWithPdf?.pdf_source_path) {
      const parsed = parsePdfSource(firstWithPdf.pdf_source_path, defaultDomain);
      if (parsed) {
        return {
          domain: parsed.domain,
          docName: parsed.docName as string | null,
          initialPage: 1,
          sourceError: null as string | null,
        };
      }
    }

    return {
      domain: defaultDomain,
      docName: null as string | null,
      initialPage: 1,
      sourceError: null as string | null,
    };
  }, [activeCitation, matchedReference, references, defaultDomain, isMissingFromBib]);

  const { domain, docName, initialPage, sourceError } = resolvedSource;
  const sourceKey = `${domain}::${docName || ''}::${activeCitation?.bibtexKey || ''}`;
  const page = pageOverride && pageOverride.sourceKey === sourceKey ? pageOverride.page : initialPage;
  const totalPages =
    totalPagesState && totalPagesState.sourceKey === `${domain}::${docName || ''}`
      ? totalPagesState.count
      : null;

  const pageRequestKey = `${domain}::${docName || ''}::${page}`;

  // Fetch authenticated PDF page image via fetch() + Bearer + ?token= (fixes H-01, C-13, M-12 X-Total-Pages)
  useEffect(() => {
    if (!docName) return;

    let active = true;
    let createdUrl: string | null = null;
    const reqKey = `${domain}::${docName}::${page}`;
    const docKey = `${domain}::${docName}`;

    const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') || '' : '';
    const url = `${baseUrl}/api/documents/${encodeURIComponent(domain)}/${encodeURIComponent(
      docName
    )}/page-image?page=${page}&dpi=150${token ? `&token=${encodeURIComponent(token)}` : ''}`;

    fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then(async (resp) => {
        if (!resp.ok) {
          let detail = `HTTP ${resp.status}`;
          try {
            const errBody = await resp.json();
            if (typeof errBody?.detail === 'string') detail = errBody.detail;
          } catch {
            // ignore
          }
          throw new Error(`Could not load ${docName} (domain: ${domain}, page ${page}): ${detail}`);
        }
        const totalHeader = resp.headers.get('X-Total-Pages');
        if (totalHeader && active) {
          const parsedTotal = parseInt(totalHeader, 10);
          if (!Number.isNaN(parsedTotal) && parsedTotal > 0) {
            setTotalPagesState({ sourceKey: docKey, count: parsedTotal });
          }
        }
        return resp.blob();
      })
      .then((blob) => {
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setRawOpenError(null);
        setImageState((prev) => {
          if (prev.blobUrl && prev.blobUrl.startsWith('blob:')) {
            URL.revokeObjectURL(prev.blobUrl);
          }
          return { key: reqKey, blobUrl: createdUrl, error: null, loading: false };
        });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setImageState((prev) => {
          if (prev.blobUrl && prev.blobUrl.startsWith('blob:')) {
            URL.revokeObjectURL(prev.blobUrl);
          }
          return {
            key: reqKey,
            blobUrl: null,
            error:
              err instanceof Error
                ? err.message
                : `Could not load ${docName} (domain: ${domain}, page ${page}) from backend.`,
            loading: false,
          };
        });
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [baseUrl, domain, docName, page]);

  // Fetch spans (with ?q=snippet if available) when docName / page / activeCitation changes
  const spanRequestKey = `${domain}::${docName || ''}::${page}::${activeCitation?.citedSnippet || ''}`;
  useEffect(() => {
    if (!docName) return;

    let active = true;
    const reqKey = `${domain}::${docName}::${page}::${activeCitation?.citedSnippet || ''}`;
    const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
    const snippet = activeCitation?.citedSnippet?.trim();
    const params = new URLSearchParams({ page: String(page) });
    if (snippet) {
      params.set('q', snippet.slice(0, 200));
    }

    axios
      .get<SpanData[]>(
        `${baseUrl}/api/documents/${encodeURIComponent(domain)}/${encodeURIComponent(
          docName
        )}/spans?${params.toString()}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        }
      )
      .then((res) => {
        if (!active) return;
        const data = Array.isArray(res.data) ? res.data : [];
        const preferred =
          data.find((s) => s.id.startsWith('search-match')) ||
          data.find((s) => s.bbox[1] >= 0.18 && s.bbox[1] <= 0.78 && s.raw_text.length >= 80) ||
          data[0];
        setSpansState({
          key: reqKey,
          spans: data,
          autoBbox: preferred ? preferred.bbox : null,
          loading: false,
        });
      })
      .catch((err) => {
        if (!active) return;
        console.warn('Spans retrieval warning:', err);
        setSpansState({ key: reqKey, spans: [], autoBbox: null, loading: false });
      });

    return () => {
      active = false;
    };
  }, [baseUrl, domain, docName, page, activeCitation]);

  // Derived active states automatically reset whenever source or page changes (C-13)
  const pageImageBlobUrl = docName && imageState.key === pageRequestKey ? imageState.blobUrl : null;
  const loadingImage = Boolean(docName) && imageState.key !== pageRequestKey;
  const fetchError = docName && imageState.key === pageRequestKey ? imageState.error : null;
  const pdfError = sourceError || fetchError || rawOpenError;

  const spans = docName && spansState.key === spanRequestKey ? spansState.spans : [];
  const loadingSpans = Boolean(docName) && spansState.key !== spanRequestKey;
  const highlightBbox =
    activeCitation?.bbox || (docName && spansState.key === spanRequestKey ? spansState.autoBbox : null);

  // Open raw PDF using authenticated fetch + Blob URL (NEVER unauthenticated <a href> -> fixes H-14!)
  const handleOpenRawPdf = useCallback(async () => {
    if (!docName) return;
    try {
      setOpeningRawPdf(true);
      setRawOpenError(null);
      const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : '';
      const resp = await fetch(
        `${baseUrl}/api/documents/${encodeURIComponent(domain)}/${encodeURIComponent(docName)}/pdf`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        }
      );
      if (!resp.ok) {
        throw new Error(`Failed to open PDF (HTTP ${resp.status})`);
      }
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      window.open(`${blobUrl}#page=${page}`, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch (err) {
      setRawOpenError(err instanceof Error ? err.message : 'Unable to open PDF with authentication.');
    } finally {
      setOpeningRawPdf(false);
    }
  }, [baseUrl, domain, docName, page]);

  const setCurrentPage = (updater: (curr: number) => number) => {
    const next = updater(page);
    setPageOverride({ sourceKey, page: next });
  };

  const isPassageMatched =
    !pdfError &&
    !isMissingFromBib &&
    (Boolean(activeCitation?.bbox) || spans.some((s) => s.id.startsWith('search-match')));

  const effectiveTotalPages = totalPages ?? Math.max(page, 1);

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] select-none">
      {/* Top Controller Bar — Light/Dark theme aware (M-16) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
        <div className="flex min-w-0 max-w-[190px] items-center gap-1.5">
          <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--secondary)]" strokeWidth={1.75} />
          <span
            className="truncate font-medium text-[var(--text-primary)]"
            title={activeCitation?.paperTitle || docName || 'No PDF selected'}
          >
            {activeCitation?.paperTitle || docName || 'No PDF loaded'}
          </span>
        </div>

        {/* Page navigation */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={!docName || page <= 1}
            aria-label="Previous PDF page"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
            title="Previous page"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="px-1 font-mono text-[11px] text-[var(--text-primary)] whitespace-nowrap">
            p. {docName ? page : '–'} / {totalPages ?? (docName ? '?' : '–')}
          </span>
          <button
            type="button"
            onClick={() =>
              setCurrentPage((p) => (totalPages ? Math.min(totalPages, p + 1) : p + 1))
            }
            disabled={!docName || (totalPages !== null && page >= totalPages)}
            aria-label="Next PDF page"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
            title="Next page"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Zoom controls — disabled cleanly at 50% / 200% (M-12) */}
        <div className="flex items-center gap-1 border-l border-[var(--border-default)] pl-2">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(50, z - 15))}
            disabled={zoom <= 50}
            aria-label="Zoom out PDF"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
            title="Zoom out (min 50%)"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-9 text-center font-mono text-[10px] text-[var(--text-secondary)]">
            {zoom}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(200, z + 15))}
            disabled={zoom >= 200}
            aria-label="Zoom in PDF"
            className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer"
            title="Zoom in (max 200%)"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Grounding Status Bar — NEVER green checkmark on 404 or missing citation (fixes H-17!) */}
      <div
        className={[
          'flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-3 py-1.5 text-[11px]',
          pdfError
            ? 'bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
            : isMissingFromBib
              ? 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]'
              : docName
                ? 'bg-[var(--accent-citation-bg)] text-[var(--accent-citation)]'
                : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
        ].join(' ')}
      >
        <span className="flex items-center gap-1.5 truncate font-mono font-medium">
          {loadingImage || loadingSpans ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
          ) : pdfError ? (
            <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : isMissingFromBib ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          ) : docName ? (
            <CheckCircle2
              className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : (
            <BookOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          )}

          <span className="truncate">
            {pdfError
              ? isMissingFromBib
                ? `Missing in BibTeX: \\cite{${activeCitation?.bibtexKey}}`
                : `PDF unavailable${activeCitation ? `: \\cite{${activeCitation.bibtexKey}}` : ''}`
              : isMissingFromBib
                ? `Unindexed citation: \\cite{${activeCitation?.bibtexKey}}`
                : docName
                  ? `${isPassageMatched ? 'Grounded' : 'Page located'}: ${
                      activeCitation ? `\\cite{${activeCitation.bibtexKey}}` : docName
                    }`
                  : 'Select a citation or BibTeX source to verify'}
          </span>
        </span>

        <span className="shrink-0 font-mono text-[10px] opacity-80">
          {pdfError
            ? 'Unverified'
            : spans.length > 0
              ? `${spans.length} spans`
              : docName
                ? `${domain}`
                : 'Idle'}
        </span>
      </div>

      {/* Main PDF Page Stage — transformOrigin 'top left' so 200% zoom scrolls both left & right cleanly (M-12) */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto bg-[var(--bg-subtle)] p-4"
      >
        {!docName && !pdfError ? (
          <div className="mx-auto mt-10 max-w-sm rounded-[var(--radius-lg)] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-secondary)] space-y-3">
            <FileText className="mx-auto h-7 w-7 text-[var(--secondary)] opacity-70" strokeWidth={1.5} />
            <div className="font-semibold text-[var(--text-primary)]">
              No Source PDF Selected
            </div>
            <p className="leading-relaxed">
              Click any <code className="rounded bg-[var(--bg-subtle)] px-1 py-0.5 font-mono">\cite&#123;key&#125;</code> pill in the editor or open a reference with a linked PDF from the BibTeX tab to inspect pixel-accurate bounding boxes.
            </p>
            <button
              type="button"
              onClick={() => setZone3Tab('bibtex')}
              className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] cursor-pointer"
            >
              <BookOpen className="h-3.5 w-3.5 text-[var(--accent-citation)]" />
              <span>Open BibTeX References</span>
            </button>
          </div>
        ) : (
          <div
            className="mx-auto"
            style={{
              width: `${Math.round((560 * zoom) / 100)}px`,
              minWidth: zoom <= 100 ? '100%' : undefined,
            }}
          >
            <div
              className="relative rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-lg transition-transform duration-150"
              style={{
                transform: `scale(${zoom / 100})`,
                transformOrigin: 'top left',
                width: '560px',
              }}
            >
              {pdfError ? (
                <div className="space-y-3 bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-secondary)]">
                  <AlertCircle
                    className="mx-auto h-7 w-7 text-[var(--status-warning)]"
                    strokeWidth={1.75}
                  />
                  <p className="font-semibold text-[var(--text-primary)]">
                    {isMissingFromBib
                      ? 'Citation Key Not Found in Bibliography'
                      : 'Source PDF Could Not Be Loaded'}
                  </p>
                  <p className="leading-relaxed">{pdfError}</p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    {isMissingFromBib && (
                      <button
                        type="button"
                        onClick={() => setZone3Tab('bibtex')}
                        className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] bg-[var(--primary)] px-3 py-1.5 text-xs font-medium text-[var(--on-primary)] hover:opacity-90 cursor-pointer"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>Add to BibTeX</span>
                      </button>
                    )}
                    {docName && (
                      <button
                        type="button"
                        onClick={handleOpenRawPdf}
                        disabled={openingRawPdf}
                        className="inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:opacity-50 cursor-pointer"
                      >
                        {openingRawPdf ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ExternalLink className="h-3.5 w-3.5" />
                        )}
                        <span>Open Authenticated PDF</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="relative w-full bg-white">
                  {loadingImage && !pageImageBlobUrl ? (
                    <div className="flex h-[520px] items-center justify-center bg-[var(--bg-surface)] text-xs text-[var(--text-secondary)]">
                      <Loader2 className="mr-2 h-4 w-4 animate-spin text-[var(--secondary)]" />
                      <span>Rendering page {page}…</span>
                    </div>
                  ) : pageImageBlobUrl ? (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={pageImageBlobUrl}
                        alt={`${docName} page ${page}`}
                        className="block h-auto w-full"
                      />
                      {highlightBbox && (
                        <BoundingBoxHighlighter
                          bbox={highlightBbox}
                          label={
                            activeCitation?.bibtexKey
                              ? isPassageMatched
                                ? `\\cite{${activeCitation.bibtexKey}}`
                                : `Page located: \\cite{${activeCitation.bibtexKey}}`
                              : 'MATCHED SPAN'
                          }
                          color="citation"
                        />
                      )}
                    </>
                  ) : null}
                </div>
              )}

              {/* Page footer — Authenticated Blob button (fixes H-14) */}
              {docName && (
                <div className="flex items-center justify-between border-t border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1.5 text-[10px] text-[var(--text-secondary)]">
                  <span className="font-mono">
                    Page {page} of {effectiveTotalPages}
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenRawPdf}
                    disabled={openingRawPdf}
                    className="inline-flex items-center gap-1 font-medium text-[var(--secondary)] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {openingRawPdf ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <ExternalLink className="h-3 w-3" />
                    )}
                    <span>Open PDF</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
