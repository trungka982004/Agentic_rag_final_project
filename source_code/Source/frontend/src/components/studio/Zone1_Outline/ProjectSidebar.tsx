'use client';

import React, { useState } from 'react';
import { useStudioStore } from '@/lib/studioStore';
import { apiCreateSection } from '@/services/api';
import { Badge, Button } from '@/components/ui';
import {
  FileText,
  Plus,
  BookOpen,
  ChevronRight,
  GraduationCap,
  PanelLeftClose,
} from 'lucide-react';

interface ProjectSidebarProps {
  onCollapse?: () => void;
}

export const ProjectSidebar: React.FC<ProjectSidebarProps> = ({ onCollapse }) => {
  const {
    currentProject,
    sections,
    activeSectionId,
    setActiveSectionId,
    references,
    setZone3View,
    zone1Width,
  } = useStudioStore();

  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [isAddingSection, setIsAddingSection] = useState(false);

  const handleAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSectionTitle.trim() || !currentProject) return;

    try {
      const order = sections.length;
      const res = await apiCreateSection(currentProject.id, {
        title: newSectionTitle.trim(),
        order_index: order,
        content_markdown: `## ${newSectionTitle.trim()}\n\nWrite content here...`,
      });
      setActiveSectionId(res.id);
      setNewSectionTitle('');
      setIsAddingSection(false);
    } catch (err) {
      console.error('Failed to create section:', err);
    }
  };

  const totalWords = sections.reduce((acc, s) => acc + (s.word_count || 0), 0);

  return (
    <aside
      aria-label="Paper outline and project sections"
      className="flex h-full shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] select-none"
      style={{ width: `${zone1Width}px` }}
    >
      {/* Project Title Header */}
      <div className="border-b border-[var(--border-default)] p-3.5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--secondary)]">
            <GraduationCap className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Academic Outline</span>
          </div>
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              aria-label="Collapse outline sidebar"
              title="Collapse outline sidebar"
              className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <PanelLeftClose className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
        <h1
          className="truncate text-sm font-semibold text-[var(--text-primary)]"
          title={currentProject?.title}
        >
          {currentProject?.title || 'Untitled Academic Paper'}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Badge variant="default" size="sm" className="font-mono text-[10px]">
            {currentProject?.template_type || 'ieee_conference'}
          </Badge>
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
            {totalWords.toLocaleString()} words
          </span>
        </div>
      </div>

      {/* Sections Outline */}
      <nav aria-label="Manuscript sections" className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
        <div className="mb-2 flex items-center justify-between px-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Paper Sections
          </span>
          <button
            type="button"
            onClick={() => setIsAddingSection(true)}
            aria-label="Add new section"
            title="Add new section"
            className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {sections.map((section) => {
          const isActive = section.id === activeSectionId;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => setActiveSectionId(section.id)}
              aria-current={isActive ? 'true' : undefined}
              className={[
                'group flex w-full items-center justify-between rounded-[var(--radius-md)] border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer',
                isActive
                  ? 'border-[var(--primary-fixed-dim)] bg-[var(--primary-fixed)] font-semibold text-[var(--secondary)]'
                  : 'border-transparent text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]',
              ].join(' ')}
            >
              <div className="flex min-w-0 items-center gap-2">
                <FileText
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isActive ? 'text-[var(--secondary)]' : 'text-[var(--text-secondary)]'
                  }`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="truncate">{section.title}</span>
              </div>
              <span className="ml-2 shrink-0 font-mono text-[10px] text-[var(--text-secondary)]">
                {section.word_count || 0}w
              </span>
            </button>
          );
        })}

        {isAddingSection && (
          <form
            onSubmit={handleAddSection}
            className="mt-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-2"
          >
            <label htmlFor="new-section-title" className="sr-only">
              New section title
            </label>
            <input
              id="new-section-title"
              type="text"
              value={newSectionTitle}
              onChange={(e) => setNewSectionTitle(e.target.value)}
              placeholder="e.g., 5. Discussion"
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-[var(--ring-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--ring-focus)]/20"
              autoFocus
            />
            <div className="mt-2 flex justify-end gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={() => {
                  setIsAddingSection(false);
                  setNewSectionTitle('');
                }}
              >
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="sm" className="h-7 px-2.5 text-[11px]">
                Add
              </Button>
            </div>
          </form>
        )}
      </nav>

      {/* Bibliography & References Tab Button */}
      <div className="border-t border-[var(--border-default)] p-2.5">
        <button
          type="button"
          onClick={() => setZone3View('references')}
          className="flex w-full items-center justify-between rounded-[var(--radius-md)] px-2.5 py-2 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <BookOpen
              className="h-3.5 w-3.5 shrink-0 text-[var(--accent-citation)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Bibliography</span>
          </div>
          <div className="flex items-center gap-1">
            <Badge variant="citation" size="sm">
              {references.length}
            </Badge>
            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
          </div>
        </button>
      </div>
    </aside>
  );
};
