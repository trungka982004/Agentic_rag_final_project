'use client';

import { useEffect, useRef, useState, useId } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Loader2, Maximize2, X } from 'lucide-react';
import { useTheme } from '@/lib/theme';

interface MermaidRendererProps {
  chart: string;
}

// Global promise chain to serialize all Mermaid rendering calls.
// Prevents concurrent renders from corrupting Mermaid's shared state/DOM.
let globalRenderQueue: Promise<void> = Promise.resolve();

export default function MermaidRenderer({ chart }: MermaidRendererProps) {
  const { theme } = useTheme();
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isFullScreen, setIsFullScreen] = useState(false);

  const reactId = useId();
  const baseId = `m${reactId.replace(/[^a-zA-Z0-9]/g, '')}`;
  const renderCountRef = useRef(0);
  const lastElementIdRef = useRef(baseId);

  useEffect(() => {
    if (!isFullScreen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullScreen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullScreen]);

  useEffect(() => {
    let cancelled = false;
    renderCountRef.current += 1;
    const elementId = `${baseId}r${renderCountRef.current}`;
    lastElementIdRef.current = elementId;

    async function queueRender() {
      setIsLoading(true);
      setError(null);

      globalRenderQueue = globalRenderQueue.then(async () => {
        if (cancelled) return;

        try {
          const mermaid = (await import('mermaid')).default;

          mermaid.initialize({
            startOnLoad: false,
            theme: theme === 'dark' ? 'dark' : 'default',
            flowchart: { htmlLabels: true, curve: 'linear' },
            sequence: { useMaxWidth: true },
          });

          // Auto-fix unquoted node labels with parens/special characters
          const sanitizedChart = chart
            .trim()
            .replace(/(\b[A-Za-z0-9_-]+)\[([^"\n\]]+)\]/g, (_match, id, label) => `${id}["${label}"]`);

          const { svg: renderedSvg } = await mermaid.render(elementId, sanitizedChart);

          if (!cancelled) {
            setSvg(renderedSvg);
            setIsLoading(false);
          }
        } catch (err) {
          const stray = document.getElementById(elementId);
          if (stray) stray.remove();
          const strayBind = document.getElementById(`d${elementId}`);
          if (strayBind) strayBind.remove();

          if (!cancelled) {
            const msg = err instanceof Error ? err.message : String(err);
            const firstLine = msg.split('\n').find((l) => l.trim()) ?? msg;
            setError(firstLine.length > 200 ? firstLine.slice(0, 200) + '…' : firstLine);
            setIsLoading(false);
          }
        }
      });
    }

    queueRender();

    return () => {
      cancelled = true;
      const stray = document.getElementById(lastElementIdRef.current);
      if (stray) stray.remove();
      const strayBind = document.getElementById(`d${lastElementIdRef.current}`);
      if (strayBind) strayBind.remove();
    };
  }, [chart, theme, baseId]);

  return (
    <>
      {isLoading && (
        <div className="flex items-center gap-2.5 py-3 text-xs font-sans text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin shrink-0 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
          <span>Rendering diagram...</span>
        </div>
      )}

      {!isLoading && error && (
        <div
          role="alert"
          className="mt-2 rounded-[var(--radius-md)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-3.5 font-sans"
        >
          <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-[var(--status-danger)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Mermaid parse error</span>
          </div>
          <p className="mb-2 font-mono text-[11px] text-[var(--status-danger)]">{error}</p>
          <details>
            <summary className="cursor-pointer select-none text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
              View diagram source
            </summary>
            <pre className="mt-2 max-h-32 overflow-auto whitespace-pre-wrap rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 font-mono text-[11px] text-[var(--text-secondary)]">
              {chart}
            </pre>
          </details>
        </div>
      )}

      {!isLoading && !error && svg && (
        <>
          <div className="group relative my-2.5">
            <div
              role="button"
              tabIndex={0}
              aria-label="Open diagram in fullscreen"
              onClick={() => setIsFullScreen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setIsFullScreen(true);
                }
              }}
              className="mermaid-container cursor-zoom-in overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 text-center transition-colors hover:border-[var(--secondary)]"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
            <button
              type="button"
              onClick={() => setIsFullScreen(true)}
              aria-label="Expand diagram"
              title="Expand diagram"
              className="absolute right-2.5 top-2.5 flex h-7 w-7 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)]/90 text-[var(--text-secondary)] opacity-0 shadow-[var(--shadow-1)] transition-opacity hover:text-[var(--text-primary)] group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          {isFullScreen &&
            createPortal(
              <div
                role="dialog"
                aria-modal="true"
                aria-label="Diagram fullscreen view"
                className="fixed inset-0 z-[99999] flex flex-col overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
              >
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-surface)] px-5">
                  <h2 className="m-0 font-sans text-sm font-semibold text-[var(--text-primary)]">
                    Diagram Fullscreen View
                  </h2>
                  <button
                    type="button"
                    onClick={() => setIsFullScreen(false)}
                    aria-label="Close fullscreen view"
                    className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                </div>
                <div className="flex flex-1 items-center justify-center overflow-auto bg-[var(--bg-canvas)] p-8">
                  <div
                    className="min-w-[60%] rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-center shadow-[var(--shadow-2)]"
                    dangerouslySetInnerHTML={{ __html: svg }}
                  />
                </div>
              </div>,
              document.body
            )}
        </>
      )}
    </>
  );
}
