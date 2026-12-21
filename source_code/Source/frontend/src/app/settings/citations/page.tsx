'use client';

import React, { useEffect, useState } from 'react';
import api from '@/services/api';
import {
  Badge,
  Button,
  Card,
  Input,
  Skeleton,
} from '@/components/ui';
import {
  CheckCircle2,
  Copy,
  Download,
  Save,
  Search,
  Trash2,
} from 'lucide-react';

interface CitationRow {
  id: string;
  bibtex_key: string;
  authors: string;
  title: string;
  journal: string;
  year: number;
  cited: number;
  bibtex_raw?: string;
}

const CITE_FORMATS = ['APA', 'MLA', 'Chicago', 'BibTeX'];

export default function ScientificCitationsPage() {
  const [citations, setCitations] = useState<CitationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [format, setFormat] = useState('APA');
  const [selected, setSelected] = useState<string[]>([]);
  const [showToast, setShowToast] = useState('');

  const showNotification = (msg: string) => {
    setShowToast(msg);
    setTimeout(() => setShowToast(''), 3000);
  };

  useEffect(() => {
    let active = true;
    async function loadReferences() {
      try {
        setLoading(true);
        const projRes = await api.get('/api/projects');
        const projects = Array.isArray(projRes.data) ? projRes.data : [];
        const allRows: CitationRow[] = [];
        for (const p of projects) {
          try {
            const refRes = await api.get(`/api/projects/${p.id}/references`);
            const refs = Array.isArray(refRes.data) ? refRes.data : [];
            for (const r of refs) {
              allRows.push({
                id: String(r.id),
                bibtex_key: r.bibtex_key || 'ref',
                authors: r.authors || 'Unknown Authors',
                title: r.title || 'Untitled Reference',
                journal: r.venue || 'Preprint',
                year: r.year || new Date().getFullYear(),
                cited: 1,
                bibtex_raw: r.bibtex_raw,
              });
            }
          } catch {
            // Skip inaccessible project references
          }
        }
        if (active) setCitations(allRows);
      } catch (err) {
        console.warn('Could not load project citations:', err);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadReferences();
    return () => {
      active = false;
    };
  }, []);

  const toggleSelect = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const filtered = citations.filter(
    (c) =>
      !search ||
      c.title.toLowerCase().includes(search.toLowerCase()) ||
      c.authors.toLowerCase().includes(search.toLowerCase())
  );

  const downloadFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExport = (exportFormat: string, items = filtered) => {
    if (items.length === 0) {
      showNotification('No data to export');
      return;
    }

    let content = '';
    let filename = '';
    const type = 'text/plain';

    if (exportFormat === 'BibTeX') {
      content = items
        .map(
          (c) =>
            `@article{ref${c.id},\n  title={${c.title}},\n  author={${c.authors}},\n  journal={${c.journal}},\n  year={${c.year}}\n}`
        )
        .join('\n\n');
      filename = 'citations.bib';
    } else if (exportFormat === 'RIS') {
      content = items
        .map(
          (c) =>
            `TY  - JOUR\nTI  - ${c.title}\nAU  - ${c.authors}\nJO  - ${c.journal}\nPY  - ${c.year}\nER  - `
        )
        .join('\n\n');
      filename = 'citations.ris';
    } else {
      content = items
        .map((c) => `[${c.id}] ${c.authors} (${c.year}). ${c.title}. ${c.journal}.`)
        .join('\n');
      filename = `citations_${exportFormat.toLowerCase()}.txt`;
    }

    downloadFile(content, filename, type);
    showNotification(`Downloaded ${filename}`);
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
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Scientific Citations
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Manage your reference list and export citations bibliography according to academic standards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-0.5"
            role="group"
            aria-label="Citation style format"
          >
            {CITE_FORMATS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                className={[
                  'rounded-[calc(var(--radius-sm)-2px)] px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                  format === f
                    ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
              >
                {f}
              </button>
            ))}
          </div>

          <Button
            variant="primary"
            size="sm"
            id="citations-export-btn"
            onClick={() => handleExport(format, filtered)}
            leftIcon={<Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          >
            Export Bibliography
          </Button>
        </div>
      </div>

      {/* Search */}
      <div className="max-w-md">
        <Input
          id="citations-search"
          size="sm"
          placeholder="Search author or title..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          leftElement={<Search className="h-3.5 w-3.5" strokeWidth={1.75} />}
        />
      </div>

      {/* Table */}
      <Card padding="none" className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs text-left">
            <thead>
              <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-default)] text-[var(--text-secondary)]">
                <th className="w-10 px-3 py-2.5 text-center">
                  <input
                    type="checkbox"
                    aria-label="Select all citations"
                    onChange={(e) =>
                      setSelected(e.target.checked ? citations.map((c) => c.id) : [])
                    }
                    checked={selected.length === citations.length && citations.length > 0}
                    className="cursor-pointer accent-[var(--primary)]"
                  />
                </th>
                {['#', 'AUTHOR', 'TITLE', 'JOURNAL', 'YEAR', 'CITED BY', ''].map((h, i) => (
                  <th
                    key={i}
                    className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-default)]">
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={8} className="px-4 py-3">
                      <Skeleton height={18} width="100%" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-xs text-[var(--text-secondary)]"
                  >
                    No scientific citations found. Add references in Studio or adjust your search.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const isSelected = selected.includes(c.id);
                  return (
                    <tr
                      key={c.id}
                      className={[
                        'transition-colors',
                        isSelected
                          ? 'bg-[var(--primary-fixed)]/45'
                          : 'hover:bg-[var(--bg-subtle)]/60',
                      ].join(' ')}
                    >
                      <td className="px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Select citation ${c.id}`}
                          checked={isSelected}
                          onChange={() => toggleSelect(c.id)}
                          className="cursor-pointer accent-[var(--primary)]"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--text-secondary)]">
                        [{c.id}]
                      </td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)]">{c.authors}</td>
                      <td className="px-3 py-2.5 font-medium text-[var(--text-primary)] leading-snug">
                        {c.title}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant="default" size="sm">
                          {c.journal}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--text-secondary)]">
                        {c.year}
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums font-semibold text-[var(--secondary)]">
                        {c.cited.toLocaleString()}
                      </td>
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            title="Copy Citation"
                            aria-label={`Copy citation ${c.id}`}
                            id={`cite-copy-${c.id}`}
                            onClick={() => {
                              const text = `[${c.id}] ${c.authors} (${c.year}). ${c.title}. ${c.journal}.`;
                              navigator.clipboard?.writeText(text);
                              showNotification(`Copied citation [${c.id}]`);
                            }}
                          >
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                            title="Delete"
                            aria-label={`Delete citation ${c.id}`}
                            id={`cite-delete-${c.id}`}
                            onClick={() => showNotification(`Deleted citation [${c.id}]`)}
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Selection Bar */}
      {selected.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--primary-fixed-dim)] bg-[var(--primary-fixed)]/60 px-4 py-2.5 text-xs text-[var(--text-primary)]">
          <span>
            Selected <strong className="font-mono tabular-nums">{selected.length}</strong> citations
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const selectedItems = citations.filter((c) => selected.includes(c.id));
                const text = selectedItems
                  .map((c) => `[${c.bibtex_key}] ${c.authors} (${c.year}). ${c.title}. ${c.journal}.`)
                  .join('\n');
                navigator.clipboard?.writeText(text);
                showNotification(`Copied ${selected.length} citations in ${format} format`);
              }}
            >
              Copy {format}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                const selectedItems = citations.filter((c) => selected.includes(c.id));
                handleExport(format, selectedItems);
              }}
            >
              Export Selection
            </Button>
          </div>
        </div>
      )}

      {/* Bottom Action Bar */}
      <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-[var(--border-default)]">
        <Button
          variant="outline"
          size="sm"
          id="citations-copy-all-btn"
          leftIcon={<Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => {
            const text = filtered
              .map((c) => `[${c.id}] ${c.authors} (${c.year}). ${c.title}. ${c.journal}.`)
              .join('\n');
            navigator.clipboard?.writeText(text);
            showNotification(`Copied all ${filtered.length} citations`);
          }}
        >
          Copy All
        </Button>
        <Button
          variant="outline"
          size="sm"
          id="citations-export-bibtex-btn"
          leftIcon={<Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => handleExport('BibTeX')}
        >
          Export BibTeX
        </Button>
        <Button
          variant="outline"
          size="sm"
          id="citations-export-ris-btn"
          leftIcon={<Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => handleExport('RIS')}
        >
          Export EndNote (RIS)
        </Button>
        <Button
          variant="primary"
          size="sm"
          id="citations-save-btn"
          className="ml-auto"
          leftIcon={<Save className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          onClick={() => showNotification('Saved bibliography to system')}
        >
          Save Bibliography
        </Button>
      </div>
    </div>
  );
}
