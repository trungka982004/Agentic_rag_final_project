'use client';

import React, { createContext, useCallback, useContext, useId, useMemo, useState } from 'react';

export type TabsVariant = 'underline' | 'pill';

interface TabsContextValue {
  value: string;
  onValueChange: (next: string) => void;
  variant: TabsVariant;
  baseId: string;
}

const TabsContext = createContext<TabsContextValue | undefined>(undefined);

function useTabsContext() {
  const ctx = useContext(TabsContext);
  if (!ctx) {
    throw new Error('Tab components must be used within <Tabs>');
  }
  return ctx;
}

export interface TabsProps extends React.HTMLAttributes<HTMLDivElement> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  variant?: TabsVariant;
}

export function Tabs({
  value,
  defaultValue = '',
  onValueChange,
  variant = 'underline',
  className = '',
  children,
  ...props
}: TabsProps) {
  const [internalValue, setInternalValue] = useState(defaultValue);
  const baseId = useId();
  const isControlled = value !== undefined;
  const activeValue = isControlled ? value : internalValue;

  const handleChange = useCallback(
    (next: string) => {
      if (!isControlled) {
        setInternalValue(next);
      }
      onValueChange?.(next);
    },
    [isControlled, onValueChange]
  );

  const ctx = useMemo<TabsContextValue>(
    () => ({ value: activeValue, onValueChange: handleChange, variant, baseId }),
    [activeValue, handleChange, variant, baseId]
  );

  return (
    <TabsContext.Provider value={ctx}>
      <div className={className} {...props}>
        {children}
      </div>
    </TabsContext.Provider>
  );
}

export interface TabListProps extends React.HTMLAttributes<HTMLDivElement> {
  'aria-label'?: string;
}

export function TabList({ className = '', children, onKeyDown, ...props }: TabListProps) {
  const { variant } = useTabsContext();

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;

    const target = e.currentTarget;
    const tabs = Array.from(target.querySelectorAll<HTMLButtonElement>('[role="tab"]:not([disabled])'));
    if (tabs.length === 0) return;

    const currentIndex = tabs.findIndex((el) => el === document.activeElement);
    if (currentIndex === -1) return;

    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') nextIndex = 0;
    else if (e.key === 'End') nextIndex = tabs.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      tabs[nextIndex].focus();
      tabs[nextIndex].click();
    }
  }

  return (
    <div
      role="tablist"
      onKeyDown={handleKeyDown}
      className={[
        'inline-flex items-center',
        variant === 'underline'
          ? 'border-b border-[var(--border-default)] gap-1'
          : 'rounded-[var(--radius-md)] bg-[var(--bg-subtle)] p-1 gap-1 border border-[var(--border-default)]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {children}
    </div>
  );
}

export interface TabProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
  icon?: React.ReactNode;
}

export function Tab({ value, icon, className = '', children, disabled, ...props }: TabProps) {
  const { value: activeValue, onValueChange, variant, baseId } = useTabsContext();
  const isSelected = activeValue === value;

  return (
    <button
      type="button"
      role="tab"
      id={`${baseId}-tab-${value}`}
      aria-selected={isSelected}
      aria-controls={`${baseId}-panel-${value}`}
      tabIndex={isSelected ? 0 : -1}
      disabled={disabled}
      onClick={() => onValueChange(value)}
      className={[
        'inline-flex items-center justify-center gap-1.5 text-xs font-medium whitespace-nowrap transition-colors duration-150 cursor-pointer',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        variant === 'underline'
          ? [
              'px-3 py-2 -mb-px border-b-2',
              isSelected
                ? 'border-[var(--secondary)] text-[var(--text-primary)] font-semibold'
                : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
            ].join(' ')
          : [
              'px-3 py-1.5 rounded-[var(--radius-sm)]',
              isSelected
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-1)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
            ].join(' '),
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {icon && <span className="inline-flex shrink-0" aria-hidden="true">{icon}</span>}
      {children}
    </button>
  );
}

export interface TabPanelProps extends React.HTMLAttributes<HTMLDivElement> {
  value: string;
}

export function TabPanel({ value, className = '', children, ...props }: TabPanelProps) {
  const { value: activeValue, baseId } = useTabsContext();
  if (activeValue !== value) return null;

  return (
    <div
      role="tabpanel"
      id={`${baseId}-panel-${value}`}
      aria-labelledby={`${baseId}-tab-${value}`}
      tabIndex={0}
      className={['outline-none', className].filter(Boolean).join(' ')}
      {...props}
    >
      {children}
    </div>
  );
}
