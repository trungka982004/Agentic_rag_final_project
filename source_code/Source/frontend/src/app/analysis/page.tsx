'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import api, { extractApiError } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { AppShell } from '@/components/layout/AppShell';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Skeleton,
} from '@/components/ui';
import {
  AlertCircle,
  ArrowUpDown,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cpu,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';

interface BenchmarkSummary {
  total_cases: number;
  avg_context_precision: number;
  avg_context_recall: number;
  avg_faithfulness: number;
  avg_answer_relevance: number;
  avg_latency_seconds: number;
  avg_agent_loops: number;
}

interface BaselineRow {
  model: string;
  relevance: number;
  faithfulness: number;
  context_precision: number;
  context_recall: number;
  latency_s: number;
  cost_per_1k: number;
}

interface EvalSample {
  test_case_id: string;
  question: string;
  context_precision: number;
  context_recall: number;
  faithfulness: number;
  answer_relevance: number;
  agent_loop_count: number;
  latency_seconds: number;
}

type BaselineSortKey =
  | 'model'
  | 'relevance'
  | 'faithfulness'
  | 'context_precision'
  | 'context_recall'
  | 'latency_s'
  | 'cost_per_1k';

const ROWS_PER_PAGE = 15;

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

function getMetricStatus(value: number, target: number): {
  label: string;
  variant: 'success' | 'warning' | 'danger';
} {
  if (value >= target) return { label: 'Above Target', variant: 'success' };
  if (value >= target - 0.08) return { label: 'Near Target', variant: 'warning' };
  return { label: 'Below Target', variant: 'danger' };
}

/**
 * Split long baseline architecture names cleanly across 2 SVG lines (U-12: no ellipsis truncation).
 */
function wrapModelLabel(model: string): [string, string?] {
  const trimmed = model.trim();
  if (trimmed.length <= 15) return [trimmed];
  const words = trimmed.split(/\s+/);
  let line1 = '';
  let line2 = '';
  for (const w of words) {
    if (!line1) {
      line1 = w;
    } else if ((line1 + ' ' + w).length <= 16 && !line2) {
      line1 = `${line1} ${w}`;
    } else {
      line2 = line2 ? `${line2} ${w}` : w;
    }
  }
  return line2 ? [line1, line2] : [line1];
}

interface BulletKpiCardProps {
  label: string;
  value: number;
  target: number;
  icon: React.ReactNode;
  accentColor: string;
}

function BulletKpiCard({ label, value, target, icon, accentColor }: BulletKpiCardProps) {
  const safeVal = clamp01(value);
  const safeTarget = clamp01(target);
  const pct = (safeVal * 100).toFixed(1);
  const targetPct = (safeTarget * 100).toFixed(0);
  const delta = ((safeVal - safeTarget) * 100).toFixed(1);
  const deltaSign = safeVal >= safeTarget ? '+' : '';
  const status = getMetricStatus(safeVal, safeTarget);

  const barWidth = safeVal * 200;
  const targetX = safeTarget * 200;
  // U-12: Clamp label anchor away from edges so "Target 90%" never clips near 100%
  const targetLabelX = Math.min(198, Math.max(2, targetX));
  const targetAnchor = targetX >= 155 ? 'end' : targetX <= 45 ? 'start' : 'middle';

  return (
    <Card padding="md" className="flex flex-col justify-between gap-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] text-[var(--primary)]">
            {icon}
          </span>
          <Badge variant={status.variant} size="sm">
            {status.label}
          </Badge>
        </div>
        <div className="text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
          {label}
        </div>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <span className="text-2xl font-bold font-mono tabular-nums text-[var(--text-primary)]">
          {pct}%
        </span>
        <span className="text-[11px] font-mono tabular-nums text-[var(--text-secondary)] whitespace-nowrap">
          Target {targetPct}% ({deltaSign}
          {delta}%)
        </span>
      </div>

      {/* Pure responsive accessible SVG Bullet Chart */}
      <div className="w-full">
        <svg
          viewBox="0 0 200 42"
          className="w-full h-11 overflow-visible"
          role="img"
          aria-label={`${label}: ${pct} percent versus ${targetPct} percent target (${status.label})`}
        >
          <title>{`${label}: ${pct}% (Target: ${targetPct}%)`}</title>

          {/* Target label positioned cleanly above the bar */}
          <text
            x={targetLabelX}
            y={9}
            fontSize="7.5"
            textAnchor={targetAnchor}
            fill="var(--text-primary)"
            fontWeight={600}
            className="font-mono tabular-nums"
          >
            Target {targetPct}%
          </text>

          {/* Qualitative background bands */}
          <rect
            x={0}
            y={15}
            width={120}
            height={12}
            rx={3}
            fill="var(--border-default)"
            fillOpacity={0.55}
          />
          <rect
            x={120}
            y={15}
            width={50}
            height={12}
            fill="var(--bg-subtle)"
            stroke="var(--border-default)"
            strokeWidth={0.5}
          />
          <rect
            x={170}
            y={15}
            width={30}
            height={12}
            rx={3}
            fill="var(--status-success-bg)"
          />

          {/* Actual measure bar */}
          <rect
            x={0}
            y={17.5}
            width={Math.max(2, barWidth)}
            height={7}
            rx={2}
            fill={accentColor}
          />

          {/* Target marker line */}
          <line
            x1={targetX}
            y1={13}
            x2={targetX}
            y2={29}
            stroke="var(--text-primary)"
            strokeWidth={2}
            strokeLinecap="round"
          />

          {/* Direct scale tick labels below the bar */}
          <text
            x={0}
            y={40}
            fontSize="7"
            fill="var(--text-secondary)"
            className="font-mono tabular-nums"
          >
            0%
          </text>
          <text
            x={100}
            y={40}
            fontSize="7"
            textAnchor="middle"
            fill="var(--text-secondary)"
            className="font-mono tabular-nums"
          >
            50%
          </text>
          <text
            x={200}
            y={40}
            fontSize="7"
            textAnchor="end"
            fill="var(--text-secondary)"
            className="font-mono tabular-nums"
          >
            100%
          </text>
        </svg>
      </div>
    </Card>
  );
}

interface BaselineGroupedBarChartProps {
  baselines: BaselineRow[];
  showFaithfulness: boolean;
  showRelevance: boolean;
}

function BaselineGroupedBarChart({
  baselines,
  showFaithfulness,
  showRelevance,
}: BaselineGroupedBarChartProps) {
  if (baselines.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-[var(--text-secondary)]">
        No baseline comparison records available.
      </div>
    );
  }

  // U-12: Generous group width + 2-line wrapped X-axis labels so no label is truncated
  const chartHeight = 274;
  const padTop = 28;
  const padBottom = 72;
  const padLeft = 42;
  const padRight = 22;
  const plotHeight = chartHeight - padTop - padBottom;
  const groupWidth = 142;
  const chartWidth = Math.max(640, padLeft + padRight + baselines.length * groupWidth);
  const ticks = [0, 0.25, 0.5, 0.75, 1.0];

  const activeSeriesCount = (showFaithfulness ? 1 : 0) + (showRelevance ? 1 : 0);
  const singleBarW = activeSeriesCount === 2 ? 28 : 40;
  const barGap = 8;

  return (
    <div className="space-y-1">
      <div className="text-[11px] text-[var(--text-secondary)] lg:hidden text-right">
        Swipe horizontally to inspect all architectures →
      </div>
      <div className="w-full overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full min-w-[640px] h-auto"
          role="img"
          aria-label="Grouped bar chart comparing Faithfulness and Answer Relevance across RAG baseline architectures"
        >
          <title>RAG Baseline Comparison: Faithfulness vs Answer Relevance</title>

          {/* Horizontal gridlines & Y-axis labels */}
          {ticks.map((tick) => {
            const y = padTop + plotHeight * (1 - tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={chartWidth - padRight}
                  y2={y}
                  stroke="var(--border-default)"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize="10"
                  fill="var(--text-secondary)"
                  className="font-mono tabular-nums"
                >
                  {tick.toFixed(2)}
                </text>
              </g>
            );
          })}

          {/* Baseline groups */}
          {baselines.map((row, idx) => {
            const groupCenterX = padLeft + idx * groupWidth + groupWidth / 2;
            const isOurs = row.model.toLowerCase().includes('ours');
            const faithVal = clamp01(row.faithfulness);
            const relVal = clamp01(row.relevance);

            const faithH = faithVal * plotHeight;
            const relH = relVal * plotHeight;
            const baseY = padTop + plotHeight;

            const totalBarsW =
              activeSeriesCount === 2 ? singleBarW * 2 + barGap : singleBarW;
            const startX = groupCenterX - totalBarsW / 2;

            const [line1, line2] = wrapModelLabel(row.model);

            return (
              <g key={row.model}>
                {/* Highlight backdrop for Ours */}
                {isOurs && (
                  <rect
                    x={padLeft + idx * groupWidth + 8}
                    y={padTop - 8}
                    width={groupWidth - 16}
                    height={plotHeight + 12}
                    rx={6}
                    fill="var(--primary-fixed)"
                    fillOpacity={0.65}
                    stroke="var(--primary)"
                    strokeOpacity={0.35}
                    strokeWidth={1}
                  />
                )}

                {/* Faithfulness bar */}
                {showFaithfulness && (
                  <g>
                    <rect
                      x={startX}
                      y={baseY - faithH}
                      width={singleBarW}
                      height={Math.max(2, faithH)}
                      rx={3}
                      fill="var(--primary)"
                    >
                      <title>{`${row.model} — Faithfulness: ${row.faithfulness.toFixed(2)}`}</title>
                    </rect>
                    <text
                      x={startX + singleBarW / 2}
                      y={baseY - faithH - 5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight={600}
                      fill="var(--text-primary)"
                      className="font-mono tabular-nums"
                    >
                      {row.faithfulness.toFixed(2)}
                    </text>
                  </g>
                )}

                {/* Answer Relevance bar */}
                {showRelevance && (
                  <g>
                    <rect
                      x={showFaithfulness ? startX + singleBarW + barGap : startX}
                      y={baseY - relH}
                      width={singleBarW}
                      height={Math.max(2, relH)}
                      rx={3}
                      fill="var(--secondary)"
                    >
                      <title>{`${row.model} — Answer Relevance: ${row.relevance.toFixed(2)}`}</title>
                    </rect>
                    <text
                      x={
                        (showFaithfulness ? startX + singleBarW + barGap : startX) +
                        singleBarW / 2
                      }
                      y={baseY - relH - 5}
                      textAnchor="middle"
                      fontSize="9.5"
                      fontWeight={600}
                      fill="var(--text-primary)"
                      className="font-mono tabular-nums"
                    >
                      {row.relevance.toFixed(2)}
                    </text>
                  </g>
                )}

                {/* Full multi-line X-axis label (no truncation) */}
                <text
                  x={groupCenterX}
                  y={baseY + 18}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight={isOurs ? 700 : 500}
                  fill={isOurs ? 'var(--primary)' : 'var(--text-secondary)'}
                >
                  <tspan x={groupCenterX} dy={0}>
                    {line1}
                  </tspan>
                  {line2 && (
                    <tspan x={groupCenterX} dy={13}>
                      {line2}
                    </tspan>
                  )}
                </text>
                {isOurs && (
                  <text
                    x={groupCenterX}
                    y={baseY + (line2 ? 46 : 34)}
                    textAnchor="middle"
                    fontSize="9"
                    fontWeight={700}
                    fill="var(--secondary)"
                  >
                    ★ LIVE RUN
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export default function AnalysisBenchmarksPage() {
  const { user, loading: authLoading, authError, logout, refetch } = useAuth();
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<BenchmarkSummary | null>(null);
  const [baselines, setBaselines] = useState<BaselineRow[]>([]);
  const [samples, setSamples] = useState<EvalSample[]>([]);

  // Chart toggles
  const [showFaithfulness, setShowFaithfulness] = useState(true);
  const [showRelevance, setShowRelevance] = useState(true);

  // Baseline table sorting
  const [sortKey, setSortKey] = useState<BaselineSortKey>('faithfulness');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Sample search & pagination
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // M-04: Auth guard — redirect unauthenticated users before firing protected API calls
  useEffect(() => {
    if (!authLoading && !user && !authError) {
      router.replace('/login');
    }
  }, [authLoading, user, authError, router]);

  const applyBenchmarkPayload = useCallback((data: {
    summary?: BenchmarkSummary | null;
    baselines?: BaselineRow[];
    samples?: EvalSample[];
  }) => {
    const liveSummary: BenchmarkSummary | null = data.summary || null;
    const rawBaselines: BaselineRow[] = Array.isArray(data.baselines) ? data.baselines : [];
    const rawSamples: EvalSample[] = Array.isArray(data.samples) ? data.samples : [];

    // H-20: Always keep "Proposed Agentic RAG (Ours)" synchronized with live KPI summary
    const syncedBaselines =
      liveSummary && liveSummary.total_cases > 0
        ? rawBaselines.map((row) =>
            row.model.toLowerCase().includes('ours')
              ? {
                  ...row,
                  relevance: Number(liveSummary.avg_answer_relevance.toFixed(4)),
                  faithfulness: Number(liveSummary.avg_faithfulness.toFixed(4)),
                  context_precision: Number(liveSummary.avg_context_precision.toFixed(4)),
                  context_recall: Number(liveSummary.avg_context_recall.toFixed(4)),
                  latency_s: Number(liveSummary.avg_latency_seconds.toFixed(2)),
                }
              : row
          )
        : rawBaselines;

    setSummary(liveSummary);
    setBaselines(syncedBaselines);
    setSamples(rawSamples);
    setPage(1);
  }, []);

  const loadBenchmarks = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      // H-20: Request full benchmark dataset (up to 500 cases) so all cases are browsable
      const res = await api.get('/api/analysis/benchmarks?limit=500');
      if (res.data) {
        applyBenchmarkPayload(res.data);
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load benchmark results from backend.'));
    } finally {
      setLoading(false);
    }
  }, [user, applyBenchmarkPayload]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    api
      .get('/api/analysis/benchmarks?limit=500')
      .then((res) => {
        if (active && res.data) {
          applyBenchmarkPayload(res.data);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(extractApiError(err, 'Unable to load benchmark results from backend.'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, applyBenchmarkPayload]);

  const handleLoadMoreCases = async () => {
    if (!summary || samples.length >= summary.total_cases || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await api.get(
        `/api/analysis/benchmarks?limit=100&offset=${samples.length}`
      );
      const nextChunk: EvalSample[] = Array.isArray(res.data?.samples) ? res.data.samples : [];
      if (nextChunk.length > 0) {
        setSamples((prev) => {
          const seen = new Set(prev.map((s) => s.test_case_id));
          const merged = [...prev];
          for (const item of nextChunk) {
            if (!seen.has(item.test_case_id)) {
              seen.add(item.test_case_id);
              merged.push(item);
            }
          }
          return merged;
        });
      }
    } catch (err) {
      setError(extractApiError(err, 'Unable to load additional benchmark cases.'));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSort = (key: BaselineSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'model' || key === 'latency_s' || key === 'cost_per_1k' ? 'asc' : 'desc');
    }
  };

  const sortedBaselines = useMemo(() => {
    const copy = [...baselines];
    copy.sort((a, b) => {
      if (sortKey === 'model') {
        return sortDir === 'asc'
          ? a.model.localeCompare(b.model)
          : b.model.localeCompare(a.model);
      }
      const diff = a[sortKey] - b[sortKey];
      return sortDir === 'asc' ? diff : -diff;
    });
    return copy;
  }, [baselines, sortKey, sortDir]);

  const filteredSamples = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return samples;
    return samples.filter(
      (s) =>
        s.question.toLowerCase().includes(q) ||
        s.test_case_id.toLowerCase().includes(q)
    );
  }, [samples, search]);

  const totalPages = Math.max(1, Math.ceil(filteredSamples.length / ROWS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);

  const paginatedSamples = useMemo(() => {
    const start = (currentPage - 1) * ROWS_PER_PAGE;
    return filteredSamples.slice(start, start + ROWS_PER_PAGE);
  }, [filteredSamples, currentPage]);

  const toggleSeries = (series: 'faithfulness' | 'relevance') => {
    if (series === 'faithfulness') {
      if (showFaithfulness && !showRelevance) return;
      setShowFaithfulness((prev) => !prev);
    } else {
      if (showRelevance && !showFaithfulness) return;
      setShowRelevance((prev) => !prev);
    }
  };

  if (authLoading) {
    return (
      <div className="flex h-dvh w-full items-center justify-center gap-2.5 bg-[var(--bg-canvas)] text-sm text-[var(--text-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />
        <span>Loading workspace...</span>
      </div>
    );
  }

  if (!user && authError) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center gap-3 bg-[var(--bg-canvas)] px-4 text-center">
        <AlertCircle className="h-6 w-6 text-[var(--status-danger)]" strokeWidth={1.75} aria-hidden="true" />
        <p className="text-sm text-[var(--text-primary)]">{authError}</p>
        <Button variant="primary" size="sm" onClick={() => void refetch()}>
          Retry Connection
        </Button>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex h-dvh w-full items-center justify-center gap-2.5 bg-[var(--bg-canvas)] text-sm text-[var(--text-secondary)]">
        <Loader2 className="h-4 w-4 animate-spin text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />
        <span>Redirecting to sign in...</span>
      </div>
    );
  }

  const hasMoreCasesOnServer = summary ? samples.length < summary.total_cases : false;

  return (
    <AppShell
      fullBleed={false}
      title="RAG Benchmark Analytics"
      subtitle="SOTA Evaluation & Per-Query Trace"
      userEmail={user.email}
      onLogout={logout}
      statusBadge={
        summary ? (
          <Badge variant="secondary" dot>
            {summary.total_cases} Evaluated Queries
          </Badge>
        ) : undefined
      }
      actions={
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadBenchmarks()}
            loading={loading}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          >
            Refresh
          </Button>
          <Link href="/studio">
            <Button variant="primary" size="sm">
              Open Studio
            </Button>
          </Link>
        </div>
      }
    >
      <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6 space-y-6">
        {/* Loading Skeleton */}
        {loading && (
          <div className="space-y-6" aria-label="Loading benchmark analytics">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Card key={i} padding="md" className="space-y-3">
                  <Skeleton height={16} width="60%" />
                  <Skeleton height={30} width="45%" />
                  <Skeleton height={24} width="100%" />
                </Card>
              ))}
            </div>
            <Card padding="md" className="space-y-4">
              <Skeleton height={20} width="40%" />
              <Skeleton height={220} width="100%" rounded="md" />
            </Card>
            <Card padding="md" className="space-y-3">
              <Skeleton height={20} width="35%" />
              <Skeleton height={36} width="100%" />
              <Skeleton height={36} width="100%" />
              <Skeleton height={36} width="100%" />
            </Card>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <Card padding="md" role="alert" className="border-[var(--status-danger)] bg-[var(--status-danger-bg)]">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <AlertCircle className="h-5 w-5 shrink-0 text-[var(--status-danger)]" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-semibold text-[var(--status-danger)]">
                    Benchmark Data Unavailable
                  </h2>
                  <p className="text-xs text-[var(--text-primary)] mt-0.5">{error}</p>
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => void loadBenchmarks()}>
                Retry
              </Button>
            </div>
          </Card>
        )}

        {/* Main Dashboard Content */}
        {!loading && !error && summary && (
          <>
            {/* KPI Summary Strip with Accessible SVG Bullet Charts */}
            <section aria-label="RAG evaluation summary metrics" className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <BulletKpiCard
                  label="Answer Relevance"
                  value={summary.avg_answer_relevance}
                  target={0.85}
                  accentColor="var(--secondary)"
                  icon={<Sparkles className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                />
                <BulletKpiCard
                  label="Faithfulness"
                  value={summary.avg_faithfulness}
                  target={0.9}
                  accentColor="var(--primary)"
                  icon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                />
                <BulletKpiCard
                  label="Context Precision"
                  value={summary.avg_context_precision}
                  target={0.85}
                  accentColor="var(--primary)"
                  icon={<Cpu className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                />
                <BulletKpiCard
                  label="Context Recall"
                  value={summary.avg_context_recall}
                  target={0.85}
                  accentColor="var(--secondary)"
                  icon={<Layers className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                />
              </div>

              {/* Operational Telemetry Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card padding="sm" className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <BarChart3 className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Evaluated Queries
                    </span>
                  </div>
                  <span className="text-sm font-bold font-mono tabular-nums text-[var(--text-primary)]">
                    {summary.total_cases} cases
                  </span>
                </Card>

                <Card padding="sm" className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Clock className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Avg End-to-End Latency
                    </span>
                  </div>
                  <span className="text-sm font-bold font-mono tabular-nums text-[var(--text-primary)]">
                    {summary.avg_latency_seconds.toFixed(2)}s
                  </span>
                </Card>

                <Card padding="sm" className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <RefreshCw className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Avg Agent Reflection Loops
                    </span>
                  </div>
                  <span className="text-sm font-bold font-mono tabular-nums text-[var(--text-primary)]">
                    {summary.avg_agent_loops.toFixed(2)} loops
                  </span>
                </Card>
              </div>
            </section>

            {/* SOTA Baseline Comparison: Grouped Bar Chart + Sortable Table */}
            <Card padding="md">
              <CardHeader className="sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle>Quantitative Comparison Against SOTA Baselines</CardTitle>
                  <CardDescription>
                    Proposed Agentic RAG (Ours) metrics are synchronized directly with your live evaluation run ({summary.total_cases} queries) alongside reference baselines.
                  </CardDescription>
                </div>

                {/* Keyboard-accessible series toggles */}
                <div className="flex items-center gap-2 flex-wrap" role="group" aria-label="Toggle chart data series">
                  <button
                    type="button"
                    aria-pressed={showFaithfulness}
                    onClick={() => toggleSeries('faithfulness')}
                    className={[
                      'inline-flex items-center gap-2 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                      showFaithfulness
                        ? 'border-[var(--primary)] bg-[var(--primary-fixed)] text-[var(--text-primary)]'
                        : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] opacity-70',
                    ].join(' ')}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-[2px] bg-[var(--primary)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>Faithfulness</span>
                    <span className="text-[10px] font-mono uppercase">
                      {showFaithfulness ? 'ON' : 'OFF'}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={showRelevance}
                    onClick={() => toggleSeries('relevance')}
                    className={[
                      'inline-flex items-center gap-2 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                      showRelevance
                        ? 'border-[var(--secondary)] bg-[var(--primary-fixed)] text-[var(--text-primary)]'
                        : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] opacity-70',
                    ].join(' ')}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-[2px] bg-[var(--secondary)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>Answer Relevance</span>
                    <span className="text-[10px] font-mono uppercase">
                      {showRelevance ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <BaselineGroupedBarChart
                  baselines={sortedBaselines}
                  showFaithfulness={showFaithfulness}
                  showRelevance={showRelevance}
                />

                {/* U-12: Narrow viewport scroll hint */}
                <div className="space-y-1">
                  <div className="text-[11px] text-[var(--text-secondary)] lg:hidden text-right">
                    Scroll horizontally to view all metrics →
                  </div>
                  <div className="overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border-default)]">
                    <table className="w-full min-w-[640px] text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-default)] text-[var(--text-secondary)]">
                          {(
                            [
                              { key: 'model', label: 'Architecture', align: 'left' },
                              { key: 'relevance', label: 'Relevance', align: 'right' },
                              { key: 'faithfulness', label: 'Faithfulness', align: 'right' },
                              { key: 'context_precision', label: 'Precision', align: 'right' },
                              { key: 'context_recall', label: 'Recall', align: 'right' },
                              { key: 'latency_s', label: 'Latency (s)', align: 'right' },
                              { key: 'cost_per_1k', label: 'Cost ($/1k)', align: 'right' },
                            ] as const
                          ).map((col) => {
                            const isSorted = sortKey === col.key;
                            return (
                              <th
                                key={col.key}
                                aria-sort={
                                  isSorted
                                    ? sortDir === 'asc'
                                      ? 'ascending'
                                      : 'descending'
                                    : 'none'
                                }
                                className={[
                                  'px-3 py-2.5 font-semibold uppercase tracking-[0.05em] whitespace-nowrap',
                                  col.align === 'right' ? 'text-right' : 'text-left',
                                ].join(' ')}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleSort(col.key)}
                                  className={[
                                    'inline-flex items-center gap-1 cursor-pointer hover:text-[var(--text-primary)] transition-colors',
                                    'focus-visible:outline-none focus-visible:underline',
                                    isSorted ? 'text-[var(--primary)]' : '',
                                  ].join(' ')}
                                >
                                  <span>{col.label}</span>
                                  <ArrowUpDown className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                                </button>
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-default)]">
                        {sortedBaselines.map((b) => {
                          const isOurs = b.model.toLowerCase().includes('ours');
                          return (
                            <tr
                              key={b.model}
                              className={
                                isOurs
                                  ? 'bg-[var(--primary-fixed)]/60 font-semibold text-[var(--text-primary)]'
                                  : 'hover:bg-[var(--bg-subtle)]/60 transition-colors'
                              }
                            >
                              <td className="px-3 py-2.5 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <span>{b.model}</span>
                                  {isOurs && (
                                    <Badge variant="secondary" size="sm">
                                      Live
                                    </Badge>
                                  )}
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {b.relevance.toFixed(2)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {b.faithfulness.toFixed(2)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {b.context_precision.toFixed(2)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {b.context_recall.toFixed(2)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                {b.latency_s.toFixed(2)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                                ${b.cost_per_1k.toFixed(2)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Per-Query Evaluation Samples with Search + Pagination across all 500 cases */}
            <Card padding="md">
              <CardHeader className="sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    <span>Per-Query Evaluation Trace</span>
                    <Badge variant="default" size="sm" className="font-mono tabular-nums">
                      {filteredSamples.length} / {summary.total_cases}
                    </Badge>
                  </CardTitle>
                  <CardDescription>
                    Inspect individual benchmark cases with retrieval precision, recall, faithfulness, relevance, and agent loop count.
                  </CardDescription>
                </div>

                <div className="w-full sm:w-72">
                  <Input
                    size="sm"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Filter by ID or question..."
                    aria-label="Filter evaluation queries by ID or question"
                    leftElement={<Search className="h-3.5 w-3.5" strokeWidth={1.75} />}
                  />
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="text-[11px] text-[var(--text-secondary)] lg:hidden text-right">
                  Scroll horizontally to view all trace columns →
                </div>
                <div className="overflow-x-auto rounded-[var(--radius-sm)] border border-[var(--border-default)]">
                  <table className="w-full min-w-[680px] text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-[var(--bg-subtle)] border-b border-[var(--border-default)] text-[var(--text-secondary)]">
                        <th className="px-3 py-2.5 font-semibold uppercase tracking-[0.05em] whitespace-nowrap">
                          ID
                        </th>
                        <th className="px-3 py-2.5 font-semibold uppercase tracking-[0.05em]">
                          Question
                        </th>
                        <th className="px-2.5 py-2.5 text-right font-semibold uppercase tracking-[0.05em] whitespace-nowrap">
                          Prec.
                        </th>
                        <th className="px-2.5 py-2.5 text-right font-semibold uppercase tracking-[0.05em] whitespace-nowrap">
                          Rec.
                        </th>
                        <th className="px-2.5 py-2.5 text-right font-semibold uppercase tracking-[0.05em] whitespace-nowrap">
                          Faith.
                        </th>
                        <th className="px-2.5 py-2.5 text-right font-semibold uppercase tracking-[0.05em] whitespace-nowrap">
                          Rel.
                        </th>
                        <th className="px-2.5 py-2.5 text-right font-semibold uppercase tracking-[0.05em] whitespace-nowrap">
                          Latency
                        </th>
                        <th className="px-3 py-2.5 text-right font-semibold uppercase tracking-[0.05em] whitespace-nowrap">
                          Loops
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-default)]">
                      {paginatedSamples.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-4 py-8 text-center text-xs text-[var(--text-secondary)]"
                          >
                            No evaluation queries match &ldquo;{search}&rdquo;.
                          </td>
                        </tr>
                      ) : (
                        paginatedSamples.map((s) => (
                          <tr
                            key={s.test_case_id}
                            className="hover:bg-[var(--bg-subtle)]/60 transition-colors"
                          >
                            <td className="px-3 py-2.5 font-mono tabular-nums whitespace-nowrap text-[var(--text-secondary)]">
                              {s.test_case_id}
                            </td>
                            <td
                              className="px-3 py-2.5 max-w-md truncate text-[var(--text-primary)]"
                              title={s.question}
                            >
                              {s.question}
                            </td>
                            <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                              {s.context_precision.toFixed(2)}
                            </td>
                            <td className="px-2.5 py-2.5 text-right font-mono tabular-nums">
                              {s.context_recall.toFixed(2)}
                            </td>
                            <td className="px-2.5 py-2.5 text-right font-mono tabular-nums font-medium">
                              {s.faithfulness.toFixed(2)}
                            </td>
                            <td className="px-2.5 py-2.5 text-right font-mono tabular-nums font-medium">
                              {s.answer_relevance.toFixed(2)}
                            </td>
                            <td className="px-2.5 py-2.5 text-right font-mono tabular-nums text-[var(--text-secondary)]">
                              {typeof s.latency_seconds === 'number'
                                ? `${s.latency_seconds.toFixed(1)}s`
                                : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                              <Badge
                                variant={s.agent_loop_count <= 2 ? 'success' : 'warning'}
                                size="sm"
                              >
                                {s.agent_loop_count}
                              </Badge>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination + Load More Bar */}
                {filteredSamples.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[var(--text-secondary)]">
                    <span className="font-mono tabular-nums">
                      Showing {(currentPage - 1) * ROWS_PER_PAGE + 1}–
                      {Math.min(currentPage * ROWS_PER_PAGE, filteredSamples.length)} of{' '}
                      {filteredSamples.length} loaded queries
                      {hasMoreCasesOnServer && ` (${summary.total_cases} total)`}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {hasMoreCasesOnServer && (
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={loadingMore}
                          onClick={() => void handleLoadMoreCases()}
                        >
                          Load More Cases
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={currentPage <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        leftIcon={<ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                      >
                        Prev
                      </Button>
                      <span className="px-2 font-mono tabular-nums text-[var(--text-primary)]">
                        Page {currentPage} / {totalPages}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={currentPage >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        rightIcon={<ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}
