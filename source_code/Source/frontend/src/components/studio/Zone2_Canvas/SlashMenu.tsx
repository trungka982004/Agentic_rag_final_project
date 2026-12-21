'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Sigma, Table as TableIcon, Bookmark, Code } from 'lucide-react';

interface SlashItem {
  id: string;
  title: string;
  description: string;
  icon: React.ReactNode;
  action: () => void;
}

interface SlashMenuProps {
  isOpen: boolean;
  position: { top: number; left: number };
  onClose: () => void;
  onInsertMath: () => void;
  onInsertTable: () => void;
  onInsertCitation: () => void;
  onInsertAlgorithm: () => void;
}

const MENU_WIDTH = 288;
const MENU_HEIGHT = 272;
const VIEWPORT_PADDING = 16;

export const SlashMenu: React.FC<SlashMenuProps> = (props) => {
  if (!props.isOpen) return null;
  return <SlashMenuInner {...props} />;
};

const SlashMenuInner: React.FC<SlashMenuProps> = ({
  position,
  onClose,
  onInsertMath,
  onInsertTable,
  onInsertCitation,
  onInsertAlgorithm,
}) => {
  const [activeIndex, setActiveIndex] = useState<number>(0);

  const items: SlashItem[] = useMemo(
    () => [
      {
        id: 'math',
        title: 'KaTeX Math Equation',
        description: 'Insert LaTeX formulation or display equation block',
        icon: <Sigma className="h-4 w-4 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />,
        action: onInsertMath,
      },
      {
        id: 'table',
        title: 'Academic Comparison Table',
        description: 'Insert Markdown benchmark or ablation table',
        icon: (
          <TableIcon className="h-4 w-4 text-[var(--status-success)]" strokeWidth={1.75} aria-hidden="true" />
        ),
        action: onInsertTable,
      },
      {
        id: 'cite',
        title: 'Cite Literature (\\cite{})',
        description: 'Insert grounded reference link from 618 indexed papers',
        icon: (
          <Bookmark className="h-4 w-4 text-[var(--accent-citation)]" strokeWidth={1.75} aria-hidden="true" />
        ),
        action: onInsertCitation,
      },
      {
        id: 'algo',
        title: 'Algorithm / Pseudocode',
        description: 'Insert structured algorithm formulation',
        icon: <Code className="h-4 w-4 text-[var(--primary)]" strokeWidth={1.75} aria-hidden="true" />,
        action: onInsertAlgorithm,
      },
    ],
    [onInsertMath, onInsertTable, onInsertCitation, onInsertAlgorithm]
  );

  // Keyboard navigation: ArrowUp, ArrowDown, Enter, Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % items.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const selected = items[activeIndex];
        if (selected) {
          selected.action();
          onClose();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [items, activeIndex, onClose]);

  // Viewport clamping so the menu never overflows or obscures the top bar
  const maxLeft =
    typeof window !== 'undefined' ? Math.max(VIEWPORT_PADDING, window.innerWidth - MENU_WIDTH - VIEWPORT_PADDING) : position.left;
  const maxTop =
    typeof window !== 'undefined' ? Math.max(56, window.innerHeight - MENU_HEIGHT - VIEWPORT_PADDING) : position.top;

  const clampedLeft = Math.min(Math.max(VIEWPORT_PADDING, position.left), maxLeft);
  const clampedTop = Math.min(Math.max(56, position.top), maxTop);

  return (
    <div
      role="menu"
      aria-label="Insert Academic Block"
      className="fixed z-50 w-72 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-primary)] shadow-[var(--shadow-3)] animate-fade-up"
      style={{ top: `${clampedTop}px`, left: `${clampedLeft}px` }}
      onMouseDown={(e) => e.preventDefault()}
    >
      <div className="mb-1 flex items-center justify-between border-b border-[var(--border-default)] px-2.5 py-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Insert Academic Block
        </span>
        <span className="font-mono text-[10px] text-[var(--text-secondary)]">↑↓ · ↵ · Esc</span>
      </div>
      <div className="space-y-0.5">
        {items.map((item, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              aria-current={isActive ? 'true' : undefined}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => {
                item.action();
                onClose();
              }}
              className={[
                'flex w-full items-start gap-2.5 rounded-[var(--radius-md)] px-2.5 py-2 text-left transition-colors cursor-pointer',
                isActive
                  ? 'bg-[var(--primary-fixed)] text-[var(--text-primary)]'
                  : 'hover:bg-[var(--bg-subtle)] text-[var(--text-primary)]',
              ].join(' ')}
            >
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-subtle)]">
                {item.icon}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--text-primary)]">{item.title}</div>
                <div className="text-[11px] leading-tight text-[var(--text-secondary)]">
                  {item.description}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
