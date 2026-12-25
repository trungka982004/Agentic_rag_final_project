'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ProjectReference } from '@/types';
import { Sigma, Table as TableIcon, Bookmark, Code, Image as ImageIcon, BookOpen, ArrowLeft } from 'lucide-react';

interface SlashItem {
  id: string;
  keywords: string[];
  title: string;
  description: string;
  icon: React.ReactNode;
  action: () => void;
}

interface SlashMenuProps {
  isOpen: boolean;
  query: string;
  position: { top: number; left: number };
  references: ProjectReference[];
  onClose: () => void;
  onInsertMath: () => void;
  onInsertEquation: () => void;
  onInsertTable: () => void;
  onInsertCitationKey: (bibtexKey: string) => void;
  onOpenBibtexTab: () => void;
  onInsertAlgorithm: () => void;
  onInsertFigure: () => void;
}

const MENU_WIDTH = 310;
const MENU_HEIGHT = 310;
const VIEWPORT_PADDING = 16;

export const SlashMenu: React.FC<SlashMenuProps> = (props) => {
  if (!props.isOpen) return null;
  return <SlashMenuInner {...props} />;
};

const SlashMenuInner: React.FC<SlashMenuProps> = ({
  query,
  position,
  references,
  onClose,
  onInsertMath,
  onInsertEquation,
  onInsertTable,
  onInsertCitationKey,
  onOpenBibtexTab,
  onInsertAlgorithm,
  onInsertFigure,
}) => {
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [citePickerMode, setCitePickerMode] = useState<boolean>(false);
  const [citeSearch, setCiteSearch] = useState<string>('');

  const allItems: SlashItem[] = useMemo(
    () => [
      {
        id: 'math',
        keywords: ['math', 'katex', 'formula', '$$'],
        title: 'KaTeX Display Math ($$)',
        description: 'Insert LaTeX display math block',
        icon: <Sigma className="h-4 w-4 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />,
        action: onInsertMath,
      },
      {
        id: 'equation',
        keywords: ['equation', 'eq', 'align', 'latex'],
        title: 'LaTeX Equation Environment',
        description: 'Insert \\begin{equation}...\\end{equation}',
        icon: <Sigma className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />,
        action: onInsertEquation,
      },
      {
        id: 'table',
        keywords: ['table', 'benchmark', 'ablation', 'tab'],
        title: 'Academic Comparison Table',
        description: 'Insert Markdown benchmark or ablation table',
        icon: (
          <TableIcon className="h-4 w-4 text-[var(--status-success)]" strokeWidth={1.75} aria-hidden="true" />
        ),
        action: onInsertTable,
      },
      {
        id: 'cite',
        keywords: ['cite', 'citation', 'ref', 'reference', 'bib'],
        title: `Cite Literature (${references.length} project refs)`,
        description: 'Search and insert \\cite{} from project bibliography',
        icon: (
          <Bookmark className="h-4 w-4 text-[var(--accent-citation)]" strokeWidth={1.75} aria-hidden="true" />
        ),
        action: () => {
          setCitePickerMode(true);
          setCiteSearch('');
          setActiveIndex(0);
        },
      },
      {
        id: 'figure',
        keywords: ['figure', 'fig', 'image', 'img', 'includegraphics'],
        title: 'Figure Block (\\includegraphics)',
        description: 'Insert LaTeX figure environment referencing figures/',
        icon: <ImageIcon className="h-4 w-4 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />,
        action: onInsertFigure,
      },
      {
        id: 'algo',
        keywords: ['algo', 'algorithm', 'pseudocode', 'code'],
        title: 'Algorithm / Pseudocode',
        description: 'Insert structured algorithm formulation',
        icon: <Code className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />,
        action: onInsertAlgorithm,
      },
    ],
    [onInsertMath, onInsertEquation, onInsertTable, onInsertFigure, onInsertAlgorithm, references.length]
  );

  // Filter slash commands live as user types /ma... (H-15)
  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.id.includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q))
    );
  }, [allItems, query]);

  // Filter real project references when in /cite picker mode (H-15)
  const filteredRefs = useMemo(() => {
    const q = citeSearch.trim().toLowerCase();
    if (!q) return references;
    return references.filter(
      (r) =>
        r.bibtex_key.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        (r.authors || '').toLowerCase().includes(q)
    );
  }, [references, citeSearch]);

  const listLen = citePickerMode ? filteredRefs.length : filteredItems.length;
  const safeActiveIndex = listLen > 0 ? Math.min(activeIndex, listLen - 1) : 0;

  // Keyboard navigation: ArrowUp, ArrowDown, Enter, Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (citePickerMode) {
          setCitePickerMode(false);
          setActiveIndex(0);
        } else {
          onClose();
        }
        return;
      }

      if (listLen === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % listLen);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + listLen) % listLen);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (citePickerMode) {
          const ref = filteredRefs[safeActiveIndex];
          if (ref) {
            onInsertCitationKey(ref.bibtex_key);
            onClose();
          }
        } else {
          const selected = filteredItems[safeActiveIndex];
          if (selected) {
            selected.action();
            if (selected.id !== 'cite') {
              onClose();
            }
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [citePickerMode, filteredItems, filteredRefs, listLen, safeActiveIndex, onClose, onInsertCitationKey]);

  // Viewport clamping so the menu never overflows or obscures the top bar
  const maxLeft =
    typeof window !== 'undefined'
      ? Math.max(VIEWPORT_PADDING, window.innerWidth - MENU_WIDTH - VIEWPORT_PADDING)
      : position.left;
  const maxTop =
    typeof window !== 'undefined'
      ? Math.max(56, window.innerHeight - MENU_HEIGHT - VIEWPORT_PADDING)
      : position.top;

  const clampedLeft = Math.min(Math.max(VIEWPORT_PADDING, position.left), maxLeft);
  const clampedTop = Math.min(Math.max(56, position.top), maxTop);

  return (
    <div
      role="menu"
      aria-label={citePickerMode ? 'Select Project Citation' : 'Insert Academic Block'}
      className="fixed z-50 w-[310px] rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-primary)] shadow-[var(--shadow-3)] animate-fade-up"
      style={{ top: `${clampedTop}px`, left: `${clampedLeft}px` }}
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).tagName !== 'INPUT') {
          e.preventDefault();
        }
      }}
    >
      {citePickerMode ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between border-b border-[var(--border-default)] px-2 py-1">
            <button
              type="button"
              onClick={() => setCitePickerMode(false)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ArrowLeft className="h-3 w-3" />
              <span>Insert Citation</span>
            </button>
            <span className="font-mono text-[10px] text-[var(--text-secondary)]">
              {filteredRefs.length} refs
            </span>
          </div>
          <div className="px-1">
            <input
              type="text"
              value={citeSearch}
              onChange={(e) => {
                setCiteSearch(e.target.value);
                setActiveIndex(0);
              }}
              placeholder="Filter by key, author, or title..."
              autoFocus
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
            />
          </div>
          {filteredRefs.length === 0 ? (
            <div className="px-2.5 py-3 text-center text-xs text-[var(--text-secondary)] space-y-2">
              <p>
                {references.length === 0
                  ? 'No references in project bibliography yet.'
                  : `No references matching "${citeSearch}".`}
              </p>
              <button
                type="button"
                onClick={() => {
                  onOpenBibtexTab();
                  onClose();
                }}
                className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--primary-fixed)] px-2.5 py-1 text-[11px] font-semibold text-[var(--secondary)] hover:opacity-90 cursor-pointer"
              >
                <BookOpen className="h-3 w-3" />
                <span>Add Reference in BibTeX Tab</span>
              </button>
            </div>
          ) : (
            <div className="max-h-52 space-y-0.5 overflow-y-auto">
              {filteredRefs.map((ref, idx) => {
                const isActive = idx === safeActiveIndex;
                return (
                  <button
                    key={ref.id}
                    type="button"
                    role="menuitem"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onInsertCitationKey(ref.bibtex_key);
                      onClose();
                    }}
                    className={[
                      'flex w-full flex-col rounded-[var(--radius-md)] px-2.5 py-1.5 text-left transition-colors cursor-pointer',
                      isActive ? 'bg-[var(--primary-fixed)]' : 'hover:bg-[var(--bg-subtle)]',
                    ].join(' ')}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[var(--accent-citation)]">
                        {`\\cite{${ref.bibtex_key}}`}
                      </span>
                      {ref.year && (
                        <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                          {ref.year}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[11px] text-[var(--text-primary)]">
                      {ref.title}
                    </div>
                    {ref.authors && (
                      <div className="truncate text-[10px] text-[var(--text-secondary)]">
                        {ref.authors}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="mb-1 flex items-center justify-between border-b border-[var(--border-default)] px-2.5 py-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              {query ? `Commands: /${query}` : 'Insert Academic Block'}
            </span>
            <span className="font-mono text-[10px] text-[var(--text-secondary)]">↑↓ · ↵ · Esc</span>
          </div>
          {filteredItems.length === 0 ? (
            <div className="px-2.5 py-3 text-center text-xs text-[var(--text-secondary)]">
              No command matching <code className="font-mono">/{query}</code>
            </div>
          ) : (
            <div className="space-y-0.5">
              {filteredItems.map((item, idx) => {
                const isActive = idx === safeActiveIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    aria-current={isActive ? 'true' : undefined}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      item.action();
                      if (item.id !== 'cite') {
                        onClose();
                      }
                    }}
                    className={[
                      'flex w-full items-start gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-left transition-colors cursor-pointer',
                      isActive
                        ? 'bg-[var(--primary-fixed)] text-[var(--text-primary)]'
                        : 'hover:bg-[var(--bg-subtle)] text-[var(--text-primary)]',
                    ].join(' ')}
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]">
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </div>
                      <div className="text-[11px] leading-tight text-[var(--text-secondary)]">
                        {item.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
};
