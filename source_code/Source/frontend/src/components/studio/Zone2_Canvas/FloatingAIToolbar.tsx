'use client';

import React, { useEffect, useState } from 'react';
import { Sparkles, Search, Scissors, BookOpen, Loader2, X } from 'lucide-react';

export type FloatingPromptType = 'polish' | 'evidence' | 'condense' | 'expand';

interface FloatingAIToolbarProps {
  isVisible: boolean;
  position: { top: number; left: number };
  bounds?: { left: number; right: number; top: number; bottom: number };
  selectedText: string;
  onApplyPrompt: (promptType: FloatingPromptType) => void;
  onClose?: () => void;
  isLoading?: boolean;
  loadingLabel?: string;
}

const TOOLBAR_ESTIMATED_WIDTH = 445;
const TOOLBAR_HEIGHT = 40;
const PADDING = 12;

const ACTIONS: Array<{
  type: FloatingPromptType;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
  iconClass: string;
}> = [
  {
    type: 'polish',
    label: 'Polish Tone',
    title: 'Rewrite in formal IEEE/ACM academic style (preserves KaTeX & \\cite{})',
    icon: Sparkles,
    iconClass: 'text-[var(--accent-citation)]',
  },
  {
    type: 'evidence',
    label: 'Find Evidence',
    title: 'Retrieve grounded spans and suggest \\cite{} from 618 papers',
    icon: Search,
    iconClass: 'text-[var(--secondary)]',
  },
  {
    type: 'condense',
    label: 'Condense',
    title: 'Make concise and reduce word count',
    icon: Scissors,
    iconClass: 'text-[var(--status-danger)]',
  },
  {
    type: 'expand',
    label: 'Expand',
    title: 'Elaborate methodology and equations',
    icon: BookOpen,
    iconClass: 'text-[var(--status-success)]',
  },
];

export const FloatingAIToolbar: React.FC<FloatingAIToolbarProps> = ({
  isVisible,
  position,
  bounds,
  selectedText,
  onApplyPrompt,
  onClose,
  isLoading = false,
  loadingLabel = 'Refining with LLM…',
}) => {
  const [focusedIdx, setFocusedIdx] = useState<number>(-1);
  const activeFocusedIdx = isVisible ? focusedIdx : -1;

  useEffect(() => {
    if (!isVisible || !selectedText.trim()) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setFocusedIdx(-1);
        onClose?.();
      } else if (activeFocusedIdx >= 0) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          setFocusedIdx((prev) => (prev + 1) % ACTIONS.length);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          setFocusedIdx((prev) => (prev - 1 + ACTIONS.length) % ACTIONS.length);
        } else if (e.key === 'Enter') {
          e.preventDefault();
          const action = ACTIONS[activeFocusedIdx];
          if (action && !isLoading) {
            setFocusedIdx(-1);
            onApplyPrompt(action.type);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, selectedText, activeFocusedIdx, isLoading, onApplyPrompt, onClose]);

  if (!isVisible || !selectedText.trim()) return null;

  // Clamp cleanly inside editor bounds (falling back to viewport bounds) so toolbar
  // never covers the selected text and never spills over into Zone 3 (U-11).
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

  const minLeft = Math.max(PADDING, bounds ? bounds.left + 8 : PADDING);
  const maxRight = Math.min(vw - PADDING, bounds ? bounds.right - 8 : vw - PADDING);
  const availableWidth = Math.max(240, maxRight - minLeft);
  const effectiveWidth = Math.min(TOOLBAR_ESTIMATED_WIDTH, availableWidth);
  const maxLeft = Math.max(minLeft, maxRight - effectiveWidth);

  const minTop = Math.max(56, bounds ? bounds.top + 8 : 56);
  const maxTop = Math.min(vh - TOOLBAR_HEIGHT - PADDING, bounds ? bounds.bottom - TOOLBAR_HEIGHT - 8 : vh - TOOLBAR_HEIGHT - PADDING);

  // Place above the selection line; if too close to top of editor, place neatly below the line
  const aboveTop = position.top - TOOLBAR_HEIGHT - 12;
  const belowTop = position.top + 26;
  const preferredTop = aboveTop >= minTop ? aboveTop : belowTop;

  const clampedTop = Math.min(Math.max(minTop, preferredTop), Math.max(minTop, maxTop));
  const clampedLeft = Math.min(Math.max(minLeft, position.left - effectiveWidth / 2), maxLeft);

  return (
    <div
      role="toolbar"
      aria-label="AI Copilot text actions"
      className="fixed z-50 flex flex-wrap items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 text-[var(--text-primary)] shadow-[var(--shadow-3)] animate-fade-up"
      style={{
        top: `${clampedTop}px`,
        left: `${clampedLeft}px`,
        maxWidth: `${Math.max(260, availableWidth)}px`,
      }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="flex items-center gap-1 border-r border-[var(--border-default)] pr-2">
        <Sparkles className="ml-1 h-3.5 w-3.5 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
        <span className="text-[11px] font-semibold text-[var(--text-primary)] whitespace-nowrap">
          AI Copilot
        </span>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-1.5 px-3 py-1 text-xs text-[var(--text-secondary)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
          <span>{loadingLabel}</span>
        </div>
      ) : (
        <>
          {ACTIONS.map((item, idx) => {
            const Icon = item.icon;
            const isFocused = focusedIdx === idx;
            return (
              <button
                key={item.type}
                type="button"
                onClick={() => onApplyPrompt(item.type)}
                onFocus={() => setFocusedIdx(idx)}
                title={item.title}
                className={[
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer',
                  isFocused
                    ? 'bg-[var(--primary-fixed)] text-[var(--secondary)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]',
                ].join(' ')}
              >
                <Icon className={`h-3.5 w-3.5 shrink-0 ${item.iconClass}`} strokeWidth={1.75} aria-hidden={true} />
                <span>{item.label}</span>
              </button>
            );
          })}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Dismiss AI toolbar"
              title="Dismiss (Esc)"
              className="ml-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <X className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </>
      )}
    </div>
  );
};
