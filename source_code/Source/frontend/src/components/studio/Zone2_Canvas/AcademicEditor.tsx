'use client';

import React, { useState, useRef, useCallback, useMemo, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { useStudioStore } from '@/lib/studioStore';
import { useAutoSave } from '@/hooks/useAutoSave';
import {
  apiVerifyStudioClaims,
  apiListSectionVersions,
  apiCreateSectionVersion,
  apiRollbackSectionVersion,
  extractApiError,
} from '@/services/api';
import { SlashMenu } from './SlashMenu';
import { FloatingAIToolbar, FloatingPromptType } from './FloatingAIToolbar';
import { Badge, Button } from '@/components/ui';
import {
  PaperSection,
  ClaimVerificationBadge,
  ClaimVerificationStatus,
  SectionVersion,
} from '@/types';
import {
  AlertCircle,
  Loader2,
  Bold,
  Italic,
  Heading3,
  Sigma,
  Table as TableIcon,
  Bookmark,
  Columns2,
  Save,
  ChevronDown,
  ChevronUp,
  FileText,
  Target,
  Sparkles,
  Check,
  X,
  ShieldCheck,
  History,
  RotateCcw,
  RefreshCw,
} from 'lucide-react';

/**
 * Pre-process LaTeX environments (\begin{equation}, \begin{align}, \[...\])
 * into KaTeX-compatible $$...$$ blocks and convert \cite{a, b} into clickable hash links.
 */
function prepareAcademicMarkdown(raw: string): string {
  if (!raw) return '';
  let text = raw;

  // Transform \begin{equation[*]}...\end{equation[*]}
  text = text.replace(
    /\\begin\{equation\*?\}([\s\S]*?)\\end\{equation\*?\}/g,
    (_, inner: string) => `\n$$\n${inner.trim()}\n$$\n`
  );

  // Transform \begin{align[*]}...\end{align[*]}
  text = text.replace(
    /\\begin\{align\*?\}([\s\S]*?)\\end\{align\*?\}/g,
    (_, inner: string) => `\n$$\n\\begin{aligned}\n${inner.trim()}\n\\end{aligned}\n$$\n`
  );

  // Transform \begin{gather[*]}...\end{gather[*]}
  text = text.replace(
    /\\begin\{gather\*?\}([\s\S]*?)\\end\{gather\*?\}/g,
    (_, inner: string) => `\n$$\n\\begin{gathered}\n${inner.trim()}\n\\end{gathered}\n$$\n`
  );

  // Transform \[ ... \]
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, (_, inner: string) => `\n$$\n${inner.trim()}\n$$\n`);

  // Transform \cite{a, b} into clickable hash anchors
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

/**
 * Split a unified Full Document string back into the project's ordered sections
 * so dirty-section auto-save only persists sections whose content changed.
 */
function splitFullDocumentToSections(
  fullText: string,
  sections: PaperSection[]
): Array<{ id: string; content: string }> {
  if (sections.length === 0) return [];
  if (sections.length === 1) {
    return [{ id: sections[0].id, content: fullText }];
  }

  // Locate top-level section header positions (lines starting with '## ' or '\section{')
  const headingPositions: number[] = [];
  const lineRegex = /(?:^|\n)(?=##\s+|\\section\*?\{)/g;
  let m: RegExpExecArray | null;
  while ((m = lineRegex.exec(fullText)) !== null) {
    if (m.index === lineRegex.lastIndex) {
      lineRegex.lastIndex++;
    }
    const pos = m[0].startsWith('\n') ? m.index + 1 : m.index;
    headingPositions.push(pos);
  }

  // Exact match: number of level-1 headers matches sections.length
  if (headingPositions.length === sections.length) {
    return sections.map((sec, idx) => {
      const start = idx === 0 ? 0 : headingPositions[idx];
      const end = idx < sections.length - 1 ? headingPositions[idx + 1] : fullText.length;
      let slice = fullText.slice(start, end);
      if (idx < sections.length - 1) {
        slice = slice.replace(/\n{1,2}$/, '');
      }
      return { id: sec.id, content: slice };
    });
  }

  // Fallback: match each section by its leading line or title in sequential order
  const boundaries: number[] = [0];
  let searchFrom = 0;
  for (let i = 1; i < sections.length; i++) {
    const firstLine = (sections[i].content_markdown || '').split('\n')[0]?.trim();
    let foundIdx = -1;
    if (firstLine) {
      foundIdx = fullText.indexOf(`\n${firstLine}`, searchFrom);
      if (foundIdx !== -1) foundIdx += 1;
    }
    if (foundIdx === -1 && sections[i].title) {
      const escaped = sections[i].title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const titleRe = new RegExp(`\\n(?:##\\s+|\\\\section\\*?\\{)${escaped}`, 'i');
      const rel = fullText.slice(searchFrom).match(titleRe);
      if (rel && rel.index !== undefined) {
        foundIdx = searchFrom + rel.index + 1;
      }
    }
    if (foundIdx !== -1) {
      boundaries.push(foundIdx);
      searchFrom = foundIdx + 1;
    } else {
      boundaries.push(-1);
    }
  }

  // Build slices skipping unfound boundaries cleanly
  const results: Array<{ id: string; content: string }> = [];
  for (let i = 0; i < sections.length; i++) {
    const start = boundaries[i];
    if (start === -1) {
      results.push({ id: sections[i].id, content: sections[i].content_markdown });
      continue;
    }
    let end = fullText.length;
    for (let j = i + 1; j < sections.length; j++) {
      if (boundaries[j] !== -1) {
        end = boundaries[j];
        break;
      }
    }
    let slice = fullText.slice(start, end);
    if (end < fullText.length) {
      slice = slice.replace(/\n{1,2}$/, '');
    }
    results.push({ id: sections[i].id, content: slice });
  }
  return results;
}

/**
 * Measure caret screen coordinates inside a <textarea> using a mirror div (U-11).
 */
function getTextareaCaretCoords(
  textarea: HTMLTextAreaElement,
  index: number
): { top: number; left: number } {
  const rect = textarea.getBoundingClientRect();
  const style = window.getComputedStyle(textarea);
  const mirror = document.createElement('div');
  mirror.style.position = 'fixed';
  mirror.style.visibility = 'hidden';
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.wordWrap = 'break-word';
  mirror.style.overflow = 'hidden';
  mirror.style.top = `${rect.top}px`;
  mirror.style.left = `${rect.left}px`;
  mirror.style.width = `${textarea.clientWidth}px`;
  mirror.style.font = style.font;
  mirror.style.fontSize = style.fontSize;
  mirror.style.fontFamily = style.fontFamily;
  mirror.style.lineHeight = style.lineHeight;
  mirror.style.letterSpacing = style.letterSpacing;
  mirror.style.paddingTop = style.paddingTop;
  mirror.style.paddingRight = style.paddingRight;
  mirror.style.paddingBottom = style.paddingBottom;
  mirror.style.paddingLeft = style.paddingLeft;
  mirror.style.boxSizing = style.boxSizing;

  const beforeText = textarea.value.slice(0, index);
  mirror.textContent = beforeText;

  const marker = document.createElement('span');
  marker.textContent = textarea.value.slice(index, index + 1) || '\u200b';
  mirror.appendChild(marker);
  document.body.appendChild(mirror);

  const top = rect.top + marker.offsetTop - textarea.scrollTop;
  const left = rect.left + marker.offsetLeft - textarea.scrollLeft;

  document.body.removeChild(mirror);
  return { top, left };
}

/**
 * Execute a single Studio Copilot WebSocket request against /api/ws/studio/{project_id}.
 */
function runStudioCopilotWs(
  projectId: string,
  mode: 'polish' | 'citation' | 'matrix' | 'audit' | 'expand' | 'condense',
  text: string,
  domain: string,
  onStatus?: (msg: string) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';
    const wsBase = baseUrl.replace(/^http/, 'ws');
    const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') || '' : '';
    const wsUrl = `${wsBase}/api/ws/studio/${projectId}?token=${encodeURIComponent(token)}`;

    let settled = false;
    const ws = new WebSocket(wsUrl);
    const timeout = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        ws.close();
        reject(new Error('AI Copilot request timed out after 120s.'));
      }
    }, 120000);

    ws.onopen = () => {
      ws.send(JSON.stringify({ mode, text, domain }));
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'status' && msg.detail) {
          onStatus?.(String(msg.detail));
        } else if (msg.type === 'final_answer') {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            ws.close();
            resolve(String(msg.content || ''));
          }
        } else if (msg.type === 'error') {
          if (!settled) {
            settled = true;
            window.clearTimeout(timeout);
            ws.close();
            reject(new Error(String(msg.message || 'AI Copilot returned an error.')));
          }
        }
      } catch {
        // ignore non-JSON frame
      }
    };

    ws.onerror = () => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeout);
        reject(new Error('Unable to connect to Studio AI Copilot WebSocket.'));
      }
    };

    ws.onclose = (ev) => {
      if (!settled) {
        settled = true;
        window.clearTimeout(timeout);
        reject(new Error(ev.reason || `Studio Copilot disconnected (code ${ev.code}).`));
      }
    };
  });
}

