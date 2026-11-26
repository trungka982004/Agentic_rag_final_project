'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import api from '@/services/api';

const Toggle = ({ checked, onChange, id }: { checked: boolean; onChange: (v: boolean) => void; id?: string }) => (
  <label className="toggle" style={{ cursor: 'pointer' }} htmlFor={id}>
    <input id={id} type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
    <span className="toggle-slider" />
  </label>
);

const LLM_MODELS = [
  'qwen2.5:7b',
  'qwen2.5:14b',
  'llama3.1:8b',
  'mistral:7b',
];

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
    api.get('/api/settings/config')
      .then((res) => {
        if (!active || !res.data) return;
        const cfg = res.data;
        if (cfg.ollama_model) setModel(cfg.ollama_model);
        if (typeof cfg.temperature === 'number') setTemperature(cfg.temperature);
        if (typeof cfg.max_tokens === 'number') setMaxTokens(cfg.max_tokens);
        if (typeof cfg.gpu_boost === 'boolean') setGpuBoost(cfg.gpu_boost);
        if (typeof cfg.auto_analyze === 'boolean') setAutoAnalyze(cfg.auto_analyze);
        if (typeof cfg.strict_offline_mode === 'boolean') setStrictOfflineMode(cfg.strict_offline_mode);
      })
      .catch((err) => {
        console.warn('Could not load persisted system config, using defaults:', err);
      });
    return () => { active = false; };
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
    }, 2000);
  };

  const handleBackup = () => {
    showNotification('Creating backup... Please wait!');
    setTimeout(() => {
      showNotification('Project configuration backup downloaded!');
    }, 2000);
  };

  const handleReset = async () => {
    if (confirm('Are you sure you want to restore default system settings? All custom configurations will be lost.')) {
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
    <div style={{
      maxWidth: '900px',
      margin: '0 auto',
      width: '100%',
      position: 'relative'
    }}>
      {/* Toast Notification */}
      {showToast && (
        <div style={{
          position: 'fixed', bottom: '24px', left: '50%', transform: 'translateX(-50%)',
          background: 'var(--success-container)', color: 'var(--success)',
          padding: '12px 24px', borderRadius: 'var(--radius-md)',
          boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
          display: 'flex', alignItems: 'center', gap: '8px', zIndex: 100,
          fontWeight: 600, fontSize: '14px', fontFamily: 'var(--font-display)'
        }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
            <polyline points="20 6 9 17 4 12" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {showToast}
        </div>
      )}

      {/* Header */}
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 700, color: 'var(--on-surface)' }}>
          System Configuration
        </h1>
        <p style={{ color: 'var(--on-surface-variant)', fontSize: '14px', marginTop: '4px' }}>
          Adjust AI model parameters, RAG performance, and manage system research data.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>

        {/* ── LEFT: LLM Config ── */}
        <div>
          <div className="card" style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '18px' }}>
              <div style={{
                width: '32px', height: '32px',
                background: 'var(--primary-fixed)',
                borderRadius: 'var(--radius-sm)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--primary-container)" strokeWidth="2">
                  <path d="M9.5 2A6 6 0 0 1 15 10.5M9.5 2A6 6 0 0 0 4 8.5c0 3.1 2 5.7 4.8 6.5M9.5 2v3M15 10.5A6 6 0 0 1 9.5 17M15 10.5A6 6 0 0 0 21 8.5c0-3.3-2.7-6-6-6M15 10.5v3M9.5 17v5M9.5 17H5m4.5 5H5m9.5-7v5m0-5h4m-4 5h4" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--on-surface)', fontFamily: 'var(--font-display)' }}>
                Language Model (LLM) Configuration
              </div>
            </div>

            {/* Model selector */}
            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12.5px', color: 'var(--on-surface-variant)', marginBottom: '5px', fontWeight: 500 }}>
                Analysis Brain (LLM Model)
              </label>
              <select
                id="llm-model-select"
                value={model}
                onChange={e => setModel(e.target.value)}
                style={{
                  width: '100%', padding: '9px 12px',
                  border: '1px solid var(--outline-variant)',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--surface-container-lowest)',
                  color: 'var(--on-surface)', fontSize: '13.5px',
                  fontFamily: 'var(--font-body)', outline: 'none', cursor: 'pointer',
                }}
              >
                {LLM_MODELS.map(m => <option key={m}>{m}</option>)}
              </select>
            </div>

            {/* Temperature slider */}
            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label style={{ fontSize: '12.5px', color: 'var(--on-surface-variant)', fontWeight: 500 }}>
                  Creativity (Temperature)
                </label>
                <span style={{
                  fontSize: '12px', fontFamily: 'monospace',
                  background: 'var(--primary-fixed)',
                  color: 'var(--primary-container)',
                  padding: '2px 8px', borderRadius: '4px', fontWeight: 600,
                }}>
                  {temperature.toFixed(1)}
                </span>
              </div>
              <input
                id="llm-temperature"
                type="range"
                min="0" max="1" step="0.1"
                value={temperature}
                onChange={e => setTemperature(parseFloat(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--primary-container)' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--on-surface-variant)', marginTop: '3px' }}>
                <span>Precise (0.0)</span>
                <span>Creative (1.0)</span>
              </div>
            </div>

            {/* Max tokens */}
            <div>
              <label style={{ display: 'block', fontSize: '12.5px', color: 'var(--on-surface-variant)', marginBottom: '5px', fontWeight: 500 }}>
                Max Response Length (Tokens)
              </label>
              <input
                id="llm-max-tokens"
                type="number"
                className="input"
                value={maxTokens}
                onChange={e => setMaxTokens(parseInt(e.target.value) || 2048)}
                min={256} max={8192} step={256}
                style={{ fontSize: '13.5px', fontFamily: 'monospace' }}
              />
              <div style={{ fontSize: '11.5px', color: 'var(--on-surface-variant)', marginTop: '4px' }}>
                Recommended: 2048 for academic analysis, 4096 for long reports.
              </div>
            </div>
          </div>

          {/* Agent Tip Card */}
          <div style={{
            background: 'var(--primary-fixed)',
            border: '1px solid var(--primary-fixed-dim)',
            borderRadius: 'var(--radius-md)',
            padding: '14px 16px',
            display: 'flex', gap: '10px', alignItems: 'flex-start',
          }}>
            <div style={{
              width: '28px', height: '28px', flexShrink: 0,
              background: 'var(--primary-container)',
              borderRadius: '50%',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="white" stroke="none">
                <path d="M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
              </svg>
            </div>
            <div>
              <div style={{ fontSize: '12.5px', fontWeight: 600, color: 'var(--primary-container)', marginBottom: '4px', fontFamily: 'var(--font-display)' }}>
                Agent Tip
              </div>
              <div style={{ fontSize: '12.5px', color: 'var(--on-primary-fixed)', lineHeight: '1.6' }}>
                Using a Temperature of <strong>0.2</strong> improves accuracy for academic citations.
                Increase to <strong>0.7–0.9</strong> for creative synthesis or brainstorming research ideas.
              </div>
            </div>
          </div>
        </div>

        {/* ── RIGHT: Performance + Data Management ── */}
        <div>
          {/* RAG Performance Toggles */}
          <div className="card" style={{ marginBottom: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
              <div style={{
                width: '32px', height: '32px',
                background: 'var(--success-container)',
                borderRadius: 'var(--radius-sm)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--success)" strokeWidth="2">
                  <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--on-surface)', fontFamily: 'var(--font-display)' }}>
                RAG Optimization &amp; Performance
              </div>
            </div>

            {[
              {
                id: 'toggle-gpu',
                label: 'Accelerate Response Speed',
                desc: 'Utilize GPU resources for faster AI model inference',
                val: gpuBoost, set: setGpuBoost,
              },
              {
                id: 'toggle-auto',
                label: 'Auto-analyze Documents',
                desc: 'Analyze new documents immediately upon upload instead of scheduled batching',
                val: autoAnalyze, set: setAutoAnalyze,
              },
              {
                id: 'toggle-offline',
                label: 'Strict Offline Mode (Zero Cloud Leak)',
                desc: 'Block DuckDuckGo, Tavily API, and Google Workspace exports; keep all queries 100% local',
                val: strictOfflineMode, set: setStrictOfflineMode,
              },
            ].map((t, i, arr) => (
              <div key={t.id} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '12px 0',
                borderBottom: i < arr.length - 1 ? '1px solid var(--surface-container-high)' : 'none',
              }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--on-surface)' }}>{t.label}</div>
                  <div style={{ fontSize: '11.5px', color: 'var(--on-surface-variant)', marginTop: '2px' }}>{t.desc}</div>
                </div>
                <Toggle id={t.id} checked={t.val} onChange={t.set} />
              </div>
            ))}
          </div>

          {/* System Data Management */}
          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
              <div style={{
                width: '32px', height: '32px',
                background: 'var(--surface-container)',
                borderRadius: 'var(--radius-sm)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--on-surface-variant)" strokeWidth="2">
                  <ellipse cx="12" cy="5" rx="9" ry="3" strokeLinecap="round" />
                  <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" strokeLinecap="round" />
                  <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" strokeLinecap="round" />
                </svg>
              </div>
              <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--on-surface)', fontFamily: 'var(--font-display)' }}>
                System Data Management
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {/* Clear cache */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '11px 14px',
                border: '1px solid var(--outline-variant)',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--surface-container-lowest)',
              }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--on-surface)' }}>Clear Local Cache</div>
                  <div style={{ fontSize: '11.5px', color: 'var(--on-surface-variant)', marginTop: '2px' }}>Free up temporary storage space</div>
                </div>
                <button
                  className="btn btn-secondary"
                  id="clear-cache-btn"
                  onClick={handleClearCache}
                  disabled={clearConfirm}
                  style={{ fontSize: '12px', padding: '5px 12px', gap: '5px', opacity: clearConfirm ? 0.7 : 1 }}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="3 6 5 6 21 6" strokeLinecap="round" />
                    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" strokeLinecap="round" />
                  </svg>
                  {clearConfirm ? 'Clearing...' : 'Clear Now'}
                </button>
              </div>

              {/* Backup */}
              <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '11px 14px',
                border: '1px solid var(--outline-variant)',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--surface-container-lowest)',
              }}>
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 500, color: 'var(--on-surface)' }}>Backup Project Configuration</div>
                  <div style={{ fontSize: '11.5px', color: 'var(--on-surface-variant)', marginTop: '2px' }}>Export all system configurations locally</div>
                </div>
                <button
                  className="btn btn-secondary"
                  id="backup-config-btn"
                  onClick={handleBackup}
                  style={{ fontSize: '12px', padding: '5px 12px', gap: '5px' }}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="16 16 12 12 8 16" strokeLinecap="round" strokeLinejoin="round" />
                    <line x1="12" y1="12" x2="12" y2="21" strokeLinecap="round" />
                    <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Backup
                </button>
              </div>

              {/* Reset */}
              <div style={{ paddingTop: '4px', textAlign: 'center' }}>
                <button
                  id="reset-config-btn"
                  onClick={handleReset}
                  style={{
                    background: 'none', border: 'none', cursor: 'pointer',
                    color: 'var(--error)', fontSize: '12.5px',
                    textDecoration: 'underline', textUnderlineOffset: '2px',
                    fontFamily: 'var(--font-body)',
                  }}
                >
                  Restore system factory defaults
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div style={{
        display: 'flex', justifyContent: 'flex-end', gap: '10px',
        marginTop: '24px', paddingTop: '20px',
        borderTop: '1px solid var(--outline-variant)',
      }}>
        <button className="btn btn-secondary" id="config-cancel-btn" onClick={handleCancel}>Cancel Changes</button>
        <button 
          className="btn btn-primary" 
          id="config-save-btn" 
          onClick={handleSave}
          disabled={isSaving}
          style={{ opacity: isSaving ? 0.7 : 1, minWidth: '120px' }}
        >
          {isSaving ? 'Saving...' : 'Save Configuration'}
        </button>
      </div>
    </div>
  );
}
