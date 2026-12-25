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

  // Clamp normalized fractions strictly inside [0, 1]
  const clampedX0 = Math.max(0, Math.min(0.98, x0));
  const clampedY0 = Math.max(0, Math.min(0.98, y0));
  const clampedX1 = Math.max(clampedX0 + 0.01, Math.min(1, x1));
  const clampedY1 = Math.max(clampedY0 + 0.01, Math.min(1, y1));

  const left = `${clampedX0 * 100}%`;
  const top = `${clampedY0 * 100}%`;
  const width = `${(clampedX1 - clampedX0) * 100}%`;
  const height = `${(clampedY1 - clampedY0) * 100}%`;

  // Prevent badge clipping at top or horizontal edges (M-12)
  const isNearTop = clampedY0 < 0.09;
  const alignRight = clampedX0 > 0.55;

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
            'absolute z-40 max-w-[260px] truncate px-2 py-0.5 rounded-[var(--radius-sm)] text-[10px] font-mono font-semibold tracking-wide shadow-md flex items-center gap-1.5',
            alignRight ? 'right-0' : 'left-0',
            isNearTop ? 'top-full mt-1' : '-top-6',
            active.badgeClass,
          ].join(' ')}
          title={label}
        >
          <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${active.dotClass}`} aria-hidden="true" />
          <span className="truncate">{label}</span>
        </div>
      )}
    </div>
  );
};
