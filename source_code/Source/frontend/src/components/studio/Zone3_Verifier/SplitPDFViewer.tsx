'use client';

import React, { useState, useEffect, useRef } from 'react';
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
  ExternalLink,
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

export const SplitPDFViewer: React.FC = () => {
  const { activeCitation, currentProject } = useStudioStore();

  const defaultRefPdf = currentProject?.references?.find((r) => r.pdf_source_path)?.pdf_source_path;
  const domain = activeCitation?.domain || currentProject?.primary_domain || 'it';
  const docName = activeCitation?.pdfName || defaultRefPdf || 'sample.pdf';
  const initialPage = activeCitation?.page || 1;
  const sourceKey = `${domain}:${docName}:${activeCitation?.bibtexKey || ''}:${initialPage}`;

  const [pageState, setPageState] = useState<{ key: string; page: number }>({
    key: sourceKey,
    page: initialPage,
  });
  const page = pageState.key === sourceKey ? pageState.page : initialPage;
  const setPage = (updater: (prev: number) => number) => {
    setPageState((prev) => {
      const current = prev.key === sourceKey ? prev.page : initialPage;
      return { key: sourceKey, page: updater(current) };
    });
  };

  const [totalPages] = useState<number>(12);
  const [zoom, setZoom] = useState<number>(100);
  const [spans, setSpans] = useState<SpanData[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [pdfErrorState, setPdfErrorState] = useState<{ url: string; message: string } | null>(null);
  const [autoHighlightBbox, setAutoHighlightBbox] = useState<[number, number, number, number] | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
  const pageImageUrl = `${baseUrl}/api/documents/${domain}/${encodeURIComponent(docName)}/page-image?page=${page}&dpi=150`;
  const pdfError = pdfErrorState?.url === pageImageUrl ? pdfErrorState.message : null;
  const highlightBbox = activeCitation?.bbox ?? autoHighlightBbox;

  // Fetch spans from backend when docName or page changes
  useEffect(() => {
    let cancelled = false;
    async function loadSpans() {
      if (!docName) return;
      try {
        setLoading(true);
        const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
        const qParam = activeCitation?.citedSnippet ? `&q=${encodeURIComponent(activeCitation.citedSnippet)}` : '';
        const res = await axios.get<SpanData[]>(
          `${baseUrl}/api/documents/${domain}/${encodeURIComponent(docName)}/spans?page=${page}${qParam}`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          }
        );
        if (cancelled) return;
        if (res.data && res.data.length > 0) {
          setSpans(res.data);
          // If no explicit citation bbox, prefer a substantive body/abstract span over page headers/footers
          if (!activeCitation?.bbox) {
            const preferred =
              res.data.find(
                (s) => s.bbox[1] >= 0.22 && s.bbox[1] <= 0.75 && s.raw_text.length >= 120
              ) || res.data[0];
            if (preferred) {
              setAutoHighlightBbox(preferred.bbox);
            }
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.warn('Spans retrieval warning (using simulated span):', err);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadSpans();
    return () => {
      cancelled = true;
    };
  }, [baseUrl, domain, docName, page, activeCitation?.bbox, activeCitation?.citedSnippet]);

  const pdfUrl = `${baseUrl}/api/documents/${domain}/${encodeURIComponent(docName)}/pdf`;

  return (
    <div className="flex h-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)] select-none">
      {/* Top Controller Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs">
        <div className="flex min-w-0 items-center gap-1.5 max-w-[180px]">
          <FileText
            className="h-3.5 w-3.5 shrink-0 text-[var(--secondary)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span
            className="truncate font-medium text-[var(--text-primary)]"
            title={activeCitation?.paperTitle || docName}
          >
            {activeCitation?.paperTitle || docName}
          </span>
        </div>

        {/* Page navigation */}
        <div className="flex items-center gap-0.5" role="group" aria-label="PDF page navigation">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            aria-label="Previous page"
            title="Previous page"
            className="rounded-[var(--radius-sm)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <span className="px-1.5 font-mono text-[11px] text-[var(--text-primary)] whitespace-nowrap">
            p. {page} / {totalPages}
          </span>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            aria-label="Next page"
            title="Next page"
            className="rounded-[var(--radius-sm)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Zoom controls */}
        <div
          className="flex items-center gap-0.5 border-l border-[var(--border-default)] pl-2"
          role="group"
          aria-label="PDF zoom controls"
        >
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(50, z - 10))}
            aria-label="Zoom out"
            title="Zoom out"
            className="rounded-[var(--radius-sm)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <span className="w-9 text-center font-mono text-[10px] text-[var(--text-secondary)]">
            {zoom}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(200, z + 10))}
            aria-label="Zoom in"
            title="Zoom in"
            className="rounded-[var(--radius-sm)] p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Grounding Status Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--accent-citation-bg)] px-3 py-1.5 text-[11px]">
        <span className="flex items-center gap-1.5 font-mono font-medium text-[var(--accent-citation)] truncate">
          {loading ? (
            <Loader2 className="h-3 w-3 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <CheckCircle2
              className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          <span className="truncate">
            Grounded: {activeCitation ? `\\cite{${activeCitation.bibtexKey}}` : 'Auto-detected'}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[10px] text-[var(--text-secondary)]">
          {spans.length > 0 ? `${spans.length} spans` : 'Normalized BBox'}
        </span>
      </div>

      {/* Main PDF Page Stage */}
      <div
        ref={containerRef}
        className="flex flex-1 items-start justify-center overflow-auto bg-[var(--bg-subtle)] p-4"
      >
        <div
          className="relative w-full max-w-[560px] overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-white text-slate-900 shadow-[var(--shadow-2)] transition-transform duration-150"
          style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}
        >
          {pdfError ? (
            <div className="space-y-2.5 p-8 text-center text-xs text-slate-600">
              <AlertCircle
                className="mx-auto h-6 w-6 text-[var(--status-warning)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <p className="font-semibold text-slate-900">Source PDF not loaded in local corpus</p>
              <p className="text-slate-600">{pdfError}</p>
              <a
                href={`${pdfUrl}#page=${page}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-blue-700 underline hover:text-blue-800"
              >
                <span>Open raw PDF endpoint</span>
                <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              </a>
            </div>
          ) : (
            <div className="relative w-full">
              <img
                src={pageImageUrl}
                alt={`${docName} page ${page}`}
                className="block h-auto w-full"
                onLoad={() => setPdfErrorState(null)}
                onError={() =>
                  setPdfErrorState({
                    url: pageImageUrl,
                    message: `Could not load ${docName} (domain: ${domain}, page ${page}) from backend.`,
                  })
                }
              />
              {highlightBbox && (
                <BoundingBoxHighlighter
                  bbox={highlightBbox}
                  label={activeCitation?.bibtexKey ? `\\cite{${activeCitation.bibtexKey}}` : 'GROUNDED SPAN'}
                  color="citation"
                />
              )}
            </div>
          )}

          {/* Page footer */}
          <div className="flex items-center justify-center gap-1.5 border-t border-slate-200 bg-slate-50 py-1.5 text-[10px] font-sans text-slate-600">
            <span>
              Page {page} of {totalPages}
            </span>
            <span aria-hidden="true">·</span>
            <a
              href={`${pdfUrl}#page=${page}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-blue-700 underline hover:text-blue-800"
            >
              <span>Open PDF</span>
              <ExternalLink className="h-2.5 w-2.5" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
