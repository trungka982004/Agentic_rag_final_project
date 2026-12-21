'use client';

import React, { forwardRef, useId } from 'react';

export type InputSize = 'sm' | 'md' | 'lg';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string;
  size?: InputSize;
  leftElement?: React.ReactNode;
  rightElement?: React.ReactNode;
  containerClassName?: string;
}

const SIZE_CLASSES: Record<InputSize, string> = {
  sm: 'h-8 text-xs px-2.5',
  md: 'h-10 text-sm px-3',
  lg: 'h-11 text-sm px-3.5',
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    label,
    hint,
    error,
    size = 'md',
    leftElement,
    rightElement,
    containerClassName = '',
    className = '',
    disabled,
    required,
    ...props
  },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;

  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ') || undefined;

  return (
    <div className={['flex flex-col gap-1.5', containerClassName].filter(Boolean).join(' ')}>
      {label && (
        <label
          htmlFor={inputId}
          className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]"
        >
          {label}
          {required && (
            <span className="ml-0.5 text-[var(--status-danger)]" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}

      <div className="relative flex items-center">
        {leftElement && (
          <span
            className="pointer-events-none absolute left-3 inline-flex items-center text-[var(--text-secondary)]"
            aria-hidden="true"
          >
            {leftElement}
          </span>
        )}

        <input
          ref={ref}
          id={inputId}
          disabled={disabled}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className={[
            'w-full rounded-[var(--radius-sm)] bg-[var(--bg-surface)] text-[var(--text-primary)]',
            'border transition-colors duration-150',
            'placeholder:text-[var(--text-secondary)] placeholder:opacity-70',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] focus-visible:border-[var(--ring-focus)]',
            'disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-[var(--bg-subtle)]',
            error
              ? 'border-[var(--status-danger)] focus-visible:ring-[var(--status-danger)] focus-visible:border-[var(--status-danger)]'
              : 'border-[var(--border-default)] hover:border-[var(--text-secondary)]',
            SIZE_CLASSES[size],
            leftElement ? 'pl-9' : '',
            rightElement ? 'pr-10' : '',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        />

        {rightElement && (
          <div className="absolute right-2 inline-flex items-center">{rightElement}</div>
        )}
      </div>

      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[var(--status-danger)]">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={hintId} className="text-xs text-[var(--text-secondary)]">
          {hint}
        </p>
      )}
    </div>
  );
});
