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
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const TEMPLATE_OPTIONS = [
  {
    id: 'ieee_conference',
    label: 'IEEEtran (Conference / Transactions)',
    classFile: 'IEEEtran.cls',
    description: 'Two-column IEEE standard layout',
  },
  {
    id: 'springer_sn_jnl',
    label: 'Springer Nature (sn-jnl)',
    classFile: 'sn-jnl.cls',
    description: 'Springer journal submission template',
  },
  {
    id: 'elsevier_elsarticle',
    label: 'Elsevier (elsarticle)',
    classFile: 'elsarticle.cls',
    description: 'Elsevier manuscript preprint format',
  },
];

export const ExportModal: React.FC<ExportModalProps> = ({ isOpen, onClose }) => {
  const { currentProject, references } = useStudioStore();
  const [templateOverride, setTemplateOverride] = useState<string | null>(null);
  const [downloadingType, setDownloadingType] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadSuccess, setDownloadSuccess] = useState<string | null>(null);

  const selectedTemplate = templateOverride ?? currentProject?.template_type ?? 'ieee_conference';

  const handleClose = () => {
    setTemplateOverride(null);
    setDownloadError(null);
    setDownloadSuccess(null);
    onClose();
  };

  const projectId = currentProject?.id;
  const activeTemplateObj =
    TEMPLATE_OPTIONS.find((t) => t.id === selectedTemplate) || TEMPLATE_OPTIONS[0];
  const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';

  const downloadWithAuth = async (
    type: 'pdf' | 'overleaf' | 'latex' | 'bibtex',
    endpoint: string,
    method: 'GET' | 'POST',
    filename: string,
    successLabel: string,
    fallbackError: string
  ) => {
    if (!projectId) {
      setDownloadError('No active project loaded.');
      return;
    }

    try {
      setDownloadError(null);
      setDownloadSuccess(null);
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
        let detail = '';
        try {
          const errJson = await response.json();
          if (typeof errJson?.detail === 'string') detail = `: ${errJson.detail}`;
        } catch {
          // ignore non-JSON error
        }
        throw new Error(`${fallbackError} (HTTP ${response.status}${detail})`);
      }

      const engine = response.headers.get('X-Compile-Engine');
      const cache = response.headers.get('X-Compile-Cache');
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);

      const metaSuffix =
        type === 'pdf' && (engine || cache)
          ? ` (${[engine, cache ? `Cache: ${cache}` : null].filter(Boolean).join(' · ')})`
          : '';
      setDownloadSuccess(`${successLabel}${metaSuffix}`);
    } catch (err) {
      console.error(`${type} download error:`, err);
      setDownloadError(err instanceof Error ? err.message : fallbackError);
    } finally {
      setDownloadingType(null);
    }
  };

  const templateQuery = `?template_type=${encodeURIComponent(selectedTemplate)}`;

  const handleDownloadPdf = () =>
    downloadWithAuth(
      'pdf',
      `/api/projects/${projectId}/compile${templateQuery}`,
      'POST',
      `paper_${projectId}.pdf`,
      'Compiled PDF downloaded successfully.',
      'Could not compile PDF preprint. Check backend connection or login status.'
    );

  const handleDownloadOverleaf = () =>
    downloadWithAuth(
      'overleaf',
      `/api/projects/${projectId}/export/overleaf${templateQuery}`,
      'GET',
      `overleaf_project_${projectId}.zip`,
      `Overleaf ZIP bundle (${activeTemplateObj.classFile}) downloaded.`,
      'Could not export Overleaf ZIP package. Please verify you are signed in.'
    );

  const handleDownloadLatex = () =>
    downloadWithAuth(
      'latex',
      `/api/projects/${projectId}/export/latex${templateQuery}`,
      'GET',
      `main_${projectId}.tex`,
      `LaTeX source (${activeTemplateObj.label}) downloaded.`,
      'Could not export raw LaTeX source. Please verify you are signed in.'
    );

  const handleDownloadBibtex = () =>
    downloadWithAuth(
      'bibtex',
      `/api/projects/${projectId}/export/bibtex`,
      'GET',
      `references_${projectId}.bib`,
      references.length === 0
        ? 'Downloaded empty references.bib (0 references attached).'
        : `BibTeX bibliography (${references.length} refs) downloaded.`,
      'Could not export BibTeX bibliography. Please verify you are signed in.'
    );

  return (
    <Modal
      open={isOpen}
      onClose={handleClose}
      title="Export & Compile Paper"
      description={`Project: ${currentProject?.title || 'Untitled Paper'}`}
      size="md"
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--text-secondary)]">
            Local-first export · SHA-256 cached Tectonic / PyMuPDF
          </span>
          <Button variant="outline" size="sm" onClick={handleClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        {/* Template Selector (ADR-04 / M-13) */}
        <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <label
              htmlFor="export-template-select"
              className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
            >
              Publication Template
            </label>
            <Badge variant="default" size="sm" className="font-mono text-[10px]">
              {activeTemplateObj.classFile}
            </Badge>
          </div>
          <select
            id="export-template-select"
            value={selectedTemplate}
            onChange={(e) => setTemplateOverride(e.target.value)}
            className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--ring-focus)]/20"
          >
            {TEMPLATE_OPTIONS.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.label}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
            {activeTemplateObj.description}
          </p>
        </div>

        {/* Status Feedback Toasts */}
        {downloadError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger)]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{downloadError}</span>
          </div>
        )}

        {downloadSuccess && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-success)]/35 bg-[var(--status-success-bg)] p-3 text-xs text-[var(--status-success)]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{downloadSuccess}</span>
          </div>
        )}

        <div className="space-y-2">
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
                  Compile PDF ({activeTemplateObj.classFile})
                </span>
                <Badge variant="secondary" size="sm">
                  Recommended
                </Badge>
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                Server-safe cached compilation with multi-page layout &amp; citations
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
                Includes main.tex, references.bib, figures/, and {activeTemplateObj.classFile}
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
                Escaped main.tex generated for {activeTemplateObj.label}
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
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  BibTeX Bibliography (.bib)
                </span>
                <Badge variant={references.length === 0 ? 'warning' : 'citation'} size="sm">
                  {references.length} refs
                </Badge>
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {references.length === 0 ? (
                  <span className="inline-flex items-center gap-1 text-[var(--status-warning)]">
                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                    No references attached — exported .bib file will be empty.
                  </span>
                ) : (
                  'Clean bibliography file with all validated paper references'
                )}
              </div>
            </div>
          </button>
        </div>
      </div>
    </Modal>
  );
};
