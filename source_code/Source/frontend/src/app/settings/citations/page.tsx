'use client';

import React, { useCallback, useEffect, useState } from 'react';
import api, { apiDeleteReference, extractApiError } from '@/services/api';
import {
  Badge,
  Button,
  Card,
  Input,
  Skeleton,
} from '@/components/ui';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';

interface CitationRow {
  id: string;
  project_id: string;
  project_title?: string;
  bibtex_key: string;
  authors: string;
  title: string;
  journal: string;
  year: number;
  doi?: string;
  bibtex_raw?: string;
}

type CiteFormat = 'APA' | 'MLA' | 'Chicago' | 'BibTeX';
const CITE_FORMATS: CiteFormat[] = ['APA', 'MLA', 'Chicago', 'BibTeX'];

function formatSingleCitation(c: CitationRow, style: CiteFormat | 'RIS', index: number): string {
  const key = (c.bibtex_key || `ref${index + 1}`).replace(/\s+/g, '_');
  const authors = c.authors || 'Unknown Authors';
  const title = c.title || 'Untitled Reference';
  const journal = c.journal || 'Preprint';
  const year = c.year || new Date().getFullYear();
  const doi = c.doi?.trim();

  switch (style) {
    case 'APA':
      return `${authors} (${year}). ${title}. ${journal}.${doi ? ` https://doi.org/${doi}` : ''}`;
    case 'MLA':
      return `${authors}. "${title}." ${journal}, ${year}.${doi ? ` doi:${doi}.` : ''}`;
    case 'Chicago':
      return `${authors}. "${title}." ${journal} (${year}).${doi ? ` https://doi.org/${doi}` : ''}`;
    case 'BibTeX':
      if (c.bibtex_raw && c.bibtex_raw.trim().startsWith('@')) {
        return c.bibtex_raw.trim();
      }
      return [
        `@article{${key},`,
        `  title={${title}},`,
        `  author={${authors.replace(/\s*&\s*/g, ' and ')}},`,
        `  journal={${journal}},`,
        `  year={${year}}${doi ? ',' : ''}`,
        ...(doi ? [`  doi={${doi}}`] : []),
        `}`,
      ].join('\n');
    case 'RIS':
      return [
        'TY  - JOUR',
        `TI  - ${title}`,
        `AU  - ${authors}`,
        `JO  - ${journal}`,
        `PY  - ${year}`,
        ...(doi ? [`DO  - ${doi}`] : []),
        'ER  - ',
      ].join('\n');
  }
}

