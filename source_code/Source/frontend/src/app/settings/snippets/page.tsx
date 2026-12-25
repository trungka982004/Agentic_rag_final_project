'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Badge,
  Button,
  Card,
  Input,
} from '@/components/ui';
import {
  CheckCircle2,
  ChevronRight,
  Copy,
  Download,
  FileText,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';

export interface SavedSnippet {
  id: number;
  source: string;
  author: string;
  quote: string;
  note: string;
  tags: string[];
  created_at?: string;
}

const STORAGE_KEY = 'saved_snippets';

const DEFAULT_SNIPPETS: SavedSnippet[] = [
  {
    id: 1,
    source: 'Attention Is All You Need.pdf',
    author: 'Vaswani et al. (2017)',
    quote:
      '"We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely."',
    note: 'Key thesis on pure self-attention enabling parallel sequence training.',
    tags: ['Self-Attention', 'Transformer'],
  },
  {
    id: 2,
    source: 'BERT: Pre-training of Deep Bidirectional Transformers.pdf',
    author: 'Devlin et al. (2018)',
    quote:
      '"BERT is designed to pre-train deep bidirectional representations from unlabeled text by jointly conditioning on both left and right context in all layers."',
    note: 'Bidirectional pre-training enables fine-tuning with a single output layer.',
    tags: ['NLP', 'Pre-training'],
  },
];

function loadInitialSnippets(): SavedSnippet[] {
  if (typeof window === 'undefined') return DEFAULT_SNIPPETS;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw === null) return DEFAULT_SNIPPETS;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_SNIPPETS;
  } catch {
    return DEFAULT_SNIPPETS;
  }
}

export default function SavedSnippetsPage() {
  const router = useRouter();
  const [snippets, setSnippets] = useState<SavedSnippet[]>(loadInitialSnippets);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [showToast, setShowToast] = useState('');

  const persistSnippets = (next: SavedSnippet[]) => {
    setSnippets(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
    }
  };

  const showNotification = (msg: string) => {
    setShowToast(msg);
    setTimeout(() => setShowToast(''), 3000);
  };

  // M-14: Derive filter chips directly from available snippet tags so chips never produce dead empty categories
  const filterChips = useMemo(() => {
    const tagSet = new Set<string>();
    for (const s of snippets) {
      for (const t of s.tags) tagSet.add(t);
    }
    return ['All', ...Array.from(tagSet)];
  }, [snippets]);

  const effectiveFilter = filterChips.includes(activeFilter) ? activeFilter : 'All';

  const filtered = snippets
    .filter((s) => effectiveFilter === 'All' || s.tags.includes(effectiveFilter))
    .filter(
      (s) =>
        !search ||
        s.quote.toLowerCase().includes(search.toLowerCase()) ||
        s.source.toLowerCase().includes(search.toLowerCase()) ||
        s.note.toLowerCase().includes(search.toLowerCase())
    );

  // M-14: Export real JSON file download
  const handleExportJson = () => {
    const payload = JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        storage: 'local_browser',
        count: snippets.length,
        snippets,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scistudio_snippets_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification(`Downloaded ${snippets.length} snippets as JSON`);
  };

  return (
    <div className="space-y-6 max-w-5xl relative">
      {/* Toast Notification */}
      {showToast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--status-success)] shadow-[var(--shadow-2)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span>{showToast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Saved Snippets
            </h1>
            <Badge variant="default" size="sm">
              Local Storage
            </Badge>
          </div>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Manage literature excerpts and notes saved in this browser workspace.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          id="snippets-export-btn"
          leftIcon={<Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          onClick={handleExportJson}
        >
          Export JSON
        </Button>
      </div>

      {/* Search + Filter Chips */}
      <div className="space-y-3">
        <div className="max-w-md">
          <Input
            id="snippets-search"
            size="sm"
            placeholder="Search in snippets..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftElement={<Search className="h-3.5 w-3.5" strokeWidth={1.75} />}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter snippets by tag">
          {filterChips.map((chip) => {
            const active = effectiveFilter === chip;
            return (
              <button
                key={chip}
                type="button"
                aria-pressed={active}
                onClick={() => setActiveFilter(chip)}
                className={[
                  'rounded-[var(--radius-sm)] border px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                  active
                    ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                {chip}
              </button>
            );
          })}
        </div>
      </div>

      {/* Snippet Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {filtered.map((snippet) => (
          <Card key={snippet.id} padding="md" className="flex flex-col gap-3">
            {/* Top row: Source + Actions */}
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] min-w-0">
                <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate font-medium">
                  {snippet.source} · {snippet.author}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  title="Copy"
                  aria-label={`Copy snippet from ${snippet.source}`}
                  id={`snippet-copy-${snippet.id}`}
                  onClick={() => {
                    navigator.clipboard?.writeText(snippet.quote);
                    showNotification('Snippet content copied to clipboard');
                  }}
                >
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                  title="Delete"
                  aria-label={`Delete snippet from ${snippet.source}`}
                  id={`snippet-delete-${snippet.id}`}
                  onClick={() => {
                    persistSnippets(snippets.filter((s) => s.id !== snippet.id));
                    showNotification('Snippet removed');
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </Button>
              </div>
            </div>

            {/* Serif Quote */}
            <blockquote className="font-serif text-sm italic leading-relaxed text-[var(--text-primary)] border-l-3 border-[var(--primary)] pl-3">
              {snippet.quote}
            </blockquote>

            {/* Researcher Note */}
            {snippet.note && (
              <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--secondary)] mb-1">
                  Researcher Note
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                  {snippet.note}
                </p>
              </div>
            )}

            {/* Footer: Tags + View Context */}
            <div className="flex flex-wrap items-center justify-between gap-2 mt-auto pt-2 border-t border-[var(--border-default)]">
              <div className="flex flex-wrap gap-1.5">
                {snippet.tags.map((tag) => (
                  <Badge key={tag} variant="secondary" size="sm">
                    {tag}
                  </Badge>
                ))}
              </div>
              <button
                type="button"
                onClick={() =>
                  router.push(`/settings/library?highlight_doc=${encodeURIComponent(snippet.source)}`)
                }
                className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--secondary)] hover:underline cursor-pointer"
              >
                <span>View full context</span>
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </Card>
        ))}

        {/* Add New Snippet Card */}
        <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-md)] border-2 border-dashed border-[var(--border-default)] bg-[var(--bg-subtle)]/60 p-6 text-center hover:border-[var(--primary)] hover:bg-[var(--primary-fixed)]/35 transition-colors">
          <div className="flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]">
            <Plus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div>
            <div className="text-sm font-semibold text-[var(--text-primary)]">
              Add new snippet
            </div>
            <p className="text-xs text-[var(--text-secondary)] mt-1 max-w-xs">
              Open any PDF in the Document Library to capture notes and save snippets locally.
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            id="snippets-open-library-btn"
            onClick={() => router.push('/settings/library?action=add_snippet')}
          >
            Open Document Library
          </Button>
        </div>
      </div>
    </div>
  );
}
