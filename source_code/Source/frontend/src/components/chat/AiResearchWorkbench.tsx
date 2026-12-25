'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  GitMerge,
  Lightbulb,
  ListChecks,
  Loader2,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  ColumnStatSummary,
  DataAnalysisArtifact,
  LiteratureAnalyzeResponse,
  PaperBlueprintSection,
  PaperCard,
  PaperSection,
  Project,
  ResearchGapItem,
  StatisticalTestResult,
  WorkflowRun,
  WorkflowStepItem,
} from '@/types';
import {
  apiAnalyzeLiterature,
  apiApproveWorkflow,
  apiCreateWorkflow,
  apiGetProject,
  apiGetWorkflow,
  apiListDataArtifacts,
  apiListPaperCards,
  apiListProjects,
  apiListWorkflows,
  apiRunDataToPaper,
  extractApiError,
} from '@/services/api';
import { Badge, Button, Card, Skeleton } from '@/components/ui';
import { formatRelativeTime } from '@/lib/utils';

export type WorkbenchTab = 'literature' | 'data' | 'workflow';

const LAST_WORKFLOW_STORAGE_KEY = 'scistudio_last_workflow_run_id';
const MAX_DATA_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const DOMAIN_LABELS: Record<string, string> = {
  all: 'Tất cả lĩnh vực',
  it: 'Khoa học Máy tính',
  math: 'Toán học',
  physics: 'Vật lý',
  electronics: 'Điện tử & Viễn thông',
  medicine: 'Y học & Sức khỏe',
  economics: 'Kinh tế học',
  law: 'Luật học',
  agriculture: 'Nông nghiệp',
};

function getFriendlyDomain(domain?: string | null): string {
  if (!domain) return 'Chưa phân loại';
  const key = domain.toLowerCase().trim();
  return DOMAIN_LABELS[key] || domain;
}

function getFriendlyEngineLabel(engine?: string | null): string {
  if (!engine) return '';
  const low = engine.toLowerCase();
  if (low.includes('gemini') && low.includes('qwen')) return 'Song song Nội bộ + Đám mây';
  if (low.includes('gemini')) return 'Trợ lý Đám mây (Hybrid)';
  if (low.includes('qwen') || low.includes('local') || low.includes('ollama')) return 'Trợ lý Nội bộ (Bảo mật)';
  if (low.includes('deterministic') || low.includes('fallback')) return 'Tổng hợp cấu trúc nhanh';
  return engine;
}

function formatStatNumber(val: number | null | undefined, digits = 3): string {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const n = Number(val);
  if (Math.abs(n) >= 1000) return n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(digits).replace(/\.?0+$/, '');
}

function normalizeDescriptiveStats(
  raw: DataAnalysisArtifact['stats_json']['descriptive_stats']
): ColumnStatSummary[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  return Object.entries(raw).map(([col, summary]) => ({
    ...summary,
    column: summary.column || col,
  }));
}

function normalizeStatTests(stats?: DataAnalysisArtifact['stats_json']): StatisticalTestResult[] {
  if (!stats) return [];
  if (Array.isArray(stats.tests) && stats.tests.length > 0) {
    return stats.tests;
  }
  if (stats.p_values && typeof stats.p_values === 'object') {
    return Object.entries(stats.p_values).map(([name, pVal]) => ({
      test_name: name,
      p_value: pVal,
      significant: typeof pVal === 'number' ? pVal < 0.05 : undefined,
    }));
  }
  return [];
}

function normalizeChartDataUrl(chartBase64?: string | null): string | null {
  if (!chartBase64 || !chartBase64.trim()) return null;
  const trimmed = chartBase64.trim();
  if (trimmed.startsWith('data:image/')) return trimmed;
  return `data:image/png;base64,${trimmed}`;
}

function getWorkflowStatusInfo(status: string, currentStep: number, totalSteps: number): {
  label: string;
  variant: 'default' | 'secondary' | 'success' | 'warning' | 'danger';
} {
  const safeTotal = Math.max(1, totalSteps || 3);
  const safeStep = Math.min(safeTotal, Math.max(1, currentStep || 1));
  switch (status) {
    case 'pending':
      return { label: 'Đang chờ khởi chạy', variant: 'default' };
    case 'running':
      return { label: `Đang thực hiện (Bước ${safeStep}/${safeTotal})`, variant: 'secondary' };
    case 'waiting_approval':
      return { label: 'Chờ duyệt', variant: 'warning' };
    case 'completed':
      return { label: 'Hoàn tất', variant: 'success' };
    case 'failed':
      return { label: 'Cần kiểm tra lại', variant: 'danger' };
    case 'cancelled':
      return { label: 'Đã hủy', variant: 'default' };
    default:
      return { label: status, variant: 'default' };
  }
}

function getSeverityBadge(severity?: string): {
  label: string;
  variant: 'danger' | 'warning' | 'secondary';
} {
  const low = (severity || '').toLowerCase();
  if (low === 'high' || low === 'cao') return { label: 'Ưu tiên cao', variant: 'danger' };
  if (low === 'medium' || low === 'trung bình') return { label: 'Đáng chú ý', variant: 'warning' };
  return { label: 'Gợi ý mở rộng', variant: 'secondary' };
}

interface Props {
  activeDomain: string;
  sessionId?: string;
  activeTab: WorkbenchTab;
  onTabChange: (tab: WorkbenchTab) => void;
  onReturnToChat?: () => void;
}