export default function ScientificCitationsPage() {
  const [citations, setCitations] = useState<CitationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [format, setFormat] = useState<CiteFormat>('APA');
  const [selected, setSelected] = useState<string[]>([]);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchAllReferences = useCallback(async (): Promise<CitationRow[]> => {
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
            project_id: String(p.id),
            project_title: p.title || undefined,
            bibtex_key: r.bibtex_key || 'ref',
            authors: r.authors || 'Unknown Authors',
            title: r.title || 'Untitled Reference',
            journal: r.venue || 'Preprint',
            year: r.year || new Date().getFullYear(),
            doi: r.doi || undefined,
            bibtex_raw: r.bibtex_raw,
          });
        }
      } catch {
        // Skip inaccessible project references
      }
    }
    return allRows;
  }, []);

  const loadReferences = useCallback(async () => {
    try {
      setLoading(true);
      const rows = await fetchAllReferences();
      setCitations(rows);
    } catch (err) {
      showNotification(extractApiError(err, 'Could not load project citations.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [fetchAllReferences]);

  useEffect(() => {
    let active = true;
    fetchAllReferences()
      .then((rows) => {
        if (active) setCitations(rows);
      })
      .catch((err) => {
        if (active) {
          showNotification(extractApiError(err, 'Could not load project citations.'), 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAllReferences]);

  const toggleSelect = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const filtered = citations.filter(
    (c) =>
      !search ||
      c.title.toLowerCase().includes(search.toLowerCase()) ||
      c.authors.toLowerCase().includes(search.toLowerCase()) ||
      c.bibtex_key.toLowerCase().includes(search.toLowerCase())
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

  const handleExport = (exportFormat: CiteFormat | 'RIS', items = filtered) => {
    if (items.length === 0) {
      showNotification('No citations available to export.', 'error');
      return;
    }

    const separator = exportFormat === 'BibTeX' || exportFormat === 'RIS' ? '\n\n' : '\n';
    const content = items
      .map((c, idx) => formatSingleCitation(c, exportFormat, idx))
      .join(separator);

    const filename =
      exportFormat === 'BibTeX'
        ? 'citations.bib'
        : exportFormat === 'RIS'
          ? 'citations.ris'
          : `citations_${exportFormat.toLowerCase()}.txt`;

    downloadFile(content, filename, 'text/plain;charset=utf-8');
    showNotification(`Downloaded ${filename} (${items.length} entries)`);
  };

  const handleDelete = async (row: CitationRow, rowNumber: number) => {
    setDeletingId(row.id);
    try {
      await apiDeleteReference(row.project_id, row.id);
      setCitations((prev) => prev.filter((item) => item.id !== row.id));
      setSelected((prev) => prev.filter((id) => id !== row.id));
      showNotification(`Deleted citation #${rowNumber} (${row.bibtex_key})`);
    } catch (err) {
      showNotification(extractApiError(err, 'Failed to delete citation from database.'), 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl relative">
      {/* Toast Notification */}
      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={[
            'fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-[var(--radius-md)] border px-4 py-2.5 text-sm font-semibold shadow-[var(--shadow-2)]',
            toast.type === 'error'
              ? 'border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
              : 'border-[var(--status-success)]/30 bg-[var(--status-success-bg)] text-[var(--status-success)]',
          ].join(' ')}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Scientific Citations
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Manage references across your Studio projects and export bibliographies in APA, MLA, Chicago, BibTeX, or RIS.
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
                aria-pressed={format === f}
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
            Export {format}
          </Button>
        </div>
      </div>

      {/* Live Preview of Selected Format */}
      {filtered.length > 0 && (
        <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/70 px-3.5 py-2.5 text-xs">
          <span className="font-semibold uppercase tracking-[0.06em] text-[var(--secondary)] mr-2">
            {format} Preview:
          </span>
          <span className="font-mono text-[var(--text-primary)] whitespace-pre-wrap break-words">
            {formatSingleCitation(filtered[0], format, 0)}
          </span>
        </div>
      )}

      {/* Search */}
      <div className="max-w-md">
        <Input
          id="citations-search"
          size="sm"
          placeholder="Search author, title, or BibTeX key..."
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
                      setSelected(e.target.checked ? filtered.map((c) => c.id) : [])
                    }
                    checked={filtered.length > 0 && filtered.every((c) => selected.includes(c.id))}
                    className="cursor-pointer accent-[var(--primary)]"
                  />
                </th>
                {['#', 'KEY', 'AUTHOR', 'TITLE', 'VENUE', 'YEAR', 'ACTIONS'].map((h, i) => (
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
                filtered.map((c, idx) => {
                  const rowNum = idx + 1;
                  const isSelected = selected.includes(c.id);
                  const isDeleting = deletingId === c.id;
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
                          aria-label={`Select citation #${rowNum}`}
                          checked={isSelected}
                          onChange={() => toggleSelect(c.id)}
                          className="cursor-pointer accent-[var(--primary)]"
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                        #{rowNum}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <Badge variant="secondary" size="sm" className="font-mono">
                          {c.bibtex_key}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-[var(--text-secondary)] max-w-[180px] truncate" title={c.authors}>
                        {c.authors}
                      </td>
                      <td className="px-3 py-2.5 font-medium text-[var(--text-primary)] leading-snug max-w-[280px]">
                        <div className="line-clamp-2" title={c.title}>
                          {c.title}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <Badge variant="default" size="sm">
                          {c.journal}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
                        {c.year}
                      </td>
                      <td className="px-2 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            title={`Copy ${format} Citation`}
                            aria-label={`Copy citation #${rowNum}`}
                            id={`cite-copy-${c.id}`}
                            onClick={() => {
                              const text = formatSingleCitation(c, format, idx);
                              navigator.clipboard?.writeText(text);
                              showNotification(`Copied #${rowNum} in ${format} format`);
                            }}
                          >
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={isDeleting}
                            className="h-7 w-7 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                            title="Delete Reference"
                            aria-label={`Delete citation #${rowNum}`}
                            id={`cite-delete-${c.id}`}
                            onClick={() => void handleDelete(c, rowNum)}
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
                const sep = format === 'BibTeX' ? '\n\n' : '\n';
                const text = selectedItems
                  .map((c, idx) => formatSingleCitation(c, format, idx))
                  .join(sep);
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
            if (filtered.length === 0) {
              showNotification('No citations to copy.', 'error');
              return;
            }
            const sep = format === 'BibTeX' ? '\n\n' : '\n';
            const text = filtered
              .map((c, idx) => formatSingleCitation(c, format, idx))
              .join(sep);
            navigator.clipboard?.writeText(text);
            showNotification(`Copied all ${filtered.length} citations in ${format} format`);
          }}
        >
          Copy All ({format})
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
          variant="outline"
          size="sm"
          id="citations-refresh-btn"
          className="ml-auto"
          onClick={() => void loadReferences()}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
        >
          Sync from Projects
        </Button>
      </div>
    </div>
  );
}
