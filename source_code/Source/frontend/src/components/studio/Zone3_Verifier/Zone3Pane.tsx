'use client';

import React, { useState } from 'react';
import { useStudioStore } from '@/lib/studioStore';
import { SplitPDFViewer } from './SplitPDFViewer';
import { Badge } from '@/components/ui';
import {
  Sparkles,
  BookOpen,
  X,
  ShieldCheck,
  Copy,
  Check,
  FileSearch,
} from 'lucide-react';

const ZONE3_TABS: Array<{
  id: 'verifier' | 'copilot' | 'references';
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
  iconAccent: string;
}> = [
  { id: 'verifier', label: 'PDF Verifier', icon: ShieldCheck, iconAccent: 'text-[var(--secondary)]' },
  { id: 'copilot', label: 'AI Copilot', icon: Sparkles, iconAccent: 'text-[var(--primary)]' },
  { id: 'references', label: 'BibTeX', icon: BookOpen, iconAccent: 'text-[var(--accent-citation)]' },
];

export const Zone3Pane: React.FC = () => {
  const {
    zone3View,
    setZone3View,
    references,
    currentProject,
    setActiveCitation,
    isZone3Open,
    toggleZone3,
    zone3Width,
  } = useStudioStore();

  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isZone3Open) return null;

  const handleCopyBibtex = (id: string, raw: string) => {
    navigator.clipboard.writeText(raw);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === id ? null : curr));
    }, 1500);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = ZONE3_TABS.findIndex((t) => t.id === zone3View);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setZone3View(ZONE3_TABS[(currentIndex + 1) % ZONE3_TABS.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setZone3View(ZONE3_TABS[(currentIndex - 1 + ZONE3_TABS.length) % ZONE3_TABS.length].id);
    }
  };

  return (
    <section
      aria-label="Verification and Research Assistant"
      className="flex h-full shrink-0 flex-col border-l border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] select-none"
      style={{ width: `${zone3Width}px` }}
    >
      {/* Top View Selector Header */}
      <div className="z-10 flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2">
        <div
          role="tablist"
          aria-label="Zone 3 views"
          onKeyDown={handleTabKeyDown}
          className="inline-flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
        >
          {ZONE3_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = zone3View === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => setZone3View(tab.id)}
                className={[
                  'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-1)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${active ? tab.iconAccent : 'text-[var(--text-secondary)]'}`}
                  strokeWidth={1.75}
                  aria-hidden={true}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => toggleZone3(false)}
          aria-label="Close right verifier panel"
          title="Close panel"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {/* Pane Content based on active tab */}
      <div className="flex flex-1 flex-col overflow-hidden" role="tabpanel">
        {zone3View === 'verifier' && <SplitPDFViewer />}

        {zone3View === 'copilot' && (
          <div className="flex-1 space-y-4 overflow-y-auto bg-[var(--bg-canvas)] p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <Sparkles className="h-4 w-4 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
                Academic AI Copilot
              </span>
              <Badge variant="secondary" size="sm">
                618 Corpus
              </Badge>
            </div>
            <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Ask questions across the 618 literature corpus, request methodology formulations, or
              ask the agent to synthesize literature matrices directly into your active section.
            </div>
            <div className="space-y-2">
              <label htmlFor="zone3-copilot-input" className="sr-only">
                Ask paper corpus
              </label>
              <input
                id="zone3-copilot-input"
                type="text"
                placeholder="Ask paper corpus (e.g. Compare ResNet vs ViT)..."
                className="w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/75 focus:border-[var(--ring-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--ring-focus)]/20"
              />
            </div>
          </div>
        )}

        {zone3View === 'references' && (
          <div className="flex-1 space-y-3 overflow-y-auto bg-[var(--bg-canvas)] p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                <BookOpen
                  className="h-4 w-4 text-[var(--accent-citation)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                Project Bibliography
              </span>
              <Badge variant="citation" size="sm">
                {references.length} refs
              </Badge>
            </div>

            {references.length === 0 ? (
              <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-10 text-center text-xs text-[var(--text-secondary)]">
                No references attached yet. Use{' '}
                <code className="rounded bg-[var(--accent-citation-bg)] px-1.5 py-0.5 font-mono text-[var(--accent-citation)]">
                  /cite
                </code>{' '}
                in the editor or search papers in Copilot.
              </div>
            ) : (
              <div className="space-y-2.5">
                {references.map((ref) => {
                  const isCopied = copiedId === ref.id;
                  return (
                    <div
                      key={ref.id}
                      className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs shadow-[var(--shadow-1)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant="citation" size="sm">
                          @{ref.bibtex_key}
                        </Badge>
                        <div className="flex items-center gap-1">
                          {ref.pdf_source_path && (
                            <button
                              type="button"
                              onClick={() =>
                                setActiveCitation({
                                  bibtexKey: ref.bibtex_key,
                                  paperTitle: ref.title,
                                  pdfName: ref.pdf_source_path,
                                  domain: currentProject?.primary_domain || 'it',
                                  page: 1,
                                })
                              }
                              aria-label={`Verify ${ref.bibtex_key} in PDF viewer`}
                              title="Open in PDF Verifier"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--secondary)] transition-colors cursor-pointer"
                            >
                              <FileSearch className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCopyBibtex(ref.id, ref.bibtex_raw)}
                            aria-label={`Copy BibTeX for ${ref.bibtex_key}`}
                            title={isCopied ? 'Copied!' : 'Copy BibTeX'}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                          >
                            {isCopied ? (
                              <Check
                                className="h-3.5 w-3.5 text-[var(--status-success)]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>
                      <div className="font-medium leading-snug text-[var(--text-primary)]">
                        {ref.title}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {ref.authors} ({ref.year || 'n.d.'}) · {ref.venue || 'ArXiv'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
