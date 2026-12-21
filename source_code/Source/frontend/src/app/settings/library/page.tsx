'use client';

import React, { useState, useEffect } from 'react';
import {
  apiListDocuments,
  apiUploadDocument,
  apiDeleteDocumentsBulk,
  apiReassignDocument,
  type DocumentInfo,
} from '@/services/api';
import {
  Badge,
  Button,
  Card,
  Input,
  Modal,
} from '@/components/ui';
import {
  AlertTriangle,
  Atom,
  BookmarkPlus,
  BookOpen,
  Calculator,
  CheckCircle2,
  Code2,
  Cpu,
  Eye,
  FileText,
  Loader2,
  Plus,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';

const AI_STATUS: Record<
  string,
  { label: string; variant: 'success' | 'warning' | 'default' }
> = {
  done: { label: 'Analyzed', variant: 'success' },
  indexing: { label: 'Analyzing...', variant: 'warning' },
  pending: { label: 'Pending analysis', variant: 'default' },
};

const DOMAINS = [
  { id: 'it', label: 'CS', icon: 'CodeIcon', desc: 'Computer Science & IT' },
  { id: 'math', label: 'Mathematics', icon: 'CalculatorIcon', desc: 'Theoretical & Applied Mathematics' },
  { id: 'physics', label: 'Physics', icon: 'AtomIcon', desc: 'Physics & High Energy' },
  { id: 'electronics', label: 'Electronics', icon: 'CpuIcon', desc: 'Electronics & Microcircuits' },
];

function DomainIcon({ name }: { name: string }) {
  switch (name) {
    case 'CodeIcon':
      return <Code2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'CalculatorIcon':
      return <Calculator className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'AtomIcon':
      return <Atom className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'CpuIcon':
      return <Cpu className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    default:
      return <BookOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
  }
}

interface CustomDomain {
  id: string;
  label: string;
  icon: string;
  desc: string;
}

export default function DocumentLibraryPage() {
  const [documents, setDocuments] = useState<DocumentInfo[]>([]);
  const [search, setSearch] = useState(() => {
    if (typeof window === 'undefined') return '';
    const highlightDoc = new URLSearchParams(window.location.search).get('highlight_doc');
    return highlightDoc ? highlightDoc.replace('.pdf', '') : '';
  });
  const [selectedDomain, setSelectedDomain] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('active_domain') || 'it';
    }
    return 'it';
  });
  const [filterDomain, setFilterDomain] = useState('all');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const highlightDoc = params.get('highlight_doc');
    if (action === 'add_snippet') {
      return 'New snippet mode: Drag and select any text in the PDF to save it as a snippet.';
    }
    if (highlightDoc) {
      return `Showing full context for document "${highlightDoc}". Snippets have been highlighted.`;
    }
    return null;
  });

  const [customDomains, setCustomDomains] = useState<CustomDomain[]>(() => {
    if (typeof window === 'undefined') return [];
    const saved = localStorage.getItem('custom_domains');
    if (!saved) return [];
    try {
      return JSON.parse(saved);
    } catch {
      return [];
    }
  });
  const [newDomainName, setNewDomainName] = useState('');
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<
    { name: string; size: string; status: 'uploading' | 'success' | 'error'; error?: string }[]
  >([]);
  const [dragOverDomain, setDragOverDomain] = useState<string | null>(null);

  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    type: 'single' | 'bulk';
    docId?: string;
    filename?: string;
  }>({
    isOpen: false,
    type: 'single',
  });

  const [viewModal, setViewModal] = useState<{
    isOpen: boolean;
    docName?: string;
  }>({
    isOpen: false,
  });

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('active_domain', selectedDomain);
    }
  }, [selectedDomain]);

  const syncDiscoveredDomains = (data: DocumentInfo[]) => {
    const detectedCustoms: CustomDomain[] = [];
    data.forEach((doc) => {
      const domainId = doc.author.toLowerCase();
      const isDefault = DOMAINS.some((d) => d.id === domainId);
      const isAlreadyDetected = detectedCustoms.some((d) => d.id === domainId);

      if (!isDefault && !isAlreadyDetected) {
        const rawLabel = doc.author;
        let label = rawLabel.charAt(0) + rawLabel.slice(1).toLowerCase();
        label = label.replace(/_/g, ' ');
        detectedCustoms.push({
          id: domainId,
          label,
          icon: 'BookOpenIcon',
          desc: `Custom Category: ${label}`,
        });
      }
    });

    if (detectedCustoms.length > 0) {
      setCustomDomains((prev) => {
        const combined = [...prev];
        let changed = false;
        detectedCustoms.forEach((dc) => {
          if (!combined.some((c) => c.id === dc.id)) {
            combined.push(dc);
            changed = true;
          }
        });
        if (changed && typeof window !== 'undefined') {
          localStorage.setItem('custom_domains', JSON.stringify(combined));
        }
        return changed ? combined : prev;
      });
    }
  };

  const fetchDocs = async () => {
    try {
      setLoading(true);
      const data = await apiListDocuments();
      setDocuments(data);
      syncDiscoveredDomains(data);
      setError(null);
    } catch (err) {
      console.error(err);
      setError('Failed to load documents list.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      try {
        const data = await apiListDocuments();
        if (!active) return;
        setDocuments(data);
        syncDiscoveredDomains(data);
        setError(null);
      } catch (err) {
        console.error(err);
        if (active) setError('Failed to load documents list.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadInitial();
    const onUploaded = () => {
      void fetchDocs();
    };
    window.addEventListener('document-uploaded', onUploaded);
    return () => {
      active = false;
      window.removeEventListener('document-uploaded', onUploaded);
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('action') === 'add_snippet' || params.get('highlight_doc')) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    }
  }, []);

  const slugify = (text: string) =>
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '_');

  const handleAddDomain = () => {
    if (!newDomainName.trim()) return;
    const id = slugify(newDomainName);

    if (DOMAINS.some((d) => d.id === id) || customDomains.some((d) => d.id === id)) {
      setError('This category already exists.');
      return;
    }

    const newDomain: CustomDomain = {
      id,
      label: newDomainName.trim(),
      icon: 'BookOpenIcon',
      desc: `Custom Category: ${newDomainName.trim()}`,
    };

    const updated = [...customDomains, newDomain];
    setCustomDomains(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('custom_domains', JSON.stringify(updated));
    }
    setSelectedDomain(id);
    setNewDomainName('');
    setError(null);
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    setSuccessMsg(null);

    const newQueue = Array.from(files).map((file) => ({
      name: file.name,
      size: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
      status: 'uploading' as const,
    }));
    setUploadQueue(newQueue);

    try {
      let successCount = 0;
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (!file.name.endsWith('.pdf')) {
          setUploadQueue((prev) =>
            prev.map((item, idx) =>
              idx === i ? { ...item, status: 'error', error: 'Only PDF is supported' } : item
            )
          );
          continue;
        }

        try {
          await apiUploadDocument(file, selectedDomain);
          setUploadQueue((prev) =>
            prev.map((item, idx) => (idx === i ? { ...item, status: 'success' } : item))
          );
          successCount++;
        } catch (err) {
          console.error(err);
          setUploadQueue((prev) =>
            prev.map((item, idx) =>
              idx === i ? { ...item, status: 'error', error: 'Server error' } : item
            )
          );
        }
      }

      if (successCount > 0) {
        setSuccessMsg(
          `Successfully uploaded ${successCount} document${successCount === 1 ? '' : 's'}! AI is analyzing new documents in the background.`
        );
        fetchDocs();
      } else {
        setError('Failed to upload document.');
      }
    } catch (err) {
      console.error(err);
      setError('Failed to upload document.');
    } finally {
      setUploading(false);
      setTimeout(() => {
        setSuccessMsg(null);
        setUploadQueue([]);
      }, 6000);
    }
  };

  const handleSingleDelete = (docId: string, filename: string) => {
    setDeleteModal({
      isOpen: true,
      type: 'single',
      docId,
      filename,
    });
  };

  const handleBulkDelete = () => {
    if (selectedDocIds.length === 0) return;
    setDeleteModal({
      isOpen: true,
      type: 'bulk',
    });
  };

  const handleConfirmDelete = async () => {
    const { type, docId, filename } = deleteModal;
    setDeleteModal((prev) => ({ ...prev, isOpen: false }));

    try {
      setLoading(true);
      setError(null);
      setSuccessMsg(null);
      if (type === 'single' && docId) {
        await apiDeleteDocumentsBulk([docId]);
        setSuccessMsg(`Document "${filename}" deleted successfully.`);
      } else if (type === 'bulk') {
        await apiDeleteDocumentsBulk(selectedDocIds);
        setSuccessMsg(`Deleted ${selectedDocIds.length} documents successfully.`);
        setSelectedDocIds([]);
      }
      await fetchDocs();
    } catch (err) {
      console.error(err);
      setError(
        type === 'single' ? 'Error deleting document.' : 'Error deleting documents in bulk.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!uploading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (uploading) return;

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      await handleFileUpload(files);
    }
  };

  const allDomains = [...DOMAINS, ...customDomains];

  const filtered = documents.filter((d) => {
    const matchesSearch =
      d.name.toLowerCase().includes(search.toLowerCase()) ||
      d.author.toLowerCase().includes(search.toLowerCase());
    const matchesDomain =
      filterDomain === 'all' || d.author.toLowerCase() === filterDomain.toLowerCase();
    return matchesSearch && matchesDomain;
  });

  const sortedAndFiltered = [...filtered].sort((a, b) => {
    const parseDate = (dStr: string) => {
      const parts = dStr.split('/');
      if (parts.length === 3) {
        return new Date(
          parseInt(parts[2], 10),
          parseInt(parts[1], 10) - 1,
          parseInt(parts[0], 10)
        ).getTime();
      }
      return 0;
    };
    const dateA = parseDate(a.date);
    const dateB = parseDate(b.date);
    if (dateB !== dateA) return dateB - dateA;
    return (a.size_bytes ?? 0) - (b.size_bytes ?? 0);
  });

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Document Library
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Manage scientific research resources and configure knowledge bases for the RAG workflow.
        </p>
      </div>

      {/* Notifications */}
      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-4 py-3 text-xs font-medium text-[var(--status-danger)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] px-4 py-3 text-xs font-medium text-[var(--status-success)]"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* 2-Column Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-[330px_1fr] gap-6 items-start">
        {/* LEFT COLUMN: Categories + Upload Control */}
        <div className="flex flex-col gap-5 xl:sticky xl:top-6">
          {/* Domain Selection */}
          <Card padding="md" className="space-y-4">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              1. Select Category for Upload
            </h2>

            <div className="flex flex-col gap-2 max-h-80 overflow-y-auto pr-1">
              {allDomains.map((domain) => {
                const count = documents.filter(
                  (d) => d.author.toLowerCase() === domain.id
                ).length;
                const isActive = selectedDomain === domain.id;
                const isDragOver = dragOverDomain === domain.id;

                return (
                  <div
                    key={domain.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelectedDomain(domain.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDomain(domain.id);
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (!isActive) setDragOverDomain(domain.id);
                    }}
                    onDragLeave={() => setDragOverDomain(null)}
                    onDrop={async (e) => {
                      e.preventDefault();
                      setDragOverDomain(null);
                      const docId = e.dataTransfer.getData('text/plain');
                      const docName = e.dataTransfer.getData('docName') || 'document';
                      if (!docId) return;
                      const sourceDomain = docId.split('::')[0];
                      if (sourceDomain.toLowerCase() === domain.id.toLowerCase()) return;

                      try {
                        setLoading(true);
                        setError(null);
                        setSuccessMsg(null);
                        await apiReassignDocument(docId, domain.id);
                        setSuccessMsg(
                          `Successfully moved document "${docName}" to category "${domain.label}".`
                        );
                        await fetchDocs();
                      } catch (err) {
                        console.error(err);
                        setError('Error moving document to another category.');
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className={[
                      'flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 cursor-pointer transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                      isDragOver
                        ? 'border-2 border-dashed border-[var(--primary)] bg-[var(--primary-fixed)]/70'
                        : isActive
                        ? 'border-2 border-[var(--primary)] bg-[var(--primary-fixed)]/50'
                        : 'border border-[var(--border-default)] hover:bg-[var(--bg-subtle)]',
                    ].join(' ')}
                  >
                    <div
                      className={[
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)]',
                        isActive
                          ? 'bg-[var(--bg-surface)] text-[var(--secondary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
                      ].join(' ')}
                    >
                      <DomainIcon name={domain.icon} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div
                        className={[
                          'text-xs font-semibold truncate',
                          isActive ? 'text-[var(--secondary)]' : 'text-[var(--text-primary)]',
                        ].join(' ')}
                      >
                        {domain.label}
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)] truncate">
                        {domain.desc}
                      </div>
                    </div>
                    <Badge
                      variant={isActive ? 'primary' : 'default'}
                      size="sm"
                      className="font-mono tabular-nums"
                    >
                      {count} {count === 1 ? 'file' : 'files'}
                    </Badge>
                  </div>
                );
              })}
            </div>

            {/* Add Custom Domain */}
            <div className="pt-3 border-t border-[var(--border-default)] flex items-center gap-2">
              <Input
                size="sm"
                containerClassName="flex-1"
                placeholder="Add new category..."
                value={newDomainName}
                onChange={(e) => setNewDomainName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddDomain();
                }}
              />
              <Button
                variant="primary"
                size="sm"
                onClick={handleAddDomain}
                leftIcon={<Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />}
              >
                Add
              </Button>
            </div>
          </Card>

          {/* Upload Area */}
          <Card padding="md" className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              2. Upload to Category:{' '}
              <span className="text-[var(--secondary)] font-bold">
                {allDomains.find((d) => d.id === selectedDomain)?.label}
              </span>
            </h2>

            <div
              role="button"
              tabIndex={0}
              onDragOver={handleDragOver}
              onDragEnter={handleDragEnter}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => {
                if (!uploading) {
                  document.getElementById('doc-library-file-input')?.click();
                }
              }}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && !uploading) {
                  e.preventDefault();
                  document.getElementById('doc-library-file-input')?.click();
                }
              }}
              className={[
                'flex flex-col items-center justify-center gap-2.5 rounded-[var(--radius-md)] border-2 border-dashed p-5 text-center transition-colors min-h-[140px]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                uploading
                  ? 'cursor-not-allowed border-[var(--border-default)] bg-[var(--bg-subtle)] opacity-75'
                  : isDragging
                  ? 'cursor-pointer border-[var(--primary)] bg-[var(--primary-fixed)]/60'
                  : 'cursor-pointer border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--primary)] hover:bg-[var(--bg-subtle)]',
              ].join(' ')}
            >
              <input
                id="doc-library-file-input"
                type="file"
                multiple
                accept=".pdf"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files)}
                disabled={uploading}
              />

              <div
                className={[
                  'flex h-10 w-10 items-center justify-center rounded-full',
                  isDragging
                    ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                    : 'bg-[var(--primary-fixed)] text-[var(--secondary)]',
                ].join(' ')}
              >
                {uploading ? (
                  <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <UploadCloud className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                )}
              </div>

              <div>
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {uploading ? 'Processing upload...' : 'Drag & Drop PDF or click to browse'}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                  Supports PDF, up to 50MB per file
                </div>
              </div>
            </div>
          </Card>

          {/* Upload Queue */}
          {uploadQueue.length > 0 && (
            <Card padding="sm" className="bg-[var(--bg-subtle)] space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                Upload Progress
              </div>
              <div className="flex flex-col gap-1.5">
                {uploadQueue.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <Badge
                        variant={
                          item.status === 'success'
                            ? 'success'
                            : item.status === 'error'
                            ? 'danger'
                            : 'secondary'
                        }
                        size="sm"
                      >
                        PDF
                      </Badge>
                      <span className="truncate text-[var(--text-primary)]">{item.name}</span>
                    </div>
                    <span className="shrink-0 text-[11px] font-medium">
                      {item.status === 'uploading' && (
                        <span className="inline-flex items-center gap-1 text-[var(--secondary)]">
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          Uploading...
                        </span>
                      )}
                      {item.status === 'success' && (
                        <span className="text-[var(--status-success)]">Success</span>
                      )}
                      {item.status === 'error' && (
                        <span className="text-[var(--status-danger)]" title={item.error}>
                          Failed
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* RIGHT COLUMN: Document Library Table */}
        <Card padding="none" className="overflow-hidden">
          {/* Header Bar */}
          <div className="p-4 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/70 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {selectedDocIds.length > 0 ? (
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Selected{' '}
                    <strong className="font-mono tabular-nums text-[var(--secondary)]">
                      {selectedDocIds.length}
                    </strong>{' '}
                    documents
                  </span>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={handleBulkDelete}
                    leftIcon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Delete Selected
                  </Button>
                </div>
              ) : (
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Research Resource Repository
                </h2>
              )}

              <div className="w-full sm:w-60">
                <Input
                  id="doc-search"
                  size="sm"
                  placeholder="Search documents..."
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setSelectedDocIds([]);
                  }}
                  leftElement={<Search className="h-3.5 w-3.5" strokeWidth={1.75} />}
                />
              </div>
            </div>

            {/* Domain Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {[
                { id: 'all', label: 'All', count: documents.length },
                ...allDomains.map((d) => ({
                  id: d.id,
                  label: d.label,
                  count: documents.filter((doc) => doc.author.toLowerCase() === d.id).length,
                })),
              ].map((tab) => {
                const isTabActive = filterDomain === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setFilterDomain(tab.id);
                      setSelectedDocIds([]);
                    }}
                    className={[
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors cursor-pointer',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                      isTabActive
                        ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                        : 'border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
                    ].join(' ')}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={[
                        'rounded-full px-1.5 py-0.5 text-[10px] font-mono tabular-nums font-bold',
                        isTabActive
                          ? 'bg-white/20 text-[var(--on-primary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
                      ].join(' ')}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto max-h-[calc(100vh-340px)] overflow-y-auto">
            <table className="w-full min-w-[640px] border-collapse text-xs text-left">
              <thead>
                <tr className="sticky top-0 z-10 bg-[var(--bg-subtle)] border-b border-[var(--border-default)] text-[var(--text-secondary)]">
                  <th className="w-10 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      aria-label="Select all documents"
                      checked={
                        sortedAndFiltered.length > 0 &&
                        selectedDocIds.length === sortedAndFiltered.length
                      }
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedDocIds(sortedAndFiltered.map((d) => d.id));
                        } else {
                          setSelectedDocIds([]);
                        }
                      }}
                      className="cursor-pointer accent-[var(--primary)]"
                    />
                  </th>
                  {[
                    'DOCUMENT TITLE',
                    'CATEGORY',
                    'YEAR',
                    'DATE ADDED',
                    'SIZE',
                    'AI STATUS',
                    'ACTIONS',
                  ].map((h) => (
                    <th
                      key={h}
                      className="px-3 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)]">
                {loading ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-[var(--text-secondary)]">
                      <Loader2
                        className="h-5 w-5 animate-spin mx-auto mb-2 text-[var(--primary)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div>Loading research resources...</div>
                    </td>
                  </tr>
                ) : sortedAndFiltered.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-[var(--text-secondary)]">
                      No matching documents found in library.
                    </td>
                  </tr>
                ) : (
                  sortedAndFiltered.map((doc, i) => {
                    const st = AI_STATUS[doc.status] || AI_STATUS.pending;
                    const isSelected = selectedDocIds.includes(doc.id);
                    return (
                      <tr
                        key={`${doc.id}-${i}`}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', doc.id);
                          e.dataTransfer.setData('docName', doc.name);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        className={[
                          'cursor-grab transition-colors',
                          isSelected
                            ? 'bg-[var(--primary-fixed)]/45'
                            : 'hover:bg-[var(--bg-subtle)]/60',
                        ].join(' ')}
                      >
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            aria-label={`Select ${doc.name}`}
                            checked={isSelected}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedDocIds((prev) => [...prev, doc.id]);
                              } else {
                                setSelectedDocIds((prev) =>
                                  prev.filter((id) => id !== doc.id)
                                );
                              }
                            }}
                            className="cursor-pointer accent-[var(--primary)]"
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setViewModal({ isOpen: true, docName: doc.name })}
                            className="flex items-center gap-2 text-left group cursor-pointer"
                          >
                            <Badge variant="danger" size="sm" className="font-mono">
                              PDF
                            </Badge>
                            <span
                              className="max-w-[220px] truncate font-medium text-[var(--secondary)] group-hover:underline"
                              title={doc.name}
                            >
                              {doc.name}
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant="secondary" size="sm" className="uppercase">
                            {doc.author}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--text-secondary)]">
                          {doc.year}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--text-secondary)]">
                          {doc.date}
                        </td>
                        <td className="px-3 py-2.5 font-mono tabular-nums text-[var(--text-secondary)]">
                          {doc.size}
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge variant={st.variant} size="sm" dot>
                            {st.label}
                          </Badge>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-[var(--secondary)]"
                              onClick={() => setViewModal({ isOpen: true, docName: doc.name })}
                              title="View Document"
                              aria-label={`View ${doc.name}`}
                            >
                              <Eye className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                              onClick={() => handleSingleDelete(doc.id, doc.name)}
                              title="Delete Document"
                              aria-label={`Delete ${doc.name}`}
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

          {/* Footer Status Row */}
          <div className="flex items-center justify-between px-4 py-3 border-t border-[var(--border-default)] bg-[var(--bg-subtle)]/70 text-xs text-[var(--text-secondary)]">
            <span>
              Showing{' '}
              <strong className="font-mono tabular-nums text-[var(--text-primary)]">
                {sortedAndFiltered.length}
              </strong>{' '}
              documents
            </span>
            <span>
              Total:{' '}
              <strong className="font-mono tabular-nums text-[var(--text-primary)]">
                {documents.length}
              </strong>
            </span>
          </div>
        </Card>
      </div>

      {/* Deletion Confirmation Modal */}
      <Modal
        open={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, type: 'single' })}
        title="Confirm Document Deletion"
        size="sm"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              id="cancel-delete-btn"
              onClick={() => setDeleteModal({ isOpen: false, type: 'single' })}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              id="confirm-delete-btn"
              onClick={handleConfirmDelete}
            >
              Confirm Delete
            </Button>
          </>
        }
      >
        <div className="flex items-start gap-3 text-sm text-[var(--text-primary)]">
          <AlertTriangle
            className="h-5 w-5 shrink-0 text-[var(--status-danger)] mt-0.5"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            {deleteModal.type === 'single' ? (
              <>
                Are you sure you want to permanently delete document{' '}
                <strong>&ldquo;{deleteModal.filename}&rdquo;</strong>? This action cannot be undone.
              </>
            ) : (
              <>
                Are you sure you want to permanently delete{' '}
                <strong className="font-mono tabular-nums">{selectedDocIds.length}</strong> selected
                documents? This action cannot be undone.
              </>
            )}
          </p>
        </div>
      </Modal>

      {/* Simulated PDF Viewer Modal */}
      <Modal
        open={viewModal.isOpen}
        onClose={() => setViewModal({ isOpen: false })}
        title={viewModal.docName || 'Document Preview'}
        description="Preview research document and save highlighted passages as snippets."
        size="xl"
        footer={
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setSuccessMsg('Snippet successfully saved to "Saved Snippets"!');
              setViewModal({ isOpen: false });
            }}
            leftIcon={<BookmarkPlus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          >
            Save Highlighted Snippet
          </Button>
        }
      >
        <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-6 md:p-10 space-y-5 font-serif text-sm leading-relaxed text-[var(--text-primary)]">
          <div className="text-center space-y-1 pb-2 border-b border-[var(--border-default)]">
            <div className="inline-flex items-center gap-1.5 text-xs font-sans font-semibold text-[var(--secondary)]">
              <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Document Reader Preview</span>
            </div>
            <h3 className="text-xl font-bold font-sans text-[var(--text-primary)]">
              {viewModal.docName}
            </h3>
            <p className="text-xs font-sans text-[var(--text-secondary)]">
              Select text or save the highlighted passage below to your snippets library.
            </p>
          </div>

          <p>
            Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor
            incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud
            exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.
          </p>

          <blockquote className="rounded-[var(--radius-sm)] border-l-4 border-[var(--primary)] bg-[var(--status-warning-bg)] px-4 py-3 text-[var(--text-primary)]">
            <strong>Highlighted passage:</strong> Duis aute irure dolor in reprehenderit in
            voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat
            cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.
          </blockquote>

          <p>
            Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque
            laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi
            architecto beatae vitae dicta sunt explicabo.
          </p>
        </div>
      </Modal>
    </div>
  );
}