const CLAIM_STATUS_META: Record<
  ClaimVerificationStatus,
  { symbol: string; label: string; chipClass: string; badgeVariant: 'success' | 'warning' | 'danger' }
> = {
  verified: {
    symbol: '✓',
    label: 'Đã xác thực',
    chipClass:
      'border-[var(--status-success)]/40 bg-[var(--status-success-bg)] text-[var(--status-success)] hover:border-[var(--status-success)]',
    badgeVariant: 'success',
  },
  needs_citation: {
    symbol: '!',
    label: 'Cần nguồn',
    chipClass:
      'border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] text-[var(--status-warning)] hover:border-[var(--status-warning)]',
    badgeVariant: 'warning',
  },
  weak_support: {
    symbol: '⚠',
    label: 'Hỗ trợ yếu',
    chipClass:
      'border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] text-[var(--status-warning)] hover:border-[var(--status-warning)]',
    badgeVariant: 'warning',
  },
  contradicted: {
    symbol: '✕',
    label: 'Mâu thuẫn',
    chipClass:
      'border-[var(--status-danger)]/45 bg-[var(--status-danger-bg)] text-[var(--status-danger)] hover:border-[var(--status-danger)]',
    badgeVariant: 'danger',
  },
};

function formatVersionSource(source: string): string {
  switch (source) {
    case 'ai_diff':
      return 'AI chỉnh sửa';
    case 'orchestrator':
      return 'Điều phối AI';
    case 'rollback':
      return 'Khôi phục';
    default:
      return 'Lưu thủ công';
  }
}

