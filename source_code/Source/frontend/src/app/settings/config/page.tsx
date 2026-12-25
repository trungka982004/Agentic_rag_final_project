'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  apiGetAiStatus,
  apiGetSystemConfig,
  apiListAiJobs,
  apiUpdateSystemConfig,
  extractApiError,
} from '@/services/api';
import type { AiEngineMode, AiJobStatus, DualEngineStatus } from '@/types';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
} from '@/components/ui';
import {
  Activity,
  AlertCircle,
  Brain,
  CheckCircle2,
  Cloud,
  CloudDownload,
  Cpu,
  Database,
  Info,
  Layers,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';

function Switch({
  checked,
  onChange,
  id,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  id?: string;
  label: string;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={[
        'relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface)]',
        checked ? 'bg-[var(--primary)]' : 'bg-[var(--border-default)]',
      ].join(' ')}
    >
      <span
        className={[
          'pointer-events-none inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-5' : 'translate-x-0.5',
        ].join(' ')}
      />
    </button>
  );
}

const LLM_MODELS = ['qwen2.5:7b', 'qwen2.5:14b', 'llama3.1:8b', 'mistral:7b'];

interface EngineModeOption {
  id: AiEngineMode;
  title: string;
  badge: string;
  badgeVariant: 'success' | 'secondary' | 'primary';
  desc: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
}

const DUAL_ENGINE_MODES: EngineModeOption[] = [
  {
    id: 'local',
    title: 'Chế độ Bảo mật Nội bộ / Local Qwen',
    badge: '100% Nội bộ',
    badgeVariant: 'success',
    desc: 'Toàn bộ xử lý chạy cục bộ trên máy chủ nội bộ (Qwen2.5-7B + bge-m3). Không gửi dữ liệu ra ngoài Internet — an toàn tuyệt đối cho bản thảo mật.',
    icon: ShieldCheck,
  },
  {
    id: 'hybrid',
    title: 'Hybrid Song song (Qwen + Gemini)',
    badge: 'Khuyên dùng',
    badgeVariant: 'secondary',
    desc: 'Chạy song song Local Qwen (bản thảo riêng tư) và Gemini Flash/Pro (đọc tài liệu công khai, khảo sát đa bài báo, phản biện kép), tự động dự phòng hai chiều.',
    icon: Sparkles,
  },
  {
    id: 'cloud',
    title: 'Ưu tiên Cloud (Gemini)',
    badge: 'Ngữ cảnh lớn',
    badgeVariant: 'primary',
    desc: 'Ưu tiên Gemini Flash/Pro cho ngữ cảnh lên tới 1M tokens và tốc độ tổng hợp cao, tự động quay về Local Qwen khi gặp giới hạn 429 hoặc mất mạng.',
    icon: Cloud,
  },
];

function broadcastConfigUpdate(detail: {
  strict_offline_mode: boolean;
  ai_engine_mode: AiEngineMode;
  reranker_enabled: boolean;
}) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('scistudio:config-updated', { detail }));
  }
}

