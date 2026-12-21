'use client';

import React, { useEffect, useState } from 'react';
import { Sparkles, Search, Scissors, BookOpen, Loader2, X } from 'lucide-react';

type PromptType = 'polish' | 'evidence' | 'condense' | 'expand';

interface FloatingAIToolbarProps {
  isVisible: boolean;
  position: { top: number; left: number };
  selectedText: string;
  onApplyPrompt: (promptType: PromptType) => void;
  onClose?: () => void;
  isLoading?: boolean;
}

const TOOLBAR_ESTIMATED_WIDTH = 440;
const TOOLBAR_HEIGHT = 42;
const VIEWPORT_PADDING = 16;

const ACTIONS: Array<{
  type: PromptType;
  label: string;
  title: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number; 'aria-hidden'?: boolean }>;
  iconClass: string;
}> = [
  {
    type: 'polish',
    label: 'Polish Tone',
    title: 'Rewrite in formal IEEE/ACM academic style',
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
  selectedText,
  onApplyPrompt,
  onClose,
  isLoading = false,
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

  // Viewport clamping so the floating toolbar never clips off-screen or obscures the TopBar
  const maxLeft =
    typeof window !== 'undefined'
      ? Math.max(VIEWPORT_PADDING, window.innerWidth - TOOLBAR_ESTIMATED_WIDTH - VIEWPORT_PADDING)
      : position.left;
  const maxTop =
    typeof window !== 'undefined'
      ? Math.max(56, window.innerHeight - TOOLBAR_HEIGHT - VIEWPORT_PADDING)
      : position.top;

  const preferredTop = position.top - 52;
  const clampedTop = Math.min(Math.max(56, preferredTop < 56 ? position.top + 28 : preferredTop), maxTop);
  const clampedLeft = Math.min(Math.max(VIEWPORT_PADDING, position.left), maxLeft);

  return (
    <div
      role="toolbar"
      aria-label="AI Copilot text actions"
      className="fixed z-50 flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1.5 text-[var(--text-primary)] shadow-[var(--shadow-3)] animate-fade-up"
      style={{
        top: `${clampedTop}px`,
        left: `${clampedLeft}px`,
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
          <span>Refining with LLM…</span>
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
