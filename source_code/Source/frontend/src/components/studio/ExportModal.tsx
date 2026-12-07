'use client';

import React, { useEffect, useState } from 'react';
import { useStudioStore } from '@/lib/studioStore';
import {
  Download,
  FileText,
  Archive,
  BookOpen,
  FileCode2,
  X,
  Check,
  Loader2,
  ExternalLink,
  Sparkles
} from 'lucide-react';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ isOpen, onClose }) => {
  const { currentProject } = useStudioStore();
  const [downloadingType, setDownloadingType] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const projectId = currentProject?.id || 'demo-proj-001';
  const templateLabel = currentProject?.template_type || 'ieee_conference';
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';

  const downloadWithAuth = async (
    type: 'pdf' | 'overleaf' | 'latex' | 'bibtex',
    endpoint: string,
    method: 'GET' | 'POST',
    filename: string,
    fallbackError: string
  ) => {
    try {
      setDownloadError(null);
      setDownloadingType(type);
      const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : '';
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const response = await fetch(`${baseUrl}${endpoint}`, {
        method,
        headers,
      });
      if (!response.ok) {
        throw new Error(`${fallbackError} (HTTP ${response.status})`);
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(`${type} download error:`, err);
      setDownloadError(err instanceof Error ? err.message : fallbackError);
    } finally {
      setDownloadingType(null);
    }
  };

  const handleDownloadPdf = () =>
    downloadWithAuth(
      'pdf',
      `/api/projects/${projectId}/compile`,
      'POST',
      `paper_${projectId}.pdf`,
      'Could not compile PDF preprint. Check backend connection or login status.'
    );

  const handleDownloadOverleaf = () =>
    downloadWithAuth(
      'overleaf',
      `/api/projects/${projectId}/export/overleaf`,
      'GET',
      `overleaf_project_${projectId}.zip`,
      'Could not export Overleaf ZIP package. Please verify you are signed in.'
    );

  const handleDownloadLatex = () =>
    downloadWithAuth(
      'latex',
      `/api/projects/${projectId}/export/latex`,
      'GET',
      `main_${projectId}.tex`,
      'Could not export raw LaTeX source. Please verify you are signed in.'
    );

  const handleDownloadBibtex = () =>
    downloadWithAuth(
      'bibtex',
      `/api/projects/${projectId}/export/bibtex`,
      'GET',
      `references_${projectId}.bib`,
      'Could not export BibTeX bibliography. Please verify you are signed in.'
    );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden text-neutral-200">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-800 bg-neutral-950/60">
          <div className="flex items-center gap-2">
            <span className="p-1 rounded bg-purple-600/20 text-purple-400 border border-purple-500/30">
              <Download className="w-4 h-4" />
            </span>
            <div>
              <h3 id="export-modal-title" className="text-sm font-semibold text-white">Export &amp; Compile Paper</h3>
              <p className="text-[10px] font-mono text-neutral-400">Template: {templateLabel}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close export modal"
            className="p-1 hover:bg-neutral-800 rounded-lg text-neutral-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Export Options */}
        <div className="p-6 space-y-3">
          {downloadError && (
            <div className="p-3 rounded-lg bg-red-950/60 border border-red-800/70 text-xs text-red-200">
              {downloadError}
            </div>
          )}
          <button
            onClick={handleDownloadPdf}
            disabled={downloadingType !== null}
            className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-purple-600/10 hover:bg-purple-600/20 border border-purple-500/30 text-left transition-colors group disabled:opacity-60"
          >
            <div className="p-2 rounded-lg bg-purple-600 text-white">
              {downloadingType === 'pdf' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <FileText className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1">
              <div className="text-xs font-semibold text-white group-hover:text-purple-300 transition-colors">
                Compile PDF (Tectonic / Draft)
              </div>
              <div className="text-[11px] text-neutral-400">
                In-app autonomous compilation with two-column layout & citations
              </div>
            </div>
          </button>

          <button
            onClick={handleDownloadOverleaf}
            disabled={downloadingType !== null}
            className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-neutral-950/80 hover:bg-neutral-800 border border-neutral-800 text-left transition-colors group disabled:opacity-60"
          >
            <div className="p-2 rounded-lg bg-emerald-600 text-white">
              {downloadingType === 'overleaf' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Archive className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1">
              <div className="text-xs font-semibold text-white group-hover:text-emerald-300 transition-colors">
                Overleaf Project Bundle (.ZIP)
              </div>
              <div className="text-[11px] text-neutral-400">
                Includes main.tex, references.bib, and IEEEtran conference styles
              </div>
            </div>
          </button>

          <button
            onClick={handleDownloadLatex}
            disabled={downloadingType !== null}
            className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-neutral-950/80 hover:bg-neutral-800 border border-neutral-800 text-left transition-colors group disabled:opacity-60"
          >
            <div className="p-2 rounded-lg bg-sky-600 text-white">
              {downloadingType === 'latex' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <FileCode2 className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1">
              <div className="text-xs font-semibold text-white group-hover:text-sky-300 transition-colors">
                Raw LaTeX Source (.tex)
              </div>
              <div className="text-[11px] text-neutral-400">
                Direct main.tex generated for IEEEtran, Springer (sn-jnl), or Elsevier (elsarticle)
              </div>
            </div>
          </button>

          <button
            onClick={handleDownloadBibtex}
            disabled={downloadingType !== null}
            className="w-full flex items-center gap-3 p-3.5 rounded-xl bg-neutral-950/80 hover:bg-neutral-800 border border-neutral-800 text-left transition-colors group disabled:opacity-60"
          >
            <div className="p-2 rounded-lg bg-amber-600 text-white">
              {downloadingType === 'bibtex' ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <BookOpen className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1">
              <div className="text-xs font-semibold text-white group-hover:text-amber-300 transition-colors">
                BibTeX Bibliography (.bib)
              </div>
              <div className="text-[11px] text-neutral-400">
                Clean bibliography file with all validated paper references
              </div>
            </div>
          </button>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-neutral-950/60 border-t border-neutral-800 flex items-center justify-between text-[11px] text-neutral-500">
          <span>Local-first export (pre-warmed Tectonic / PyMuPDF draft)</span>
          <button
            onClick={onClose}
            className="px-3 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-300 font-medium transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