export default function SystemConfigPage() {
  const router = useRouter();
  const [model, setModel] = useState(LLM_MODELS[0]);
  const [temperature, setTemperature] = useState(0.2);
  // M-14: Keep string input state so user can smoothly clear and type new values
  const [maxTokensInput, setMaxTokensInput] = useState('2048');
  const [maxTokensError, setMaxTokensError] = useState<string | undefined>(undefined);
  const [gpuBoost, setGpuBoost] = useState(true);
  const [autoAnalyze, setAutoAnalyze] = useState(true);
  const [strictOfflineMode, setStrictOfflineMode] = useState(false);
  const [aiEngineMode, setAiEngineMode] = useState<AiEngineMode>('hybrid');
  const [rerankerEnabled, setRerankerEnabled] = useState(true);

  const [aiStatus, setAiStatus] = useState<DualEngineStatus | null>(null);
  const [recentJobs, setRecentJobs] = useState<AiJobStatus[]>([]);
  const [refreshingStatus, setRefreshingStatus] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const showNotification = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchLiveStatus = useCallback(async () => {
    setRefreshingStatus(true);
    try {
      const [statusData, jobsData] = await Promise.all([
        apiGetAiStatus().catch(() => null),
        apiListAiJobs().catch(() => [] as AiJobStatus[]),
      ]);
      if (statusData) setAiStatus(statusData);
      setRecentJobs(Array.isArray(jobsData) ? jobsData : []);
    } finally {
      setRefreshingStatus(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiGetSystemConfig()
      .then((cfg) => {
        if (!active || !cfg) return;
        if (cfg.ollama_model) setModel(cfg.ollama_model);
        if (typeof cfg.temperature === 'number') setTemperature(cfg.temperature);
        if (typeof cfg.max_tokens === 'number') setMaxTokensInput(String(cfg.max_tokens));
        if (typeof cfg.gpu_boost === 'boolean') setGpuBoost(cfg.gpu_boost);
        if (typeof cfg.auto_analyze === 'boolean') setAutoAnalyze(cfg.auto_analyze);
        if (typeof cfg.strict_offline_mode === 'boolean')
          setStrictOfflineMode(cfg.strict_offline_mode);
        if (
          cfg.ai_engine_mode === 'local' ||
          cfg.ai_engine_mode === 'hybrid' ||
          cfg.ai_engine_mode === 'cloud'
        ) {
          setAiEngineMode(cfg.ai_engine_mode);
        } else if (cfg.strict_offline_mode) {
          setAiEngineMode('local');
        }
        if (typeof cfg.reranker_enabled === 'boolean') {
          setRerankerEnabled(cfg.reranker_enabled);
        }
      })
      .catch((err) => {
        if (active) {
          showNotification(
            extractApiError(err, 'Không thể tải cấu hình hệ thống đã lưu; đang dùng mặc định.'),
            'error'
          );
        }
      });

    Promise.all([
      apiGetAiStatus().catch(() => null),
      apiListAiJobs().catch(() => [] as AiJobStatus[]),
    ]).then(([statusData, jobsData]) => {
      if (!active) return;
      if (statusData) setAiStatus(statusData);
      setRecentJobs(Array.isArray(jobsData) ? jobsData : []);
    });

    const onExternalConfigUpdate = (e: Event) => {
      const detail = (e as CustomEvent<{
        strict_offline_mode?: boolean;
        ai_engine_mode?: AiEngineMode;
        reranker_enabled?: boolean;
      }>).detail;
      if (!detail) return;
      if (typeof detail.strict_offline_mode === 'boolean') {
        setStrictOfflineMode(detail.strict_offline_mode);
      }
      if (detail.ai_engine_mode) {
        setAiEngineMode(detail.ai_engine_mode);
      }
      if (typeof detail.reranker_enabled === 'boolean') {
        setRerankerEnabled(detail.reranker_enabled);
      }
      void fetchLiveStatus();
    };

    window.addEventListener('scistudio:config-updated', onExternalConfigUpdate);
    return () => {
      active = false;
      window.removeEventListener('scistudio:config-updated', onExternalConfigUpdate);
    };
  }, [fetchLiveStatus]);

  const handleSelectEngineMode = (nextMode: AiEngineMode) => {
    setAiEngineMode(nextMode);
    if (nextMode === 'local') {
      setStrictOfflineMode(true);
    } else if (strictOfflineMode) {
      setStrictOfflineMode(false);
    }
  };

  const handleToggleStrictOffline = (nextOffline: boolean) => {
    setStrictOfflineMode(nextOffline);
    if (nextOffline) {
      setAiEngineMode('local');
    } else if (aiEngineMode === 'local') {
      setAiEngineMode('hybrid');
    }
  };

  const parseMaxTokens = (): number | null => {
    const trimmed = maxTokensInput.trim();
    if (!trimmed) {
      setMaxTokensError('Nhập giá trị từ 256 đến 8192.');
      return null;
    }
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 256 || parsed > 8192) {
      setMaxTokensError('Độ dài tối đa phải là số nguyên từ 256 đến 8192.');
      return null;
    }
    setMaxTokensError(undefined);
    return parsed;
  };

  const handleSave = async () => {
    const validTokens = parseMaxTokens();
    if (validTokens === null) {
      showNotification('Vui lòng kiểm tra lại các tham số không hợp lệ trước khi lưu.', 'error');
      return;
    }

    const effectiveMode: AiEngineMode = strictOfflineMode ? 'local' : aiEngineMode;

    try {
      setIsSaving(true);
      await apiUpdateSystemConfig({
        ollama_model: model,
        temperature,
        max_tokens: validTokens,
        gpu_boost: gpuBoost,
        auto_analyze: autoAnalyze,
        strict_offline_mode: strictOfflineMode,
        ai_engine_mode: effectiveMode,
        reranker_enabled: rerankerEnabled,
      });
      broadcastConfigUpdate({
        strict_offline_mode: strictOfflineMode,
        ai_engine_mode: effectiveMode,
        reranker_enabled: rerankerEnabled,
      });
      void fetchLiveStatus();
      showNotification('Đã lưu cấu hình hệ thống & Dual-Engine thành công!', 'success');
    } catch (err) {
      showNotification(
        extractApiError(err, 'Không thể lưu cấu hình. Vui lòng đăng nhập lại và thử lại.'),
        'error'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    router.push('/settings');
  };

  const handleClearCache = () => {
    if (typeof window === 'undefined') return;
    const keysToClear = [
      'active_domain',
      'custom_domains',
      'profile_data',
      'saved_snippets',
      'academic_integrations',
    ];
    let cleared = 0;
    for (const k of keysToClear) {
      if (window.localStorage.getItem(k) !== null) {
        window.localStorage.removeItem(k);
        cleared++;
      }
    }
    showNotification(
      cleared > 0
        ? `Đã dọn ${cleared} mục bộ nhớ đệm cục bộ trên trình duyệt.`
        : 'Bộ nhớ đệm trình duyệt đã sạch.',
      'success'
    );
  };

  const handleBackup = () => {
    const parsedTokens = parseInt(maxTokensInput, 10);
    const payload = JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        config: {
          ollama_model: model,
          temperature,
          max_tokens: Number.isFinite(parsedTokens) ? parsedTokens : 2048,
          gpu_boost: gpuBoost,
          auto_analyze: autoAnalyze,
          strict_offline_mode: strictOfflineMode,
          ai_engine_mode: strictOfflineMode ? 'local' : aiEngineMode,
          reranker_enabled: rerankerEnabled,
        },
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `scistudio_system_config_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification('Đã tải xuống bản sao lưu cấu hình (.json).', 'success');
  };

  const handleReset = async () => {
    if (
      confirm(
        'Bạn có chắc chắn muốn khôi phục toàn bộ cấu hình về mặc định ban đầu không?'
      )
    ) {
      setModel(LLM_MODELS[0]);
      setTemperature(0.2);
      setMaxTokensInput('2048');
      setMaxTokensError(undefined);
      setGpuBoost(true);
      setAutoAnalyze(true);
      setStrictOfflineMode(false);
      setAiEngineMode('hybrid');
      setRerankerEnabled(true);
      try {
        await apiUpdateSystemConfig({
          ollama_model: LLM_MODELS[0],
          temperature: 0.2,
          max_tokens: 2048,
          gpu_boost: true,
          auto_analyze: true,
          strict_offline_mode: false,
          ai_engine_mode: 'hybrid',
          reranker_enabled: true,
        });
        broadcastConfigUpdate({
          strict_offline_mode: false,
          ai_engine_mode: 'hybrid',
          reranker_enabled: true,
        });
        void fetchLiveStatus();
        showNotification('Đã khôi phục cấu hình mặc định!', 'success');
      } catch (err) {
        showNotification(
          extractApiError(err, 'Không thể đồng bộ cấu hình mặc định lên máy chủ.'),
          'error'
        );
      }
    }
  };

  const queuePending = Number(aiStatus?.queue_stats?.pending ?? 0);
  const queueRunning = Number(aiStatus?.queue_stats?.running ?? 0);
  const queueCompleted = Number(aiStatus?.queue_stats?.completed ?? 0);

  return (
    <div className="space-y-6 max-w-4xl relative pb-8">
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Cấu hình Hệ thống &amp; Dual-Engine AI
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Điều phối chế độ vận hành Hybrid Dual-Engine (Qwen Local + Gemini Cloud), bộ chấm điểm
            nhanh Reranker và bảo mật dữ liệu nội bộ.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          loading={refreshingStatus}
          onClick={() => void fetchLiveStatus()}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
        >
          Cập nhật trạng thái
        </Button>
      </div>

      {/* Live Dual-Engine / Reranker / Priority Queue Health Strip */}
      <Card padding="md" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
            <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              Trạng thái hạ tầng AI trực tiếp
            </span>
          </div>
          <Badge
            variant={strictOfflineMode ? 'success' : 'secondary'}
            size="sm"
            dot
          >
            {strictOfflineMode
              ? 'Chế độ Bảo mật Nội bộ (Offline)'
              : aiEngineMode === 'cloud'
                ? 'Đang chạy: Ưu tiên Cloud'
                : 'Đang chạy: Hybrid Song song'}
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Local Qwen */}
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                Local GPU (Qwen)
              </span>
              <Badge
                variant={aiStatus?.local_available !== false ? 'success' : 'warning'}
                size="sm"
                dot
              >
                {aiStatus?.local_available !== false ? 'Sẵn sàng' : 'Chờ Ollama'}
              </Badge>
            </div>
            <div className="text-xs font-mono font-semibold text-[var(--text-primary)] truncate">
              {aiStatus?.local_model || model}
            </div>
          </div>

          {/* Cloud Gemini */}
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                Cloud (Gemini)
              </span>
              <Badge
                variant={
                  strictOfflineMode
                    ? 'default'
                    : aiStatus?.cloud_available || aiStatus?.gemini_available
                      ? 'success'
                      : 'warning'
                }
                size="sm"
                dot
              >
                {strictOfflineMode
                  ? 'Đã khóa Offline'
                  : aiStatus?.cloud_available || aiStatus?.gemini_available
                    ? 'Đã kết nối'
                    : aiStatus?.cloud_configured
                      ? 'Sẵn sàng (Fallback)'
                      : 'Dự phòng Local'}
              </Badge>
            </div>
            <div className="text-xs font-mono text-[var(--text-primary)] truncate">
              {aiStatus?.gemini_fast_model || 'gemini-2.5-flash'} / Pro
            </div>
          </div>

          {/* Fast Reranker */}
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Fast Reranker
              </span>
              <Badge
                variant={rerankerEnabled ? 'success' : 'default'}
                size="sm"
                dot
              >
                {rerankerEnabled
                  ? aiStatus?.reranker_loaded ||
                    (aiStatus?.reranker_backend &&
                      aiStatus.reranker_backend !== 'deterministic_fallback')
                    ? 'Model Cục bộ'
                    : 'Nhanh (<0.5s)'
                  : 'Đang tắt'}
              </Badge>
            </div>
            <div className="text-xs font-mono text-[var(--text-primary)] truncate">
              {aiStatus?.reranker_model || 'bge-reranker-v2-m3'}
            </div>
          </div>

          {/* Priority Job Queue */}
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 p-3 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)] flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5" aria-hidden="true" />
                Hàng đợi Ưu tiên
              </span>
              <Badge
                variant={queueRunning > 0 || queuePending > 0 ? 'warning' : 'success'}
                size="sm"
                dot
              >
                {queueRunning > 0 ? `${queueRunning} đang chạy` : 'Thông thoáng'}
              </Badge>
            </div>
            <div className="text-xs font-mono tabular-nums text-[var(--text-primary)]">
              Chờ: {queuePending} • Hoàn tất: {queueCompleted || recentJobs.length}
            </div>
          </div>
        </div>
      </Card>

      {/* Hybrid Dual-Engine Mode Selector */}
      <Card padding="md">
        <CardHeader className="flex-row items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
              <Sparkles className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div>
              <CardTitle>Chế độ vận hành Hybrid Dual-Engine</CardTitle>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Chọn cách SciStudio phân phối tác vụ giữa mô hình cục bộ (Local Qwen) và Cloud
                (Gemini Flash/Pro).
              </p>
            </div>
          </div>
        </CardHeader>

        <CardContent>
          <div
            role="radiogroup"
            aria-label="Chế độ Hybrid Dual-Engine"
            className="grid grid-cols-1 md:grid-cols-3 gap-3"
          >
            {DUAL_ENGINE_MODES.map((option) => {
              const Icon = option.icon;
              const effectiveSelected = strictOfflineMode
                ? option.id === 'local'
                : aiEngineMode === option.id;

              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={effectiveSelected}
                  onClick={() => handleSelectEngineMode(option.id)}
                  className={[
                    'flex flex-col items-start gap-2.5 rounded-[var(--radius-md)] p-3.5 text-left transition-all cursor-pointer',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
                    effectiveSelected
                      ? 'border-2 border-[var(--primary)] bg-[var(--primary-fixed)]/45 shadow-[var(--shadow-1)]'
                      : 'border border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--primary)]/60 hover:bg-[var(--bg-subtle)]/50',
                  ].join(' ')}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <div
                      className={[
                        'flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)]',
                        effectiveSelected
                          ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                          : 'bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
                      ].join(' ')}
                    >
                      <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden={true} />
                    </div>
                    <Badge variant={option.badgeVariant} size="sm">
                      {option.badge}
                    </Badge>
                  </div>

                  <div className="space-y-1">
                    <div className="text-xs font-bold text-[var(--text-primary)] leading-snug">
                      {option.title}
                    </div>
                    <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {option.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* LEFT: LLM Configuration + Tip */}
        <div className="space-y-4">
          <Card padding="md">
            <CardHeader className="flex-row items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
                <Brain className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <CardTitle>Cấu hình Mô hình Cục bộ (Local LLM)</CardTitle>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* Model Selector */}
              <div className="space-y-1.5">
                <label
                  htmlFor="llm-model-select"
                  className="block text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]"
                >
                  Mô hình phân tích cục bộ (Ollama)
                </label>
                <select
                  id="llm-model-select"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="h-10 w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] cursor-pointer"
                >
                  {LLM_MODELS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              {/* Temperature Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="llm-temperature"
                    className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]"
                  >
                    Độ sáng tạo (Temperature)
                  </label>
                  <Badge variant="secondary" size="sm" className="font-mono tabular-nums">
                    {temperature.toFixed(1)}
                  </Badge>
                </div>
                <input
                  id="llm-temperature"
                  type="range"
                  min="0"
                  max="1"
                  step="0.1"
                  value={temperature}
                  onChange={(e) => setTemperature(parseFloat(e.target.value))}
                  className="w-full accent-[var(--primary)] cursor-pointer"
                />
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--text-secondary)]">
                  <span>Chính xác (0.0)</span>
                  <span>Sáng tạo (1.0)</span>
                </div>
              </div>

              {/* Max Tokens */}
              <Input
                id="llm-max-tokens"
                type="number"
                label="Độ dài phản hồi tối đa (Tokens)"
                hint="Cho phép: 256–8192. Khuyên dùng: 2048 cho phân tích, 4096 cho báo cáo tổng hợp."
                error={maxTokensError}
                value={maxTokensInput}
                onChange={(e) => {
                  setMaxTokensInput(e.target.value);
                  if (maxTokensError) setMaxTokensError(undefined);
                }}
                onBlur={() => {
                  void parseMaxTokens();
                }}
                min={256}
                max={8192}
                step={256}
                className="font-mono tabular-nums"
              />
            </CardContent>
          </Card>

          {/* Agent Tip Card */}
          <Card
            padding="sm"
            className="border-[var(--primary-fixed-dim)] bg-[var(--primary-fixed)]/50"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-[var(--on-primary)]">
                <Info className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[var(--secondary)]">Gợi ý học thuật</div>
                <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                  Đặt Temperature ở mức <strong className="font-mono">0.2</strong> giúp trích dẫn
                  chính xác và hạn chế suy diễn. Bật{' '}
                  <strong>Chế độ Bảo mật Nội bộ</strong> trên thanh bên bất cứ lúc nào khi soạn bản
                  thảo mật chưa công bố.
                </p>
              </div>
            </div>
          </Card>
        </div>

        {/* RIGHT: RAG Performance + Data Management */}
        <div className="space-y-4">
          {/* RAG Performance Toggles */}
          <Card padding="md">
            <CardHeader className="flex-row items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--status-success-bg)] text-[var(--status-success)]">
                <Zap className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <CardTitle>Tối ưu RAG, Reranker &amp; Bảo mật</CardTitle>
            </CardHeader>

            <CardContent className="divide-y divide-[var(--border-default)]">
              {[
                {
                  id: 'toggle-offline',
                  label: 'Chế độ Bảo mật Nội bộ (Strict Offline Mode)',
                  desc: 'Khóa hoàn toàn Gemini Cloud, tìm kiếm web và xuất Cloud; giữ 100% dữ liệu trên máy chủ nội bộ',
                  val: strictOfflineMode,
                  set: handleToggleStrictOffline,
                },
                {
                  id: 'toggle-reranker',
                  label: 'Bộ chấm điểm & Kiểm chứng nhanh (bge-reranker-v2-m3)',
                  desc: 'Chấm điểm tài liệu & kiểm chứng câu Tầng 1 siêu tốc (<0.5s), giảm 40–60% lượt gọi LLM',
                  val: rerankerEnabled,
                  set: setRerankerEnabled,
                },
                {
                  id: 'toggle-gpu',
                  label: 'Tăng tốc phản hồi bằng GPU',
                  desc: 'Ưu tiên tài nguyên GPU cục bộ để suy luận nhanh hơn',
                  val: gpuBoost,
                  set: setGpuBoost,
                },
                {
                  id: 'toggle-auto',
                  label: 'Tự động trích xuất Thẻ tóm tắt khi tải PDF',
                  desc: 'Chạy Smart Ingestion AI ngay khi có bài báo mới thay vì đợi chạy theo đợt',
                  val: autoAnalyze,
                  set: setAutoAnalyze,
                },
              ].map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {t.label}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] mt-0.5">{t.desc}</div>
                  </div>
                  <Switch id={t.id} checked={t.val} onChange={t.set} label={t.label} />
                </div>
              ))}
            </CardContent>
          </Card>

          {/* System Data Management */}
          <Card padding="md">
            <CardHeader className="flex-row items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                <Database className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <CardTitle>Quản lý dữ liệu cấu hình</CardTitle>
            </CardHeader>

            <CardContent className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Dọn bộ nhớ đệm trình duyệt
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Xóa cache giao diện cục bộ (chuyên ngành tùy chỉnh, ghi chú tạm)
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  id="clear-cache-btn"
                  onClick={handleClearCache}
                  leftIcon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                >
                  Dọn ngay
                </Button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Sao lưu cấu hình hệ thống
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Tải tệp JSON lưu toàn bộ thiết lập hiện tại về máy
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  id="backup-config-btn"
                  onClick={handleBackup}
                  leftIcon={
                    <CloudDownload className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  }
                >
                  Tải JSON
                </Button>
              </div>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  id="reset-config-btn"
                  onClick={handleReset}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--status-danger)] hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>Khôi phục cài đặt mặc định ban đầu</span>
                </button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--border-default)]">
        <Button variant="outline" id="config-cancel-btn" onClick={handleCancel}>
          Hủy thay đổi
        </Button>
        <Button
          variant="primary"
          id="config-save-btn"
          onClick={handleSave}
          loading={isSaving}
        >
          {isSaving ? 'Đang lưu...' : 'Lưu cấu hình'}
        </Button>
      </div>
    </div>
  );
}
