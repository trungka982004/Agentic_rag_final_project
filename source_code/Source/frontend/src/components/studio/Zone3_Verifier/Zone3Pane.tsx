'use client';

import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { useStudioStore, Zone3Tab } from '@/lib/studioStore';
import api, {
  apiAttachReference,
  apiRunConsistencyAudit,
  extractApiError,
} from '@/services/api';
import { SplitPDFViewer } from './SplitPDFViewer';
import { Badge, Button } from '@/components/ui';
import {
  ProjectReference,
  InlineDiffSuggestion,
  ClaimVerificationBadge,
} from '@/types';
import {
  Sparkles,
  BookOpen,
  X,
  ShieldCheck,
  Copy,
  Check,
  FileSearch,
  Eye,
  FileText,
  Play,
  Loader2,
  AlertCircle,
  AlertTriangle,
  Send,
  Plus,
  Pencil,
  Trash2,
  Terminal,
  ChevronDown,
  ChevronUp,
  Download,
  GitCompare,
  ArrowDownToLine,
  Cpu,
  Layers,
  CheckCircle2,
} from 'lucide-react';

const ZONE3_TABS: Array<{
  id: Zone3Tab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
  iconAccent: string;
}> = [
  { id: 'preview', label: 'Preview / PDF', shortLabel: 'Preview', icon: Eye, iconAccent: 'text-[var(--secondary)]' },
  { id: 'verifier', label: 'PDF Verifier', shortLabel: 'Verifier', icon: ShieldCheck, iconAccent: 'text-[var(--status-success)]' },
  { id: 'copilot', label: 'AI Copilot', shortLabel: 'Copilot', icon: Sparkles, iconAccent: 'text-[var(--primary)]' },
  { id: 'bibtex', label: 'BibTeX', shortLabel: 'BibTeX', icon: BookOpen, iconAccent: 'text-[var(--accent-citation)]' },
];

type CopilotMode = 'citation' | 'polish' | 'matrix' | 'audit' | 'expand' | 'condense';

const COPILOT_MODES: Array<{ id: CopilotMode; label: string; placeholder: string }> = [
  {
    id: 'citation',
    label: 'Citation Suggester',
    placeholder: 'Paste a claim to find grounded \\cite{} references from 618 papers...',
  },
  {
    id: 'polish',
    label: 'Tone Polisher',
    placeholder: 'Paste prose (KaTeX & \\cite{} preserved) to refine into IEEE/ACM academic style...',
  },
  {
    id: 'matrix',
    label: 'Literature Matrix',
    placeholder: 'Enter topic/methods (e.g. Compare Dense Retrieval vs BM25 vs Hybrid RAG)...',
  },
  {
    id: 'audit',
    label: 'Reviewer-2 Audit',
    placeholder: 'Paste section text for critical peer-review gap and methodology audit...',
  },
  {
    id: 'expand',
    label: 'Expand',
    placeholder: 'Paste brief methodology notes to expand with rigorous technical detail...',
  },
  {
    id: 'condense',
    label: 'Condense',
    placeholder: 'Paste verbose text to tighten for page-limit compliance...',
  },
];

interface CopilotMessage {
  id: string;
  mode: CopilotMode;
  prompt: string;
  response: string;
  timestamp: string;
}

function prepareLiveLatexMarkdown(raw: string): string {
  if (!raw) return '';
  let text = raw;
  text = text.replace(
    /\\begin\{equation\*?\}([\s\S]*?)\\end\{equation\*?\}/g,
    (_, inner: string) => `\n$$\n${inner.trim()}\n$$\n`
  );
  text = text.replace(
    /\\begin\{align\*?\}([\s\S]*?)\\end\{align\*?\}/g,
    (_, inner: string) => `\n$$\n\\begin{aligned}\n${inner.trim()}\n\\end{aligned}\n$$\n`
  );
  text = text.replace(
    /\\begin\{gather\*?\}([\s\S]*?)\\end\{gather\*?\}/g,
    (_, inner: string) => `\n$$\n\\begin{gathered}\n${inner.trim()}\n\\end{gathered}\n$$\n`
  );
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_, inner: string) => `\n$$\n${inner.trim()}\n$$\n`);
  text = text.replace(/\\cite\{([^}]+)\}/g, (_, keysStr: string) => {
    const keys = keysStr
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    if (keys.length === 0) return '';
    return keys
      .map((k) => `[\\cite{${k}}](#scistudio-cite:${encodeURIComponent(k)})`)
      .join(' ');
  });
  return text;
}

function generateRawBibtex(form: {
  bibtex_key: string;
  title: string;
  authors: string;
  year: string;
  venue: string;
  doi: string;
}): string {
  const key = form.bibtex_key.trim() || 'ref2025';
  const fields: string[] = [
    `  title={${form.title.trim()}}`,
    form.authors.trim() ? `  author={${form.authors.trim()}}` : '',
    form.venue.trim() ? `  booktitle={${form.venue.trim()}}` : '',
    form.year.trim() ? `  year={${form.year.trim()}}` : '',
    form.doi.trim() ? `  doi={${form.doi.trim()}}` : '',
  ].filter(Boolean);
  return `@inproceedings{${key},\n${fields.join(',\n')}\n}`;
}

function mapPerspectiveLabel(perspective: string, labelVi?: string): string {
  if (labelVi) return labelVi;
  const key = perspective.toLowerCase();
  if (key.includes('method')) return 'Phương pháp';
  if (key.includes('stat') || key.includes('data') || key.includes('number')) return 'Số liệu';
  if (key.includes('style') || key.includes('prose') || key.includes('writing')) return 'Văn phong';
  return perspective;
}

function mapIssueCategoryLabel(category?: string): string {
  switch (category) {
    case 'data_artifact_mismatch':
      return 'Lệch so với Bảng số liệu thực nghiệm';
    case 'number_mismatch':
      return 'Lệch số liệu toàn bài';
    case 'symbol_mismatch':
      return 'Lệch ký hiệu toán học';
    case 'citation_gap':
      return 'Thiếu nguồn trích dẫn';
    default:
      return 'Cảnh báo nhất quán';
  }
}

function scoreVariant(score: number, maxScore = 10): 'success' | 'warning' | 'danger' {
  const ratio = maxScore > 0 ? score / maxScore : score / 10;
  if (ratio >= 0.75) return 'success';
  if (ratio >= 0.55) return 'warning';
  return 'danger';
}

interface Zone3PaneProps {
  isOverlay?: boolean;
}