export default function AiResearchWorkbench({
  activeDomain,
  sessionId,
  activeTab,
  onTabChange,
  onReturnToChat,
}: Props) {
  // =========================================================================
  // SHARED PROJECTS STATE (for Data-to-Paper linking & Workflow HITL approval)
  // =========================================================================
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [targetProjectId, setTargetProjectId] = useState('');
  const [targetSections, setTargetSections] = useState<PaperSection[]>([]);
  const [loadingTargetSections, setLoadingTargetSections] = useState(false);

  useEffect(() => {
    let cancelled = false;
    apiListProjects()
      .then((list) => {
        if (cancelled) return;
        const safeList = Array.isArray(list) ? list : [];
        setProjects(safeList);
        if (safeList.length > 0) {
          const firstId = safeList[0].id;
          setTargetProjectId((prev) => prev || firstId);
          void apiGetProject(firstId)
            .then((detail) => {
              if (!cancelled) {
                setTargetSections(Array.isArray(detail.sections) ? detail.sections : []);
              }
            })
            .catch(() => {
              // Ignore section preload failure
            });
        }
      })
      .catch(() => {
        // Non-fatal if projects list temporarily unavailable
      })
      .finally(() => {
        if (!cancelled) setProjectsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // =========================================================================
  // TAB 1: LITERATURE & GAP AI STATE
  // =========================================================================
  const [paperCards, setPaperCards] = useState<PaperCard[]>([]);
  const [cardsLoading, setCardsLoading] = useState(true);
  const [cardsError, setCardsError] = useState<string | null>(null);
  const [filterByActiveDomain, setFilterByActiveDomain] = useState(false);
  const [cardSearch, setCardSearch] = useState('');
  const [selectedCardIds, setSelectedCardIds] = useState<string[]>([]);
  const [litTopic, setLitTopic] = useState('');
  const [analyzingLit, setAnalyzingLit] = useState(false);
  const [litError, setLitError] = useState<string | null>(null);
  const [litResult, setLitResult] = useState<LiteratureAnalyzeResponse | null>(null);
  const [expandedMatrixRow, setExpandedMatrixRow] = useState<number | null>(null);
  const [launchingFromLit, setLaunchingFromLit] = useState(false);

  const fetchPaperCards = useCallback(async () => {
    setCardsLoading(true);
    setCardsError(null);
    try {
      const domainParam =
        filterByActiveDomain && activeDomain && activeDomain !== 'all' ? activeDomain : undefined;
      const list = await apiListPaperCards(domainParam ? { domain: domainParam } : undefined);
      setPaperCards(Array.isArray(list) ? list : []);
    } catch (err) {
      setCardsError(extractApiError(err, 'Không thể tải danh sách Thẻ tóm tắt từ Thư viện.'));
    } finally {
      setCardsLoading(false);
    }
  }, [filterByActiveDomain, activeDomain]);

  useEffect(() => {
    let cancelled = false;
    const domainParam =
      filterByActiveDomain && activeDomain && activeDomain !== 'all' ? activeDomain : undefined;
    apiListPaperCards(domainParam ? { domain: domainParam } : undefined)
      .then((list) => {
        if (!cancelled) {
          setCardsError(null);
          setPaperCards(Array.isArray(list) ? list : []);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCardsError(extractApiError(err, 'Không thể tải danh sách Thẻ tóm tắt từ Thư viện.'));
        }
      })
      .finally(() => {
        if (!cancelled) setCardsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [filterByActiveDomain, activeDomain]);

  const filteredCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    if (!q) return paperCards;
    return paperCards.filter((card) => {
      const hay = [card.title, card.doc_name, card.authors, card.domain, card.method]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [paperCards, cardSearch]);

  const toggleCardSelection = useCallback((cardId: string) => {
    setSelectedCardIds((prev) =>
      prev.includes(cardId) ? prev.filter((id) => id !== cardId) : [...prev, cardId]
    );
  }, []);

  const handleSelectAllFiltered = useCallback(() => {
    const visibleIds = filteredCards.map((c) => c.id);
    setSelectedCardIds((prev) => {
      const allSelected = visibleIds.length > 0 && visibleIds.every((id) => prev.includes(id));
      if (allSelected) {
        return prev.filter((id) => !visibleIds.includes(id));
      }
      const next = new Set(prev);
      visibleIds.forEach((id) => next.add(id));
      return Array.from(next);
    });
  }, [filteredCards]);

  const handleAnalyzeLiterature = useCallback(async () => {
    setLitError(null);
    const chosenCards = paperCards.filter((c) => selectedCardIds.includes(c.id));
    if (chosenCards.length === 0 && !litTopic.trim()) {
      setLitError('Vui lòng chọn ít nhất 1 bài báo từ Thư viện hoặc nhập chủ đề cần khảo sát.');
      return;
    }

    setAnalyzingLit(true);
    try {
      const res = await apiAnalyzeLiterature({
        paper_card_ids: chosenCards.length > 0 ? chosenCards.map((c) => c.id) : undefined,
        papers:
          chosenCards.length > 0
            ? chosenCards.map((c) => ({ domain: c.domain, doc_name: c.doc_name }))
            : undefined,
        domain: activeDomain !== 'all' ? activeDomain : undefined,
        research_goal: litTopic.trim() || undefined,
      });
      setLitResult(res);
      setExpandedMatrixRow(null);
    } catch (err) {
      setLitError(
        extractApiError(err, 'Không thể tổng hợp tài liệu lúc này. Vui lòng thử lại sau.')
      );
    } finally {
      setAnalyzingLit(false);
    }
  }, [paperCards, selectedCardIds, litTopic, activeDomain]);

  // =========================================================================
  // TAB 2: DATA-TO-PAPER AI STATE
  // =========================================================================
  const dataFileInputRef = useRef<HTMLInputElement>(null);
  const [dataQuestion, setDataQuestion] = useState('');
  const [dataProjectId, setDataProjectId] = useState('');
  const [runningData, setRunningData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [dataDragging, setDataDragging] = useState(false);
  const [artifacts, setArtifacts] = useState<DataAnalysisArtifact[]>([]);
  const [artifactsLoading, setArtifactsLoading] = useState(true);
  const [activeArtifact, setActiveArtifact] = useState<DataAnalysisArtifact | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);

  const fetchArtifacts = useCallback(async () => {
    setArtifactsLoading(true);
    try {
      const list = await apiListDataArtifacts();
      const safeList = Array.isArray(list) ? list : [];
      setArtifacts(safeList);
      setActiveArtifact((prev) => prev || safeList[0] || null);
    } catch {
      // Non-fatal on initial load
    } finally {
      setArtifactsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiListDataArtifacts()
      .then((list) => {
        if (cancelled) return;
        const safeList = Array.isArray(list) ? list : [];
        setArtifacts(safeList);
        setActiveArtifact((prev) => prev || safeList[0] || null);
      })
      .catch(() => {
        // Non-fatal on initial load
      })
      .finally(() => {
        if (!cancelled) setArtifactsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleProcessDataFile = useCallback(
    async (file: File) => {
      setDataError(null);
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.csv') && !lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
        setDataError('Chỉ hỗ trợ bảng số liệu định dạng .csv, .xlsx hoặc .xls.');
        return;
      }
      if (file.size > MAX_DATA_FILE_BYTES) {
        setDataError('Dung lượng tệp vượt quá giới hạn 10 MB. Vui lòng chọn tệp nhỏ hơn.');
        return;
      }

      setRunningData(true);
      try {
        const artifact = await apiRunDataToPaper(file, {
          project_id: dataProjectId || undefined,
          session_id: sessionId || undefined,
          research_question: dataQuestion.trim() || undefined,
        });
        setActiveArtifact(artifact);
        setArtifacts((prev) => [artifact, ...prev.filter((item) => item.id !== artifact.id)]);
      } catch (err) {
        setDataError(
          extractApiError(err, 'Không thể phân tích bảng số liệu. Vui lòng kiểm tra định dạng tệp.')
        );
      } finally {
        setRunningData(false);
      }
    },
    [dataProjectId, sessionId, dataQuestion]
  );

  const handleCopySummary = useCallback(async (text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  }, []);

  const handleDownloadChart = useCallback((chartUrl: string, filename: string) => {
    const link = document.createElement('a');
    link.href = chartUrl;
    const base = filename.replace(/\.[^.]+$/, '') || 'bieu_do_thong_ke';
    link.download = `${base}_chart.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, []);

  // =========================================================================
  // TAB 3: WORKFLOW ORCHESTRATOR + HUMAN-IN-THE-LOOP APPROVAL STATE
  // =========================================================================
  const [workflowGoal, setWorkflowGoal] = useState('');
  const [workflowInitProjectId, setWorkflowInitProjectId] = useState('');
  const [creatingWorkflow, setCreatingWorkflow] = useState(false);
  const [workflowsLoading, setWorkflowsLoading] = useState(true);
  const [workflowError, setWorkflowError] = useState<string | null>(null);
  const [workflows, setWorkflows] = useState<WorkflowRun[]>([]);
  const [activeWorkflow, setActiveWorkflow] = useState<WorkflowRun | null>(null);
  const [previewExpanded, setPreviewExpanded] = useState(true);

  // Human-in-the-Loop Approval state
  const [targetSectionId, setTargetSectionId] = useState<string>('__create_sections__');
  const [includeMatrix, setIncludeMatrix] = useState(true);
  const [includeGaps, setIncludeGaps] = useState(true);
  const [approvingWorkflow, setApprovingWorkflow] = useState(false);
  const [approvalSuccess, setApprovalSuccess] = useState<{
    message: string;
    projectId: string;
  } | null>(null);

  const persistActiveWorkflowId = useCallback((runId: string | null) => {
    if (typeof window === 'undefined') return;
    if (runId) {
      window.localStorage.setItem(LAST_WORKFLOW_STORAGE_KEY, runId);
    } else {
      window.localStorage.removeItem(LAST_WORKFLOW_STORAGE_KEY);
    }
  }, []);

  const fetchWorkflows = useCallback(async () => {
    setWorkflowsLoading(true);
    try {
      const list = await apiListWorkflows();
      const safeList = Array.isArray(list) ? list : [];
      setWorkflows(safeList);
      setActiveWorkflow((prev) => {
        if (prev) {
          const updated = safeList.find((w) => w.id === prev.id);
          if (updated) return updated;
        }
        const savedId =
          typeof window !== 'undefined'
            ? window.localStorage.getItem(LAST_WORKFLOW_STORAGE_KEY)
            : null;
        if (savedId) {
          const matched = safeList.find((w) => w.id === savedId);
          if (matched) return matched;
        }
        return safeList[0] || null;
      });
    } catch {
      // Non-fatal on initial load
    } finally {
      setWorkflowsLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiListWorkflows()
      .then((list) => {
        if (cancelled) return;
        const safeList = Array.isArray(list) ? list : [];
        setWorkflows(safeList);
        setActiveWorkflow((prev) => {
          if (prev) {
            const updated = safeList.find((w) => w.id === prev.id);
            if (updated) return updated;
          }
          const savedId =
            typeof window !== 'undefined'
              ? window.localStorage.getItem(LAST_WORKFLOW_STORAGE_KEY)
              : null;
          if (savedId) {
            const matched = safeList.find((w) => w.id === savedId);
            if (matched) return matched;
          }
          return safeList[0] || null;
        });
      })
      .catch(() => {
        // Non-fatal on initial load
      })
      .finally(() => {
        if (!cancelled) setWorkflowsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll active workflow run while pending or running (survives F5 reload!)
  const activeWorkflowId = activeWorkflow?.id;
  const activeWorkflowStatus = activeWorkflow?.status;

  useEffect(() => {
    if (!activeWorkflowId) return;
    if (activeWorkflowStatus !== 'pending' && activeWorkflowStatus !== 'running') return;

    let cancelled = false;
    const poll = async () => {
      try {
        const fresh = await apiGetWorkflow(activeWorkflowId);
        if (cancelled) return;
        setActiveWorkflow(fresh);
        setWorkflows((prev) => prev.map((w) => (w.id === fresh.id ? fresh : w)));
      } catch {
        // Ignore transient poll errors
      }
    };

    const timer = window.setInterval(() => {
      void poll();
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeWorkflowId, activeWorkflowStatus]);

  // Load sections for the selected target Studio project
  const handleSelectTargetProject = useCallback(async (projectId: string) => {
    setTargetProjectId(projectId);
    setTargetSectionId('__create_sections__');
    setApprovalSuccess(null);

    if (!projectId) {
      setTargetSections([]);
      return;
    }

    setLoadingTargetSections(true);
    try {
      const detail = await apiGetProject(projectId);
      setTargetSections(Array.isArray(detail.sections) ? detail.sections : []);
    } catch {
      setTargetSections([]);
    } finally {
      setLoadingTargetSections(false);
    }
  }, []);

  const handleCreateWorkflow = useCallback(
    async (customGoal?: string, customCardIds?: string[]) => {
      const finalGoal = (customGoal ?? workflowGoal).trim();
      if (!finalGoal) {
        setWorkflowError('Vui lòng nhập mục tiêu nghiên cứu trước khi khởi chạy.');
        return;
      }
      setWorkflowError(null);
      setApprovalSuccess(null);
      setCreatingWorkflow(true);
      try {
        const cardIds = customCardIds ?? selectedCardIds;
        const chosenCards = paperCards.filter((c) => cardIds.includes(c.id));
        const created = await apiCreateWorkflow({
          goal: finalGoal,
          workflow_type: 'literature_to_studio',
          session_id: sessionId || undefined,
          project_id: workflowInitProjectId || undefined,
          paper_card_ids: cardIds.length > 0 ? cardIds : undefined,
          papers:
            chosenCards.length > 0
              ? chosenCards.map((c) => ({ domain: c.domain, doc_name: c.doc_name }))
              : undefined,
          domain: activeDomain !== 'all' ? activeDomain : undefined,
        });
        setActiveWorkflow(created);
        persistActiveWorkflowId(created.id);
        setWorkflows((prev) => [created, ...prev.filter((w) => w.id !== created.id)]);
        if (!customGoal) {
          setWorkflowGoal('');
        }
      } catch (err) {
        setWorkflowError(
          extractApiError(err, 'Không thể khởi chạy quy trình điều phối nghiên cứu.')
        );
      } finally {
        setCreatingWorkflow(false);
      }
    },
    [
      workflowGoal,
      selectedCardIds,
      paperCards,
      sessionId,
      workflowInitProjectId,
      activeDomain,
      persistActiveWorkflowId,
    ]
  );

  // Handoff button from Tab 1 (Literature & Gap) -> Tab 3 (Workflow Orchestrator)
  const handleSendLiteratureToWorkflow = useCallback(async () => {
    const goalText =
      litTopic.trim() ||
      `Tổng hợp ${litResult?.paper_count || selectedCardIds.length || 'các'} bài báo, phân tích khoảng trống và lập dàn ý nghiên cứu`;
    setLaunchingFromLit(true);
    try {
      await handleCreateWorkflow(goalText, selectedCardIds);
      onTabChange('workflow');
    } finally {
      setLaunchingFromLit(false);
    }
  }, [litTopic, litResult, selectedCardIds, handleCreateWorkflow, onTabChange]);

  const handleApproveWorkflow = useCallback(async () => {
    if (!activeWorkflow) return;
    if (!targetProjectId) {
      setWorkflowError('Vui lòng chọn Dự án Soạn thảo (/studio) đích để chuyển Dàn ý & Bảng.');
      return;
    }

    setWorkflowError(null);
    setApprovalSuccess(null);
    setApprovingWorkflow(true);
    try {
      const isCreateNew = targetSectionId === '__create_sections__';
      const res = await apiApproveWorkflow(activeWorkflow.id, {
        project_id: targetProjectId,
        target_section_id: isCreateNew ? undefined : targetSectionId,
        create_sections_from_blueprint: isCreateNew,
        include_matrix: includeMatrix,
        include_gaps: includeGaps,
        change_summary: `Chuyển Dàn ý & Bảng từ quy trình nghiên cứu: ${activeWorkflow.goal.slice(0, 120)}`,
      });

      const refreshed = res.workflow || (await apiGetWorkflow(activeWorkflow.id));
      setActiveWorkflow(refreshed);
      setWorkflows((prev) => prev.map((w) => (w.id === refreshed.id ? refreshed : w)));
      setApprovalSuccess({
        message:
          res.message ||
          'Đã chuyển Dàn ý bài báo & Bảng tổng hợp sang màn hình Soạn thảo thành công!',
        projectId: res.project_id || targetProjectId,
      });
    } catch (err) {
      setWorkflowError(
        extractApiError(err, 'Không thể phê duyệt và chuyển nội dung sang Soạn thảo.')
      );
    } finally {
      setApprovingWorkflow(false);
    }
  }, [activeWorkflow, targetProjectId, targetSectionId, includeMatrix, includeGaps]);

  // Derived data for active DataAnalysisArtifact
  const descriptiveStats = useMemo(
    () => normalizeDescriptiveStats(activeArtifact?.stats_json?.descriptive_stats),
    [activeArtifact]
  );
  const statTests = useMemo(
    () => normalizeStatTests(activeArtifact?.stats_json),
    [activeArtifact]
  );
  const chartDataUrl = useMemo(
    () => normalizeChartDataUrl(activeArtifact?.chart_base64),
    [activeArtifact]
  );

  const canApproveActiveWorkflow = Boolean(
    activeWorkflow &&
      (activeWorkflow.status === 'waiting_approval' ||
        (activeWorkflow.status !== 'completed' &&
          activeWorkflow.status !== 'failed' &&
          activeWorkflow.preview_payload_json &&
          ((activeWorkflow.preview_payload_json.blueprint?.length ?? 0) > 0 ||
            (activeWorkflow.preview_payload_json.literature_matrix?.length ?? 0) > 0 ||
            Boolean(activeWorkflow.preview_payload_json.synthesis_markdown) ||
            Boolean(activeWorkflow.preview_payload_json.markdown_preview))))
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Workbench Mode Navigation Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Công cụ Trợ lý nghiên cứu AI">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'literature'}
            onClick={() => onTabChange('literature')}
            className={[
              'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
              activeTab === 'literature'
                ? 'border-[var(--secondary)] bg-[var(--primary-fixed)] text-[var(--secondary)]'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
            ].join(' ')}
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>1. Khảo sát &amp; Khoảng trống</span>
            {selectedCardIds.length > 0 && (
              <span className="rounded-full bg-[var(--secondary)] px-1.5 py-0.2 text-[10px] font-bold text-[var(--on-secondary)]">
                {selectedCardIds.length}
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'data'}
            onClick={() => onTabChange('data')}
            className={[
              'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
              activeTab === 'data'
                ? 'border-[var(--secondary)] bg-[var(--primary-fixed)] text-[var(--secondary)]'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
            ].join(' ')}
          >
            <BarChart3 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>2. Phân tích số liệu</span>
            {artifacts.length > 0 && (
              <span className="font-mono text-[10px] opacity-80">({artifacts.length})</span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'workflow'}
            onClick={() => onTabChange('workflow')}
            className={[
              'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
              activeTab === 'workflow'
                ? 'border-[var(--secondary)] bg-[var(--primary-fixed)] text-[var(--secondary)]'
                : 'border-[var(--border-default)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
            ].join(' ')}
          >
            <GitMerge className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>3. Điều phối nghiên cứu</span>
            {activeWorkflow?.status === 'waiting_approval' && (
              <span className="h-2 w-2 rounded-full bg-[var(--status-warning)]" aria-label="Đang chờ duyệt" />
            )}
          </button>
        </div>

        {onReturnToChat && (
          <button
            type="button"
            onClick={onReturnToChat}
            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            <span>Quay lại Hỏi đáp</span>
          </button>
        )}
      </div>

      {/* Main Scrollable Content Area */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-6">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
          {/* ================================================================= */}
          {/* TAB 1: KHẢO SÁT & KHOẢNG TRỐNG (LITERATURE & GAP AI)               */}
          {/* ================================================================= */}
          {activeTab === 'literature' && (
            <div className="space-y-5">
              {/* Intro Banner */}
              <div className="flex flex-wrap items-start justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-default)] border-l-4 border-l-[var(--secondary)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-1)]">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-[var(--text-primary)]">
                      Khảo sát tài liệu &amp; Tìm khoảng trống nghiên cứu
                    </h2>
                    <Badge variant="secondary" size="sm">
                      Tổng hợp đa bài báo
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    Chọn nhiều bài báo từ Thư viện để hệ thống đối chiếu phương pháp, dữ liệu và điểm còn hạn chế, từ đó lập Bảng so sánh, chỉ ra Khoảng trống nghiên cứu và gợi ý Dàn ý bài viết.
                  </p>
                </div>
                <Link
                  href="/settings/library"
                  className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--secondary)] hover:text-[var(--secondary)]"
                >
                  <span>Mở Thư viện tài liệu</span>
                  <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </div>

              {/* Paper Card Selection Panel */}
              <Card padding="md" className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Chọn tài liệu nghiên cứu ({selectedCardIds.length} đã chọn)
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Sử dụng Thẻ tóm tắt (Paper Card) đã trích xuất để so sánh nhanh và chính xác.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeDomain !== 'all' && (
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]">
                        <input
                          type="checkbox"
                          checked={filterByActiveDomain}
                          onChange={(e) => setFilterByActiveDomain(e.target.checked)}
                          className="accent-[var(--secondary)]"
                        />
                        <span>Chỉ lọc: {getFriendlyDomain(activeDomain)}</span>
                      </label>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void fetchPaperCards()}
                      leftIcon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      Tải lại
                    </Button>
                  </div>
                </div>

                {/* Search & Select-All Row */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative min-w-[200px] flex-1">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={cardSearch}
                      onChange={(e) => setCardSearch(e.target.value)}
                      placeholder="Tìm theo tên bài báo, tác giả, phương pháp..."
                      aria-label="Tìm kiếm Thẻ tóm tắt bài báo"
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--ring-focus)] focus:outline-none"
                    />
                  </div>
                  {filteredCards.length > 0 && (
                    <Button variant="ghost" size="sm" onClick={handleSelectAllFiltered}>
                      {filteredCards.every((c) => selectedCardIds.includes(c.id))
                        ? 'Bỏ chọn tất cả'
                        : `Chọn tất cả (${filteredCards.length})`}
                    </Button>
                  )}
                  {selectedCardIds.length > 0 && (
                    <Button variant="ghost" size="sm" onClick={() => setSelectedCardIds([])}>
                      Xóa lựa chọn
                    </Button>
                  )}
                </div>

                {/* Paper Cards Grid */}
                {cardsError && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{cardsError}</span>
                  </div>
                )}

                {cardsLoading ? (
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <Skeleton key={i} height={74} rounded="md" />
                    ))}
                  </div>
                ) : filteredCards.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] bg-[var(--bg-canvas)] px-4 py-7 text-center">
                    <FileText
                      className="h-7 w-7 text-[var(--text-secondary)] opacity-70"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <p className="text-xs font-medium text-[var(--text-primary)]">
                      {paperCards.length === 0
                        ? 'Chưa có Thẻ tóm tắt (Paper Card) nào trong Thư viện.'
                        : 'Không tìm thấy bài báo khớp từ khóa lọc.'}
                    </p>
                    <p className="max-w-md text-[11.5px] text-[var(--text-secondary)]">
                      Bạn có thể tải tệp PDF và bấm &ldquo;Trích xuất thẻ AI&rdquo; tại Thư viện tài liệu, hoặc nhập trực tiếp chủ đề nghiên cứu bên dưới để khảo sát.
                    </p>
                    <Link
                      href="/settings/library"
                      className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--secondary)] hover:underline"
                    >
                      <span>Đi tới Thư viện tài liệu</span>
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  </div>
                ) : (
                  <div className="grid max-h-[260px] grid-cols-1 gap-2 overflow-y-auto pr-1 md:grid-cols-2">
                    {filteredCards.map((card) => {
                      const checked = selectedCardIds.includes(card.id);
                      return (
                        <label
                          key={card.id}
                          className={[
                            'flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-sm)] border p-3 transition-colors',
                            checked
                              ? 'border-[var(--secondary)] bg-[var(--primary-fixed)]'
                              : 'border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--secondary)]/60 hover:bg-[var(--bg-subtle)]',
                          ].join(' ')}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCardSelection(card.id)}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--secondary)]"
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="line-clamp-2 text-xs font-semibold leading-snug text-[var(--text-primary)]">
                              {card.title || card.doc_name}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                              <Badge variant="default" size="sm" className="px-1.5 py-0 text-[10px]">
                                {getFriendlyDomain(card.domain)}
                              </Badge>
                              {card.year && <span className="font-mono">{card.year}</span>}
                              {card.authors && (
                                <span className="truncate max-w-[180px]">{card.authors}</span>
                              )}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}

                {/* Research Focus Input + Run Action */}
                <div className="space-y-2 border-t border-[var(--border-default)] pt-4">
                  <label
                    htmlFor="lit-topic-input"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Chủ đề / Yêu cầu khảo sát (tùy chọn)
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="lit-topic-input"
                      type="text"
                      value={litTopic}
                      onChange={(e) => setLitTopic(e.target.value)}
                      placeholder="VD: So sánh phương pháp chẩn đoán hình ảnh phổi, chỉ ra điểm bỏ ngỏ và gợi ý dàn ý bài báo mới..."
                      className="min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--ring-focus)] focus:outline-none"
                    />
                    <Button
                      variant="primary"
                      size="md"
                      loading={analyzingLit}
                      onClick={() => void handleAnalyzeLiterature()}
                      leftIcon={<Sparkles className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      {analyzingLit ? 'Đang tổng hợp...' : 'Tổng hợp & Tìm khoảng trống'}
                    </Button>
                  </div>
                </div>

                {litError && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{litError}</span>
                  </div>
                )}
              </Card>

              {/* Literature Analysis Results */}
              {litResult && (
                <div className="space-y-5 animate-fade-up">
                  {/* 1. Bảng so sánh đa bài báo (Literature Matrix) */}
                  <Card padding="md" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Table2
                          className="h-4 w-4 text-[var(--secondary)]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          Bảng so sánh đa bài báo (Literature Matrix)
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="success" size="sm">
                          Đối chiếu từ {litResult.paper_count ?? litResult.literature_matrix.length} bài báo gốc
                        </Badge>
                        {litResult.engine_used && (
                          <Badge variant="default" size="sm">
                            {getFriendlyEngineLabel(litResult.engine_used)}
                          </Badge>
                        )}
                      </div>
                    </div>

                    {litResult.literature_matrix.length === 0 ? (
                      <p className="text-xs text-[var(--text-secondary)]">
                        Chưa có dòng so sánh nào được trích xuất cho tập tài liệu này.
                      </p>
                    ) : (
                      <div className="overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border-default)]">
                        <table className="w-full min-w-[640px] border-collapse text-left text-xs">
                          <thead>
                            <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                              <th className="px-3 py-2.5">Nghiên cứu</th>
                              <th className="px-3 py-2.5">Mục tiêu</th>
                              <th className="px-3 py-2.5">Phương pháp</th>
                              <th className="px-3 py-2.5">Dữ liệu / Cỡ mẫu</th>
                              <th className="px-3 py-2.5">Điểm còn hạn chế</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--border-default)]">
                            {litResult.literature_matrix.map((row, idx) => {
                              const isExpanded = expandedMatrixRow === idx;
                              return (
                                <tr
                                  key={row.card_id || row.doc_name || idx}
                                  onClick={() =>
                                    setExpandedMatrixRow(isExpanded ? null : idx)
                                  }
                                  className="cursor-pointer bg-[var(--bg-surface)] transition-colors hover:bg-[var(--bg-subtle)]/70"
                                >
                                  <td className="px-3 py-2.5 align-top font-medium text-[var(--text-primary)]">
                                    <div className="max-w-[200px]">
                                      <div className={isExpanded ? '' : 'line-clamp-2'}>
                                        {row.title || row.doc_name || `Bài báo #${idx + 1}`}
                                      </div>
                                      {(row.authors || row.year) && (
                                        <div className="mt-0.5 text-[11px] font-normal text-[var(--text-secondary)]">
                                          {[row.authors, row.year].filter(Boolean).join(' • ')}
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 align-top text-[var(--text-secondary)]">
                                    <div className={isExpanded ? '' : 'line-clamp-3'}>
                                      {row.objective || '—'}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 align-top text-[var(--text-secondary)]">
                                    <div className={isExpanded ? '' : 'line-clamp-3'}>
                                      {row.method || '—'}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 align-top text-[var(--text-secondary)]">
                                    <div className={isExpanded ? '' : 'line-clamp-3'}>
                                      {row.dataset || '—'}
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 align-top text-[var(--text-primary)]">
                                    <div className={isExpanded ? '' : 'line-clamp-3'}>
                                      {row.limitations || '—'}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </Card>

                  {/* 2. Khoảng trống nghiên cứu (Research Gaps) */}
                  <Card padding="md" className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Lightbulb
                        className="h-4 w-4 text-[var(--status-warning)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Khoảng trống nghiên cứu &amp; Hướng mở rộng ({litResult.research_gaps.length})
                      </h3>
                    </div>

                    {litResult.research_gaps.length === 0 ? (
                      <p className="text-xs text-[var(--text-secondary)]">
                        Chưa phát hiện khoảng trống nổi bật. Hãy thử chọn thêm bài báo có ghi rõ phần hạn chế.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {litResult.research_gaps.map((gap: ResearchGapItem, idx: number) => {
                          const sev = getSeverityBadge(gap.severity);
                          return (
                            <div
                              key={gap.id || idx}
                              className="flex flex-col gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-semibold leading-snug text-[var(--text-primary)]">
                                  Điểm bỏ ngỏ {idx + 1}: {gap.title}
                                </span>
                                <Badge variant={sev.variant} size="sm" className="shrink-0">
                                  {sev.label}
                                </Badge>
                              </div>
                              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                                {gap.description}
                              </p>
                              {gap.suggested_direction && (
                                <div className="rounded-[var(--radius-sm)] bg-[var(--status-success-bg)] px-2.5 py-2 text-[11.5px] leading-relaxed text-[var(--status-success)]">
                                  <strong>Gợi ý hướng nghiên cứu:</strong> {gap.suggested_direction}
                                </div>
                              )}
                              {gap.supporting_papers && gap.supporting_papers.length > 0 && (
                                <div className="flex flex-wrap gap-1 pt-0.5">
                                  {gap.supporting_papers.map((p, pIdx) => (
                                    <span
                                      key={pIdx}
                                      className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10.5px] text-[var(--text-secondary)]"
                                    >
                                      {p}
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </Card>

                  {/* 3. Dàn ý đề xuất (Paper Blueprint) */}
                  <Card padding="md" className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ListChecks
                          className="h-4 w-4 text-[var(--status-success)]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          Dàn ý bài báo đề xuất (Paper Blueprint)
                        </h3>
                      </div>

                      <Button
                        variant="primary"
                        size="sm"
                        loading={launchingFromLit}
                        onClick={() => void handleSendLiteratureToWorkflow()}
                        rightIcon={<ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                      >
                        Chuyển sang Quy trình duyệt &amp; Soạn thảo
                      </Button>
                    </div>

                    {litResult.blueprint.length === 0 ? (
                      <p className="text-xs text-[var(--text-secondary)]">
                        Chưa có mục dàn ý nào được tạo.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {litResult.blueprint.map((sec: PaperBlueprintSection, idx: number) => (
                          <div
                            key={sec.slug || sec.title || idx}
                            className="space-y-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3.5"
                          >
                            <div className="flex items-center gap-2">
                              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--primary-fixed)] font-mono text-[11px] font-bold text-[var(--secondary)]">
                                {idx + 1}
                              </span>
                              <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                                {sec.title}
                              </h4>
                            </div>
                            {sec.summary && (
                              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                                {sec.summary}
                              </p>
                            )}
                            {sec.bullets && sec.bullets.length > 0 && (
                              <ul className="list-disc space-y-1 pl-4 text-xs text-[var(--text-secondary)]">
                                {sec.bullets.map((b, bIdx) => (
                                  <li key={bIdx}>{b}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                </div>
              )}
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 2: PHÂN TÍCH SỐ LIỆU (DATA-TO-PAPER AI)                        */}
          {/* ================================================================= */}
          {activeTab === 'data' && (
            <div className="space-y-5">
              {/* Intro Banner */}
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] border-l-4 border-l-[var(--status-success)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-1)]">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Phân tích bảng số liệu thực nghiệm (Excel / CSV)
                  </h2>
                  <Badge variant="success" size="sm">
                    Tính toán xác thực 0% bịa số
                  </Badge>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Tải tệp bảng số liệu (.csv hoặc .xlsx) để hệ thống tự động tính thống kê mô tả, kiểm định giả thuyết (p-value), vẽ biểu đồ trực quan và viết đoạn nhận xét học thuật bám sát 100% số liệu thật.
                </p>
              </div>

              {/* Upload & Analysis Form */}
              <Card padding="md" className="space-y-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="data-question-input"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Câu hỏi phân tích (tùy chọn)
                    </label>
                    <input
                      id="data-question-input"
                      type="text"
                      value={dataQuestion}
                      onChange={(e) => setDataQuestion(e.target.value)}
                      placeholder="VD: So sánh độ chính xác giữa nhóm đối chứng và nhóm đề xuất..."
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--ring-focus)] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="data-project-select"
                      className="block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Liên kết với Dự án Soạn thảo (để đối chiếu nhất quán)
                    </label>
                    <select
                      id="data-project-select"
                      value={dataProjectId}
                      onChange={(e) => setDataProjectId(e.target.value)}
                      className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                    >
                      <option value="">-- Không gắn dự án cụ thể --</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Dropzone */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Tải lên bảng số liệu CSV hoặc Excel"
                  onClick={() => !runningData && dataFileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (!runningData && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      dataFileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDataDragging(true);
                  }}
                  onDragLeave={() => setDataDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDataDragging(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f && !runningData) {
                      void handleProcessDataFile(f);
                    }
                  }}
                  className={[
                    'flex flex-col items-center justify-center gap-2 rounded-[var(--radius-md)] border-2 border-dashed px-4 py-6 text-center transition-colors',
                    runningData ? 'cursor-wait opacity-85' : 'cursor-pointer',
                    dataDragging
                      ? 'border-[var(--status-success)] bg-[var(--status-success-bg)]/50'
                      : 'border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--secondary)] hover:bg-[var(--bg-subtle)]',
                  ].join(' ')}
                >
                  {runningData ? (
                    <>
                      <Loader2
                        className="h-7 w-7 animate-spin text-[var(--secondary)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div className="text-sm font-semibold text-[var(--text-primary)]">
                        Đang tính toán thống kê trong Sandbox...
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Hệ thống đang xử lý bảng số liệu thực tế, tính kiểm định p-value và xuất biểu đồ PNG.
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--primary-fixed)] text-[var(--secondary)]">
                        <UploadCloud className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                      </div>
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        Chọn hoặc kéo thả bảng số liệu (.csv, .xlsx)
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">
                        Dung lượng tối đa 10 MB • Kết quả được lưu trữ để đối chiếu khi kiểm tra toàn bài ở Soạn thảo
                      </p>
                    </>
                  )}
                  <input
                    ref={dataFileInputRef}
                    type="file"
                    accept=".csv,.xlsx,.xls"
                    className="hidden"
                    disabled={runningData}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        void handleProcessDataFile(f);
                      }
                      e.target.value = '';
                    }}
                  />
                </div>

                {dataError && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{dataError}</span>
                  </div>
                )}
              </Card>

              {/* Active Data Analysis Result */}
              {activeArtifact && (
                <div className="space-y-4 animate-fade-up">
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <FileSpreadsheet
                        className="h-5 w-5 shrink-0 text-[var(--status-success)]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <div>
                        <div className="text-sm font-semibold text-[var(--text-primary)]">
                          {activeArtifact.filename}
                        </div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
                          {activeArtifact.stats_json?.row_count !== undefined &&
                          activeArtifact.stats_json?.column_count !== undefined
                            ? `${activeArtifact.stats_json.row_count} quan sát × ${activeArtifact.stats_json.column_count} cột • `
                            : ''}
                          Lưu lúc {formatRelativeTime(activeArtifact.created_at)}
                        </div>
                      </div>
                    </div>
                    <Badge variant="success" size="sm" dot>
                      Số liệu xác thực từ Sandbox
                    </Badge>
                  </div>

                  {/* Stats Table + Chart Grid */}
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                    {/* Verified Statistics Table */}
                    <Card
                      padding="md"
                      className={chartDataUrl ? 'space-y-3 lg:col-span-7' : 'space-y-3 lg:col-span-12'}
                    >
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        Bảng thống kê xác thực (Mean, SD, p-value)
                      </h3>

                      {descriptiveStats.length > 0 ? (
                        <div className="overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border-default)]">
                          <table className="w-full border-collapse text-left text-xs">
                            <thead>
                              <tr className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] text-[11px] font-semibold uppercase text-[var(--text-secondary)]">
                                <th className="px-2.5 py-2">Biến số</th>
                                <th className="px-2.5 py-2 text-right">n</th>
                                <th className="px-2.5 py-2 text-right">Trung bình (Mean)</th>
                                <th className="px-2.5 py-2 text-right">Độ lệch chuẩn (SD)</th>
                                <th className="px-2.5 py-2 text-right">Trung vị</th>
                                <th className="px-2.5 py-2 text-right">Min – Max</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[var(--border-default)] font-mono">
                              {descriptiveStats.map((row, idx) => (
                                <tr key={row.column || idx} className="bg-[var(--bg-surface)]">
                                  <td className="px-2.5 py-2 font-sans font-medium text-[var(--text-primary)]">
                                    {row.column || `Cột ${idx + 1}`}
                                  </td>
                                  <td className="px-2.5 py-2 text-right text-[var(--text-secondary)]">
                                    {row.count ?? '—'}
                                  </td>
                                  <td className="px-2.5 py-2 text-right font-semibold text-[var(--text-primary)]">
                                    {formatStatNumber(row.mean)}
                                  </td>
                                  <td className="px-2.5 py-2 text-right text-[var(--text-secondary)]">
                                    ± {formatStatNumber(row.std)}
                                  </td>
                                  <td className="px-2.5 py-2 text-right text-[var(--text-secondary)]">
                                    {formatStatNumber(row.median)}
                                  </td>
                                  <td className="px-2.5 py-2 text-right text-[var(--text-secondary)]">
                                    {formatStatNumber(row.min)} – {formatStatNumber(row.max)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="text-xs text-[var(--text-secondary)]">
                          Không phát hiện cột định lượng để tính trung bình/độ lệch chuẩn.
                        </p>
                      )}

                      {/* Hypothesis tests / p-values */}
                      {statTests.length > 0 && (
                        <div className="space-y-2 pt-2">
                          <div className="text-xs font-semibold text-[var(--text-primary)]">
                            Kiểm định thống kê (p-value)
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {statTests.map((t, idx) => {
                              const sig =
                                t.significant ??
                                (typeof t.p_value === 'number' ? t.p_value < 0.05 : false);
                              return (
                                <div
                                  key={idx}
                                  className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-2.5 text-xs"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="font-semibold text-[var(--text-primary)]">
                                      {t.test_name || 'Kiểm định so sánh'}
                                    </span>
                                    <Badge variant={sig ? 'success' : 'default'} size="sm">
                                      {sig ? 'Có ý nghĩa thống kê' : 'Chưa đủ ý nghĩa'}
                                    </Badge>
                                  </div>
                                  {t.columns && t.columns.length > 0 && (
                                    <div className="mt-1 text-[11px] text-[var(--text-secondary)]">
                                      Biến so sánh: {t.columns.join(' vs ')}
                                    </div>
                                  )}
                                  <div className="mt-1 font-mono text-[11.5px] text-[var(--text-primary)]">
                                    p-value ={' '}
                                    <strong>
                                      {typeof t.p_value === 'number'
                                        ? t.p_value < 0.0001
                                          ? t.p_value.toExponential(2)
                                          : formatStatNumber(t.p_value, 4)
                                        : '—'}
                                    </strong>
                                    {typeof t.statistic === 'number' && (
                                      <span className="ml-2 text-[var(--text-secondary)]">
                                        (stat = {formatStatNumber(t.statistic, 3)})
                                      </span>
                                    )}
                                  </div>
                                  {t.interpretation && (
                                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                                      {t.interpretation}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </Card>

                    {/* Embedded PNG Chart */}
                    {chartDataUrl && (
                      <Card padding="md" className="flex flex-col gap-3 lg:col-span-5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                            Biểu đồ trực quan (PNG)
                          </h3>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleDownloadChart(chartDataUrl, activeArtifact.filename)}
                            leftIcon={<Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                          >
                            Tải ảnh
                          </Button>
                        </div>
                        <div className="flex flex-1 items-center justify-center overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-white p-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={chartDataUrl}
                            alt={`Biểu đồ phân tích số liệu ${activeArtifact.filename}`}
                            className="max-h-[320px] w-full object-contain"
                          />
                        </div>
                      </Card>
                    )}
                  </div>

                  {/* Academic Narrative grounded strictly on computed stats */}
                  <Card padding="md" className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          Đoạn phân tích học thuật (Cam kết không bịa số)
                        </h3>
                        <Badge variant="success" size="sm">
                          100% khớp bảng thống kê
                        </Badge>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleCopySummary(activeArtifact.summary_text)}
                        leftIcon={
                          copiedSummary ? (
                            <Check className="h-3.5 w-3.5 text-[var(--status-success)]" strokeWidth={2} aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          )
                        }
                      >
                        {copiedSummary ? 'Đã sao chép' : 'Sao chép đoạn văn'}
                      </Button>
                    </div>
                    <div className="reading-serif whitespace-pre-wrap rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4 text-sm leading-relaxed text-[var(--text-primary)]">
                      {activeArtifact.summary_text || 'Chưa có đoạn phân tích được tạo.'}
                    </div>
                  </Card>
                </div>
              )}

              {/* Saved DataAnalysisArtifacts List */}
              <Card padding="md" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Lịch sử phân tích số liệu đã lưu ({artifacts.length})
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void fetchArtifacts()}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Làm mới
                  </Button>
                </div>

                {artifactsLoading ? (
                  <div className="space-y-2">
                    <Skeleton height={44} rounded="sm" />
                    <Skeleton height={44} rounded="sm" />
                  </div>
                ) : artifacts.length === 0 ? (
                  <p className="py-3 text-center text-xs text-[var(--text-secondary)]">
                    Chưa có kết quả phân tích nào được lưu. Hãy tải lên tệp .csv hoặc .xlsx ở trên.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {artifacts.map((art) => {
                      const isCurrent = activeArtifact?.id === art.id;
                      return (
                        <button
                          key={art.id}
                          type="button"
                          onClick={() => setActiveArtifact(art)}
                          className={[
                            'flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2.5 text-left transition-colors cursor-pointer',
                            isCurrent
                              ? 'border-[var(--secondary)] bg-[var(--primary-fixed)]'
                              : 'border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]',
                          ].join(' ')}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <FileSpreadsheet
                              className="h-4 w-4 shrink-0 text-[var(--status-success)]"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                {art.filename}
                              </div>
                              <div className="text-[11px] text-[var(--text-secondary)]">
                                {formatRelativeTime(art.created_at)}
                              </div>
                            </div>
                          </div>
                          {isCurrent && (
                            <Badge variant="secondary" size="sm">
                              Đang xem
                            </Badge>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>
          )}

          {/* ================================================================= */}
          {/* TAB 3: ĐIỀU PHỐI NGHIÊN CỨU (WORKFLOW ORCHESTRATOR + HITL)        */}
          {/* ================================================================= */}
          {activeTab === 'workflow' && (
            <div className="space-y-5">
              {/* Intro Banner */}
              <div className="rounded-[var(--radius-md)] border border-[var(--border-default)] border-l-4 border-l-[var(--primary)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-1)]">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-[var(--text-primary)]">
                    Điều phối quy trình nghiên cứu đa bước (Có điểm dừng phê duyệt)
                  </h2>
                  <Badge variant="secondary" size="sm">
                    Lưu bền vững khi tải lại trang
                  </Badge>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                  Nhập mục tiêu nghiên cứu tổng quát để Trợ lý tự thực hiện chuỗi 3 bước (Truy xuất tài liệu → So sánh &amp; Tìm khoảng trống → Lập dàn ý), sau đó dừng lại để bạn duyệt trước khi chuyển sang màn hình Soạn thảo.
                </p>
              </div>

              {/* Create Workflow Form */}
              <Card padding="md" className="space-y-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="workflow-goal-input"
                    className="block text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Mục tiêu nghiên cứu tổng quát
                  </label>
                  <textarea
                    id="workflow-goal-input"
                    rows={3}
                    value={workflowGoal}
                    onChange={(e) => setWorkflowGoal(e.target.value)}
                    placeholder="VD: Tổng hợp các nghiên cứu gần đây về tối ưu năng lượng trong mạng cảm biến không dây, chỉ ra khoảng trống thực nghiệm và đề xuất dàn ý bài báo khoa học..."
                    className="w-full resize-none rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--ring-focus)] focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1 rounded bg-[var(--bg-subtle)] px-2 py-1">
                      <FlaskConical className="h-3.5 w-3.5 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
                      <span>Lĩnh vực: {getFriendlyDomain(activeDomain)}</span>
                    </span>
                    {selectedCardIds.length > 0 && (
                      <Badge variant="secondary" size="sm">
                        Đính kèm {selectedCardIds.length} Thẻ bài báo đã chọn
                      </Badge>
                    )}
                    <select
                      aria-label="Gắn dự án Soạn thảo ban đầu (tùy chọn)"
                      value={workflowInitProjectId}
                      onChange={(e) => setWorkflowInitProjectId(e.target.value)}
                      className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                    >
                      <option value="">Chọn dự án đích khi duyệt...</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>

                  <Button
                    variant="primary"
                    size="md"
                    loading={creatingWorkflow}
                    onClick={() => void handleCreateWorkflow()}
                    leftIcon={<Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    {creatingWorkflow ? 'Đang khởi chạy...' : 'Khởi chạy quy trình'}
                  </Button>
                </div>

                {workflowError && (
                  <div
                    role="alert"
                    className="flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{workflowError}</span>
                  </div>
                )}
              </Card>

              {/* Active Workflow Run Progress & HITL Approval */}
              {activeWorkflow && (
                <Card padding="md" className="space-y-4">
                  {/* Status Header */}
                  {(() => {
                    const statusInfo = getWorkflowStatusInfo(
                      activeWorkflow.status,
                      activeWorkflow.current_step,
                      activeWorkflow.total_steps
                    );
                    const totalSteps = Math.max(1, activeWorkflow.total_steps || 3);
                    const currentStep = Math.min(totalSteps, Math.max(0, activeWorkflow.current_step || 0));
                    const pct =
                      activeWorkflow.status === 'completed'
                        ? 100
                        : Math.round((currentStep / totalSteps) * 100);

                    return (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant={statusInfo.variant} size="md" dot>
                                {statusInfo.label}
                              </Badge>
                              <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                                Bước {Math.min(totalSteps, Math.max(1, currentStep))}/{totalSteps}
                              </span>
                              <span className="text-[11px] text-[var(--text-secondary)]">
                                • Cập nhật {formatRelativeTime(activeWorkflow.updated_at)}
                              </span>
                            </div>
                            <p className="text-sm font-semibold text-[var(--text-primary)]">
                              {activeWorkflow.goal}
                            </p>
                          </div>

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={async () => {
                              try {
                                const fresh = await apiGetWorkflow(activeWorkflow.id);
                                setActiveWorkflow(fresh);
                                setWorkflows((prev) =>
                                  prev.map((w) => (w.id === fresh.id ? fresh : w))
                                );
                              } catch {
                                // Ignore manual refresh failure
                              }
                            }}
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                          >
                            Cập nhật tiến độ
                          </Button>
                        </div>

                        {/* Progress Bar */}
                        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className={[
                              'h-full rounded-full transition-all duration-300',
                              activeWorkflow.status === 'failed'
                                ? 'bg-[var(--status-danger)]'
                                : activeWorkflow.status === 'completed'
                                  ? 'bg-[var(--status-success)]'
                                  : activeWorkflow.status === 'waiting_approval'
                                    ? 'bg-[var(--status-warning)]'
                                    : 'bg-[var(--secondary)]',
                            ].join(' ')}
                            style={{ width: `${Math.max(8, pct)}%` }}
                          />
                        </div>

                        {/* Stepper List */}
                        {Array.isArray(activeWorkflow.steps_json) &&
                          activeWorkflow.steps_json.length > 0 && (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                              {activeWorkflow.steps_json.map((step: WorkflowStepItem, idx: number) => {
                                const isDone = step.status === 'completed';
                                const isRunning = step.status === 'running';
                                const isWaiting = step.status === 'waiting_approval';
                                const isFailed = step.status === 'failed';
                                return (
                                  <div
                                    key={step.step ?? idx}
                                    className={[
                                      'flex items-start gap-2 rounded-[var(--radius-sm)] border p-2.5 text-xs',
                                      isDone
                                        ? 'border-[var(--status-success)]/30 bg-[var(--status-success-bg)]/50'
                                        : isWaiting
                                          ? 'border-[var(--status-warning)]/40 bg-[var(--status-warning-bg)]/50'
                                          : isRunning
                                            ? 'border-[var(--secondary)] bg-[var(--primary-fixed)]'
                                            : isFailed
                                              ? 'border-[var(--status-danger)]/40 bg-[var(--status-danger-bg)]/50'
                                              : 'border-[var(--border-default)] bg-[var(--bg-canvas)]',
                                    ].join(' ')}
                                  >
                                    <span className="mt-0.5 shrink-0">
                                      {isDone ? (
                                        <CheckCircle2
                                          className="h-4 w-4 text-[var(--status-success)]"
                                          strokeWidth={2}
                                          aria-hidden="true"
                                        />
                                      ) : isRunning ? (
                                        <Loader2
                                          className="h-4 w-4 animate-spin text-[var(--secondary)]"
                                          strokeWidth={2}
                                          aria-hidden="true"
                                        />
                                      ) : isFailed ? (
                                        <AlertCircle
                                          className="h-4 w-4 text-[var(--status-danger)]"
                                          strokeWidth={2}
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <Clock
                                          className="h-4 w-4 text-[var(--text-secondary)]"
                                          strokeWidth={1.75}
                                          aria-hidden="true"
                                        />
                                      )}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="font-semibold text-[var(--text-primary)]">
                                        Bước {step.step ?? idx + 1}: {step.label || step.name}
                                      </div>
                                      {step.detail && (
                                        <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-secondary)]">
                                          {step.detail}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                        {activeWorkflow.error_message && (
                          <div
                            role="alert"
                            className="flex items-center gap-2 rounded-[var(--radius-sm)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]"
                          >
                            <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                            <span>{activeWorkflow.error_message}</span>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Preview Payload before Human Approval */}
                  {activeWorkflow.preview_payload_json && (
                    <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)]">
                      <button
                        type="button"
                        onClick={() => setPreviewExpanded((p) => !p)}
                        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        <span>
                          Bản xem trước kết quả (
                          {activeWorkflow.preview_payload_json.literature_matrix?.length ?? 0} bài báo •{' '}
                          {activeWorkflow.preview_payload_json.research_gaps?.length ?? 0} khoảng trống •{' '}
                          {activeWorkflow.preview_payload_json.blueprint?.length ?? 0} mục dàn ý)
                        </span>
                        {previewExpanded ? (
                          <ChevronUp className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-[var(--text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                        )}
                      </button>

                      {previewExpanded && (
                        <div className="space-y-3 border-t border-[var(--border-default)] p-3.5 text-xs">
                          {/* Blueprint Preview */}
                          {activeWorkflow.preview_payload_json.blueprint &&
                            activeWorkflow.preview_payload_json.blueprint.length > 0 && (
                              <div className="space-y-1.5">
                                <div className="font-semibold text-[var(--text-primary)]">
                                  Dàn ý sẽ được chuyển sang Soạn thảo:
                                </div>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                  {activeWorkflow.preview_payload_json.blueprint.map((sec, idx) => (
                                    <div
                                      key={sec.slug || idx}
                                      className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5"
                                    >
                                      <div className="font-semibold text-[var(--text-primary)]">
                                        {idx + 1}. {sec.title}
                                      </div>
                                      {sec.bullets && sec.bullets.length > 0 && (
                                        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-[var(--text-secondary)]">
                                          {sec.bullets.slice(0, 3).map((b, bIdx) => (
                                            <li key={bIdx}>{b}</li>
                                          ))}
                                        </ul>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                          {/* Gaps Preview */}
                          {activeWorkflow.preview_payload_json.research_gaps &&
                            activeWorkflow.preview_payload_json.research_gaps.length > 0 && (
                              <div className="space-y-1">
                                <div className="font-semibold text-[var(--text-primary)]">
                                  Khoảng trống nghiên cứu phát hiện được:
                                </div>
                                <ul className="list-disc space-y-1 pl-4 text-[var(--text-secondary)]">
                                  {activeWorkflow.preview_payload_json.research_gaps.map((g, idx) => (
                                    <li key={g.id || idx}>
                                      <strong className="text-[var(--text-primary)]">{g.title}:</strong>{' '}
                                      {g.description}
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            )}

                          {/* Markdown Preview fallback */}
                          {(activeWorkflow.preview_payload_json.synthesis_markdown ||
                            activeWorkflow.preview_payload_json.markdown_preview) && (
                            <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
                              {activeWorkflow.preview_payload_json.synthesis_markdown ||
                                activeWorkflow.preview_payload_json.markdown_preview}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* PROMINENT HUMAN-IN-THE-LOOP APPROVAL PANEL */}
                  {canApproveActiveWorkflow && (
                    <div className="space-y-3 rounded-[var(--radius-md)] border-2 border-[var(--status-success)]/50 bg-[var(--status-success-bg)]/35 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <h3 className="text-sm font-bold text-[var(--text-primary)]">
                            Phê duyệt &amp; Chuyển Dàn ý &amp; Bảng sang Soạn thảo
                          </h3>
                          <p className="text-xs text-[var(--text-secondary)]">
                            Chọn dự án và mục bài viết đích ở màn hình Soạn thảo (/studio). Nội dung cũ luôn được sao lưu phiên bản tự động.
                          </p>
                        </div>
                        <Badge variant="warning" size="sm">
                          Chờ xác nhận của bạn
                        </Badge>
                      </div>

                      {projectsLoading ? (
                        <Skeleton height={38} rounded="sm" />
                      ) : projects.length === 0 ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-xs">
                          <span className="text-[var(--text-secondary)]">
                            Bạn chưa có dự án nào trong màn hình Soạn thảo. Hãy tạo dự án mới tại Soạn thảo trước.
                          </span>
                          <Link
                            href="/studio"
                            className="inline-flex items-center gap-1 font-semibold text-[var(--secondary)] hover:underline"
                          >
                            <span>Mở Soạn thảo</span>
                            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </Link>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                          <div className="space-y-1">
                            <label
                              htmlFor="hitl-project-select"
                              className="block text-[11.5px] font-semibold text-[var(--text-primary)]"
                            >
                              1. Dự án Soạn thảo đích
                            </label>
                            <select
                              id="hitl-project-select"
                              value={targetProjectId}
                              onChange={(e) => void handleSelectTargetProject(e.target.value)}
                              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
                            >
                              {projects.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.title}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label
                              htmlFor="hitl-section-select"
                              className="block text-[11.5px] font-semibold text-[var(--text-primary)]"
                            >
                              2. Mục đích trong bài viết
                            </label>
                            <select
                              id="hitl-section-select"
                              value={targetSectionId}
                              disabled={loadingTargetSections}
                              onChange={(e) => setTargetSectionId(e.target.value)}
                              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none disabled:opacity-60"
                            >
                              <option value="__create_sections__">
                                Tự động tạo các mục mới theo Dàn ý
                              </option>
                              {targetSections.map((sec) => (
                                <option key={sec.id} value={sec.id}>
                                  Mục: {sec.title}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <span className="block text-[11.5px] font-semibold text-[var(--text-primary)]">
                              3. Thành phần kèm theo
                            </span>
                            <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-[var(--text-primary)]">
                              <label className="inline-flex cursor-pointer items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  checked={includeMatrix}
                                  onChange={(e) => setIncludeMatrix(e.target.checked)}
                                  className="accent-[var(--secondary)]"
                                />
                                <span>Bảng so sánh</span>
                              </label>
                              <label className="inline-flex cursor-pointer items-center gap-1.5">
                                <input
                                  type="checkbox"
                                  checked={includeGaps}
                                  onChange={(e) => setIncludeGaps(e.target.checked)}
                                  className="accent-[var(--secondary)]"
                                />
                                <span>Khoảng trống nghiên cứu</span>
                              </label>
                            </div>
                          </div>
                        </div>
                      )}

                      {projects.length > 0 && (
                        <div className="flex flex-wrap items-center gap-3 pt-1">
                          <Button
                            variant="primary"
                            size="md"
                            loading={approvingWorkflow}
                            onClick={() => void handleApproveWorkflow()}
                            leftIcon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                          >
                            {approvingWorkflow
                              ? 'Đang chuyển sang Soạn thảo...'
                              : 'Chuyển Dàn ý & Bảng sang Soạn thảo'}
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Approval Confirmation + Direct /studio Link */}
                  {(approvalSuccess || activeWorkflow.status === 'completed') && (
                    <div
                      role="status"
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--status-success)]/40 bg-[var(--status-success-bg)] px-4 py-3 text-xs text-[var(--status-success)]"
                    >
                      <div className="flex items-center gap-2 font-medium">
                        <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
                        <span>
                          {approvalSuccess?.message ||
                            'Quy trình đã hoàn tất và đồng bộ Dàn ý sang màn hình Soạn thảo.'}
                        </span>
                      </div>
                      <Link
                        href="/studio"
                        className="inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--on-primary)] transition-colors hover:bg-[var(--primary-hover)]"
                      >
                        <span>Mở màn hình Soạn thảo</span>
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </Card>
              )}

              {/* Persisted Workflow Runs History */}
              <Card padding="md" className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    Lịch sử quy trình nghiên cứu ({workflows.length})
                  </h3>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void fetchWorkflows()}
                    leftIcon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    Làm mới
                  </Button>
                </div>

                {workflowsLoading ? (
                  <div className="space-y-2">
                    <Skeleton height={48} rounded="sm" />
                    <Skeleton height={48} rounded="sm" />
                  </div>
                ) : workflows.length === 0 ? (
                  <p className="py-3 text-center text-xs text-[var(--text-secondary)]">
                    Chưa có quy trình nào được khởi chạy. Hãy nhập mục tiêu nghiên cứu ở trên để bắt đầu.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {workflows.map((wf) => {
                      const isCurrent = activeWorkflow?.id === wf.id;
                      const info = getWorkflowStatusInfo(wf.status, wf.current_step, wf.total_steps);
                      return (
                        <button
                          key={wf.id}
                          type="button"
                          onClick={() => {
                            setActiveWorkflow(wf);
                            persistActiveWorkflowId(wf.id);
                            setApprovalSuccess(null);
                            setWorkflowError(null);
                          }}
                          className={[
                            'flex w-full flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 py-2.5 text-left transition-colors cursor-pointer',
                            isCurrent
                              ? 'border-[var(--secondary)] bg-[var(--primary-fixed)]'
                              : 'border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)]',
                          ].join(' ')}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                              {wf.goal}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                              Bước {Math.min(wf.total_steps || 3, Math.max(1, wf.current_step || 1))}/
                              {wf.total_steps || 3} • {formatRelativeTime(wf.updated_at)}
                            </div>
                          </div>
                          <Badge variant={info.variant} size="sm" dot>
                            {info.label}
                          </Badge>
                        </button>
                      );
                    })}
                  </div>
                )}
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
