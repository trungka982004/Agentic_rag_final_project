'use client';

import React from 'react';
import { ExternalLink, FileText, Info, Sparkles, Table2 } from 'lucide-react';
import type { DisplayMessage, ExportLink } from '@/types';
import MarkdownRenderer from './MarkdownRenderer';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeExportLinks(rawLinks: any): ExportLink[] {
  if (!rawLinks) return [];
  if (Array.isArray(rawLinks)) {
    return rawLinks
      .filter((link) => Boolean(link && (typeof link === 'string' || link.url)))
      .map((link) => {
        if (typeof link === 'string') {
          return {
            type: 'google_docs' as const,
            url: link,
            title: 'Open in Google Docs',
          };
        }
        return {
          type:
            link.type ||
            (link.title?.toLowerCase().includes('sheet') ? 'google_sheets' : 'google_docs'),
          url: link.url || '',
          title:
            link.title ||
            (link.type === 'google_sheets' || link.title?.toLowerCase().includes('sheet')
              ? 'Open in Google Sheets'
              : 'Open in Google Docs'),
        };
      });
  }
  if (typeof rawLinks === 'object') {
    const list: ExportLink[] = [];
    if (rawLinks.docs || rawLinks.google_docs) {
      list.push({
        type: 'google_docs',
        url: rawLinks.docs || rawLinks.google_docs,
        title: 'Open in Google Docs',
      });
    }
    if (rawLinks.sheets || rawLinks.google_sheets) {
      list.push({
        type: 'google_sheets',
        url: rawLinks.sheets || rawLinks.google_sheets,
        title: 'Open in Google Sheets',
      });
    }
    return list;
  }
  return [];
}

/**
 * Unifies snake_case `export_links` and legacy camelCase `exportLinks` across streaming and persisted messages (H-08).
 */
export function getMessageExportLinks(message: DisplayMessage | null | undefined): ExportLink[] {
  if (!message) return [];
  const rec = message as unknown as {
    export_links?: unknown;
    exportLinks?: unknown;
  };
  const fromSnake = normalizeExportLinks(rec.export_links);
  if (fromSnake.length > 0) return fromSnake;
  return normalizeExportLinks(rec.exportLinks);
}

interface Props {
  message: DisplayMessage;
  isSelected?: boolean;
  onSelect?: () => void;
}

export default function MessageBubble({ message, isSelected, onSelect }: Props) {
  const isUser = message.role === 'user';

  if (isUser) {
    return (
      <div className="my-2 flex justify-end">
        <div className="max-w-[78%] break-words whitespace-pre-wrap rounded-[var(--radius-lg)] rounded-br-[var(--radius-sm)] bg-[var(--primary)] px-4 py-2.5 font-sans text-sm leading-relaxed text-[var(--on-primary)] shadow-[var(--shadow-1)]">
          {message.content}
        </div>
      </div>
    );
  }

  const links = getMessageExportLinks(message);

  // Subtle "Interpreted query" hint when query normalizer modified user query (M-09)
  const originalQuestion =
    'original_question' in message && typeof message.original_question === 'string'
      ? message.original_question.trim()
      : '';
  const correctedQuestion =
    'corrected_question' in message && typeof message.corrected_question === 'string'
      ? message.corrected_question.trim()
      : '';
  const showQueryHint =
    Boolean(correctedQuestion) &&
    Boolean(originalQuestion) &&
    correctedQuestion.toLowerCase() !== originalQuestion.toLowerCase();

  return (
    <div
      onClick={onSelect}
      className={[
        'my-2 flex items-start gap-2.5',
        onSelect ? 'cursor-pointer' : 'cursor-default',
      ].join(' ')}
    >
      {/* Agent Avatar */}
      <div
        aria-hidden="true"
        className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--primary-fixed-dim)] bg-[var(--primary-fixed)] text-[var(--secondary)]"
      >
        <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
      </div>

      {/* Response Card */}
      <div
        className={[
          'min-w-0 flex-1 rounded-[var(--radius-lg)] rounded-tl-[var(--radius-sm)] border bg-[var(--bg-surface)] px-5 py-3.5 transition-colors duration-150',
          isSelected
            ? 'border-[var(--secondary)] ring-1 ring-[var(--secondary)]/20 shadow-[var(--shadow-1)]'
            : 'border-[var(--border-default)] hover:border-[var(--text-secondary)]/50',
        ].join(' ')}
      >
        {showQueryHint && (
          <div
            role="note"
            aria-label="Interpreted query"
            className="mb-3 flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/75 px-3 py-1.5 font-sans text-xs text-[var(--text-secondary)]"
          >
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
            <span className="min-w-0 break-words leading-snug">
              <span className="font-medium text-[var(--text-primary)]">Interpreted query:</span>{' '}
              <span className="italic">&ldquo;{correctedQuestion}&rdquo;</span>
            </span>
          </div>
        )}

        {message.isStreaming && !message.content && (
          <div
            className="flex items-center gap-1.5 py-1"
            aria-live="polite"
            aria-label="Generating response"
          >
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
          </div>
        )}

        {message.content ? (
          <MarkdownRenderer content={message.content} streaming={Boolean(message.isStreaming)} />
        ) : null}

        {links.length > 0 && (
          <div className="mt-3.5 flex flex-wrap gap-2 border-t border-[var(--border-default)] pt-3 font-sans">
            {links.map((link, idx) => {
              const isDocs = link.type === 'google_docs';
              return (
                <a
                  key={`${link.url}-${idx}`}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className={[
                    'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90',
                    isDocs
                      ? 'bg-[var(--primary)] text-[var(--on-primary)]'
                      : 'border border-[var(--status-success)]/30 bg-[var(--status-success-bg)] text-[var(--status-success)]',
                  ].join(' ')}
                >
                  {isDocs ? (
                    <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Table2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span>{link.title}</span>
                  <ExternalLink className="h-3 w-3 shrink-0 opacity-80" strokeWidth={1.75} aria-hidden="true" />
                </a>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
