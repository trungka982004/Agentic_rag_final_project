import React from 'react';

export type BadgeVariant =
  | 'default'
  | 'primary'
  | 'secondary'
  | 'success'
  | 'warning'
  | 'danger'
  | 'citation'
  | 'outline';

export type BadgeSize = 'sm' | 'md';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  default: 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-default)]',
  primary: 'bg-[var(--primary)] text-[var(--on-primary)] border-[var(--primary)]',
  secondary: 'bg-[var(--primary-fixed)] text-[var(--secondary)] border-[var(--primary-fixed-dim)]',
  success: 'bg-[var(--status-success-bg)] text-[var(--status-success)] border-transparent',
  warning: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-transparent',
  danger: 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-transparent',
  citation: 'bg-[var(--accent-citation-bg)] text-[var(--accent-citation)] border-transparent font-mono',
  outline: 'bg-transparent text-[var(--text-primary)] border-[var(--border-default)]',
};

const DOT_CLASSES: Record<BadgeVariant, string> = {
  default: 'bg-[var(--text-secondary)]',
  primary: 'bg-[var(--on-primary)]',
  secondary: 'bg-[var(--secondary)]',
  success: 'bg-[var(--status-success)]',
  warning: 'bg-[var(--status-warning)]',
  danger: 'bg-[var(--status-danger)]',
  citation: 'bg-[var(--accent-citation)]',
  outline: 'bg-[var(--text-primary)]',
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: 'text-[11px] px-2 py-0.5 gap-1.5',
  md: 'text-xs px-2.5 py-1 gap-1.5',
};

export function Badge({
  variant = 'default',
  size = 'sm',
  dot = false,
  className = '',
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={[
        'inline-flex items-center rounded-full border font-semibold tracking-[0.02em] whitespace-nowrap',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {dot && (
        <span
          className={['h-1.5 w-1.5 rounded-full shrink-0', DOT_CLASSES[variant]].join(' ')}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