export const Zone3Pane: React.FC<Zone3PaneProps> = ({ isOverlay = false }) => {
  const {
    zone3Tab,
    setZone3Tab,
    previewMode,
    setPreviewMode,
    editorMode,
    sections,
    activeSectionId,
    setActiveSectionId,
    references,
    addReference,
    updateReference,
    removeReference,
    currentProject,
    setActiveCitation,
    isZone3Open,
    toggleZone3,
    zone3Width,
    compiledPdfUrl,
    setCompiledPdfUrl,
    compileLogs,
    setCompileLogs,
    compileMeta,
    setCompileMeta,
    isCompiling,
    setIsCompiling,
    autoCompileEnabled,
    setAutoCompileEnabled,
    autoCompilePausedError,
    setAutoCompilePausedError,
    compileRequestNonce,
    copilotPrefill,
    setCopilotPrefill,
    updateSectionContent,
    setPendingAiDiff,
    claimBadges,
    consistencyAudit,
    setConsistencyAudit,
    isAuditingConsistency,
    setIsAuditingConsistency,
    auditError,
    setAuditError,
    auditRequestNonce,
  } = useStudioStore();

  const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
  const activeSection = sections.find((s) => s.id === activeSectionId) || sections[0];

  // --- TAB 1: PREVIEW / PAPER PDF STATE ---
  const [showLogs, setShowLogs] = useState(false);
  const autoCompileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCompiledNonceRef = useRef<number>(compileRequestNonce);

  const manuscriptSource = useMemo(() => {
    if (editorMode === 'focus') {
      return activeSection?.content_markdown || '';
    }
    return sections.map((s) => s.content_markdown || '').join('\n\n');
  }, [editorMode, activeSection, sections]);

  const livePreviewMarkdown = useMemo(
    () => prepareLiveLatexMarkdown(manuscriptSource),
    [manuscriptSource]
  );

  const handleCompilePdf = useCallback(async () => {
    if (!currentProject) return;
    setIsCompiling(true);
    setAutoCompilePausedError(null);
    const startTs = performance.now();

    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') || '' : '';
      const tpl = currentProject.template_type || 'ieee_conference';
      const resp = await fetch(
        `${baseUrl}/api/projects/${currentProject.id}/compile?template_type=${encodeURIComponent(tpl)}`,
        {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        }
      );

      const engine = resp.headers.get('X-Compile-Engine') || 'Tectonic / PyMuPDF';
      const cache = resp.headers.get('X-Compile-Cache') || 'MISS';
      const statusHeader = resp.headers.get('X-Compile-Status') || (resp.ok ? 'OK' : `HTTP ${resp.status}`);

      if (!resp.ok) {
        let detail = `Compilation failed (HTTP ${resp.status})`;
        try {
          const j = await resp.json();
          if (typeof j?.detail === 'string') detail = j.detail;
        } catch {
          // ignore
        }
        setCompileLogs(
          `[${new Date().toLocaleTimeString()}] ERROR (${statusHeader})\nEngine: ${engine}\n${detail}`
        );
        setCompileMeta({ engine, cache, status: 'ERROR', compiledAt: new Date().toLocaleTimeString() });
        if (autoCompileEnabled) {
          setAutoCompilePausedError(detail);
        }
        return;
      }

      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const elapsedMs = Math.round(performance.now() - startTs);

      setCompiledPdfUrl(blobUrl);
      setCompileMeta({
        engine,
        cache,
        status: statusHeader,
        compiledAt: new Date().toLocaleTimeString(),
      });
      setCompileLogs(
        `[${new Date().toLocaleTimeString()}] Compiled successfully in ${elapsedMs}ms\n` +
          `Template: ${tpl}\n` +
          `Engine: ${engine}\n` +
          `Cache: ${cache}\n` +
          `Status: ${statusHeader}\n` +
          `Size: ${(blob.size / 1024).toFixed(1)} KB`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error during compilation';
      setCompileLogs(`[${new Date().toLocaleTimeString()}] ERROR: ${msg}`);
      setCompileMeta({ status: 'ERROR', compiledAt: new Date().toLocaleTimeString() });
      if (autoCompileEnabled) {
        setAutoCompilePausedError(msg);
      }
    } finally {
      setIsCompiling(false);
    }
  }, [
    currentProject,
    baseUrl,
    autoCompileEnabled,
    setIsCompiling,
    setAutoCompilePausedError,
    setCompileLogs,
    setCompileMeta,
    setCompiledPdfUrl,
  ]);

  // Respond to external TopBar Compile button trigger
  useEffect(() => {
    if (compileRequestNonce > lastCompiledNonceRef.current) {
      lastCompiledNonceRef.current = compileRequestNonce;
      void handleCompilePdf();
    }
  }, [compileRequestNonce, handleCompilePdf]);

  // Off-by-default 10s debounced Auto-compile that pauses on error (ADR-04)
  useEffect(() => {
    if (!autoCompileEnabled || autoCompilePausedError || !currentProject) {
      return;
    }
    if (autoCompileTimerRef.current) {
      clearTimeout(autoCompileTimerRef.current);
    }
    autoCompileTimerRef.current = setTimeout(() => {
      void handleCompilePdf();
    }, 10000);

    return () => {
      if (autoCompileTimerRef.current) {
        clearTimeout(autoCompileTimerRef.current);
      }
    };
  }, [manuscriptSource, autoCompileEnabled, autoCompilePausedError, currentProject, handleCompilePdf]);

  const handleCitationLinkClick = useCallback(
    (key: string) => {
      const matchedRef = references.find((r) => r.bibtex_key === key);
      setActiveCitation({
        bibtexKey: key,
        paperTitle: matchedRef?.title,
        pdfName: matchedRef?.pdf_source_path,
        domain: currentProject?.primary_domain || 'it',
        page: 1,
        citedSnippet: matchedRef?.title || '',
      });
    },
    [references, currentProject?.primary_domain, setActiveCitation]
  );

  // --- TAB 3: AI COPILOT WEBSOCKET + MULTI-REVIEWER & CONSISTENCY AI STATE ---
  const [copilotSubView, setCopilotSubView] = useState<'review' | 'assistant'>('review');
  const [copilotMode, setCopilotMode] = useState<CopilotMode>('citation');
  const [copilotInput, setCopilotInput] = useState<string>('');
  const [copilotLoading, setCopilotLoading] = useState<boolean>(false);
  const [copilotStatus, setCopilotStatus] = useState<string>('');
  const [copilotError, setCopilotError] = useState<string | null>(null);
  const [copilotHistory, setCopilotHistory] = useState<CopilotMessage[]>([]);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const lastAuditNonceRef = useRef<number>(auditRequestNonce);

  const handleRunConsistencyAudit = useCallback(async () => {
    if (!currentProject) return;
    setCopilotSubView('review');
    setIsAuditingConsistency(true);
    setAuditError(null);
    try {
      const result = await apiRunConsistencyAudit({
        project_id: currentProject.id,
      });
      setConsistencyAudit(result);
    } catch (err) {
      setAuditError(
        extractApiError(err, 'Không thể chạy kiểm tra toàn bài lúc này. Vui lòng thử lại.')
      );
    } finally {
      setIsAuditingConsistency(false);
    }
  }, [currentProject, setIsAuditingConsistency, setAuditError, setConsistencyAudit]);

  // Respond to external TopBar "Kiểm tra toàn bài" trigger
  useEffect(() => {
    if (auditRequestNonce > lastAuditNonceRef.current) {
      lastAuditNonceRef.current = auditRequestNonce;
      const timer = window.setTimeout(() => {
        void handleRunConsistencyAudit();
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [auditRequestNonce, handleRunConsistencyAudit]);

  const handleApplyAuditDiff = useCallback(
    (diff: InlineDiffSuggestion) => {
      const targetSec =
        (diff.section_id ? sections.find((s) => s.id === diff.section_id) : undefined) ||
        sections.find(
          (s) => s.title.trim().toLowerCase() === (diff.section_title || '').trim().toLowerCase()
        ) ||
        activeSection;
      if (targetSec && targetSec.id !== activeSectionId) {
        setActiveSectionId(targetSec.id);
      }
      setPendingAiDiff({
        sectionId: targetSec?.id || diff.section_id || activeSection?.id || '',
        sectionTitle: diff.section_title || targetSec?.title,
        original: diff.original,
        replacement: diff.suggested,
        mode: 'Bản vá nhất quán toàn bài',
        reason: diff.reason,
      });
    },
    [sections, activeSection, activeSectionId, setActiveSectionId, setPendingAiDiff]
  );

  const handleJumpVerifierClaim = useCallback(
    (badge: ClaimVerificationBadge) => {
      if (!badge.doc_name) return;
      const normalizedBbox: [number, number, number, number] | undefined =
        Array.isArray(badge.bbox) && badge.bbox.length === 4
          ? [badge.bbox[0], badge.bbox[1], badge.bbox[2], badge.bbox[3]]
          : undefined;
      setActiveCitation({
        bibtexKey: badge.bibtex_key || badge.doc_name,
        paperTitle: badge.doc_name,
        domain: badge.domain || currentProject?.primary_domain || 'it',
        pdfName: badge.doc_name,
        page: badge.page && badge.page >= 1 ? badge.page : 1,
        citedSnippet: badge.snippet || badge.claim_text,
        bbox: normalizedBbox,
      });
    },
    [currentProject?.primary_domain, setActiveCitation]
  );

  useEffect(() => {
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, []);

  const executeCopilotQuery = useCallback(
    (mode: CopilotMode, promptText: string) => {
      if (!currentProject || !promptText.trim()) return;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      setCopilotLoading(true);
      setCopilotError(null);
      setCopilotStatus(`Connecting to Studio Copilot (${mode})…`);

      const wsBase = baseUrl.replace(/^http/, 'ws');
      const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') || '' : '';
      const ws = new WebSocket(
        `${wsBase}/api/ws/studio/${currentProject.id}?token=${encodeURIComponent(token)}`
      );
      wsRef.current = ws;

      let settled = false;
      const timeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          ws.close();
          setCopilotLoading(false);
          setCopilotStatus('');
          setCopilotError('Copilot timed out after 120s. Try a shorter excerpt or retry.');
        }
      }, 120000);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            mode,
            text: promptText.trim(),
            domain: currentProject.primary_domain || 'it',
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'status' && msg.detail) {
            setCopilotStatus(String(msg.detail));
          } else if (msg.type === 'final_answer') {
            if (!settled) {
              settled = true;
              window.clearTimeout(timeout);
              ws.close();
              const answer = String(msg.content || '').trim();
              setCopilotHistory((prev) => [
                {
                  id: `${Date.now()}`,
                  mode,
                  prompt: promptText.trim(),
                  response: answer || 'No response generated.',
                  timestamp: new Date().toLocaleTimeString(),
                },
                ...prev,
              ]);
              setCopilotLoading(false);
              setCopilotStatus('');
            }
          } else if (msg.type === 'error') {
            if (!settled) {
              settled = true;
              window.clearTimeout(timeout);
              ws.close();
              setCopilotError(String(msg.message || 'Copilot returned an error.'));
              setCopilotLoading(false);
              setCopilotStatus('');
            }
          }
        } catch {
          // ignore malformed WS frame
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          setCopilotError('Failed to connect to Studio AI Copilot WebSocket.');
          setCopilotLoading(false);
          setCopilotStatus('');
        }
      };

      ws.onclose = (ev) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timeout);
          setCopilotError(ev.reason || `Copilot connection closed (code ${ev.code}).`);
          setCopilotLoading(false);
          setCopilotStatus('');
        }
      };
    },
    [baseUrl, currentProject]
  );

  // Auto-run when FloatingAIToolbar sends "Find Evidence" prefill
  useEffect(() => {
    if (!copilotPrefill) return;
    const prefillSnapshot = copilotPrefill;
    const timer = window.setTimeout(() => {
      const nextMode = prefillSnapshot.mode || 'citation';
      setCopilotSubView('assistant');
      setCopilotMode(nextMode);
      setCopilotInput(prefillSnapshot.prompt);
      if (prefillSnapshot.autoRun) {
        executeCopilotQuery(nextMode, prefillSnapshot.prompt);
      }
      setCopilotPrefill(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [copilotPrefill, executeCopilotQuery, setCopilotPrefill]);

  const handleInsertCopilotText = (text: string) => {
    if (!activeSection) return;
    const updated = `${activeSection.content_markdown || ''}\n\n${text}`;
    updateSectionContent(activeSection.id, updated, true);
  };

  const handleApplyCopilotAsDiff = (msg: CopilotMessage) => {
    if (!activeSection) return;
    setPendingAiDiff({
      sectionId: activeSection.id,
      original: msg.prompt,
      replacement: msg.response,
      mode: COPILOT_MODES.find((m) => m.id === msg.mode)?.label || msg.mode,
    });
  };

  // --- TAB 4: BIBTEX CRUD STATE (H-16 & U-14) ---
  const [copiedBibId, setCopiedBibId] = useState<string | null>(null);
  const [showRefForm, setShowRefForm] = useState<boolean>(false);
  const [editingRefId, setEditingRefId] = useState<string | null>(null);
  const [refBusy, setRefBusy] = useState<boolean>(false);
  const [refError, setRefError] = useState<string | null>(null);
  const [refForm, setRefForm] = useState({
    bibtex_key: '',
    title: '',
    authors: '',
    year: '',
    venue: '',
    doi: '',
    pdf_source_path: '',
    bibtex_raw: '',
  });

  // Count how many times each reference is cited across the entire manuscript
  const refCitationCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const full = sections.map((s) => s.content_markdown || '').join('\n');
    for (const m of full.matchAll(/\\cite\{([^}]+)\}/g)) {
      m[1]
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean)
        .forEach((k) => counts.set(k, (counts.get(k) || 0) + 1));
    }
    return counts;
  }, [sections]);

  const resetRefForm = () => {
    setRefForm({
      bibtex_key: '',
      title: '',
      authors: '',
      year: '',
      venue: '',
      doi: '',
      pdf_source_path: '',
      bibtex_raw: '',
    });
    setEditingRefId(null);
    setShowRefForm(false);
    setRefError(null);
  };

  const startEditRef = (ref: ProjectReference) => {
    setRefForm({
      bibtex_key: ref.bibtex_key,
      title: ref.title,
      authors: ref.authors || '',
      year: ref.year ? String(ref.year) : '',
      venue: ref.venue || '',
      doi: ref.doi || '',
      pdf_source_path: ref.pdf_source_path || '',
      bibtex_raw: ref.bibtex_raw || '',
    });
    setEditingRefId(ref.id);
    setShowRefForm(true);
    setRefError(null);
  };

  const handleSaveReference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProject) return;
    const key = refForm.bibtex_key.trim();
    const title = refForm.title.trim();
    if (!key || !title) {
      setRefError('BibTeX key and title are required.');
      return;
    }

    const parsedYear = refForm.year.trim() ? parseInt(refForm.year.trim(), 10) : undefined;
    const payload = {
      bibtex_key: key,
      title,
      authors: refForm.authors.trim() || undefined,
      year: parsedYear && !Number.isNaN(parsedYear) ? parsedYear : undefined,
      venue: refForm.venue.trim() || undefined,
      doi: refForm.doi.trim() || undefined,
      pdf_source_path: refForm.pdf_source_path.trim() || undefined,
      bibtex_raw: refForm.bibtex_raw.trim() || generateRawBibtex(refForm),
    };

    try {
      setRefBusy(true);
      setRefError(null);
      if (editingRefId) {
        const res = await api.put<ProjectReference>(
          `/api/projects/${currentProject.id}/references/${editingRefId}`,
          payload
        );
        updateReference(editingRefId, res.data);
      } else {
        const created = await apiAttachReference(currentProject.id, payload);
        addReference(created);
      }
      resetRefForm();
    } catch (err: unknown) {
      let msg = 'Failed to save reference.';
      if (typeof err === 'object' && err && 'response' in err) {
        const detail = (err as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
        if (typeof detail === 'string') msg = detail;
      } else if (err instanceof Error) {
        msg = err.message;
      }
      setRefError(msg);
    } finally {
      setRefBusy(false);
    }
  };

  const handleDeleteReference = async (refId: string) => {
    if (!currentProject) return;
    try {
      setRefError(null);
      await api.delete(`/api/projects/${currentProject.id}/references/${refId}`);
      removeReference(refId);
    } catch (err: unknown) {
      setRefError(err instanceof Error ? err.message : 'Failed to delete reference.');
    }
  };

  const handleCopyBibtex = (id: string, raw: string) => {
    navigator.clipboard.writeText(raw);
    setCopiedBibId(id);
    window.setTimeout(() => {
      setCopiedBibId((curr) => (curr === id ? null : curr));
    }, 1500);
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = ZONE3_TABS.findIndex((t) => t.id === zone3Tab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setZone3Tab(ZONE3_TABS[(currentIndex + 1) % ZONE3_TABS.length].id);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setZone3Tab(ZONE3_TABS[(currentIndex - 1 + ZONE3_TABS.length) % ZONE3_TABS.length].id);
    }
  };

  if (!isZone3Open) return null;

  const activeCopilotModeObj =
    COPILOT_MODES.find((m) => m.id === copilotMode) || COPILOT_MODES[0];

  return (
    <section
      aria-label="Preview, PDF Verifier, AI Copilot, and Bibliography"
      className={[
        'flex h-full shrink-0 flex-col border-l border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]',
        isOverlay ? 'shadow-2xl' : '',
      ].join(' ')}
      style={{ width: isOverlay ? 'min(480px, 92vw)' : `${zone3Width}px` }}
    >
      {/* Unified 4-Tab Header (ADR-03) */}
      <div className="z-10 flex shrink-0 items-center justify-between gap-1.5 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2 select-none">
        <div
          role="tablist"
          aria-label="Zone 3 views"
          onKeyDown={handleTabKeyDown}
          className="inline-flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
        >
          {ZONE3_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = zone3Tab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                tabIndex={active ? 0 : -1}
                onClick={() => setZone3Tab(tab.id)}
                className={[
                  'inline-flex flex-1 items-center justify-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer',
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-1)] font-semibold'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                ].join(' ')}
                title={tab.label}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${active ? tab.iconAccent : 'text-[var(--text-secondary)]'}`}
                  strokeWidth={1.75}
                  aria-hidden={true}
                />
                <span>{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => toggleZone3(false)}
          aria-label="Close right panel"
          title="Close Zone 3 (enables Split Live KaTeX in Zone 2)"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {/* Panel Body */}
      <div className="flex flex-1 min-h-0 flex-col overflow-hidden" role="tabpanel">
        {/* ================= TAB 1: PREVIEW / PAPER PDF (ADR-03 & ADR-04) ================= */}
        {zone3Tab === 'preview' && (
          <div className="flex flex-1 min-h-0 flex-col">
            {/* Sub-mode switcher: ⚡ Live KaTeX (Client) | 📄 Paper PDF (Server) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-3 py-1.5 text-xs">
              <div
                role="group"
                aria-label="Preview engine"
                className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setPreviewMode('live')}
                  aria-pressed={previewMode === 'live'}
                  className={[
                    'rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer',
                    previewMode === 'live'
                      ? 'bg-[var(--primary)] text-[var(--on-primary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  ⚡ Live KaTeX
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('pdf')}
                  aria-pressed={previewMode === 'pdf'}
                  className={[
                    'rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer',
                    previewMode === 'pdf'
                      ? 'bg-[var(--primary)] text-[var(--on-primary)] font-semibold'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                  ].join(' ')}
                >
                  📄 Paper PDF
                </button>
              </div>

              {previewMode === 'live' ? (
                <span className="font-mono text-[10px] font-medium text-[var(--status-success)]">
                  0% Server CPU · {editorMode === 'full' ? 'Full Doc' : 'Focused'}
                </span>
              ) : (
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1 text-[10px] text-[var(--text-secondary)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={autoCompileEnabled}
                      onChange={(e) => setAutoCompileEnabled(e.target.checked)}
                      className="h-3 w-3 accent-[var(--primary)]"
                    />
                    <span>Auto (10s)</span>
                  </label>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={isCompiling}
                    onClick={handleCompilePdf}
                    leftIcon={
                      isCompiling ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Play className="h-3 w-3" />
                      )
                    }
                    className="h-6 px-2 text-[11px]"
                  >
                    {isCompiling ? 'Đang căn chỉnh…' : 'Compile PDF'}
                  </Button>
                </div>
              )}
            </div>

            {previewMode === 'live' ? (
              <div className="flex-1 overflow-y-auto bg-[var(--bg-canvas)] p-5">
                <div
                  className={[
                    'prose max-w-none font-serif text-sm leading-relaxed text-[var(--text-primary)]',
                    '[&_h1]:font-serif [&_h1]:text-lg [&_h1]:text-[var(--text-primary)]',
                    '[&_h2]:font-serif [&_h2]:text-base [&_h2]:border-b [&_h2]:border-[var(--border-default)] [&_h2]:pb-1 [&_h2]:text-[var(--text-primary)]',
                    '[&_h3]:font-sans [&_h3]:text-sm [&_h3]:text-[var(--secondary)]',
                    '[&_p]:text-[var(--text-primary)] [&_li]:text-[var(--text-primary)]',
                    '[&_strong]:text-[var(--text-primary)] [&_em]:text-[var(--text-secondary)]',
                    '[&_table]:border [&_table]:border-[var(--border-default)] [&_table]:text-xs',
                    '[&_th]:bg-[var(--bg-subtle)] [&_th]:text-[var(--text-primary)] [&_th]:border-b [&_th]:border-[var(--border-default)]',
                    '[&_td]:text-[var(--text-primary)] [&_td]:border-b [&_td]:border-[var(--border-default)]',
                    '[&_.katex]:text-[var(--text-primary)] [&_.katex-display]:overflow-x-auto [&_.katex-display]:py-2',
                  ].join(' ')}
                >
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm, remarkMath]}
                    rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
                    components={{
                      a: ({ href, children, ...props }) => {
                        if (href && href.startsWith('#scistudio-cite:')) {
                          const key = decodeURIComponent(href.replace('#scistudio-cite:', ''));
                          const exists = references.some((r) => r.bibtex_key === key);
                          return (
                            <button
                              type="button"
                              onClick={() => handleCitationLinkClick(key)}
                              title={
                                exists
                                  ? `Open \\cite{${key}} in PDF Verifier`
                                  : `Warning: ${key} missing from BibTeX`
                              }
                              className={[
                                'mx-0.5 inline-flex items-center rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold transition-colors hover:underline cursor-pointer',
                                exists
                                  ? 'bg-[var(--accent-citation-bg)] text-[var(--accent-citation)]'
                                  : 'bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
                              ].join(' ')}
                            >
                              [{key}]
                            </button>
                          );
                        }
                        return (
                          <a href={href} target="_blank" rel="noreferrer" {...props}>
                            {children}
                          </a>
                        );
                      },
                    }}
                  >
                    {livePreviewMarkdown ||
                      '*Start writing in Zone 2 to see instant client-side KaTeX & Markdown preview...*'}
                  </ReactMarkdown>
                </div>
              </div>
            ) : (
              <div className="flex flex-1 min-h-0 flex-col bg-[var(--bg-canvas)]">
                {/* Auto-compile paused alert */}
                {autoCompilePausedError && (
                  <div
                    role="alert"
                    className="mx-3 mt-2 flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] px-2.5 py-1.5 text-[11px] text-[var(--status-warning)]"
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>Auto-compile paused after error: {autoCompilePausedError}</span>
                  </div>
                )}

                {/* Compile Metadata Bar */}
                {compileMeta && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-[10px] font-mono text-[var(--text-secondary)]">
                    <div className="flex items-center gap-2">
                      <span>Engine: {compileMeta.engine || 'Tectonic'}</span>
                      {compileMeta.cache && (
                        <Badge
                          variant={compileMeta.cache === 'HIT' ? 'success' : 'default'}
                          size="sm"
                        >
                          Cache {compileMeta.cache}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {compiledPdfUrl && (
                        <a
                          href={compiledPdfUrl}
                          download={`paper_${currentProject?.id || 'draft'}.pdf`}
                          className="inline-flex items-center gap-1 text-[var(--secondary)] hover:underline"
                        >
                          <Download className="h-3 w-3" />
                          <span>Save PDF</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowLogs((v) => !v)}
                        className="inline-flex items-center gap-1 hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Terminal className="h-3 w-3" />
                        <span>Logs</span>
                        {showLogs ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronUp className="h-3 w-3" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Friendly Non-IT Compiling Banner (Spec §4.4 Silent LaTeX Self-Heal) */}
                {isCompiling && (
                  <div
                    role="status"
                    className="mx-3 mt-2 flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--secondary)]/35 bg-[var(--primary-fixed)] px-3 py-2 text-xs text-[var(--secondary)]"
                  >
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="font-semibold">Đang căn chỉnh định dạng xuất bản...</div>
                      <div className="text-[10px] opacity-85">
                        Hệ thống tự động kiểm tra bố cục &amp; sửa lỗi trình bày nếu cần.
                      </div>
                    </div>
                  </div>
                )}

                {/* Compiled PDF Iframe or Prompt to Compile */}
                <div className="flex-1 min-h-0 overflow-hidden p-3">
                  {compiledPdfUrl ? (
                    <iframe
                      src={compiledPdfUrl}
                      title="Compiled Paper PDF"
                      className="h-full w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-white"
                    />
                  ) : (
                    <div className="flex h-full flex-col items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-center text-xs text-[var(--text-secondary)] space-y-3">
                      <FileText className="h-8 w-8 text-[var(--secondary)] opacity-75" strokeWidth={1.5} />
                      <div className="font-semibold text-[var(--text-primary)]">
                        {isCompiling
                          ? 'Đang căn chỉnh định dạng xuất bản...'
                          : 'Server-Safe Paper PDF Preview'}
                      </div>
                      <p className="max-w-xs leading-relaxed">
                        {isCompiling
                          ? 'Vui lòng chờ giây lát trong khi hệ thống chuẩn hóa bố cục bài báo học thuật của bạn.'
                          : 'Manual compile is default to preserve server CPU. Click Compile PDF to build your SHA-256 cached camera-ready preprint.'}
                      </p>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={isCompiling}
                        onClick={handleCompilePdf}
                        leftIcon={
                          isCompiling ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Play className="h-3.5 w-3.5" />
                          )
                        }
                      >
                        {isCompiling ? 'Đang căn chỉnh định dạng xuất bản...' : 'Compile Paper PDF'}
                      </Button>
                    </div>
                  )}
                </div>

                {/* Collapsible Compile Logs Drawer */}
                {(showLogs || (!compiledPdfUrl && compileLogs)) && compileLogs && (
                  <div className="max-h-36 shrink-0 overflow-y-auto border-t border-[var(--border-default)] bg-[var(--bg-subtle)] p-2.5 font-mono text-[10px] leading-relaxed text-[var(--text-secondary)] whitespace-pre-wrap">
                    {compileLogs}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2: PDF VERIFIER ================= */}
        {zone3Tab === 'verifier' && (
          <div className="flex flex-1 min-h-0 flex-col">
            {claimBadges.some((b) => Boolean(b.doc_name)) && (
              <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/70 px-2.5 py-1.5 text-[10px]">
                <span className="shrink-0 font-semibold text-[var(--text-secondary)]">
                  Câu đã đối chiếu:
                </span>
                {claimBadges
                  .filter((b) => Boolean(b.doc_name))
                  .map((b, idx) => (
                    <button
                      key={`${b.claim_index ?? idx}-${b.doc_name}`}
                      type="button"
                      onClick={() => handleJumpVerifierClaim(b)}
                      className={[
                        'shrink-0 rounded-full border px-2 py-0.5 font-medium transition-colors cursor-pointer whitespace-nowrap',
                        b.status === 'contradicted'
                          ? 'border-[var(--status-danger)]/40 bg-[var(--status-danger-bg)] text-[var(--status-danger)]'
                          : b.status === 'verified'
                            ? 'border-[var(--status-success)]/40 bg-[var(--status-success-bg)] text-[var(--status-success)]'
                            : 'border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
                      ].join(' ')}
                      title={b.claim_text}
                    >
                      {b.label_vi || b.status}
                      {b.page ? ` · Tr.${b.page}` : ''}
                    </button>
                  ))}
              </div>
            )}
            <div className="flex-1 min-h-0">
              <SplitPDFViewer />
            </div>
          </div>
        )}

        {/* ================= TAB 3: MULTI-REVIEWER & CONSISTENCY AI + COPILOT ================= */}
        {zone3Tab === 'copilot' && (
          <div className="flex flex-1 min-h-0 flex-col bg-[var(--bg-canvas)]">
            {/* Sub-view switcher: Kiểm tra toàn bài (Multi-Reviewer) | Trợ lý đoạn văn (WS Copilot) */}
            <div className="shrink-0 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label="Chế độ trợ lý AI"
                  className="inline-flex rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
                >
                  <button
                    type="button"
                    onClick={() => setCopilotSubView('review')}
                    aria-pressed={copilotSubView === 'review'}
                    className={[
                      'inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer',
                      copilotSubView === 'review'
                        ? 'bg-[var(--primary)] text-[var(--on-primary)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                    ].join(' ')}
                  >
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    <span>Kiểm tra toàn bài</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCopilotSubView('assistant')}
                    aria-pressed={copilotSubView === 'assistant'}
                    className={[
                      'inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer',
                      copilotSubView === 'assistant'
                        ? 'bg-[var(--primary)] text-[var(--on-primary)] font-semibold'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                    ].join(' ')}
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    <span>Trợ lý đoạn văn</span>
                  </button>
                </div>

                {copilotSubView === 'review' && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={isAuditingConsistency || !currentProject}
                    onClick={() => void handleRunConsistencyAudit()}
                    leftIcon={
                      isAuditingConsistency ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <ShieldCheck className="h-3 w-3" />
                      )
                    }
                    className="h-7 px-2.5 text-[11px]"
                  >
                    {isAuditingConsistency ? 'Đang phản biện…' : 'Kiểm tra toàn bài'}
                  </Button>
                )}
              </div>

              {copilotSubView === 'assistant' && (
                <div className="flex flex-wrap gap-1">
                  {COPILOT_MODES.map((m) => {
                    const active = copilotMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setCopilotMode(m.id)}
                        className={[
                          'rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                          active
                            ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary)]'
                            : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                        ].join(' ')}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {copilotSubView === 'review' ? (
              <div className="flex-1 min-h-0 space-y-3 overflow-y-auto p-3">
                {isAuditingConsistency && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--secondary)]/35 bg-[var(--primary-fixed)] p-3 text-xs text-[var(--secondary)]"
                  >
                    <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
                    <div className="space-y-0.5">
                      <div className="font-semibold">
                        Đang kiểm tra nhất quán &amp; phản biện 3 góc nhìn…
                      </div>
                      <p className="text-[11px] opacity-85">
                        Đang đọc đồng thời tất cả các phần và đối chiếu số liệu thực nghiệm đã lưu.
                      </p>
                    </div>
                  </div>
                )}

                {auditError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger)]"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span className="flex-1">{auditError}</span>
                  </div>
                )}

                {!consistencyAudit && !isAuditingConsistency && (
                  <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-xs leading-relaxed text-[var(--text-secondary)] space-y-3">
                    <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                      <Layers className="h-4 w-4 text-[var(--secondary)]" aria-hidden="true" />
                      <span>Phản biện 3 góc nhìn &amp; Kiểm tra nhất quán toàn bài</span>
                    </div>
                    <p>
                      AI đọc toàn bộ các phần bài báo cùng lúc để chấm điểm theo{' '}
                      <b>Phương pháp</b>, <b>Số liệu</b> và <b>Văn phong</b>, đồng thời phát hiện
                      lệch số liệu/ký hiệu so với bảng phân tích thực nghiệm.
                    </p>
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={!currentProject}
                      onClick={() => void handleRunConsistencyAudit()}
                      leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
                    >
                      Bắt đầu kiểm tra toàn bài
                    </Button>
                  </div>
                )}

                {consistencyAudit && (
                  <>
                    {/* Dual-Review Engine Badge & Overall Summary */}
                    <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs space-y-2 shadow-[var(--shadow-1)]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {consistencyAudit.parallel_dual_review_used ||
                        consistencyAudit.dual_review_used ? (
                          <Badge variant="secondary" size="sm" className="gap-1">
                            <Layers className="h-3 w-3" aria-hidden="true" />
                            <span>
                              {consistencyAudit.engine_label ||
                                'Phản biện song song (Qwen + Gemini Pro)'}
                            </span>
                          </Badge>
                        ) : (
                          <Badge variant="outline" size="sm" className="gap-1">
                            <Cpu className="h-3 w-3 text-[var(--status-success)]" aria-hidden="true" />
                            <span>
                              {consistencyAudit.engine_label ||
                                'Bảo mật Nội bộ (Local Qwen)'}
                            </span>
                          </Badge>
                        )}

                        {typeof consistencyAudit.overall_score === 'number' && (
                          <Badge
                            variant={scoreVariant(consistencyAudit.overall_score)}
                            size="sm"
                          >
                            Tổng điểm: {consistencyAudit.overall_score.toFixed(1)} / 10
                          </Badge>
                        )}
                      </div>

                      {consistencyAudit.summary && (
                        <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                          {consistencyAudit.summary}
                        </p>
                      )}

                      {consistencyAudit.engines_used && consistencyAudit.engines_used.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-[var(--text-secondary)]">
                          <span>Mô hình tham gia:</span>
                          <span>{consistencyAudit.engines_used.join(' + ')}</span>
                        </div>
                      )}
                    </div>

                    {/* 3-Perspective Reviewer Scores (Phương pháp, Số liệu, Văn phong) */}
                    {consistencyAudit.perspectives.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                          Đánh giá 3 góc nhìn phản biện
                        </div>
                        {consistencyAudit.perspectives.map((persp, idx) => {
                          const maxScore = persp.max_score || 10;
                          const label = mapPerspectiveLabel(persp.perspective, persp.label_vi);
                          const weaknessList =
                            persp.issues && persp.issues.length > 0
                              ? persp.issues
                              : persp.weaknesses || [];
                          return (
                            <div
                              key={`${persp.perspective}-${idx}`}
                              className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-[var(--text-primary)]">
                                  Đánh giá {label}
                                </span>
                                <Badge variant={scoreVariant(persp.score, maxScore)} size="sm">
                                  {persp.score.toFixed(1)} / {maxScore}
                                </Badge>
                              </div>
                              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                                {persp.summary}
                              </p>
                              {persp.strengths && persp.strengths.length > 0 && (
                                <ul className="space-y-0.5 text-[11px] text-[var(--status-success)]">
                                  {persp.strengths.slice(0, 2).map((st, sIdx) => (
                                    <li key={sIdx}>✓ {st}</li>
                                  ))}
                                </ul>
                              )}
                              {weaknessList.length > 0 && (
                                <ul className="space-y-0.5 text-[11px] text-[var(--status-warning)]">
                                  {weaknessList.slice(0, 2).map((wk, wIdx) => (
                                    <li key={wIdx}>• {wk}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Cross-Section & DataArtifact Consistency Alerts */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                          Cảnh báo lệch số liệu &amp; ký hiệu toàn bài
                        </span>
                        <Badge
                          variant={
                            consistencyAudit.consistency_issues.length > 0 ? 'danger' : 'success'
                          }
                          size="sm"
                        >
                          {consistencyAudit.consistency_issues.length}
                        </Badge>
                      </div>

                      {consistencyAudit.consistency_issues.length === 0 ? (
                        <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--status-success)]/35 bg-[var(--status-success-bg)] px-3 py-2 text-[11px] text-[var(--status-success)]">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Không phát hiện lệch số liệu hay ký hiệu giữa các phần.</span>
                        </div>
                      ) : (
                        consistencyAudit.consistency_issues.map((issue, idx) => {
                          const sevVariant =
                            issue.severity === 'high'
                              ? 'danger'
                              : issue.severity === 'medium' || issue.severity === 'warning'
                                ? 'warning'
                                : 'default';
                          const involvedSections =
                            issue.sections_involved && issue.sections_involved.length > 0
                              ? issue.sections_involved
                              : issue.section_titles || [];
                          return (
                            <div
                              key={issue.id || idx}
                              className="rounded-[var(--radius-md)] border border-[var(--status-warning)]/40 bg-[var(--bg-surface)] p-3 text-xs space-y-1.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="flex items-center gap-1 font-semibold text-[var(--text-primary)]">
                                  <AlertTriangle className="h-3.5 w-3.5 text-[var(--status-warning)] shrink-0" />
                                  <span>
                                    {issue.title ||
                                      mapIssueCategoryLabel(issue.issue_type || issue.category)}
                                  </span>
                                </span>
                                <Badge variant={sevVariant} size="sm">
                                  {issue.severity === 'high'
                                    ? 'Quan trọng'
                                    : issue.severity === 'medium' || issue.severity === 'warning'
                                      ? 'Cần kiểm tra'
                                      : 'Lưu ý'}
                                </Badge>
                              </div>
                              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                                {issue.description}
                              </p>
                              {(issue.found_value || issue.expected_value) && (
                                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                                  {issue.found_value && (
                                    <span className="rounded bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[var(--status-danger)] line-through">
                                      Trong bài: {issue.found_value}
                                    </span>
                                  )}
                                  {issue.expected_value && (
                                    <span className="rounded bg-[var(--status-success-bg)] px-1.5 py-0.5 font-semibold text-[var(--status-success)]">
                                      Đối chiếu chuẩn: {issue.expected_value}
                                    </span>
                                  )}
                                </div>
                              )}
                              {issue.source_artifact && (
                                <div className="text-[10px] font-medium text-[var(--secondary)]">
                                  Nguồn đối chiếu (Data-to-Paper): {issue.source_artifact}
                                </div>
                              )}
                              {involvedSections.length > 0 && (
                                <div className="text-[10px] text-[var(--text-secondary)]">
                                  Liên quan: {involvedSections.join(' ↔ ')}
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Actionable Inline Diff Suggestions (Áp dụng bản vá) */}
                    {consistencyAudit.inline_diffs.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                          Đề xuất bản vá tự động ({consistencyAudit.inline_diffs.length})
                        </div>
                        {consistencyAudit.inline_diffs.map((diff, idx) => (
                          <div
                            key={diff.id || idx}
                            className="rounded-[var(--radius-md)] border border-[var(--secondary)]/35 bg-[var(--bg-surface)] p-3 text-xs space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <Badge variant="secondary" size="sm">
                                {diff.section_title || 'Bản thảo'}
                              </Badge>
                              {diff.perspective && (
                                <span className="text-[10px] text-[var(--text-secondary)]">
                                  {mapPerspectiveLabel(diff.perspective)}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[var(--text-secondary)]">{diff.reason}</p>
                            <div className="space-y-1 rounded bg-[var(--bg-canvas)] p-2 font-mono text-[10px]">
                              <div className="text-[var(--status-danger)] line-through whitespace-pre-wrap">
                                - {diff.original}
                              </div>
                              <div className="font-semibold text-[var(--status-success)] whitespace-pre-wrap">
                                + {diff.suggested}
                              </div>
                            </div>
                            <div className="flex justify-end">
                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                onClick={() => handleApplyAuditDiff(diff)}
                                leftIcon={<GitCompare className="h-3 w-3" />}
                                className="h-7 px-2.5 text-[11px]"
                              >
                                Áp dụng bản vá
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            ) : (
              <>
                {/* Existing 6-mode WebSocket Copilot Results Stream */}
                <div className="flex-1 min-h-0 space-y-3 overflow-y-auto p-3">
                  {copilotLoading && (
                    <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--secondary)]/35 bg-[var(--primary-fixed)] p-3 text-xs text-[var(--secondary)]">
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                      <span>{copilotStatus || 'Running local Qwen2.5 academic copilot…'}</span>
                    </div>
                  )}

                  {copilotError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] p-3 text-xs text-[var(--status-danger)]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span className="flex-1">{copilotError}</span>
                    </div>
                  )}

                  {copilotHistory.length === 0 && !copilotLoading && (
                    <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-xs leading-relaxed text-[var(--text-secondary)] space-y-2">
                      <p className="font-medium text-[var(--text-primary)]">
                        Local-First Research Copilot
                      </p>
                      <p>
                        Choose a mode above — suggest grounded citations from 618 indexed papers, build a
                        Literature Matrix, polish tone while preserving KaTeX, or run a Reviewer-2 audit.
                      </p>
                      {activeSection && (
                        <button
                          type="button"
                          onClick={() => setCopilotInput(activeSection.content_markdown || '')}
                          className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] cursor-pointer"
                        >
                          Load Active Section ({activeSection.title})
                        </button>
                      )}
                    </div>
                  )}

                  {copilotHistory.map((item) => {
                    const modeTitle =
                      COPILOT_MODES.find((m) => m.id === item.mode)?.label || item.mode;
                    const isCopied = copiedMsgId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs shadow-[var(--shadow-1)] space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] pb-1.5">
                          <Badge variant="secondary" size="sm">
                            {modeTitle}
                          </Badge>
                          <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                            {item.timestamp}
                          </span>
                        </div>

                        <div className="rounded bg-[var(--bg-subtle)] px-2 py-1 text-[11px] text-[var(--text-secondary)] line-clamp-2">
                          Prompt: {item.prompt}
                        </div>

                        <div className="prose prose-sm max-w-none text-xs leading-relaxed text-[var(--text-primary)] [&_table]:text-[11px] [&_th]:bg-[var(--bg-subtle)] [&_p]:my-1.5">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm, remarkMath]}
                            rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: false }]]}
                          >
                            {prepareLiveLatexMarkdown(item.response)}
                          </ReactMarkdown>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-[var(--border-default)] pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(item.response);
                              setCopiedMsgId(item.id);
                              window.setTimeout(() => setCopiedMsgId(null), 1500);
                            }}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] cursor-pointer"
                          >
                            {isCopied ? (
                              <Check className="h-3 w-3 text-[var(--status-success)]" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            <span>{isCopied ? 'Copied' : 'Copy'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApplyCopilotAsDiff(item)}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--secondary)]/40 bg-[var(--primary-fixed)] px-2 py-1 text-[11px] font-medium text-[var(--secondary)] hover:opacity-90 cursor-pointer"
                          >
                            <GitCompare className="h-3 w-3" />
                            <span>Áp dụng bản vá</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleInsertCopilotText(item.response)}
                            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] bg-[var(--primary)] px-2.5 py-1 text-[11px] font-medium text-[var(--on-primary)] hover:opacity-90 cursor-pointer"
                          >
                            <ArrowDownToLine className="h-3 w-3" />
                            <span>Insert</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Copilot Prompt Composer */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!copilotLoading && copilotInput.trim()) {
                      executeCopilotQuery(copilotMode, copilotInput);
                    }
                  }}
                  className="shrink-0 border-t border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 space-y-1.5"
                >
                  <label htmlFor="zone3-copilot-input" className="sr-only">
                    Ask Academic AI Copilot
                  </label>
                  <textarea
                    id="zone3-copilot-input"
                    rows={2}
                    value={copilotInput}
                    onChange={(e) => setCopilotInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (!copilotLoading && copilotInput.trim()) {
                          executeCopilotQuery(copilotMode, copilotInput);
                        }
                      }
                    }}
                    placeholder={activeCopilotModeObj.placeholder}
                    className="w-full resize-none rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-[var(--ring-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--ring-focus)]/20"
                  />
                  <div className="flex items-center justify-between gap-2">
                    {activeSection ? (
                      <button
                        type="button"
                        onClick={() => setCopilotInput(activeSection.content_markdown || '')}
                        className="text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--secondary)] cursor-pointer"
                      >
                        + Use active section
                      </button>
                    ) : (
                      <span />
                    )}
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={copilotLoading || !copilotInput.trim()}
                      leftIcon={
                        copilotLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )
                      }
                      className="h-7 px-3 text-xs"
                    >
                      {copilotLoading ? 'Running…' : `Run ${activeCopilotModeObj.label.split(' ')[0]}`}
                    </Button>
                  </div>
                </form>
              </>
            )}
          </div>
        )}

        {/* ================= TAB 4: BIBTEX CRUD (H-16 & U-14) ================= */}
        {zone3Tab === 'bibtex' && (
          <div className="flex flex-1 min-h-0 flex-col bg-[var(--bg-canvas)]">
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <BookOpen
                  className="h-4 w-4 text-[var(--accent-citation)]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Bibliography
                </span>
                <Badge variant="citation" size="sm">
                  {references.length}
                </Badge>
              </div>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  if (showRefForm && !editingRefId) {
                    resetRefForm();
                  } else {
                    resetRefForm();
                    setShowRefForm(true);
                  }
                }}
                leftIcon={<Plus className="h-3.5 w-3.5" />}
                className="h-7 px-2.5 text-[11px]"
              >
                Add Reference
              </Button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
              {refError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] p-2.5 text-xs text-[var(--status-danger)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="flex-1">{refError}</span>
                </div>
              )}

              {/* Add / Edit Reference Form */}
              {showRefForm && (
                <form
                  onSubmit={handleSaveReference}
                  className="space-y-2 rounded-[var(--radius-md)] border border-[var(--secondary)]/40 bg-[var(--bg-surface)] p-3 text-xs shadow-sm"
                >
                  <div className="flex items-center justify-between font-semibold text-[var(--text-primary)]">
                    <span>{editingRefId ? 'Edit Reference' : 'Add BibTeX Reference'}</span>
                    <button
                      type="button"
                      onClick={resetRefForm}
                      className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      maxLength={100}
                      placeholder="BibTeX key (e.g. chen2024bge)*"
                      value={refForm.bibtex_key}
                      onChange={(e) => setRefForm((f) => ({ ...f, bibtex_key: e.target.value }))}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                    />
                    <input
                      type="number"
                      min={1900}
                      max={2100}
                      placeholder="Year (e.g. 2024)"
                      value={refForm.year}
                      onChange={(e) => setRefForm((f) => ({ ...f, year: e.target.value }))}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                    />
                  </div>

                  <input
                    type="text"
                    required
                    maxLength={500}
                    placeholder="Paper Title*"
                    value={refForm.title}
                    onChange={(e) => setRefForm((f) => ({ ...f, title: e.target.value }))}
                    className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                  />

                  <input
                    type="text"
                    placeholder="Authors (e.g. Vaswani, Ashish and others)"
                    value={refForm.authors}
                    onChange={(e) => setRefForm((f) => ({ ...f, authors: e.target.value }))}
                    className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      maxLength={255}
                      placeholder="Venue / Journal"
                      value={refForm.venue}
                      onChange={(e) => setRefForm((f) => ({ ...f, venue: e.target.value }))}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                    />
                    <input
                      type="text"
                      maxLength={100}
                      placeholder="DOI (optional)"
                      value={refForm.doi}
                      onChange={(e) => setRefForm((f) => ({ ...f, doi: e.target.value }))}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                    />
                  </div>

                  <input
                    type="text"
                    placeholder="PDF source file (optional, e.g. it/paper.pdf)"
                    value={refForm.pdf_source_path}
                    onChange={(e) =>
                      setRefForm((f) => ({ ...f, pdf_source_path: e.target.value }))
                    }
                    className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-[11px] text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                  />

                  <textarea
                    rows={3}
                    placeholder="Raw BibTeX (leave blank to auto-generate)"
                    value={refForm.bibtex_raw}
                    onChange={(e) => setRefForm((f) => ({ ...f, bibtex_raw: e.target.value }))}
                    className="w-full resize-none rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2 py-1.5 font-mono text-[11px] text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                  />

                  <div className="flex justify-end gap-1.5 pt-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={resetRefForm}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={refBusy}
                      className="h-7 text-xs"
                    >
                      {refBusy ? 'Saving…' : editingRefId ? 'Update Reference' : 'Save Reference'}
                    </Button>
                  </div>
                </form>
              )}

              {references.length === 0 ? (
                <div className="rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-10 text-center text-xs text-[var(--text-secondary)]">
                  No references attached yet. Click <b>Add Reference</b> above or use{' '}
                  <code className="rounded bg-[var(--accent-citation-bg)] px-1.5 py-0.5 font-mono text-[var(--accent-citation)]">
                    /cite
                  </code>{' '}
                  in the editor.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {references.map((ref) => {
                    const isCopied = copiedBibId === ref.id;
                    const citedTimes = refCitationCounts.get(ref.bibtex_key) || 0;
                    return (
                      <div
                        key={ref.id}
                        className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs shadow-[var(--shadow-1)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <Badge variant="citation" size="sm">
                              @{ref.bibtex_key}
                            </Badge>
                            {citedTimes > 0 && (
                              <span className="font-mono text-[10px] font-medium text-[var(--status-success)]">
                                Cited {citedTimes}×
                              </span>
                            )}
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5">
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
                                    citedSnippet: ref.title,
                                  })
                                }
                                aria-label={`Verify ${ref.bibtex_key} in PDF viewer`}
                                title="Open in PDF Verifier"
                                className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--secondary)] transition-colors cursor-pointer"
                              >
                                <FileSearch className="h-3.5 w-3.5" strokeWidth={1.75} />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => startEditRef(ref)}
                              aria-label={`Edit ${ref.bibtex_key}`}
                              title="Edit reference"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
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
                                />
                              ) : (
                                <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteReference(ref.id)}
                              aria-label={`Delete ${ref.bibtex_key}`}
                              title="Delete reference"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          </div>
                        </div>
                        <div className="font-medium leading-snug text-[var(--text-primary)]">
                          {ref.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {ref.authors || 'Unknown authors'} ({ref.year || 'n.d.'}) ·{' '}
                          {ref.venue || 'Preprint'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
