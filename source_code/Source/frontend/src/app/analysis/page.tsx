'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@/services/api';
import { BarChart3, ArrowLeft, CheckCircle2, Clock, Cpu, Search } from 'lucide-react';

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

export default function AnalysisBenchmarksPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<BenchmarkSummary | null>(null);
  const [baselines, setBaselines] = useState<BaselineRow[]>([]);
  const [samples, setSamples] = useState<EvalSample[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    let active = true;
    api.get('/api/analysis/benchmarks?limit=50')
      .then((res) => {
        if (!active || !res.data) return;
        setSummary(res.data.summary || null);
        setBaselines(res.data.baselines || []);
        setSamples(res.data.samples || []);
      })
      .catch((err) => {
        if (active) setError(err?.response?.status === 401 ? 'Please sign in to view RAG benchmark analytics.' : 'Unable to load benchmark results from backend.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const filteredSamples = samples.filter(
    (s) =>
      !search ||
      s.question.toLowerCase().includes(search.toLowerCase()) ||
      s.test_case_id.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen" style={{ background: 'var(--surface)', color: 'var(--on-surface)' }}>
      <header
        className="h-14 px-6 flex items-center justify-between"
        style={{ background: 'var(--surface-container-lowest)', borderBottom: '1px solid var(--outline-variant)' }}
      >
        <div className="flex items-center gap-3">
          <Link href="/studio" className="flex items-center gap-1.5 text-xs font-medium hover:opacity-80" style={{ color: 'var(--primary)' }}>
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Studio</span>
          </Link>
          <span style={{ color: 'var(--outline-variant)' }}>|</span>
          <div className="flex items-center gap-2 font-semibold text-sm">
            <BarChart3 className="w-4 h-4" style={{ color: 'var(--primary)' }} />
            <span>RAG Evaluation &amp; SOTA Benchmarks</span>
          </div>
        </div>
        <Link href="/chat" className="text-xs font-medium hover:underline" style={{ color: 'var(--on-surface-variant)' }}>
          Research Chat
        </Link>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-6">
        {loading && (
          <div className="p-8 text-center text-sm" style={{ color: 'var(--on-surface-variant)' }}>
            Loading evaluation results...
          </div>
        )}

        {error && (
          <div className="p-4 rounded-lg text-sm" style={{ background: 'var(--error-container)', color: 'var(--error)' }}>
            {error}
          </div>
        )}

        {!loading && !error && summary && (
          <>
            {/* KPI Summary Cards */}
            <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: 'Answer Relevance', value: `${(summary.avg_answer_relevance * 100).toFixed(1)}%`, icon: CheckCircle2 },
                { label: 'Faithfulness', value: `${(summary.avg_faithfulness * 100).toFixed(1)}%`, icon: CheckCircle2 },
                { label: 'Context Precision', value: `${(summary.avg_context_precision * 100).toFixed(1)}%`, icon: Cpu },
                { label: 'Evaluated Queries', value: `${summary.total_cases} cases`, icon: Clock },
              ].map((kpi) => (
                <div
                  key={kpi.label}
                  className="p-4 rounded-xl"
                  style={{ background: 'var(--surface-container-lowest)', border: '1px solid var(--outline-variant)' }}
                >
                  <div className="text-xs font-medium mb-1" style={{ color: 'var(--on-surface-variant)' }}>
                    {kpi.label}
                  </div>
                  <div className="text-2xl font-bold font-mono" style={{ color: 'var(--primary)' }}>
                    {kpi.value}
                  </div>
                </div>
              ))}
            </section>

            {/* SOTA Baseline Comparison */}
            <section
              className="p-5 rounded-xl"
              style={{ background: 'var(--surface-container-lowest)', border: '1px solid var(--outline-variant)' }}
            >
              <h2 className="text-sm font-semibold mb-4">Quantitative Comparison Against 5 SOTA Baselines (Qwen2.5 7B)</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--outline-variant)', color: 'var(--on-surface-variant)' }}>
                      <th className="py-2 pr-4">Architecture</th>
                      <th className="py-2 px-3">Relevance</th>
                      <th className="py-2 px-3">Faithfulness</th>
                      <th className="py-2 px-3">Precision</th>
                      <th className="py-2 px-3">Recall</th>
                      <th className="py-2 px-3">Latency (s)</th>
                      <th className="py-2 pl-3">Cost ($/1k)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {baselines.map((b) => {
                      const isOurs = b.model.includes('Ours');
                      return (
                        <tr
                          key={b.model}
                          style={{
                            borderBottom: '1px solid var(--surface-container-high)',
                            fontWeight: isOurs ? 700 : 400,
                            background: isOurs ? 'var(--primary-fixed)' : 'transparent',
                          }}
                        >
                          <td className="py-2.5 pr-4">{b.model}</td>
                          <td className="py-2.5 px-3 font-mono">{b.relevance.toFixed(2)}</td>
                          <td className="py-2.5 px-3 font-mono">{b.faithfulness.toFixed(2)}</td>
                          <td className="py-2.5 px-3 font-mono">{b.context_precision.toFixed(2)}</td>
                          <td className="py-2.5 px-3 font-mono">{b.context_recall.toFixed(2)}</td>
                          <td className="py-2.5 px-3 font-mono">{b.latency_s.toFixed(2)}</td>
                          <td className="py-2.5 pl-3 font-mono">${b.cost_per_1k.toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Per-Query Evaluation Samples */}
            <section
              className="p-5 rounded-xl"
              style={{ background: 'var(--surface-container-lowest)', border: '1px solid var(--outline-variant)' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="text-sm font-semibold">Per-Query Evaluation Trace ({filteredSamples.length})</h2>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border" style={{ borderColor: 'var(--outline-variant)' }}>
                  <Search className="w-3.5 h-3.5" style={{ color: 'var(--on-surface-variant)' }} />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by ID or question..."
                    className="text-xs bg-transparent focus:outline-none w-56"
                  />
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--outline-variant)', color: 'var(--on-surface-variant)' }}>
                      <th className="py-2 pr-3">ID</th>
                      <th className="py-2 px-3">Question</th>
                      <th className="py-2 px-2">Prec.</th>
                      <th className="py-2 px-2">Rec.</th>
                      <th className="py-2 px-2">Faith.</th>
                      <th className="py-2 px-2">Rel.</th>
                      <th className="py-2 pl-2">Loops</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSamples.map((s) => (
                      <tr key={s.test_case_id} style={{ borderBottom: '1px solid var(--surface-container-high)' }}>
                        <td className="py-2 pr-3 font-mono whitespace-nowrap">{s.test_case_id}</td>
                        <td className="py-2 px-3 max-w-md truncate" title={s.question}>{s.question}</td>
                        <td className="py-2 px-2 font-mono">{s.context_precision.toFixed(2)}</td>
                        <td className="py-2 px-2 font-mono">{s.context_recall.toFixed(2)}</td>
                        <td className="py-2 px-2 font-mono">{s.faithfulness.toFixed(2)}</td>
                        <td className="py-2 px-2 font-mono">{s.answer_relevance.toFixed(2)}</td>
                        <td className="py-2 pl-2 font-mono">{s.agent_loop_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

