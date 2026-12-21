'use client';

import React, { lazy, Suspense, memo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import type { Components } from 'react-markdown';
import { Check, Copy, Loader2 } from 'lucide-react';

const MermaidRenderer = lazy(() => import('./MermaidRenderer'));

interface MarkdownRendererProps {
  content: string;
  /** When true, show an active streaming cursor at the end */
  streaming?: boolean;
  /** Optional extra classes on the container */
  className?: string;
}

function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[#0F172A] shadow-[var(--shadow-1)] font-sans">
      <div className="flex items-center justify-between border-b border-[#1E293B] bg-[#1E293B] px-3.5 py-1.5 text-[11px] font-medium text-[#CBD5E1]">
        <span className="font-mono uppercase tracking-wider">{lang || 'code'}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label={copied ? 'Copied code' : 'Copy code'}
          className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] text-[#CBD5E1] transition-colors hover:bg-[#334155] hover:text-white cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[#4ADE80]" strokeWidth={2} aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="m-0 overflow-x-auto bg-[#0F172A] px-4 py-3.5">
        <code className="border-0 bg-transparent p-0 font-mono text-[13px] leading-[1.6] text-[#F1F5F9]">
          {code}
        </code>
      </pre>
    </div>
  );
}

const components: Components = {
  code({ node, className, children, ...props }) {
    const lang = className?.replace('language-', '') ?? '';
    const code = String(children).replace(/\n$/, '');
    const isBlock = node?.position
      ? String(children).includes('\n') || !!className
      : !!className || code.includes('\n');

    if (isBlock && lang === 'mermaid') {
      return (
        <Suspense
          fallback={
            <div className="flex items-center gap-2 py-3 text-xs font-sans text-[var(--text-secondary)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              <span>Loading diagram renderer...</span>
            </div>
          }
        >
          <MermaidRenderer chart={code} />
        </Suspense>
      );
    }

    if (isBlock) {
      return <CodeBlock lang={lang} code={code} />;
    }

    return (
      <code
        className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[0.86em] text-[var(--text-primary)]"
        {...props}
      >
        {children}
      </code>
    );
  },

  a({ href, children, ...props }) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-sans text-[var(--secondary)] underline decoration-[var(--secondary)]/40 underline-offset-2 transition-colors hover:decoration-[var(--secondary)]"
        {...props}
      >
        {children}
      </a>
    );
  },

  table({ children, ...props }) {
    return (
      <div className="my-3 overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border-default)] font-sans">
        <table className="w-full border-collapse text-sm" {...props}>
          {children}
        </table>
      </div>
    );
  },

  th({ children, ...props }) {
    return (
      <th
        className="border-b border-[var(--border-default)] bg-[var(--bg-subtle)] px-3.5 py-2 text-left text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
        {...props}
      >
        {children}
      </th>
    );
  },

  td({ children, ...props }) {
    return (
      <td
        className="border-b border-[var(--border-default)]/60 px-3.5 py-2.5 text-sm text-[var(--text-primary)]"
        {...props}
      >
        {children}
      </td>
    );
  },

  blockquote({ children, ...props }) {
    return (
      <blockquote
        className="my-3 rounded-r-[var(--radius-sm)] border-l-[3px] border-[var(--accent-citation)] bg-[var(--accent-citation-bg)] px-4 py-2.5 font-serif text-[14.5px] leading-relaxed text-[var(--text-primary)]"
        {...props}
      >
        {children}
      </blockquote>
    );
  },

  pre({ children }) {
    return <>{children}</>;
  },
};

const MarkdownRenderer = memo(function MarkdownRenderer({
  content,
  streaming = false,
  className = '',
}: MarkdownRendererProps) {
  return (
    <div
      className={[
        'prose relative max-w-none font-serif text-[15.5px] leading-[1.75] text-[var(--text-primary)]',
        '[&_.katex]:text-[var(--text-primary)] [&_.katex]:text-[1.02em]',
        '[&_.katex-display]:my-3 [&_.katex-display]:overflow-x-auto [&_.katex-display]:rounded-[var(--radius-md)] [&_.katex-display]:border [&_.katex-display]:border-[var(--border-default)] [&_.katex-display]:bg-[var(--bg-subtle)] [&_.katex-display]:px-4 [&_.katex-display]:py-3',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={components}
      >
        {content}
      </ReactMarkdown>
      {streaming && (
        <span
          aria-hidden="true"
          className="ml-0.5 inline-block h-[1em] w-0.5 align-text-bottom bg-[var(--secondary)] animate-pulse"
        />
      )}
    </div>
  );
});

export default MarkdownRenderer;
