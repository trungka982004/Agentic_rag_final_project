'use client';

import React from 'react';

export interface BoundingBoxOverlayProps {
  bbox: [number, number, number, number]; // [x0, y0, x1, y1] normalized to [0, 1]
  label?: string;
  color?: 'citation' | 'amber' | 'purple' | 'cyan';
  pageWidth?: number;
  pageHeight?: number;
}

export const BoundingBoxHighlighter: React.FC<BoundingBoxOverlayProps> = ({
  bbox,
  label = 'Grounded Citation Source',
  color = 'citation',
}) => {
  const [x0, y0, x1, y1] = bbox;

  // Convert normalized fractions to percentages
  const left = `${Math.max(0, Math.min(100, x0 * 100))}%`;
  const top = `${Math.max(0, Math.min(100, y0 * 100))}%`;
  const width = `${Math.max(1, Math.min(100, (x1 - x0) * 100))}%`;
  const height = `${Math.max(1, Math.min(100, (y1 - y0) * 100))}%`;

  const isNearTop = y0 < 0.08;
  const alignRight = x0 > 0.45;

  const colorStyles: Record<
    NonNullable<BoundingBoxOverlayProps['color']>,
    {
      bg: string;
      borderColor: string;
      boxShadow: string;
      badgeClass: string;
      dotClass: string;
    }
  > = {
    citation: {
      bg: 'color-mix(in srgb, var(--accent-citation) 22%, transparent)',
      borderColor: 'var(--accent-citation)',
      boxShadow: '0 0 0 2px var(--accent-citation-bg), 0 4px 12px rgba(15, 23, 42, 0.16)',
      badgeClass: 'bg-slate-900 text-amber-200 border border-amber-500/70',
      dotClass: 'bg-amber-400',
    },
    amber: {
      bg: 'color-mix(in srgb, var(--accent-citation) 22%, transparent)',
      borderColor: 'var(--accent-citation)',
      boxShadow: '0 0 0 2px var(--accent-citation-bg), 0 4px 12px rgba(15, 23, 42, 0.16)',
      badgeClass: 'bg-slate-900 text-amber-200 border border-amber-500/70',
      dotClass: 'bg-amber-400',
    },
    purple: {
      bg: 'color-mix(in srgb, var(--secondary) 18%, transparent)',
      borderColor: 'var(--secondary)',
      boxShadow: '0 0 0 2px var(--primary-fixed), 0 4px 12px rgba(15, 23, 42, 0.16)',
      badgeClass: 'bg-slate-900 text-sky-200 border border-sky-400/70',
      dotClass: 'bg-sky-400',
    },
    cyan: {
      bg: 'color-mix(in srgb, var(--secondary) 18%, transparent)',
      borderColor: 'var(--secondary)',
      boxShadow: '0 0 0 2px var(--primary-fixed), 0 4px 12px rgba(15, 23, 42, 0.16)',
      badgeClass: 'bg-slate-900 text-cyan-200 border border-cyan-400/70',
      dotClass: 'bg-cyan-400',
    },
  };

  const active = colorStyles[color];

  return (
    <div
      role="note"
      aria-label={label}
      className="absolute z-30 pointer-events-none rounded-[var(--radius-sm)] border-2 transition-all duration-200"
      style={{
        left,
        top,
        width,
        height,
        backgroundColor: active.bg,
        borderColor: active.borderColor,
        boxShadow: active.boxShadow,
      }}
    >
      {label && (
        <div
          className={[
            'absolute px-2 py-0.5 rounded-[var(--radius-sm)] text-[10px] font-mono font-semibold tracking-wide whitespace-nowrap shadow-md flex items-center gap-1.5',
            alignRight ? 'right-0' : 'left-0',
            isNearTop ? 'top-full mt-1' : '-top-6',
            active.badgeClass,
          ].join(' ')}
        >
          <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${active.dotClass}`} aria-hidden="true" />
          <span>{label}</span>
        </div>
      )}
    </div>
  );
};
