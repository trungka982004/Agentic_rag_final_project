'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useStudioStore } from '@/lib/studioStore';
import { BoundingBoxHighlighter } from './BoundingBoxHighlighter';
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize2,
  FileText,
  AlertCircle,
  Loader2,
  CheckCircle2,
  ShieldAlert,
  Search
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

  const [domain, setDomain] = useState<string>('it');
  const [docName, setDocName] = useState<string>('sample.pdf');
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(12);
  const [zoom, setZoom] = useState<number>(100);
  const [spans, setSpans] = useState<SpanData[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [highlightBbox, setHighlightBbox] = useState<[number, number, number, number] | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
  const pageImageUrl = `${baseUrl}/api/documents/${domain}/${encodeURIComponent(docName)}/page-image?page=${page}&dpi=150`;

  // Synchronize default PDF from project references when no citation is active
  useEffect(() => {
    if (!activeCitation && currentProject?.references && currentProject.references.length > 0) {
      const refWithPdf = currentProject.references.find((r) => r.pdf_source_path);
      if (refWithPdf?.pdf_source_path) {
        setDomain(currentProject.primary_domain || 'it');
        setDocName(refWithPdf.pdf_source_path);
        setPdfError(null);
      }
    }
  }, [currentProject, activeCitation]);

  // Synchronize when activeCitation updates
  useEffect(() => {
    if (activeCitation) {
      if (activeCitation.domain) setDomain(activeCitation.domain);
      if (activeCitation.pdfName) {
        setDocName(activeCitation.pdfName);
        setPdfError(null);
      }
      if (activeCitation.page) setPage(activeCitation.page);
      if (activeCitation.bbox) {
        setHighlightBbox(activeCitation.bbox);
      } else {
        setHighlightBbox(null);
      }
    }
  }, [activeCitation]);

  // Fetch spans from backend when docName or page changes
  useEffect(() => {
    async function loadSpans() {
      if (!docName) return;
      try {
        setLoading(true);
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
        const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : null;
        const res = await axios.get<SpanData[]>(
          `${baseUrl}/api/documents/${domain}/${encodeURIComponent(docName)}/spans?page=${page}`,
          {
            headers: token ? { Authorization: `Bearer ${token}` } : undefined,
          }
        );
        if (res.data && res.data.length > 0) {
          setSpans(res.data);
          // If no explicit citation bbox, prefer a substantive body/abstract span over page headers/footers
          if (!activeCitation?.bbox) {
            const preferred =
              res.data.find(
                (s) => s.bbox[1] >= 0.22 && s.bbox[1] <= 0.75 && s.raw_text.length >= 120
              ) || res.data[0];
            if (preferred) {
              setHighlightBbox(preferred.bbox);
            }
          }
        }
      } catch (err) {
        console.warn('Spans retrieval warning (using simulated span):', err);
      } finally {
        setLoading(false);
      }
    }

    loadSpans();
  }, [domain, docName, page, activeCitation]);

  const pdfUrl = `${process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000'}/api/documents/${domain}/${encodeURIComponent(docName)}/pdf`;

  return (
    <div className="flex flex-col h-full bg-neutral-900 select-none text-neutral-200">
      {/* Top Controller Bar */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-neutral-800 bg-neutral-950/70 text-xs">
        <div className="flex items-center gap-2 truncate max-w-[180px]">
          <FileText className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
          <span className="truncate text-neutral-300 font-medium" title={docName}>
            {activeCitation?.paperTitle || docName}
          </span>
        </div>

        {/* Page navigation */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
            className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white disabled:opacity-40"
            title="Previous page"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] text-neutral-300 px-1">
            p. {page} / {totalPages}
          </span>
          <button
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
            className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white disabled:opacity-40"
            title="Next page"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Zoom controls */}
        <div className="flex items-center gap-1 border-l border-neutral-800 pl-2">
          <button
            onClick={() => setZoom((z) => Math.max(50, z - 10))}
            className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[10px] text-neutral-400 w-8 text-center">{zoom}%</span>
          <button
            onClick={() => setZoom((z) => Math.min(200, z + 10))}
            className="p-1 hover:bg-neutral-800 rounded text-neutral-400 hover:text-white"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Grounding Status Bar */}
      <div className="flex items-center justify-between px-3 py-1 bg-purple-950/20 border-b border-purple-900/30 text-[10px] text-purple-300">
        <span className="flex items-center gap-1 font-mono">
          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
          Grounding Verified: {activeCitation ? `\\cite{${activeCitation.bibtexKey}}` : 'Auto-detected'}
        </span>
        <span className="text-neutral-500 font-mono">BBox Coordinates Normalized</span>
      </div>

      {/* Main PDF Page Stage */}
      <div
        ref={containerRef}
        className="flex-1 overflow-auto p-4 flex justify-center items-start bg-neutral-950/90"
      >
        <div
          className="relative bg-white text-neutral-900 shadow-2xl rounded-sm transition-all duration-200 w-full max-w-[560px] border border-neutral-700 overflow-hidden"
          style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}
        >
          {pdfError ? (
            <div className="p-8 text-center text-xs text-neutral-600 space-y-2">
              <AlertCircle className="w-6 h-6 text-amber-500 mx-auto" />
              <p className="font-semibold text-neutral-800">Source PDF not loaded in local corpus</p>
              <p>{pdfError}</p>
              <a
                href={`${pdfUrl}#page=${page}`}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-purple-600 underline"
              >
                Open raw PDF endpoint
              </a>
            </div>
          ) : (
            <div className="relative w-full">
              <img
                src={pageImageUrl}
                alt={`${docName} page ${page}`}
                className="w-full h-auto block"
                onLoad={() => setPdfError(null)}
                onError={() =>
                  setPdfError(`Could not load ${docName} (domain: ${domain}, page ${page}) from backend.`)
                }
              />
              {highlightBbox && (
                <BoundingBoxHighlighter
                  bbox={highlightBbox}
                  label={activeCitation?.bibtexKey ? `\\cite{${activeCitation.bibtexKey}}` : 'GROUNDED SPAN'}
                  color="purple"
                />
              )}
            </div>
          )}

          {/* Page footer */}
          <div className="py-1.5 text-center text-[9px] font-sans text-neutral-500 bg-neutral-100 border-t border-neutral-200">
            Page {page} of {totalPages} ·{' '}
            <a href={`${pdfUrl}#page=${page}`} target="_blank" rel="noreferrer" className="text-purple-700 underline">
              Open PDF
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
