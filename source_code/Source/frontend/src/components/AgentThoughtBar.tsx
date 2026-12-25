'use client';

import React, { memo, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  Cpu,
  Globe,
  GraduationCap,
  Loader2,
  Scale,
  Share2,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { ActiveNode } from '@/types';
import { getNodeInfo } from '@/lib/utils';

interface AgentThoughtBarProps {
  nodes: ActiveNode[];
  isStreaming: boolean;
}

const NODE_LABELS: Record<string, string> = {
  router: 'Routing Query',
  router_node: 'Routing Query',
  retrieve: 'Retrieving Local Corpus',
  retrieve_local: 'Retrieving Local Corpus',
  retrieve_node: 'Retrieving Local Corpus',
  grade: 'Grading Document Relevance',
  grade_documents: 'Grading Document Relevance',
  grader_node: 'Grading Document Relevance',
  web_search: 'Searching Web Literature',
  web_search_node: 'Searching Web Literature',
  tavily_search: 'Searching Web Literature',
  expert_consult: 'Consulting Domain Expert',
  expert_node: 'Consulting Domain Expert',
  python_repl: 'Running Python Analysis',
  python_code_interpreter: 'Running Python Analysis',
  generate: 'Synthesizing Answer',
  generator_node: 'Synthesizing Answer',
  export_report: 'Exporting Workspace Report',
  export_workspace: 'Exporting Workspace Report',
  export_node: 'Exporting Workspace Report',
  export: 'Exporting Workspace Report',
};

function resolveNodeLabel(nodeName: string): string {
  const clean = (nodeName || '').toLowerCase().trim();
  if (NODE_LABELS[clean]) return NODE_LABELS[clean];
  return getNodeInfo(nodeName).label;
}

function getNodeIcon(
  nodeName: string
): React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }> {
  const clean = (nodeName || '').toLowerCase().trim();
  if (clean.includes('router')) return Compass;
  if (clean.includes('retrieve')) return BookOpen;
  if (clean.includes('grade')) return Scale;
  if (clean.includes('web') || clean.includes('tavily')) return Globe;
  if (clean.includes('expert')) return GraduationCap;
  if (clean.includes('python')) return Terminal;
  if (clean.includes('generat')) return Sparkles;
  if (clean.includes('export')) return Share2;
  return Cpu;
}

const AgentThoughtBar = memo(function AgentThoughtBar({ nodes, isStreaming }: AgentThoughtBarProps) {
  const [expanded, setExpanded] = useState(isStreaming);
  const wasStreamingRef = useRef(isStreaming);

  // Auto-collapse into a compact summary once streaming finishes, while remaining expandable (H-09)
  useEffect(() => {
    if (wasStreamingRef.current && !isStreaming) {
      setExpanded(false);
    } else if (!wasStreamingRef.current && isStreaming) {
      setExpanded(true);
    }
    wasStreamingRef.current = isStreaming;
  }, [isStreaming]);

  if (nodes.length === 0 && !isStreaming) return null;

  // Always pick the latest running step (or the most recent step) so header never freezes on the first step
  const latestRunningNode = [...nodes].reverse().find((n) => n.status === 'running');
  const latestNode = latestRunningNode ?? nodes[nodes.length - 1];
  const isRunning = isStreaming;

  const activeStepLabel = isRunning
    ? latestNode
      ? resolveNodeLabel(latestNode.name)
      : 'Processing reasoning pipeline...'
    : `Completed ${nodes.length} reasoning ${nodes.length === 1 ? 'step' : 'steps'}`;

  return (
    <div
      className="mb-2.5 ml-9 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-1)]"
      aria-label="Agent reasoning timeline"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-2">
          {isRunning ? (
            <Loader2
              className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--secondary)]"
              strokeWidth={1.75}
              aria-hidden={true}
            />
          ) : (
            <CheckCircle2
              className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]"
              strokeWidth={1.75}
              aria-hidden={true}
            />
          )}
          <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
            {activeStepLabel}
          </span>
          <span
            className={[
              'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
              isRunning
                ? 'border-[var(--secondary)]/30 bg-[var(--primary-fixed)] text-[var(--secondary)]'
                : 'border-[var(--status-success)]/30 bg-[var(--status-success-bg)] text-[var(--status-success)]',
            ].join(' ')}
          >
            {isRunning ? 'Active' : 'Complete'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
          <span>
            {nodes.length} {nodes.length === 1 ? 'step' : 'steps'}
          </span>
          {expanded ? (
            <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden={true} />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden={true} />
          )}
        </div>
      </button>

      {expanded && nodes.length > 0 && (
        <ol className="m-0 list-none space-y-2 border-t border-[var(--border-default)] bg-[var(--bg-canvas)]/60 px-3.5 py-2.5">
          {nodes.map((n, idx) => {
            const label = resolveNodeLabel(n.name);
            const NodeIcon = getNodeIcon(n.name);
            const stepRunning = n.status === 'running' && isStreaming;
            const isLast = idx === nodes.length - 1;

            return (
              <li key={`${n.name}-${idx}`} className="relative flex items-center justify-between gap-3">
                {!isLast && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-[-10px] left-[11px] top-6 w-px bg-[var(--border-default)]"
                  />
                )}
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={[
                      'relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border',
                      stepRunning
                        ? 'border-[var(--secondary)] bg-[var(--primary-fixed)] text-[var(--secondary)]'
                        : 'border-[var(--status-success)]/40 bg-[var(--status-success-bg)] text-[var(--status-success)]',
                    ].join(' ')}
                  >
                    <NodeIcon className="h-3 w-3" strokeWidth={1.75} aria-hidden={true} />
                  </span>
                  <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                    {label}
                  </span>
                </div>

                <span
                  className={[
                    'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold',
                    stepRunning
                      ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
                      : 'bg-[var(--status-success-bg)] text-[var(--status-success)]',
                  ].join(' ')}
                >
                  {stepRunning ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} aria-hidden={true} />
                      <span>Running</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3 w-3" strokeWidth={2} aria-hidden={true} />
                      <span>Done</span>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
});

export default AgentThoughtBar;
