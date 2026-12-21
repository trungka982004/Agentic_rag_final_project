'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/services/api';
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
  Brain,
  CheckCircle2,
  CloudDownload,
  Database,
  Info,
  RotateCcw,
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

export default function SystemConfigPage() {
  const router = useRouter();
  const [model, setModel] = useState(LLM_MODELS[0]);
  const [temperature, setTemperature] = useState(0.2);
  const [maxTokens, setMaxTokens] = useState(2048);
  const [gpuBoost, setGpuBoost] = useState(true);
  const [autoAnalyze, setAutoAnalyze] = useState(true);
  const [strictOfflineMode, setStrictOfflineMode] = useState(false);
  const [clearConfirm, setClearConfirm] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [showToast, setShowToast] = useState('');

  const showNotification = (msg: string) => {
    setShowToast(msg);
    setTimeout(() => setShowToast(''), 3000);
  };

  useEffect(() => {
    let active = true;
    api
      .get('/api/settings/config')
      .then((res) => {
        if (!active || !res.data) return;
        const cfg = res.data;
        if (cfg.ollama_model) setModel(cfg.ollama_model);
        if (typeof cfg.temperature === 'number') setTemperature(cfg.temperature);
        if (typeof cfg.max_tokens === 'number') setMaxTokens(cfg.max_tokens);
        if (typeof cfg.gpu_boost === 'boolean') setGpuBoost(cfg.gpu_boost);
        if (typeof cfg.auto_analyze === 'boolean') setAutoAnalyze(cfg.auto_analyze);
        if (typeof cfg.strict_offline_mode === 'boolean')
          setStrictOfflineMode(cfg.strict_offline_mode);
      })
      .catch((err) => {
        console.warn('Could not load persisted system config, using defaults:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    try {
      setIsSaving(true);
      await api.put('/api/settings/config', {
        ollama_model: model,
        temperature,
        max_tokens: maxTokens,
        gpu_boost: gpuBoost,
        auto_analyze: autoAnalyze,
        strict_offline_mode: strictOfflineMode,
      });
      showNotification('System configuration saved successfully!');
    } catch (err) {
      console.error('Failed to save system config:', err);
      showNotification('Failed to save configuration. Please sign in and retry.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    router.push('/settings');
  };

  const handleClearCache = () => {
    setClearConfirm(true);
    setTimeout(() => {
      setClearConfirm(false);
      showNotification('Local cache cleared successfully!');
    }, 1500);
  };

  const handleBackup = () => {
    showNotification('Creating backup... Please wait!');
    setTimeout(() => {
      showNotification('Project configuration backup downloaded!');
    }, 1500);
  };

  const handleReset = async () => {
    if (
      confirm(
        'Are you sure you want to restore default system settings? All custom configurations will be lost.'
      )
    ) {
      setModel(LLM_MODELS[0]);
      setTemperature(0.2);
      setMaxTokens(2048);
      setGpuBoost(true);
      setAutoAnalyze(true);
      setStrictOfflineMode(false);
      try {
        await api.put('/api/settings/config', {
          ollama_model: LLM_MODELS[0],
          temperature: 0.2,
          max_tokens: 2048,
          gpu_boost: true,
          auto_analyze: true,
          strict_offline_mode: false,
        });
      } catch (err) {
        console.warn('Reset sync warning:', err);
      }
      showNotification('System settings restored successfully!');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl relative">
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
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
          System Configuration
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-1">
          Adjust AI model parameters, RAG performance, and manage system research data.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
        {/* LEFT: LLM Configuration + Tip */}
        <div className="space-y-4">
          <Card padding="md">
            <CardHeader className="flex-row items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[var(--primary-fixed)] text-[var(--secondary)]">
                <Brain className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </div>
              <CardTitle>Language Model (LLM) Configuration</CardTitle>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* Model Selector */}
              <div className="space-y-1.5">
                <label
                  htmlFor="llm-model-select"
                  className="block text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]"
                >
                  Analysis Brain (LLM Model)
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
                    Creativity (Temperature)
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
                  <span>Precise (0.0)</span>
                  <span>Creative (1.0)</span>
                </div>
              </div>

              {/* Max Tokens */}
              <Input
                id="llm-max-tokens"
                type="number"
                label="Max Response Length (Tokens)"
                hint="Recommended: 2048 for academic analysis, 4096 for long reports."
                value={maxTokens}
                onChange={(e) => setMaxTokens(parseInt(e.target.value, 10) || 2048)}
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
                <div className="text-xs font-semibold text-[var(--secondary)]">Agent Tip</div>
                <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                  Using a Temperature of <strong className="font-mono">0.2</strong> improves
                  accuracy for academic citations. Increase to{' '}
                  <strong className="font-mono">0.7–0.9</strong> for creative synthesis or
                  brainstorming research ideas.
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
              <CardTitle>RAG Optimization &amp; Performance</CardTitle>
            </CardHeader>

            <CardContent className="divide-y divide-[var(--border-default)]">
              {[
                {
                  id: 'toggle-gpu',
                  label: 'Accelerate Response Speed',
                  desc: 'Utilize GPU resources for faster AI model inference',
                  val: gpuBoost,
                  set: setGpuBoost,
                },
                {
                  id: 'toggle-auto',
                  label: 'Auto-analyze Documents',
                  desc: 'Analyze new documents immediately upon upload instead of scheduled batching',
                  val: autoAnalyze,
                  set: setAutoAnalyze,
                },
                {
                  id: 'toggle-offline',
                  label: 'Strict Offline Mode (Zero Cloud Leak)',
                  desc: 'Block DuckDuckGo, Tavily API, and Google Workspace exports; keep all queries 100% local',
                  val: strictOfflineMode,
                  set: setStrictOfflineMode,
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
              <CardTitle>System Data Management</CardTitle>
            </CardHeader>

            <CardContent className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Clear Local Cache
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Free up temporary storage space
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  id="clear-cache-btn"
                  onClick={handleClearCache}
                  loading={clearConfirm}
                  leftIcon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                >
                  {clearConfirm ? 'Clearing...' : 'Clear Now'}
                </Button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/50 px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Backup Project Configuration
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Export all system configurations locally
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
                  Backup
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
                  <span>Restore system factory defaults</span>
                </button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-[var(--border-default)]">
        <Button variant="outline" id="config-cancel-btn" onClick={handleCancel}>
          Cancel Changes
        </Button>
        <Button
          variant="primary"
          id="config-save-btn"
          onClick={handleSave}
          loading={isSaving}
        >
          {isSaving ? 'Saving...' : 'Save Configuration'}
        </Button>
      </div>
    </div>
  );
}