function formatVersionTime(iso?: string): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      day: '2-digit',
      month: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const AcademicEditor: React.FC = () => {
  const {
    currentProject,
    activeSectionId,
    setActiveSectionId,
    sections,
    references,
    isSaving,
    lastSavedAt,
    saveError,
    editorMode,
    setEditorMode,
    isZone3Open,
    updateSectionContent,
    markSectionsClean,
    setActiveCitation,
    setZone3Tab,
    pendingAiDiff,
    setPendingAiDiff,
    setCopilotPrefill,
    jumpTarget,
    claimBadges,
    verifyTier,
    verifyElapsedMs,
    isVerifyingClaims,
    verifyError,
    setClaimVerificationResult,
    setIsVerifyingClaims,
    setVerifyError,
    sectionVersionsBySection,
    setSectionVersions,
  } = useStudioStore();

  const activeSection = sections.find((s) => s.id === activeSectionId) || sections[0];

  // Unified Full Document string vs Focused Section string (ADR-02)
  const fullDocumentText = useMemo(
    () => sections.map((s) => s.content_markdown || '').join('\n\n'),
    [sections]
  );

  const displayedContent =
    editorMode === 'full' ? fullDocumentText : activeSection?.content_markdown || '';

  // Fallback Split Live KaTeX ONLY available when Zone 3 is closed (ADR-03)
  const [fallbackSplit, setFallbackSplit] = useState<boolean>(false);
  const showFallbackSplit = !isZone3Open && fallbackSplit;

  // Focus Section Dropbar dropdown state
  const [dropbarOpen, setDropbarOpen] = useState<boolean>(false);

  // Floating AI Toolbar state
  const [selectedText, setSelectedText] = useState<string>('');
  const [selectionRange, setSelectionRange] = useState<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });
  const [floatingPos, setFloatingPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [editorBounds, setEditorBounds] = useState<
    { left: number; right: number; top: number; bottom: number } | undefined
  >(undefined);
  const [showFloating, setShowFloating] = useState<boolean>(false);
  const [isAiLoading, setIsAiLoading] = useState<boolean>(false);
  const [aiStatusText, setAiStatusText] = useState<string>('Refining with LLM…');
  const [aiError, setAiError] = useState<string | null>(null);
  const [editorNotice, setEditorNotice] = useState<string | null>(null);

  // Proactive Verifier Strip expanded state
  const [showAllClaimDetails, setShowAllClaimDetails] = useState<boolean>(false);

  // SectionVersion Rollback popover state
  const [versionMenuOpen, setVersionMenuOpen] = useState<boolean>(false);
  const [loadingVersions, setLoadingVersions] = useState<boolean>(false);
  const [versionActionBusyId, setVersionActionBusyId] = useState<string | null>(null);
  const [versionError, setVersionError] = useState<string | null>(null);

  // SlashMenu state (live filter query, never triggers on https://)
  const [showSlashMenu, setShowSlashMenu] = useState<boolean>(false);
  const [slashQuery, setSlashQuery] = useState<string>('');
  const [slashStartIdx, setSlashStartIdx] = useState<number>(-1);
  const [slashPos, setSlashPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const editorContainerRef = useRef<HTMLDivElement>(null);
  const versionPopoverRef = useRef<HTMLDivElement>(null);
  const prevLastSavedAtRef = useRef<string | null>(lastSavedAt);
  const lastVerifiedSnapshotRef = useRef<string>('');

  // Dirty-section aware auto-save hook (C-15 & ADR-02)
  const { saveNow, hasUnsavedChanges } = useAutoSave(
    currentProject?.id,
    activeSection?.id,
    activeSection?.content_markdown || '',
    2000
  );

  const verifyAbortRef = useRef<AbortController | null>(null);

  // Proactive Verifier AI (2-tier): Tier 1 (<0.5s, zero LLM) auto-runs after Auto-save; Tier 2 on demand
  const runProactiveVerify = useCallback(
    async (tier: 'tier1' | 'tier2', explicitText?: string) => {
      if (!currentProject) return;
      const sourceText = (
        explicitText ??
        (editorMode === 'focus'
          ? activeSection?.content_markdown || ''
          : activeSection?.content_markdown || displayedContent)
      ).trim();

      if (sourceText.length < 15) {
        setClaimVerificationResult(null);
        return;
      }

      if (verifyAbortRef.current) {
        verifyAbortRef.current.abort();
      }
      const controller = new AbortController();
      verifyAbortRef.current = controller;

      setIsVerifyingClaims(true);
      setVerifyError(null);
      try {
        const res = await apiVerifyStudioClaims(
          {
            project_id: currentProject.id,
            section_id: activeSection?.id,
            text: sourceText,
            tier,
          },
          controller.signal
        );
        if (verifyAbortRef.current === controller) {
          setClaimVerificationResult(res);
        }
      } catch (err: unknown) {
        const isCanceled =
          controller.signal.aborted ||
          (typeof err === 'object' &&
            err !== null &&
            'code' in err &&
            (err as { code?: string }).code === 'ERR_CANCELED');
        if (!isCanceled) {
          setVerifyError(
            extractApiError(err, 'Không thể kiểm tra đối chiếu nguồn lúc này.')
          );
        }
      } finally {
        if (verifyAbortRef.current === controller) {
          setIsVerifyingClaims(false);
        }
      }
    },
    [
      currentProject,
      editorMode,
      activeSection,
      displayedContent,
      setClaimVerificationResult,
      setIsVerifyingClaims,
      setVerifyError,
    ]
  );

  // Automatically trigger lightweight Tier 1 claim verification after Auto-save completes
  useEffect(() => {
    if (!lastSavedAt || isSaving || !currentProject) return;
    if (lastSavedAt === prevLastSavedAtRef.current) return;
    prevLastSavedAtRef.current = lastSavedAt;

    const textToVerify = (
      activeSection?.content_markdown ||
      displayedContent ||
      ''
    ).trim();
    if (textToVerify.length < 20) return;

    const snapshotKey = `${currentProject.id}::${activeSection?.id || 'full'}::${textToVerify}`;
    if (snapshotKey === lastVerifiedSnapshotRef.current) return;
    lastVerifiedSnapshotRef.current = snapshotKey;

    void runProactiveVerify('tier1', textToVerify);
  }, [
    lastSavedAt,
    isSaving,
    currentProject,
    activeSection,
    displayedContent,
    runProactiveVerify,
  ]);

  // Close Version Rollback popover on outside click
  useEffect(() => {
    if (!versionMenuOpen) return;
    const handleOutside = (ev: MouseEvent) => {
      if (
        versionPopoverRef.current &&
        !versionPopoverRef.current.contains(ev.target as Node)
      ) {
        setVersionMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [versionMenuOpen]);

  const loadSectionVersions = useCallback(
    async (sectionId: string) => {
      setLoadingVersions(true);
      setVersionError(null);
      try {
        const list = await apiListSectionVersions(sectionId);
        setSectionVersions(sectionId, Array.isArray(list) ? list : []);
      } catch (err) {
        setVersionError(extractApiError(err, 'Không tải được lịch sử phiên bản.'));
      } finally {
        setLoadingVersions(false);
      }
    },
    [setSectionVersions]
  );

  const handleToggleVersionMenu = () => {
    const nextOpen = !versionMenuOpen;
    setVersionMenuOpen(nextOpen);
    if (nextOpen && activeSection?.id) {
      void loadSectionVersions(activeSection.id);
    }
  };

  const handleManualSnapshot = async () => {
    if (!activeSection) return;
    setVersionActionBusyId('manual-create');
    setVersionError(null);
    try {
      await apiCreateSectionVersion(activeSection.id, {
        content_markdown: activeSection.content_markdown || '',
        change_summary: `Lưu mốc thủ công (${activeSection.title})`,
        source: 'manual',
      });
      await loadSectionVersions(activeSection.id);
      setEditorNotice('✓ Đã lưu một mốc phiên bản mới cho phần này.');
      window.setTimeout(() => setEditorNotice(null), 3500);
    } catch (err) {
      setVersionError(extractApiError(err, 'Không thể lưu phiên bản mới.'));
    } finally {
      setVersionActionBusyId(null);
    }
  };

  const handleRollbackVersion = async (ver: SectionVersion) => {
    if (!activeSection) return;
    setVersionActionBusyId(ver.id);
    setVersionError(null);
    try {
      const restored = await apiRollbackSectionVersion(activeSection.id, ver.id);
      updateSectionContent(activeSection.id, restored.content_markdown, false);
      markSectionsClean([activeSection.id]);
      await loadSectionVersions(activeSection.id);
      setVersionMenuOpen(false);
      setEditorNotice(`✓ Đã khôi phục phiên bản v${ver.version_number} thành công.`);
      window.setTimeout(() => setEditorNotice(null), 4000);
    } catch (err) {
      setVersionError(extractApiError(err, 'Không thể khôi phục phiên bản này.'));
    } finally {
      setVersionActionBusyId(null);
    }
  };

  const handleClaimBadgeClick = useCallback(
    (badge: ClaimVerificationBadge) => {
      const matchedRef = badge.bibtex_key
        ? references.find((r) => r.bibtex_key === badge.bibtex_key)
        : undefined;
      const pdfName = badge.doc_name || matchedRef?.pdf_source_path || undefined;

      if (pdfName) {
        const normalizedBbox: [number, number, number, number] | undefined =
          Array.isArray(badge.bbox) && badge.bbox.length === 4
            ? [badge.bbox[0], badge.bbox[1], badge.bbox[2], badge.bbox[3]]
            : undefined;
        setActiveCitation({
          bibtexKey: badge.bibtex_key || badge.doc_name || 'verified-claim',
          paperTitle: matchedRef?.title || badge.doc_name || undefined,
          domain: badge.domain || currentProject?.primary_domain || 'it',
          pdfName,
          page: badge.page && badge.page >= 1 ? badge.page : 1,
          citedSnippet: badge.snippet || badge.claim_text,
          bbox: normalizedBbox,
        });
        return;
      }

      // If no PDF passage matched yet (e.g. "Cần nguồn"), open Copilot Citation Suggester with the claim
      setZone3Tab('copilot');
      setCopilotPrefill({
        prompt: badge.claim_text,
        mode: 'citation',
        autoRun: true,
      });
    },
    [references, currentProject?.primary_domain, setActiveCitation, setZone3Tab, setCopilotPrefill]
  );

  const claimCounts = useMemo(() => {
    const counts = {
      verified: 0,
      needs_citation: 0,
      weak_support: 0,
      contradicted: 0,
    };
    for (const b of claimBadges) {
      if (b.status in counts) {
        counts[b.status] += 1;
      }
    }
    return counts;
  }, [claimBadges]);

  const activeSectionVersions = activeSection
    ? sectionVersionsBySection[activeSection.id] || []
    : [];

  // Compute line numbers for source gutter
  const lineCount = useMemo(() => {
    return Math.max(1, displayedContent.split('\n').length);
  }, [displayedContent]);

  // Handle jump-to-heading / jump-to-line triggered from Zone 1 Global File Outline
  useEffect(() => {
    if (!jumpTarget || !textareaRef.current) return;
    const ta = textareaRef.current;
    const text = ta.value;

    let targetCharIdx = -1;
    if (jumpTarget.headingText) {
      targetCharIdx = text.indexOf(jumpTarget.headingText);
      if (targetCharIdx === -1) {
        // Fallback: search for "## <title>"
        const alt = `## ${jumpTarget.headingText}`;
        targetCharIdx = text.indexOf(alt);
      }
    }

    if (targetCharIdx === -1 && jumpTarget.line && jumpTarget.line > 0) {
      const lines = text.split('\n');
      let offset = 0;
      const clampedLine = Math.min(jumpTarget.line - 1, lines.length - 1);
      for (let i = 0; i < clampedLine; i++) {
        offset += lines[i].length + 1;
      }
      targetCharIdx = offset;
    }

    if (targetCharIdx >= 0) {
      const lineNum = text.slice(0, targetCharIdx).split('\n').length;
      const lineHeight = 24; // leading-6 = 24px
      ta.focus();
      const selLen = jumpTarget.headingText ? Math.min(jumpTarget.headingText.length, 80) : 0;
      ta.setSelectionRange(targetCharIdx, targetCharIdx + selLen);
      const nextScrollTop = Math.max(0, (lineNum - 3) * lineHeight);
      ta.scrollTop = nextScrollTop;
      if (gutterRef.current) {
        gutterRef.current.scrollTop = nextScrollTop;
      }
    }
  }, [jumpTarget]);

  // Apply text updates either to Full Document (mapping back to dirty sections) or Focused Section
  const applyEditorTextUpdate = useCallback(
    (nextText: string) => {
      if (editorMode === 'full') {
        const mapped = splitFullDocumentToSections(nextText, sections);
        mapped.forEach(({ id, content }) => {
          const existing = sections.find((s) => s.id === id);
          if (existing && existing.content_markdown !== content) {
            updateSectionContent(id, content, true);
          }
        });
      } else if (activeSection) {
        updateSectionContent(activeSection.id, nextText, true);
      }
    },
    [editorMode, sections, activeSection, updateSectionContent]
  );

  // Sync activeSectionId when clicking inside Full Document mode
  const syncActiveSectionFromCursor = useCallback(
    (cursorPos: number) => {
      if (editorMode !== 'full' || sections.length <= 1) return;
      let offset = 0;
      for (let i = 0; i < sections.length; i++) {
        const len = (sections[i].content_markdown || '').length;
        const end = offset + len + (i < sections.length - 1 ? 2 : 0);
        if (cursorPos <= end || i === sections.length - 1) {
          if (sections[i].id !== activeSectionId) {
            setActiveSectionId(sections[i].id);
          }
          break;
        }
        offset = end;
      }
    },
    [editorMode, sections, activeSectionId, setActiveSectionId]
  );

  const handleContentChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    applyEditorTextUpdate(val);

    const cursor = e.target.selectionStart;
    syncActiveSectionFromCursor(cursor);

    // Live SlashMenu detection (H-15):
    // Only open when '/' is at start of line or immediately after whitespace (NEVER on https:// or paths)
    const beforeCursor = val.slice(0, cursor);
    const slashMatch = beforeCursor.match(/(?:^|\s)\/([a-zA-Z0-9_-]*)$/);
    if (slashMatch && textareaRef.current) {
      const queryStr = slashMatch[1] || '';
      const tokenStart = cursor - queryStr.length - 1;
      const coords = getTextareaCaretCoords(textareaRef.current, cursor);
      setSlashQuery(queryStr);
      setSlashStartIdx(tokenStart);
      setSlashPos({ top: coords.top + 24, left: coords.left });
      setShowSlashMenu(true);
    } else {
      setShowSlashMenu(false);
      setSlashQuery('');
      setSlashStartIdx(-1);
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveNow();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      wrapSelection('**', '**', 'bold text');
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      wrapSelection('*', '*', 'italic text');
    }
  };

  const handleSelectionChange = (e?: React.MouseEvent<HTMLTextAreaElement>) => {
    const ta = textareaRef.current;
    if (!ta) return;

    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    syncActiveSectionFromCursor(start);

    const sel = ta.value.slice(start, end).trim();
    if (sel.length > 3) {
      setSelectedText(sel);
      setSelectionRange({ start, end });

      const containerRect = editorContainerRef.current?.getBoundingClientRect();
      if (containerRect) {
        setEditorBounds({
          left: containerRect.left,
          right: containerRect.right,
          top: containerRect.top,
          bottom: containerRect.bottom,
        });
      }

      // Dynamic caret/selection positioning clamped inside editor bounds (U-11)
      const caretCoords = getTextareaCaretCoords(ta, start);
      const posLeft = e ? e.clientX : caretCoords.left + 80;
      const posTop = caretCoords.top;
      setFloatingPos({ top: posTop, left: posLeft });
      setShowFloating(true);
    } else {
      setShowFloating(false);
    }
  };

  // Wrap currently selected text cleanly instead of destroying it (H-15)
  const wrapSelection = useCallback(
    (prefix: string, suffix: string, placeholder: string) => {
      const ta = textareaRef.current;
      if (!ta) return;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const currentVal = ta.value;
      const selected = currentVal.slice(start, end);
      const inner = selected.length > 0 ? selected : placeholder;
      const wrapped = `${prefix}${inner}${suffix}`;
      const newContent = currentVal.slice(0, start) + wrapped + currentVal.slice(end);
      applyEditorTextUpdate(newContent);

      window.setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          const nextStart = start + prefix.length;
          const nextEnd = nextStart + inner.length;
          textareaRef.current.setSelectionRange(nextStart, nextEnd);
        }
      }, 20);
    },
    [applyEditorTextUpdate]
  );

  // Insert block at cursor (replacing entire /query token when invoked from SlashMenu)
  const insertAtCursor = useCallback(
    (insertion: string, replaceSlashToken = false) => {
      const ta = textareaRef.current;
      if (!ta) return;
      const currentVal = ta.value;
      const end = ta.selectionEnd;
      const start =
        replaceSlashToken && slashStartIdx >= 0 && slashStartIdx <= ta.selectionStart
          ? slashStartIdx
          : ta.selectionStart;

      const before = currentVal.slice(0, start);
      const after = currentVal.slice(end);
      const newContent = before + insertion + after;
      const nextCursor = before.length + insertion.length;
      applyEditorTextUpdate(newContent);
      setShowSlashMenu(false);
      setSlashQuery('');
      setSlashStartIdx(-1);

      window.setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(nextCursor, nextCursor);
        }
      }, 20);
    },
    [applyEditorTextUpdate, slashStartIdx]
  );

  const handleInsertMath = useCallback(
    () =>
      insertAtCursor(
        '\n$$\n\\mathcal{L}_{total} = \\alpha \\mathcal{L}_{CE} + \\beta \\mathcal{L}_{RAG}\n$$\n',
        showSlashMenu
      ),
    [insertAtCursor, showSlashMenu]
  );

  const handleInsertEquation = useCallback(
    () =>
      insertAtCursor(
        '\n\\begin{equation}\n\\mathcal{S}(q, d) = \\lambda \\cdot \\text{Sim}_{\\text{dense}}(q, d) + (1 - \\lambda) \\cdot \\text{Score}_{\\text{BM25}}(q, d)\n\\end{equation}\n',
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

  const handleInsertCitationKey = useCallback(
    (bibtexKey: string) => insertAtCursor(`\\cite{${bibtexKey}} `, showSlashMenu),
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

  const handleInsertFigure = useCallback(
    () =>
      insertAtCursor(
        '\n\\begin{figure}[t]\n  \\centering\n  \\includegraphics[width=0.9\\linewidth]{figures/architecture.png}\n  \\caption{System architecture overview.}\n  \\label{fig:architecture}\n\\end{figure}\n',
        showSlashMenu
      ),
    [insertAtCursor, showSlashMenu]
  );

  // Real Floating AI Toolbar wired to live WebSocket + Inline Diff (C-12, ADR-05)
  const handleAiAction = async (promptType: FloatingPromptType) => {
    if (!currentProject || !selectedText.trim()) return;
    setAiError(null);

    if (promptType === 'evidence') {
      setZone3Tab('copilot');
      setCopilotPrefill({
        prompt: selectedText,
        mode: 'citation',
        autoRun: true,
      });
      setShowFloating(false);
      return;
    }

    const modeLabels: Record<'polish' | 'condense' | 'expand', string> = {
      polish: 'Polish Tone',
      condense: 'Condense',
      expand: 'Expand',
    };

    setIsAiLoading(true);
    setAiStatusText(`Running ${modeLabels[promptType]}…`);
    try {
      const replacement = await runStudioCopilotWs(
        currentProject.id,
        promptType,
        selectedText,
        currentProject.primary_domain || 'it',
        (status) => setAiStatusText(status)
      );

      if (!replacement.trim()) {
        throw new Error('AI Copilot returned an empty suggestion.');
      }

      // Present Inline AI Diff card (Accept / Discard) — NEVER blindly overwrite!
      setPendingAiDiff({
        sectionId: activeSection?.id || '',
        original: selectedText,
        replacement: replacement.trim(),
        mode: modeLabels[promptType],
        selectionStart: selectionRange.start,
        selectionEnd: selectionRange.end,
      });
      setShowFloating(false);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI Copilot request failed.');
    } finally {
      setIsAiLoading(false);
      setAiStatusText('Refining with LLM…');
    }
  };

  const [acceptingDiff, setAcceptingDiff] = useState<boolean>(false);

  const handleAcceptAiDiff = async () => {
    if (!pendingAiDiff || acceptingDiff) return;
    setAcceptingDiff(true);

    const targetSection =
      sections.find((s) => s.id === pendingAiDiff.sectionId) || activeSection;

    // Auto-snapshot SectionVersion BEFORE applying AI Diff so researcher can always rollback (Spec §3.5)
    if (targetSection) {
      try {
        await apiCreateSectionVersion(targetSection.id, {
          content_markdown: targetSection.content_markdown || '',
          change_summary: `Trước khi đồng ý sửa: ${pendingAiDiff.mode}`,
          source: 'ai_diff',
        });
        const refreshed = await apiListSectionVersions(targetSection.id);
        setSectionVersions(targetSection.id, Array.isArray(refreshed) ? refreshed : []);
      } catch (err) {
        console.warn('SectionVersion snapshot warning:', err);
      }
    }

    // Apply diff cleanly to the target section (works for both Full Document and Focus Section)
    if (
      targetSection &&
      pendingAiDiff.original &&
      (targetSection.content_markdown || '').includes(pendingAiDiff.original)
    ) {
      const nextSectionText = (targetSection.content_markdown || '').replace(
        pendingAiDiff.original,
        pendingAiDiff.replacement
      );
      updateSectionContent(targetSection.id, nextSectionText, true);
    } else {
      const currentText = displayedContent;
      let nextText = currentText;

      if (
        pendingAiDiff.selectionStart !== undefined &&
        pendingAiDiff.selectionEnd !== undefined &&
        currentText.slice(pendingAiDiff.selectionStart, pendingAiDiff.selectionEnd).trim() ===
          pendingAiDiff.original.trim()
      ) {
        nextText =
          currentText.slice(0, pendingAiDiff.selectionStart) +
          pendingAiDiff.replacement +
          currentText.slice(pendingAiDiff.selectionEnd);
      } else if (pendingAiDiff.original && currentText.includes(pendingAiDiff.original)) {
        nextText = currentText.replace(pendingAiDiff.original, pendingAiDiff.replacement);
      } else if (targetSection) {
        updateSectionContent(
          targetSection.id,
          `${targetSection.content_markdown || ''}\n\n${pendingAiDiff.replacement}`,
          true
        );
        setPendingAiDiff(null);
        setAcceptingDiff(false);
        setEditorNotice('✓ Đã cập nhật văn bản và tự động lưu bản sao lưu phiên bản cũ.');
        window.setTimeout(() => setEditorNotice(null), 4000);
        return;
      } else {
        nextText = `${currentText}\n\n${pendingAiDiff.replacement}`;
      }

      applyEditorTextUpdate(nextText);
    }

    setPendingAiDiff(null);
    setAcceptingDiff(false);
    setEditorNotice('✓ Đã cập nhật văn bản và tự động lưu bản sao lưu phiên bản cũ.');
    window.setTimeout(() => setEditorNotice(null), 4000);
  };

  // Deduplicated multi-citation parsing with useMemo + Map (fixes M-10 & 600-citation freeze!)
  const citationSummary = useMemo(() => {
    const refSet = new Set(references.map((r) => r.bibtex_key));
    const counts = new Map<string, number>();

    for (const match of displayedContent.matchAll(/\\cite\{([^}]+)\}/g)) {
      const keys = match[1]
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean);
      for (const key of keys) {
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }

    return Array.from(counts.entries()).map(([key, count]) => ({
      key,
      count,
      isInBibliography: refSet.has(key),
    }));
  }, [displayedContent, references]);

  const handleCitationClick = useCallback(
    (key: string) => {
      const matchedRef = references.find((r) => r.bibtex_key === key);
      const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const sentenceMatch = displayedContent.match(
        new RegExp(`[^.!?\\n]*\\\\cite\\{[^}]*${escapedKey}[^}]*\\}[^.!?\\n]*`)
      );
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
    },
    [references, displayedContent, currentProject?.primary_domain, setActiveCitation]
  );

  const wordCount = useMemo(
    () => displayedContent.trim().split(/\s+/).filter(Boolean).length,
    [displayedContent]
  );
  const readingTime = Math.max(1, Math.ceil(wordCount / 200));

  const fallbackPreviewMarkdown = useMemo(
    () => (showFallbackSplit ? prepareAcademicMarkdown(displayedContent) : ''),
    [showFallbackSplit, displayedContent]
  );

  const handleToolbarCiteClick = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    const coords = getTextareaCaretCoords(ta, ta.selectionStart);
    setSlashQuery('cite');
    setSlashStartIdx(-1);
    setSlashPos({ top: coords.top + 24, left: coords.left });
    setShowSlashMenu(true);
  };

  return (
    <div
      ref={editorContainerRef}
      className="relative flex h-full flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {/* Clean Zone 2 Toolbar (ADR-02 + ADR-03 + U-10: no section dropdown, always-visible word count & Save) */}
      <div className="z-10 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2">
        {/* Left: Full Document / Focus Section Scope Switcher + Formatting Tools */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Document scope mode"
            className="inline-flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
          >
            <button
              type="button"
              onClick={() => {
                setEditorMode('full');
                setDropbarOpen(false);
              }}
              aria-pressed={editorMode === 'full'}
              className={[
                'inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                editorMode === 'full'
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] font-semibold shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              ].join(' ')}
            >
              <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Full Document</span>
            </button>
            <button
              type="button"
              onClick={() => setEditorMode('focus')}
              aria-pressed={editorMode === 'focus'}
              className={[
                'inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                editorMode === 'focus'
                  ? 'bg-[var(--primary)] text-[var(--on-primary)] font-semibold shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
              ].join(' ')}
            >
              <Target className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Focus Section</span>
            </button>
          </div>

          <div
            role="toolbar"
            aria-label="Formatting tools"
            className="flex items-center gap-0.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-0.5"
          >
            <button
              type="button"
              onClick={() => wrapSelection('**', '**', 'bold text')}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title="Bold selected text (Ctrl+B)"
              aria-label="Bold selected text"
            >
              <Bold className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => wrapSelection('*', '*', 'italic text')}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title="Italic selected text (Ctrl+I)"
              aria-label="Italic selected text"
            >
              <Italic className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => insertAtCursor('\n### Subsection Title\n')}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              title="Insert Subsection Heading"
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
              onClick={handleToolbarCiteClick}
              className="rounded-[var(--radius-sm)] p-1.5 text-[var(--accent-citation)] hover:bg-[var(--bg-surface)] transition-colors cursor-pointer"
              title="Cite Paper (/cite)"
              aria-label="Insert citation from project bibliography"
            >
              <Bookmark className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Right: Fallback Split Live KaTeX (ONLY when Zone 3 closed) + Word Count + Save (U-10) */}
        <div className="flex items-center gap-2 text-xs">
          {!isZone3Open && (
            <button
              type="button"
              onClick={() => setFallbackSplit((v) => !v)}
              aria-pressed={fallbackSplit}
              className={[
                'inline-flex items-center gap-1.5 rounded-[var(--radius-md)] border px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                fallbackSplit
                  ? 'border-[var(--secondary)] bg-[var(--primary-fixed)] text-[var(--secondary)] font-semibold'
                  : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]',
              ].join(' ')}
              title="Toggle Split Live KaTeX Preview inside Zone 2"
            >
              <Columns2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Split Live KaTeX</span>
            </button>
          )}

          <span className="font-mono text-[11px] text-[var(--text-secondary)] whitespace-nowrap">
            {wordCount.toLocaleString()}w
            <span className="hidden sm:inline"> · {readingTime}m read</span>
          </span>

          {/* Version History / SectionVersion Rollback Popover (Spec §3.5) */}
          <div ref={versionPopoverRef} className="relative">
            <button
              type="button"
              onClick={handleToggleVersionMenu}
              disabled={!activeSection}
              aria-expanded={versionMenuOpen}
              aria-haspopup="dialog"
              title="Lịch sử phiên bản & Khôi phục bản thảo trước đó"
              className={[
                'inline-flex items-center gap-1 rounded-[var(--radius-sm)] border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50',
                versionMenuOpen
                  ? 'border-[var(--secondary)] bg-[var(--primary-fixed)] text-[var(--secondary)]'
                  : 'border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-canvas)]',
              ].join(' ')}
            >
              <History className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="hidden xl:inline">Lịch sử phiên bản</span>
              <span className="xl:hidden">Phiên bản</span>
            </button>

            {versionMenuOpen && activeSection && (
              <div
                role="dialog"
                aria-label="Lịch sử phiên bản phần hiện tại"
                className="absolute right-0 top-full z-40 mt-1.5 w-80 max-w-[90vw] rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs shadow-xl"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] pb-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--text-primary)]">
                      Lịch sử phiên bản
                    </div>
                    <div className="truncate text-[10px] text-[var(--text-secondary)]">
                      {activeSection.title}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={versionActionBusyId !== null}
                    onClick={handleManualSnapshot}
                    className="h-6 px-2 text-[10px]"
                  >
                    {versionActionBusyId === 'manual-create' ? 'Đang lưu…' : '+ Lưu mốc'}
                  </Button>
                </div>

                {versionError && (
                  <div
                    role="alert"
                    className="mt-2 rounded bg-[var(--status-danger-bg)] px-2 py-1.5 text-[11px] text-[var(--status-danger)]"
                  >
                    {versionError}
                  </div>
                )}

                <div className="mt-2 max-h-60 space-y-1.5 overflow-y-auto pr-0.5">
                  {loadingVersions ? (
                    <div className="flex items-center justify-center gap-2 py-6 text-[11px] text-[var(--text-secondary)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--secondary)]" />
                      <span>Đang tải các phiên bản đã lưu…</span>
                    </div>
                  ) : activeSectionVersions.length === 0 ? (
                    <div className="rounded border border-dashed border-[var(--border-default)] bg-[var(--bg-subtle)]/50 px-3 py-4 text-center text-[11px] text-[var(--text-secondary)]">
                      Chưa có phiên bản nào được lưu. Hệ thống sẽ tự động tạo bản sao lưu mỗi khi
                      bạn bấm <b>Đồng ý sửa</b> hoặc bấm <b>+ Lưu mốc</b>.
                    </div>
                  ) : (
                    activeSectionVersions.map((ver) => {
                      const restoring = versionActionBusyId === ver.id;
                      return (
                        <div
                          key={ver.id}
                          className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <Badge variant="secondary" size="sm" className="font-mono text-[10px]">
                                v{ver.version_number}
                              </Badge>
                              <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                                {formatVersionSource(ver.source)}
                              </span>
                            </div>
                            <button
                              type="button"
                              disabled={versionActionBusyId !== null}
                              onClick={() => handleRollbackVersion(ver)}
                              className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--secondary)]/40 bg-[var(--primary-fixed)] px-2 py-0.5 text-[10px] font-semibold text-[var(--secondary)] hover:opacity-90 disabled:opacity-50 cursor-pointer"
                            >
                              {restoring ? (
                                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                              ) : (
                                <RotateCcw className="h-2.5 w-2.5" />
                              )}
                              <span>{restoring ? 'Đang khôi phục…' : 'Khôi phục'}</span>
                            </button>
                          </div>
                          {ver.change_summary && (
                            <div className="line-clamp-2 text-[11px] text-[var(--text-primary)]">
                              {ver.change_summary}
                            </div>
                          )}
                          <div className="font-mono text-[10px] text-[var(--text-secondary)]">
                            {formatVersionTime(ver.created_at)}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => saveNow()}
            disabled={isSaving}
            title="Save changes now (Ctrl+S)"
            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-canvas)] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSaving ? (
              <Loader2 className="h-3 w-3 animate-spin text-[var(--status-warning)]" aria-hidden="true" />
            ) : saveError ? (
              <AlertCircle className="h-3 w-3 text-[var(--status-danger)]" aria-hidden="true" />
            ) : (
              <Save className="h-3 w-3 text-[var(--secondary)]" aria-hidden="true" />
            )}
            <span>{isSaving ? 'Saving' : hasUnsavedChanges ? 'Save*' : 'Save'}</span>
          </button>
        </div>
      </div>

      {/* Focus Section Full-Width Dropbar (ONLY visible in Focus Section mode — ADR-02) */}
      {editorMode === 'focus' && (
        <div className="relative z-20 shrink-0 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/70">
          <button
            type="button"
            onClick={() => setDropbarOpen((v) => !v)}
            aria-expanded={dropbarOpen}
            className="flex w-full items-center justify-between px-4 py-2 text-left text-xs transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <div className="flex min-w-0 items-center gap-2">
              <Badge variant="secondary" size="sm" className="font-mono text-[10px]">
                {activeSection?.slug ? `${activeSection.slug}.tex` : 'section.tex'}
              </Badge>
              <span className="truncate font-semibold text-[var(--text-primary)]">
                {activeSection?.title || 'Select Section'}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-[11px] text-[var(--text-secondary)]">
              <span className="font-mono">{activeSection?.word_count || 0} words</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${dropbarOpen ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </div>
          </button>

          {dropbarOpen && (
            <div className="absolute left-0 right-0 top-full max-h-64 overflow-y-auto border-b border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xl divide-y divide-[var(--border-default)]">
              {sections.map((sec) => {
                const isCurr = sec.id === activeSection?.id;
                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => {
                      setActiveSectionId(sec.id);
                      setDropbarOpen(false);
                    }}
                    className={[
                      'flex w-full items-center justify-between px-4 py-2 text-left text-xs transition-colors cursor-pointer',
                      isCurr
                        ? 'bg-[var(--primary-fixed)] font-semibold text-[var(--secondary)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]',
                    ].join(' ')}
                  >
                    <span className="truncate">{sec.title}</span>
                    <span className="ml-3 shrink-0 font-mono text-[11px] text-[var(--text-secondary)]">
                      {sec.slug}.tex · {sec.word_count || 0}w
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Deduplicated Citations Quick Bar (fixes M-10 multi-citation & 600-citation freeze) */}
      {citationSummary.length > 0 && (
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/60 px-3.5 py-1.5 text-[11px]">
          <span className="flex shrink-0 items-center gap-1 font-medium text-[var(--text-secondary)] whitespace-nowrap">
            <Bookmark
              className="h-3 w-3 text-[var(--accent-citation)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Citations ({citationSummary.length}):
          </span>
          <div className="flex items-center gap-1.5">
            {citationSummary.map(({ key, count, isInBibliography }) => (
              <button
                key={key}
                type="button"
                onClick={() => handleCitationClick(key)}
                className={[
                  'shrink-0 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors hover:underline cursor-pointer',
                  isInBibliography
                    ? 'border-[var(--accent-citation)]/35 bg-[var(--accent-citation-bg)] text-[var(--accent-citation)] hover:border-[var(--accent-citation)]'
                    : 'border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)] text-[var(--status-warning)]',
                ].join(' ')}
                title={
                  isInBibliography
                    ? `Verify \\cite{${key}} in Zone 3 PDF Verifier`
                    : `Warning: "${key}" not found in project Bibliography`
                }
              >
                {!isInBibliography ? '! ' : ''}
                {`\\cite{${key}}`}
                {count > 1 ? ` ×${count}` : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Proactive Verifier AI (2-tier) Grounding Strip & Claim Badges (Spec §3.4 & mockup_3) */}
      {(displayedContent.trim().length > 0 || claimBadges.length > 0 || isVerifyingClaims) && (
        <div
          aria-label="Trợ lý kiểm tra độ tin cậy tự động"
          className="shrink-0 border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/45 px-3.5 py-1.5 text-[11px] space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                {isVerifyingClaims ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--secondary)]" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-success)]" aria-hidden="true" />
                )}
                <span>Kiểm tra độ tin cậy</span>
              </span>

              {isVerifyingClaims ? (
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Đang đối chiếu câu khẳng định với tài liệu gốc…
                </span>
              ) : claimBadges.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1">
                  {claimCounts.verified > 0 && (
                    <Badge variant="success" size="sm">
                      ✓ Đã xác thực ({claimCounts.verified})
                    </Badge>
                  )}
                  {claimCounts.needs_citation > 0 && (
                    <Badge variant="warning" size="sm">
                      ! Cần nguồn ({claimCounts.needs_citation})
                    </Badge>
                  )}
                  {claimCounts.weak_support > 0 && (
                    <Badge variant="warning" size="sm">
                      ⚠ Hỗ trợ yếu ({claimCounts.weak_support})
                    </Badge>
                  )}
                  {claimCounts.contradicted > 0 && (
                    <Badge variant="danger" size="sm">
                      ✕ Mâu thuẫn ({claimCounts.contradicted})
                    </Badge>
                  )}
                  {verifyTier && (
                    <span className="font-mono text-[10px] text-[var(--text-secondary)]">
                      · {verifyTier === 'tier2' ? 'Tầng 2 (Chuyên sâu)' : 'Tầng 1 (Nhanh)'}
                      {verifyElapsedMs !== null ? ` ${Math.round(verifyElapsedMs)}ms` : ''}
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Tự động quét sau khi lưu (2 giây)
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isVerifyingClaims || !currentProject}
                onClick={() => void runProactiveVerify('tier1')}
                title="Quét nhanh Tầng 1 (<0.5s, không dùng LLM)"
                className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span>Quét nhanh</span>
              </button>

              <button
                type="button"
                disabled={isVerifyingClaims || !currentProject}
                onClick={() => void runProactiveVerify('tier2')}
                title="Kiểm tra chuyên sâu bằng LLM (Tầng 2) để phát hiện mâu thuẫn ngữ nghĩa"
                className={[
                  'inline-flex items-center gap-1 rounded-[var(--radius-sm)] border px-2 py-0.5 text-[10px] font-semibold transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap',
                  claimCounts.contradicted > 0 || claimCounts.weak_support > 0
                    ? 'border-[var(--status-danger)]/45 bg-[var(--status-danger-bg)] text-[var(--status-danger)] hover:opacity-90'
                    : 'border-[var(--secondary)]/45 bg-[var(--primary-fixed)] text-[var(--secondary)] hover:opacity-90',
                ].join(' ')}
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                <span>Kiểm tra chuyên sâu (Tầng 2)</span>
              </button>

              {claimBadges.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowAllClaimDetails((v) => !v)}
                  className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap"
                >
                  <span>{showAllClaimDetails ? 'Thu gọn' : 'Chi tiết'}</span>
                  {showAllClaimDetails ? (
                    <ChevronUp className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3 w-3" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          </div>

          {verifyError && (
            <div className="flex items-center justify-between gap-2 rounded bg-[var(--status-danger-bg)] px-2 py-1 text-[11px] text-[var(--status-danger)]">
              <span>{verifyError}</span>
              <button
                type="button"
                onClick={() => setVerifyError(null)}
                aria-label="Đóng thông báo lỗi kiểm tra"
                className="cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Clickable Claim Badges Row — 1 click jumps Zone 3 to PDF Verifier with bbox highlight */}
          {claimBadges.length > 0 && (
            <div
              className={
                showAllClaimDetails
                  ? 'max-h-40 space-y-1.5 overflow-y-auto pt-0.5'
                  : 'flex items-center gap-1.5 overflow-x-auto pb-0.5'
              }
            >
              {claimBadges.map((badge, idx) => {
                const meta = CLAIM_STATUS_META[badge.status] || CLAIM_STATUS_META.needs_citation;
                const displayLabel = badge.label_vi || `${meta.symbol} ${meta.label}`;
                const hasPdf = Boolean(badge.doc_name);
                const shortClaim =
                  badge.claim_text.length > 52
                    ? `${badge.claim_text.slice(0, 52)}…`
                    : badge.claim_text;

                if (showAllClaimDetails) {
                  return (
                    <button
                      key={`${badge.claim_index ?? idx}-${badge.status}`}
                      type="button"
                      onClick={() => handleClaimBadgeClick(badge)}
                      className="flex w-full items-start justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left transition-colors hover:border-[var(--secondary)] cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={meta.badgeVariant} size="sm">
                            {displayLabel}
                          </Badge>
                          {badge.doc_name && (
                            <span className="truncate font-mono text-[10px] text-[var(--secondary)]">
                              {badge.doc_name}
                              {badge.page ? ` · Trang ${badge.page}` : ''}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] leading-snug text-[var(--text-primary)]">
                          “{badge.claim_text}”
                        </p>
                        {(badge.reason || badge.explanation) && (
                          <p className="text-[10px] text-[var(--text-secondary)]">
                            {badge.reason || badge.explanation}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 text-[10px] font-semibold text-[var(--secondary)]">
                        {hasPdf ? 'Xem trang PDF →' : 'Tìm nguồn →'}
                      </span>
                    </button>
                  );
                }

                return (
                  <button
                    key={`${badge.claim_index ?? idx}-${badge.status}`}
                    type="button"
                    onClick={() => handleClaimBadgeClick(badge)}
                    title={
                      hasPdf
                        ? `${displayLabel} — Bấm để mở ${badge.doc_name}${
                            badge.page ? ` (Trang ${badge.page})` : ''
                          } trong PDF Verifier\n"${badge.claim_text}"`
                        : `${displayLabel} — Bấm để tìm tài liệu hỗ trợ cho câu này\n"${badge.claim_text}"`
                    }
                    className={[
                      'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap',
                      meta.chipClass,
                    ].join(' ')}
                  >
                    <span className="font-semibold">{displayLabel}</span>
                    <span className="max-w-[180px] truncate opacity-85">“{shortClaim}”</span>
                    {badge.page && hasPdf && (
                      <span className="font-mono text-[10px] opacity-80">Tr.{badge.page}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Friendly Editor Notice (Rollback / Version Snapshot Saved) */}
      {editorNotice && (
        <div
          role="status"
          className="mx-3 mt-2 flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--status-success)]/35 bg-[var(--status-success-bg)] px-3 py-1.5 text-xs text-[var(--status-success)]"
        >
          <span>{editorNotice}</span>
          <button
            type="button"
            onClick={() => setEditorNotice(null)}
            className="rounded p-0.5 hover:bg-[var(--bg-surface)] cursor-pointer"
            aria-label="Đóng thông báo"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* AI Copilot Error Alert (if WS failed) */}
      {aiError && (
        <div
          role="alert"
          className="mx-3 mt-2 flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
        >
          <span className="flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{aiError}</span>
          </span>
          <button
            type="button"
            onClick={() => setAiError(null)}
            className="rounded p-0.5 hover:bg-[var(--bg-surface)] cursor-pointer"
            aria-label="Dismiss AI error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Main Editor Body: Clean 1-Column Source with Line Numbers (or Fallback Split when Zone 3 closed) */}
      <div
        className={[
          'flex-1 min-h-0 overflow-hidden',
          showFallbackSplit
            ? 'grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-default)]'
            : 'flex flex-col',
        ].join(' ')}
      >
        {/* Source Column */}
        <div className="flex flex-1 min-h-0 flex-col bg-[var(--bg-surface)]">
          <div className="flex flex-1 min-h-0 overflow-hidden">
            {/* Synchronized Line Numbers Gutter */}
            <div
              ref={gutterRef}
              aria-hidden="true"
              className="w-11 shrink-0 overflow-hidden border-r border-[var(--border-default)] bg-[var(--bg-subtle)]/50 py-3 pr-2.5 text-right font-mono text-xs leading-6 text-[var(--text-secondary)]/70 select-none"
            >
              {Array.from({ length: lineCount }, (_, i) => (
                <div key={i + 1}>{i + 1}</div>
              ))}
            </div>

            {/* Source Textarea */}
            <textarea
              ref={textareaRef}
              value={displayedContent}
              onChange={handleContentChange}
              onKeyDown={handleTextareaKeyDown}
              onMouseUp={(e) => handleSelectionChange(e)}
              onKeyUp={() => handleSelectionChange()}
              onScroll={(e) => {
                if (gutterRef.current) {
                  gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                }
              }}
              aria-label="Academic manuscript Markdown and LaTeX source editor"
              placeholder="Write your manuscript here. Type '/' at the start of a word for math, tables, citations, figures, or algorithms..."
              className="h-full w-full flex-1 resize-none bg-transparent px-4 py-3 font-mono text-[13px] leading-6 text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/65 focus:outline-none"
              spellCheck={false}
            />
          </div>

          {/* Non-IT Inline AI Diff Card (Đồng ý sửa (Accept) / Giữ nguyên (Discard) + Auto-Snapshot) */}
          {pendingAiDiff && (
            <div
              role="region"
              aria-label="Đề xuất chỉnh sửa từ AI"
              className="mx-3 mb-3 shrink-0 rounded-[var(--radius-md)] border border-[var(--secondary)]/45 bg-[var(--bg-canvas)] p-3 text-xs shadow-lg space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-[var(--secondary)]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Đề xuất chỉnh sửa — {pendingAiDiff.mode}
                  {pendingAiDiff.sectionTitle ? ` (${pendingAiDiff.sectionTitle})` : ''}
                </span>
                <span className="text-[10px] text-[var(--text-secondary)]">
                  Tự động lưu bản sao lưu phiên bản trước khi áp dụng
                </span>
              </div>

              {pendingAiDiff.reason && (
                <div className="rounded bg-[var(--primary-fixed)]/60 px-2.5 py-1 text-[11px] text-[var(--secondary)]">
                  Lý do gợi ý: {pendingAiDiff.reason}
                </div>
              )}

              <div className="max-h-40 overflow-y-auto rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] leading-relaxed space-y-1.5">
                {pendingAiDiff.original && (
                  <div className="rounded bg-[var(--status-danger-bg)]/60 px-2 py-1 text-[var(--status-danger)] line-through whitespace-pre-wrap">
                    - {pendingAiDiff.original}
                  </div>
                )}
                <div className="rounded bg-[var(--status-success-bg)]/60 px-2 py-1 text-[var(--status-success)] whitespace-pre-wrap">
                  + {pendingAiDiff.replacement}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={acceptingDiff}
                  onClick={() => setPendingAiDiff(null)}
                  leftIcon={<X className="h-3.5 w-3.5" />}
                  className="h-7 text-xs"
                >
                  Giữ nguyên (Discard)
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={acceptingDiff}
                  onClick={() => void handleAcceptAiDiff()}
                  leftIcon={
                    acceptingDiff ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )
                  }
                  className="h-7 text-xs"
                >
                  {acceptingDiff ? 'Đang lưu & áp dụng…' : 'Đồng ý sửa (Accept)'}
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Fallback Live KaTeX Preview inside Zone 2 (ONLY when Zone 3 is closed & toggled ON) */}
        {showFallbackSplit && (
          <div
            className="flex-1 min-h-0 overflow-y-auto bg-[var(--bg-canvas)] p-6 text-[var(--text-primary)]"
            aria-label="Fallback Live KaTeX Preview"
          >
            <div className="mb-3 flex items-center justify-between border-b border-[var(--border-default)] pb-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--secondary)]">
                Live KaTeX Preview (Fallback Split)
              </span>
              <span className="font-mono text-[10px] text-[var(--status-success)]">
                0% Server CPU
              </span>
            </div>
            <div
              className={[
                'prose max-w-none font-serif text-sm text-[var(--text-primary)]',
                '[&_h1]:font-serif [&_h1]:text-[var(--text-primary)]',
                '[&_h2]:font-serif [&_h2]:text-[var(--text-primary)] [&_h2]:border-b [&_h2]:border-[var(--border-default)] [&_h2]:pb-1',
                '[&_h3]:font-sans [&_h3]:text-[var(--text-primary)]',
                '[&_p]:text-[var(--text-primary)] [&_li]:text-[var(--text-primary)]',
                '[&_table]:border [&_table]:border-[var(--border-default)]',
                '[&_th]:bg-[var(--bg-subtle)] [&_th]:text-[var(--text-primary)]',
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
                      return (
                        <button
                          type="button"
                          onClick={() => handleCitationClick(key)}
                          className="mx-0.5 inline-flex items-center rounded bg-[var(--accent-citation-bg)] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-citation)] hover:underline cursor-pointer"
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
                {fallbackPreviewMarkdown || '*Start writing to see live KaTeX preview...*'}
              </ReactMarkdown>
            </div>
          </div>
        )}
      </div>

      {/* Slash Command Overlay */}
      <SlashMenu
        isOpen={showSlashMenu}
        query={slashQuery}
        position={slashPos}
        references={references}
        onClose={() => {
          setShowSlashMenu(false);
          setSlashQuery('');
          setSlashStartIdx(-1);
        }}
        onInsertMath={handleInsertMath}
        onInsertEquation={handleInsertEquation}
        onInsertTable={handleInsertTable}
        onInsertCitationKey={handleInsertCitationKey}
        onOpenBibtexTab={() => setZone3Tab('bibtex')}
        onInsertAlgorithm={handleInsertAlgorithm}
        onInsertFigure={handleInsertFigure}
      />

      {/* Floating AI Toolbar dynamically positioned near selection */}
      <FloatingAIToolbar
        isVisible={showFloating}
        position={floatingPos}
        bounds={editorBounds}
        selectedText={selectedText}
        onApplyPrompt={handleAiAction}
        onClose={() => setShowFloating(false)}
        isLoading={isAiLoading}
        loadingLabel={aiStatusText}
      />
    </div>
  );
};
