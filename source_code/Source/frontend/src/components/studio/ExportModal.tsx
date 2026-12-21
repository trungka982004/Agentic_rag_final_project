'use client';

import React, { useState } from 'react';
import { useStudioStore } from '@/lib/studioStore';
import { Modal, Button, Badge } from '@/components/ui';
import {
  FileText,
  Archive,
  BookOpen,
  FileCode2,
  Loader2,
  AlertCircle,
} from 'lucide-react';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ isOpen, onClose }) => {
  const { currentProject } = useStudioStore();
  const [downloadingType, setDownloadingType] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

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
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Export & Compile Paper"
      description={`Template: ${templateLabel}`}
      size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--text-secondary)]">
            Local-first export (pre-warmed Tectonic / PyMuPDF draft)
          </span>
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-2.5">
        {downloadError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{downloadError}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleDownloadPdf}
          disabled={downloadingType !== null}
          className="group flex w-full items-center gap-3 rounded-[var(--radius-md)] border border-[var(--primary)]/35 bg-[var(--primary-fixed)] p-3.5 text-left transition-colors hover:border-[var(--secondary)] hover:bg-[var(--primary-fixed-dim)]/30 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--primary)] text-[var(--on-primary)]">
            {downloadingType === 'pdf' ? (
              <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <FileText className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--secondary)] transition-colors">
                Compile PDF (Tectonic / Draft)
              </span>
              <Badge variant="secondary" size="sm">
                Recommended
              </Badge>
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              In-app autonomous compilation with two-column layout &amp; citations
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={handleDownloadOverleaf}
          disabled={downloadingType !== null}
          className="group flex w-full items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 text-left transition-colors hover:border-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--status-success-bg)] text-[var(--status-success)]">
            {downloadingType === 'overleaf' ? (
              <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Archive className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Overleaf Project Bundle (.ZIP)
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              Includes main.tex, references.bib, and IEEEtran conference styles
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={handleDownloadLatex}
          disabled={downloadingType !== null}
          className="group flex w-full items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 text-left transition-colors hover:border-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
            {downloadingType === 'latex' ? (
              <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <FileCode2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              Raw LaTeX Source (.tex)
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              Direct main.tex generated for IEEEtran, Springer (sn-jnl), or Elsevier (elsarticle)
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={handleDownloadBibtex}
          disabled={downloadingType !== null}
          className="group flex w-full items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5 text-left transition-colors hover:border-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--accent-citation-bg)] text-[var(--accent-citation)]">
            {downloadingType === 'bibtex' ? (
              <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <BookOpen className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-[var(--text-primary)]">
              BibTeX Bibliography (.bib)
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
              Clean bibliography file with all validated paper references
            </div>
          </div>
        </button>
      </div>
    </Modal>
  );
};
