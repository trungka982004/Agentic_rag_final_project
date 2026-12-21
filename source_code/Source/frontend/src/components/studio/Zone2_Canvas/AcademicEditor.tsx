'use client';

import React, { useState, useRef, useCallback } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { useStudioStore } from '@/lib/studioStore';
import { useAutoSave } from '@/hooks/useAutoSave';
import { SlashMenu } from './SlashMenu';
import { FloatingAIToolbar } from './FloatingAIToolbar';
import { Badge } from '@/components/ui';
import {
  Check,
  AlertCircle,
  Loader2,
  Bold,
  Italic,
  Heading3,
  Sigma,
  Table as TableIcon,
  Bookmark,
  Eye,
  Columns2,
  PenLine,
  Save,
} from 'lucide-react';

const EDITOR_MODES: Array<{
  id: 'write' | 'split' | 'preview';
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
}> = [
  { id: 'write', label: 'Write', title: 'Write LaTeX / Markdown', icon: PenLine },
  { id: 'split', label: 'Split', title: 'Split Editor + Live KaTeX Preview', icon: Columns2 },
  { id: 'preview', label: 'Preview', title: 'Live KaTeX Preview', icon: Eye },
];

export const AcademicEditor: React.FC = () => {
  const {
    currentProject,
    activeSectionId,
    sections,
    references,
    isSaving,
    lastSavedAt,
    saveError,
    updateSectionContent,
    setActiveCitation,
    setZone3View,
  } = useStudioStore();

  const activeSection = sections.find((s) => s.id === activeSectionId) || sections[0];
  const content = activeSection?.content_markdown || '';

  const [selectedText, setSelectedText] = useState<string>('');
  const [floatingPos, setFloatingPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [showFloating, setShowFloating] = useState<boolean>(false);
  const [showSlashMenu, setShowSlashMenu] = useState<boolean>(false);
  const [slashPos, setSlashPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [isAiLoading, setIsAiLoading] = useState<boolean>(false);
  const [editorMode, setEditorMode] = useState<'write' | 'split' | 'preview'>('split');

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Hook into auto-save with 2s debounce
  const { saveNow } = useAutoSave(
    currentProject?.id,
    activeSection?.id,
    content,
    2000
  );

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    if (activeSection) {
      updateSectionContent(activeSection.id, val);
    }

    // Check if user just typed '/'
    const cursor = e.target.selectionStart;
    if (cursor > 0 && val[cursor - 1] === '/') {
      const rect = e.target.getBoundingClientRect();
      setSlashPos({
        top: rect.top + 80,
        left: rect.left + 40,
      });
      setShowSlashMenu(true);
    } else {
      setShowSlashMenu(false);
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveNow();
    }
  };

  const handleMouseUp = () => {
    if (!textareaRef.current) return;
    const start = textareaRef.current.selectionStart;
    const end = textareaRef.current.selectionEnd;
    const sel = content.slice(start, end).trim();

    if (sel.length > 3) {
      setSelectedText(sel);
      const rect = textareaRef.current.getBoundingClientRect();
      setFloatingPos({
        top: rect.top + 56,
        left: rect.left + 120,
      });
      setShowFloating(true);
    } else {
      setShowFloating(false);
    }
  };

  const insertAtCursor = useCallback(
    (insertion: string, stripTrailingSlash = false) => {
      if (!textareaRef.current) return;
      const start = textareaRef.current.selectionStart;
      const end = textareaRef.current.selectionEnd;
      const beforeRaw = content.slice(0, start);
      const before =
        stripTrailingSlash && beforeRaw.endsWith('/') ? beforeRaw.slice(0, -1) : beforeRaw;
      const after = content.slice(end);
      const newContent = before + insertion + after;
      const nextCursor = before.length + insertion.length;
      if (activeSection) {
        updateSectionContent(activeSection.id, newContent);
      }
      window.setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextCursor, nextCursor);
        }
      }, 30);
    },
    [content, activeSection, updateSectionContent]
  );

  const handleInsertMath = useCallback(
    () =>
      insertAtCursor(
        '\n$$\n\\mathcal{L}_{total} = \\alpha \\mathcal{L}_{CE} + \\beta \\mathcal{L}_{RAG}\n$$\n',
        showSlashMenu
      ),
    [insertAtCursor, showSlashMenu]
  );

  const handleInsertTable = useCallback(
    () =>
      insertAtCursor(
        '\n| Model Architecture | Precision (%) | Recall (%) | F1-Score | Latency (ms) |\n| :--- | :---: | :---: | :---: | :---: |\n| Baseline Chatbot | 78.4 | 74.2 | 76.2 | 1250 |\n| Tri-Tier Agentic RAG | **94.8** | **92.3** | **93.5** | **420** |\n\n',
        showSlashMenu
      ),
    [insertAtCursor, showSlashMenu]
  );

  const handleInsertCitation = useCallback(
    () => insertAtCursor('\\cite{vaswani2017attention} ', showSlashMenu),
    [insertAtCursor, showSlashMenu]
  );

  const handleInsertAlgorithm = useCallback(
    () =>
      insertAtCursor(
        '\n```latex\n\\begin{algorithm}[H]\n\\caption{Context-Aware Grounded Span Retrieval}\n\\begin{algorithmic}[1]\n\\STATE \\textbf{Input:} Query $q$, Vector Index $\\mathcal{V}$, Corpus $\\mathcal{D}$\n\\STATE \\textbf{Output:} Verified Citations $\\mathcal{C}$\n\\STATE Retrieve top-$k$ spans from $\\mathcal{V}$\n\\STATE Apply cross-encoder reranking\n\\RETURN $\\mathcal{C}$\n\\end{algorithmic}\n\\end{algorithm}\n```\n',
        showSlashMenu
      ),
    [insertAtCursor, showSlashMenu]
  );

  const handleAiAction = async (promptType: 'polish' | 'evidence' | 'condense' | 'expand') => {
    setIsAiLoading(true);
    try {
      if (promptType === 'evidence') {
        setZone3View('copilot');
      } else if (promptType === 'polish') {
        const polished =
          'Furthermore, systematic empirical evaluation demonstrates that the proposed architecture achieves robust convergence across heterogeneous multi-modal tasks.';
        if (textareaRef.current) {
          const start = textareaRef.current.selectionStart;
          const end = textareaRef.current.selectionEnd;
          const newContent = content.slice(0, start) + polished + content.slice(end);
          if (activeSection) updateSectionContent(activeSection.id, newContent);
        }
      }
      setShowFloating(false);
    } finally {
      setIsAiLoading(false);
    }
  };

  const wordCount = content.trim().split(/\s+/).filter(Boolean).length;
  const readingTime = Math.ceil(wordCount / 200);

  // Extract all citations in text to make clickable tags
  const citationMatches = Array.from(content.matchAll(/\\cite\{([^}]+)\}/g)).map((m) => m[1]);

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Top Status & Formatting Bar */}
      <div className="z-10 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Badge variant="secondary" size="sm" className="font-mono uppercase">
            {activeSection?.slug || 'section'}
          </Badge>
          <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
            {activeSection?.title || 'Untitled Section'}
          </h2>
        </div>

        {/* Formatting Toolbar + Segmented Control */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="toolbar"
            aria-label="Formatting tools"
            className="flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
          >
            <button
              type="button"
              onClick={() => insertAtCursor('**bold text**')}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title="Bold"
              aria-label="Insert bold text"
            >
              <Bold className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => insertAtCursor('*italic text*')}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title="Italic"
              aria-label="Insert italic text"
            >
              <Italic className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => insertAtCursor('\n### Subsection Title\n')}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title="Subsection Heading"
              aria-label="Insert subsection heading"
            >
              <Heading3 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <div className="mx-0.5 h-4 w-px bg-[var(--border-default)]" aria-hidden="true" />
            <button
              type="button"
              onClick={handleInsertMath}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--secondary)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
              title="Insert KaTeX Math (/math)"
              aria-label="Insert KaTeX math block"
            >
              <Sigma className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleInsertTable}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--status-success)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
              title="Insert Table (/table)"
              aria-label="Insert comparison table"
            >
              <TableIcon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleInsertCitation}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--accent-citation)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
              title="Cite Paper (/cite)"
              aria-label="Insert citation"
            >
              <Bookmark className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {/* Clean Segmented Control: Write / Split / Preview */}
          <div
            role="group"
            aria-label="Editor view mode"
            className="inline-flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
          >
            {EDITOR_MODES.map((mode) => {
              const Icon = mode.icon;
              const active = editorMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => setEditorMode(mode.id)}
                  aria-pressed={active}
                  title={mode.title}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                    active
                      ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-1)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden={true} />
                  <span>{mode.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto-save & Word Count Status */}
        <div className="hidden xl:flex items-center gap-3 text-xs">
          <button
            type="button"
            onClick={() => saveNow()}
            title="Save section now (Ctrl+S)"
            className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            {isSaving ? (
              <span className="flex items-center gap-1 text-[var(--status-warning)] font-medium">
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                <span>Saving…</span>
              </span>
            ) : saveError ? (
              <span className="flex items-center gap-1 text-[var(--status-danger)] font-medium" title={saveError}>
                <AlertCircle className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                <span>Save failed</span>
              </span>
            ) : lastSavedAt ? (
              <span className="flex items-center gap-1 text-[var(--status-success)] font-medium">
                <Check className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                <span>Saved {lastSavedAt}</span>
              </span>
            ) : (
              <span className="flex items-center gap-1">
                <Save className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                <span>Draft ready</span>
              </span>
            )}
          </button>

          <div className="border-l border-[var(--border-default)] pl-3 font-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
            {wordCount} words · {readingTime} min read
          </div>
        </div>
      </div>

      {/* Citations Quick Bar (Click-to-Verify Links) */}
      {citationMatches.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/70 px-4 py-1.5 text-[11px]">
          <span className="flex shrink-0 items-center gap-1.5 font-medium text-[var(--text-secondary)] whitespace-nowrap">
            <Bookmark
              className="h-3 w-3 text-[var(--accent-citation)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Detected Citations:
          </span>
          <div className="flex items-center gap-1.5">
            {citationMatches.map((key, i) => (
              <button
                key={`${key}-${i}`}
                type="button"
                onClick={() => {
                  const matchedRef = references.find((r) => r.bibtex_key === key);
                  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                  const sentenceMatch = content.match(new RegExp(`[^.!?\\n]*\\\\cite\\{${escapedKey}\\}[^.!?\\n]*`));
                  const cleanSnippet = sentenceMatch
                    ? sentenceMatch[0]
                        .replace(/\\cite\{[^}]+\}/g, '')
                        .replace(/[#*_`]/g, '')
                        .replace(/\s+/g, ' ')
                        .trim()
                    : matchedRef?.title || '';
                  setActiveCitation({
                    bibtexKey: key,
                    paperTitle: matchedRef?.title,
                    pdfName: matchedRef?.pdf_source_path,
                    domain: currentProject?.primary_domain || 'it',
                    page: 1,
                    citedSnippet: cleanSnippet,
                  });
                }}
                className="shrink-0 whitespace-nowrap rounded-full border border-[var(--accent-citation)]/35 bg-[var(--accent-citation-bg)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-citation)] transition-colors hover:border-[var(--accent-citation)] hover:underline cursor-pointer"
                title={`Click to open source PDF and verify ${key} in Zone 3`}
              >
                {`\\cite{${key}}`}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Canvas Page (Write / Split / Live KaTeX Preview) */}
      <div className="flex flex-1 justify-center overflow-y-auto bg-[var(--bg-canvas)] px-4 py-5 md:px-6">
        <div
          className={[
            'w-full min-h-[720px]',
            editorMode === 'split'
              ? 'max-w-6xl grid grid-cols-1 lg:grid-cols-2 gap-4'
              : 'max-w-3xl flex flex-col',
          ].join(' ')}
        >
          {editorMode !== 'preview' && (
            <div className="flex flex-col rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-1)] transition-colors focus-within:border-[var(--ring-focus)] focus-within:ring-2 focus-within:ring-[var(--ring-focus)]/15">
              <div className="mb-3 flex items-center justify-between border-b border-[var(--border-default)] pb-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Markdown &amp; LaTeX Source
                </span>
                <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                  Type <code className="rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[var(--text-primary)]">/</code> for blocks
                </span>
              </div>
              <textarea
                ref={textareaRef}
                value={content}
                onChange={handleContentChange}
                onKeyDown={handleTextareaKeyDown}
                onMouseUp={handleMouseUp}
                aria-label="Academic manuscript Markdown and LaTeX editor"
                placeholder="Type '/' for academic commands (Math formulation, comparison table, grounded citation)..."
                className="min-h-[640px] w-full flex-1 resize-none bg-transparent font-mono text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none"
                spellCheck={false}
              />
            </div>
          )}

          {editorMode !== 'write' && (
            <div
              className="overflow-y-auto rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-[var(--text-primary)] shadow-[var(--shadow-1)]"
              aria-label="Live rendered KaTeX and Markdown preview"
            >
              <div className="mb-4 flex items-center justify-between border-b border-[var(--border-default)] pb-2">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--secondary)]">
                  Live KaTeX &amp; Academic Preview
                </span>
                <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                  Source Serif 4
                </span>
              </div>
              <div
                className={[
                  'prose max-w-none font-serif text-[var(--text-primary)]',
                  '[&_h1]:font-serif [&_h1]:text-[var(--text-primary)]',
                  '[&_h2]:font-serif [&_h2]:text-[var(--text-primary)]',
                  '[&_h3]:font-sans [&_h3]:text-[var(--text-primary)]',
                  '[&_p]:text-[var(--text-primary)] [&_li]:text-[var(--text-primary)]',
                  '[&_strong]:text-[var(--text-primary)] [&_em]:text-[var(--text-secondary)]',
                  '[&_table]:border [&_table]:border-[var(--border-default)]',
                  '[&_th]:bg-[var(--bg-subtle)] [&_th]:text-[var(--text-primary)] [&_th]:border-b [&_th]:border-[var(--border-default)]',
                  '[&_td]:text-[var(--text-primary)] [&_td]:border-b [&_td]:border-[var(--border-default)]',
                  '[&_.katex]:text-[var(--text-primary)] [&_.katex-display]:overflow-x-auto [&_.katex-display]:py-2',
                ].join(' ')}
              >
                <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
                  {content || '*Start writing to see live KaTeX math and table preview...*'}
                </ReactMarkdown>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Slash Command Overlay */}
      <SlashMenu
        isOpen={showSlashMenu}
        position={slashPos}
        onClose={() => setShowSlashMenu(false)}
        onInsertMath={handleInsertMath}
        onInsertTable={handleInsertTable}
        onInsertCitation={handleInsertCitation}
        onInsertAlgorithm={handleInsertAlgorithm}
      />

      {/* Floating AI Toolbar for Selection */}
      <FloatingAIToolbar
        isVisible={showFloating}
        position={floatingPos}
        selectedText={selectedText}
        onApplyPrompt={handleAiAction}
        onClose={() => setShowFloating(false)}
        isLoading={isAiLoading}
      />
    </div>
  );
};
