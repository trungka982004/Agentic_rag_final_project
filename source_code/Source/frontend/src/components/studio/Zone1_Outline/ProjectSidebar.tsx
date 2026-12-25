'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useStudioStore, StudioProjectAsset } from '@/lib/studioStore';
import api, {
  apiCreateProject,
  apiGetProject,
  apiListProjects,
  apiCreateSection,
} from '@/services/api';
import { Badge, Button, Modal } from '@/components/ui';
import {
  FileText,
  Plus,
  BookOpen,
  ChevronRight,
  ChevronDown,
  GraduationCap,
  PanelLeftClose,
  FolderOpen,
  Image as ImageIcon,
  Upload,
  Copy,
  Check,
  Trash2,
  Pencil,
  ArrowUp,
  ArrowDown,
  FileCode2,
  AlertCircle,
  Loader2,
  Eye,
  FolderPlus,
} from 'lucide-react';

interface ProjectSidebarProps {
  onCollapse?: () => void;
  isOverlay?: boolean;
}

interface ParsedSubHeading {
  title: string;
  raw: string;
  globalLine: number;
}

interface ParsedOutlineSection {
  sectionId: string;
  title: string;
  wordCount: number;
  globalLine: number;
  subHeadings: ParsedSubHeading[];
  citedKeys: string[];
  missingCount: number;
  verifiedCount: number;
}

const TEMPLATE_CLASS_MAP: Record<string, string> = {
  ieee_conference: 'IEEEtran.cls',
  ieee: 'IEEEtran.cls',
  springer_sn_jnl: 'sn-jnl.cls',
  springer: 'sn-jnl.cls',
  elsevier_elsarticle: 'elsarticle.cls',
  elsevier: 'elsarticle.cls',
};

function getTemplateClassFile(templateType?: string): string {
  if (!templateType) return 'IEEEtran.cls';
  const normalized = templateType.toLowerCase();
  if (TEMPLATE_CLASS_MAP[normalized]) return TEMPLATE_CLASS_MAP[normalized];
  if (normalized.includes('springer') || normalized.includes('sn-jnl')) return 'sn-jnl.cls';
  if (normalized.includes('elsevier') || normalized.includes('elsarticle')) return 'elsarticle.cls';
  return 'IEEEtran.cls';
}

function extractSafeError(err: unknown, fallback: string): string {
  if (typeof err === 'object' && err !== null && 'response' in err) {
    const resp = (err as { response?: { data?: { detail?: unknown } } }).response;
    const detail = resp?.data?.detail;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
      const msgs = detail
        .map((item) => (typeof item === 'object' && item && 'msg' in item ? String(item.msg) : String(item)))
        .filter(Boolean);
      if (msgs.length > 0) return msgs.join('; ');
    }
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export const ProjectSidebar: React.FC<ProjectSidebarProps> = ({ onCollapse, isOverlay = false }) => {
  const {
    projects,
    setProjects,
    currentProject,
    setProject,
    updateCurrentProjectMeta,
    sections,
    activeSectionId,
    setActiveSectionId,
    addSection,
    updateSectionMeta,
    removeSection,
    reorderSections,
    references,
    assets,
    setAssets,
    addAsset,
    removeAsset,
    setZone3Tab,
    setEditorMode,
    triggerJump,
    zone1Width,
  } = useStudioStore();

  // Project Switcher & Project CRUD state
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [isCreatingProject, setIsCreatingProject] = useState(false);
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectTemplate, setNewProjectTemplate] = useState('ieee_conference');
  const [isRenamingProject, setIsRenamingProject] = useState(false);
  const [renameProjectTitle, setRenameProjectTitle] = useState('');
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);
  const [projectBusy, setProjectBusy] = useState(false);
  const [sidebarError, setSidebarError] = useState<string | null>(null);
  const [sidebarToast, setSidebarToast] = useState<string | null>(null);

  // File Tree state
  const [figuresOpen, setFiguresOpen] = useState(true);
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [copiedAssetId, setCopiedAssetId] = useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = useState<StudioProjectAsset | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Section CRUD state
  const [isAddingSection, setIsAddingSection] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [addingSectionBusy, setAddingSectionBusy] = useState(false);
  const [renamingSectionId, setRenamingSectionId] = useState<string | null>(null);
  const [renameSectionValue, setRenameSectionValue] = useState('');
  const [confirmDeleteSecId, setConfirmDeleteSecId] = useState<string | null>(null);

  const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:8000';

  const showToast = (msg: string) => {
    setSidebarToast(msg);
    window.setTimeout(() => {
      setSidebarToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  };

  // Load preview image with Bearer auth when previewAsset changes
  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (!previewAsset || !currentProject) {
      return;
    }
    const token = typeof window !== 'undefined' ? localStorage.getItem('access_token') : '';
    fetch(`${baseUrl}/api/projects/${currentProject.id}/assets/${previewAsset.id}/file`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setPreviewBlobUrl(objectUrl);
      })
      .catch(() => {
        if (active) setPreviewBlobUrl(null);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [previewAsset, currentProject, baseUrl]);

  const activePreviewBlobUrl = previewAsset ? previewBlobUrl : null;

  // Parse Global File Outline (all level-1 & level-2 headings + grounding status)
  const outlineSections = useMemo<ParsedOutlineSection[]>(() => {
    const refKeySet = new Set(references.map((r) => r.bibtex_key));

    return sections.reduce<{ items: ParsedOutlineSection[]; nextLine: number }>(
      (acc, sec, idx) => {
        const text = sec.content_markdown || '';
        const lines = text.split('\n');
        const sectionStartLine = acc.nextLine;
        const subHeadings: ParsedSubHeading[] = [];

        lines.forEach((line, lineIdx) => {
          const trimmed = line.trim();
          const mdSub = trimmed.match(/^###\s+(.+)/);
          const texSub = trimmed.match(/^\\subsection\*?\{([^}]+)\}/);
          if (mdSub) {
            subHeadings.push({
              title: mdSub[1].trim(),
              raw: trimmed,
              globalLine: sectionStartLine + lineIdx,
            });
          } else if (texSub) {
            subHeadings.push({
              title: texSub[1].trim(),
              raw: trimmed,
              globalLine: sectionStartLine + lineIdx,
            });
          }
        });

        // Extract deduplicated citation keys (supports multi-citation \cite{a, b})
        const uniqueKeys = new Set<string>();
        for (const match of text.matchAll(/\\cite\{([^}]+)\}/g)) {
          match[1]
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean)
            .forEach((k) => uniqueKeys.add(k));
        }

        const citedKeys = Array.from(uniqueKeys);
        let verifiedCount = 0;
        let missingCount = 0;
        citedKeys.forEach((k) => {
          if (refKeySet.has(k)) verifiedCount += 1;
          else missingCount += 1;
        });

        // Account for '\n\n' joiner between sections in Full Document mode
        const nextLine = sectionStartLine + lines.length + (idx < sections.length - 1 ? 1 : 0);

        acc.items.push({
          sectionId: sec.id,
          title: sec.title,
          wordCount: sec.word_count || 0,
          globalLine: sectionStartLine,
          subHeadings,
          citedKeys,
          missingCount,
          verifiedCount,
        });
        acc.nextLine = nextLine;
        return acc;
      },
      { items: [], nextLine: 1 }
    ).items;
  }, [sections, references]);

  const totalWords = useMemo(
    () => sections.reduce((acc, s) => acc + (s.word_count || 0), 0),
    [sections]
  );

  const loadProjectAssets = async (projectId: string) => {
    try {
      const res = await api.get<StudioProjectAsset[]>(`/api/projects/${projectId}/assets`);
      setAssets(Array.isArray(res.data) ? res.data : []);
    } catch {
      setAssets([]);
    }
  };

  // --- PROJECT CRUD ---
  const handleSelectProject = async (projectId: string) => {
    if (projectId === currentProject?.id) {
      setShowProjectMenu(false);
      return;
    }
    try {
      setProjectBusy(true);
      setSidebarError(null);
      const full = await apiGetProject(projectId);
      setProject(full);
      await loadProjectAssets(full.id);
      setShowProjectMenu(false);
    } catch (err) {
      setSidebarError(extractSafeError(err, 'Failed to switch project.'));
    } finally {
      setProjectBusy(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newProjectTitle.trim();
    if (!title) {
      setSidebarError('Project title cannot be empty.');
      return;
    }
    try {
      setProjectBusy(true);
      setSidebarError(null);
      const created = await apiCreateProject({
        title,
        template_type: newProjectTemplate,
        primary_domain: currentProject?.primary_domain || 'it',
      });
      const full = await apiGetProject(created.id);
      const allProjects = await apiListProjects();
      setProjects(allProjects);
      setProject(full);
      setAssets([]);
      setNewProjectTitle('');
      setIsCreatingProject(false);
      setShowProjectMenu(false);
      showToast(`Created "${full.title}"`);
    } catch (err) {
      setSidebarError(extractSafeError(err, 'Failed to create project.'));
    } finally {
      setProjectBusy(false);
    }
  };

  const handleRenameProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProject) return;
    const trimmed = renameProjectTitle.trim();
    if (!trimmed) {
      setSidebarError('Project title cannot be empty.');
      return;
    }
    try {
      setProjectBusy(true);
      setSidebarError(null);
      await api.put(`/api/projects/${currentProject.id}`, { title: trimmed });
      updateCurrentProjectMeta({ title: trimmed });
      setIsRenamingProject(false);
      showToast('Project renamed.');
    } catch (err) {
      setSidebarError(extractSafeError(err, 'Failed to rename project.'));
    } finally {
      setProjectBusy(false);
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    try {
      setProjectBusy(true);
      setSidebarError(null);
      await api.delete(`/api/projects/${projectId}`);
      const remaining = projects.filter((p) => p.id !== projectId);
      setProjects(remaining);
      setConfirmDeleteProjectId(null);

      if (currentProject?.id === projectId) {
        if (remaining.length > 0) {
          const full = await apiGetProject(remaining[0].id);
          setProject(full);
          await loadProjectAssets(full.id);
        } else {
          const fresh = await apiCreateProject({
            title: 'Untitled Academic Manuscript',
            template_type: 'ieee_conference',
            primary_domain: 'it',
          });
          const full = await apiGetProject(fresh.id);
          setProjects([fresh]);
          setProject(full);
          setAssets([]);
        }
      }
      setShowProjectMenu(false);
      showToast('Project deleted.');
    } catch (err) {
      setSidebarError(extractSafeError(err, 'Failed to delete project.'));
    } finally {
      setProjectBusy(false);
    }
  };

  // --- ASSET / FIGURE UPLOAD & MANAGEMENT ---
  const handleAssetUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !currentProject) return;
    e.target.value = '';

    const ext = file.name.toLowerCase().split('.').pop() || '';
    if (!['png', 'jpg', 'jpeg', 'pdf', 'svg'].includes(ext)) {
      setSidebarError('Unsupported figure type. Use PNG, JPG, PDF, or SVG.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setSidebarError('Figure file exceeds 10 MB limit.');
      return;
    }

    try {
      setUploadingAsset(true);
      setSidebarError(null);
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post<StudioProjectAsset>(
        `/api/projects/${currentProject.id}/assets`,
        formData,
        { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      addAsset(res.data);
      setFiguresOpen(true);
      showToast(`Uploaded ${res.data.filename}`);
    } catch (err) {
      setSidebarError(extractSafeError(err, 'Failed to upload figure asset.'));
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleCopyIncludeGraphics = (asset: StudioProjectAsset) => {
    const snippet = `\\includegraphics[width=0.9\\linewidth]{figures/${asset.filename}}`;
    navigator.clipboard.writeText(snippet);
    setCopiedAssetId(asset.id);
    showToast(`Copied \\includegraphics{figures/${asset.filename}}`);
    window.setTimeout(() => {
      setCopiedAssetId((curr) => (curr === asset.id ? null : curr));
    }, 1800);
  };

  const handleDeleteAsset = async (asset: StudioProjectAsset) => {
    if (!currentProject) return;
    try {
      setSidebarError(null);
      await api.delete(`/api/projects/${currentProject.id}/assets/${asset.id}`);
      removeAsset(asset.id);
      if (previewAsset?.id === asset.id) setPreviewAsset(null);
      showToast(`Deleted ${asset.filename}`);
    } catch (err) {
      setSidebarError(extractSafeError(err, 'Failed to delete asset.'));
    }
  };

  // --- SECTION CRUD & REORDER ---
  const handleAddSection = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSectionTitle.trim();
    if (!trimmed) {
      setSidebarError('Section title cannot be empty.');
      return;
    }
    if (trimmed.length > 100) {
      setSidebarError('Section title must be 100 characters or fewer.');
      return;
    }
    if (!currentProject) return;

    try {
      setAddingSectionBusy(true);
      setSidebarError(null);
      const order = sections.length;
      const res = await apiCreateSection(currentProject.id, {
        title: trimmed,
        order_index: order,
        content_markdown: `## ${trimmed}\n\nWrite content here...`,
      });
      // Immediately sync store so section appears without F5 (fixes C-16)
      addSection(res);
      setNewSectionTitle('');
      setIsAddingSection(false);
      triggerJump({ sectionId: res.id, headingText: res.title });
      showToast(`Added "${res.title}"`);
    } catch (err) {
      setSidebarError(extractSafeError(err, 'Failed to create section.'));
    } finally {
      setAddingSectionBusy(false);
    }
  };

  const handleRenameSection = async (sectionId: string) => {
    if (!currentProject) return;
    const trimmed = renameSectionValue.trim();
    if (!trimmed) {
      setSidebarError('Section title cannot be empty.');
      return;
    }
    if (trimmed.length > 100) {
      setSidebarError('Section title must be 100 characters or fewer.');
      return;
    }
    try {
      setSidebarError(null);
      await api.put(`/api/projects/${currentProject.id}/sections/${sectionId}`, {
        title: trimmed,
      });
      updateSectionMeta(sectionId, { title: trimmed });
      setRenamingSectionId(null);
      showToast('Section renamed.');
    } catch (err) {
      setSidebarError(extractSafeError(err, 'Failed to rename section.'));
    }
  };

  const handleDeleteSection = async (sectionId: string) => {
    if (!currentProject) return;
    try {
      setSidebarError(null);
      await api.delete(`/api/projects/${currentProject.id}/sections/${sectionId}`);
      removeSection(sectionId);
      setConfirmDeleteSecId(null);
      showToast('Section removed.');
    } catch (err) {
      setSidebarError(extractSafeError(err, 'Failed to delete section.'));
    }
  };

  const handleMoveSection = async (index: number, direction: -1 | 1) => {
    if (!currentProject) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= sections.length) return;
    const nextOrder = [...sections];
    const [moved] = nextOrder.splice(index, 1);
    nextOrder.splice(targetIdx, 0, moved);
    const orderedIds = nextOrder.map((s) => s.id);

    // Optimistic reorder in store
    reorderSections(orderedIds);
    try {
      setSidebarError(null);
      await api.post(`/api/projects/${currentProject.id}/sections/reorder`, {
        section_ids: orderedIds,
      });
    } catch (err) {
      setSidebarError(extractSafeError(err, 'Failed to save section order.'));
    }
  };

  const classFileName = getTemplateClassFile(currentProject?.template_type);

  return (
    <aside
      aria-label="Project files and global manuscript outline"
      className={[
        'flex h-full shrink-0 flex-col border-r border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] select-none',
        isOverlay ? 'shadow-2xl' : '',
      ].join(' ')}
      style={{ width: isOverlay ? 'min(300px, 86vw)' : `${zone1Width}px` }}
    >
      {/* Top Project Switcher & CRUD Header (H-16) */}
      <div className="relative border-b border-[var(--border-default)] p-3">
        <div className="mb-1.5 flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--secondary)]">
            <GraduationCap className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>SciStudio Project</span>
          </div>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => {
                setShowProjectMenu(false);
                setIsCreatingProject((v) => !v);
                setIsRenamingProject(false);
              }}
              aria-label="New project"
              title="Create new project"
              className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              <FolderPlus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
            {onCollapse && (
              <button
                type="button"
                onClick={onCollapse}
                aria-label="Collapse project sidebar"
                title="Collapse sidebar"
                className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                <PanelLeftClose className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Project Switcher Trigger or Inline Rename */}
        {isRenamingProject ? (
          <form onSubmit={handleRenameProject} className="space-y-1.5">
            <input
              type="text"
              value={renameProjectTitle}
              onChange={(e) => setRenameProjectTitle(e.target.value)}
              maxLength={255}
              autoFocus
              aria-label="Rename project title"
              className="w-full rounded-[var(--radius-sm)] border border-[var(--ring-focus)] bg-[var(--bg-canvas)] px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none"
            />
            <div className="flex justify-end gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px]"
                onClick={() => setIsRenamingProject(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={projectBusy}
                className="h-6 px-2 text-[11px]"
              >
                Save
              </Button>
            </div>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setShowProjectMenu((open) => !open)}
            aria-expanded={showProjectMenu}
            className="flex w-full items-center justify-between gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)]/70 px-2.5 py-1.5 text-left transition-colors hover:border-[var(--text-secondary)]/50 cursor-pointer"
            title={currentProject?.title || 'Switch project'}
          >
            <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {currentProject?.title || 'Untitled Academic Paper'}
            </span>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)] transition-transform ${
                showProjectMenu ? 'rotate-180' : ''
              }`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </button>
        )}

        {/* Project Switcher Popover */}
        {showProjectMenu && (
          <div className="absolute left-2.5 right-2.5 top-[78px] z-40 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-xl space-y-1">
            <div className="flex items-center justify-between px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              <span>Your Projects ({projects.length})</span>
              {currentProject && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setRenameProjectTitle(currentProject.title);
                      setIsRenamingProject(true);
                      setShowProjectMenu(false);
                    }}
                    className="rounded p-1 hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    title="Rename current project"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteProjectId(currentProject.id)}
                    className="rounded p-1 hover:bg-[var(--status-danger-bg)] text-[var(--text-secondary)] hover:text-[var(--status-danger)] cursor-pointer"
                    title="Delete current project"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {confirmDeleteProjectId && (
              <div className="rounded-[var(--radius-sm)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] p-2 text-[11px] text-[var(--status-danger)] space-y-1.5">
                <p>Delete this project permanently?</p>
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteProjectId(null)}
                    className="rounded px-2 py-0.5 text-[11px] text-[var(--text-primary)] hover:bg-[var(--bg-surface)] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={projectBusy}
                    onClick={() => handleDeleteProject(confirmDeleteProjectId)}
                    className="rounded bg-[var(--status-danger)] px-2 py-0.5 text-[11px] font-medium text-white cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}

            <div className="max-h-40 space-y-0.5 overflow-y-auto">
              {projects.map((proj) => {
                const isCurr = proj.id === currentProject?.id;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => handleSelectProject(proj.id)}
                    disabled={projectBusy}
                    className={[
                      'flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2 py-1.5 text-left text-xs transition-colors cursor-pointer',
                      isCurr
                        ? 'bg-[var(--primary-fixed)] font-semibold text-[var(--secondary)]'
                        : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]',
                    ].join(' ')}
                  >
                    <span className="truncate">{proj.title}</span>
                    {isCurr && <Check className="h-3 w-3 shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="border-t border-[var(--border-default)] pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowProjectMenu(false);
                  setIsCreatingProject(true);
                }}
                className="flex w-full items-center gap-1.5 rounded-[var(--radius-sm)] px-2 py-1.5 text-xs font-medium text-[var(--secondary)] hover:bg-[var(--primary-fixed)] transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create New Project</span>
              </button>
            </div>
          </div>
        )}

        {/* Create New Project Inline Form */}
        {isCreatingProject && (
          <form
            onSubmit={handleCreateProject}
            className="mt-2 space-y-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-2.5"
          >
            <input
              type="text"
              value={newProjectTitle}
              onChange={(e) => setNewProjectTitle(e.target.value)}
              maxLength={255}
              placeholder="New paper title..."
              autoFocus
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--ring-focus)] focus:outline-none"
            />
            <select
              value={newProjectTemplate}
              onChange={(e) => setNewProjectTemplate(e.target.value)}
              aria-label="Select LaTeX template"
              className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2 py-1 text-xs text-[var(--text-primary)] focus:outline-none"
            >
              <option value="ieee_conference">IEEEtran (IEEE)</option>
              <option value="springer_sn_jnl">Springer (sn-jnl)</option>
              <option value="elsevier_elsarticle">Elsevier (elsarticle)</option>
            </select>
            <div className="flex justify-end gap-1.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px]"
                onClick={() => {
                  setIsCreatingProject(false);
                  setNewProjectTitle('');
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={projectBusy}
                className="h-6 px-2.5 text-[11px]"
              >
                {projectBusy ? 'Creating…' : 'Create'}
              </Button>
            </div>
          </form>
        )}

        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5">
          <Badge variant="default" size="sm" className="font-mono text-[10px]">
            {classFileName}
          </Badge>
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
            {totalWords.toLocaleString()} words
          </span>
        </div>
      </div>

      {/* Inline Error / Toast Banner */}
      {sidebarError && (
        <div
          role="alert"
          className="mx-2.5 mt-2 flex items-start gap-1.5 rounded-[var(--radius-sm)] border border-[var(--status-danger)]/35 bg-[var(--status-danger-bg)] px-2.5 py-1.5 text-[11px] text-[var(--status-danger)]"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="flex-1 leading-snug">{sidebarError}</span>
          <button
            type="button"
            onClick={() => setSidebarError(null)}
            className="text-[10px] font-semibold hover:underline cursor-pointer"
          >
            ×
          </button>
        </div>
      )}
      {sidebarToast && (
        <div
          role="status"
          className="mx-2.5 mt-2 rounded-[var(--radius-sm)] border border-[var(--status-success)]/35 bg-[var(--status-success-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--status-success)] truncate"
        >
          {sidebarToast}
        </div>
      )}

      {/* TIER 1: PROJECT FILE TREE (ADR-01) */}
      <div className="border-b border-[var(--border-default)] px-2.5 py-2.5 space-y-1 text-xs">
        <div className="mb-1 flex items-center justify-between px-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Project Files
          </span>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingAsset || !currentProject}
            title="Upload figure to figures/ (PNG, JPG, PDF, SVG)"
            aria-label="Upload figure"
            className="inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--secondary)] hover:bg-[var(--primary-fixed)] transition-colors disabled:opacity-50 cursor-pointer"
          >
            {uploadingAsset ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Upload className="h-3 w-3" />
            )}
            <span>Figure</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.jpg,.jpeg,.pdf,.svg"
            onChange={handleAssetUpload}
            className="hidden"
          />
        </div>

        {/* main.tex */}
        <button
          type="button"
          onClick={() => {
            setEditorMode('full');
            showToast('Opened main.tex (Full Document)');
          }}
          className="flex w-full items-center justify-between rounded-[var(--radius-sm)] bg-[var(--primary-fixed)]/70 px-2 py-1.5 text-left font-medium text-[var(--text-primary)] hover:bg-[var(--primary-fixed)] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 font-mono text-[11px]">
            <FileText className="h-3.5 w-3.5 text-[var(--secondary)]" strokeWidth={1.75} />
            main.tex
          </span>
          <span className="rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[var(--secondary)]">
            Main
          </span>
        </button>

        {/* figures/ folder */}
        <div>
          <button
            type="button"
            onClick={() => setFiguresOpen((v) => !v)}
            className="flex w-full items-center justify-between rounded-[var(--radius-sm)] px-2 py-1 text-left text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-1.5 font-mono">
              {figuresOpen ? (
                <ChevronDown className="h-3 w-3 text-[var(--text-secondary)]" />
              ) : (
                <ChevronRight className="h-3 w-3 text-[var(--text-secondary)]" />
              )}
              <FolderOpen className="h-3.5 w-3.5 text-[var(--accent-citation)]" strokeWidth={1.75} />
              figures/
            </span>
            <span className="font-mono text-[10px] text-[var(--text-secondary)]">
              {assets.length}
            </span>
          </button>

          {figuresOpen && (
            <div className="ml-3.5 mt-0.5 space-y-0.5 border-l border-[var(--border-default)] pl-2">
              {assets.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded px-1.5 py-1 text-left text-[10px] italic text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  + Upload PNG / JPG / PDF / SVG
                </button>
              ) : (
                assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="group flex items-center justify-between gap-1 rounded-[var(--radius-sm)] px-1.5 py-1 text-[11px] hover:bg-[var(--bg-subtle)]"
                  >
                    <button
                      type="button"
                      onClick={() => handleCopyIncludeGraphics(asset)}
                      title={`Click to copy \\includegraphics{figures/${asset.filename}}`}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-mono text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <ImageIcon className="h-3 w-3 shrink-0 text-[var(--secondary)]" />
                      <span className="truncate">{asset.filename}</span>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => setPreviewAsset(asset)}
                        title="Preview figure"
                        aria-label={`Preview ${asset.filename}`}
                        className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Eye className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyIncludeGraphics(asset)}
                        title="Copy \\includegraphics{...}"
                        aria-label={`Copy LaTeX include for ${asset.filename}`}
                        className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--secondary)] cursor-pointer"
                      >
                        {copiedAssetId === asset.id ? (
                          <Check className="h-3 w-3 text-[var(--status-success)]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAsset(asset)}
                        title="Delete figure"
                        aria-label={`Delete ${asset.filename}`}
                        className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* references.bib */}
        <button
          type="button"
          onClick={() => setZone3Tab('bibtex')}
          className="flex w-full items-center justify-between rounded-[var(--radius-sm)] px-2 py-1 text-left text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 font-mono">
            <BookOpen className="h-3.5 w-3.5 text-[var(--accent-citation)]" strokeWidth={1.75} />
            references.bib
          </span>
          <Badge variant="citation" size="sm">
            {references.length}
          </Badge>
        </button>

        {/* Template .cls file */}
        <button
          type="button"
          onClick={() => showToast(`Active template style: ${classFileName}`)}
          className="flex w-full items-center justify-between rounded-[var(--radius-sm)] px-2 py-1 text-left text-[11px] font-mono text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 truncate">
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" strokeWidth={1.75} />
            <span className="truncate">{classFileName}</span>
          </span>
          <span className="text-[9px] uppercase text-[var(--text-secondary)]">CLS</span>
        </button>
      </div>

      {/* TIER 2: GLOBAL FILE OUTLINE (ADR-01 + C-16 + H-16) */}
      <nav
        aria-label="Global manuscript outline"
        className="flex flex-1 min-h-0 flex-col overflow-hidden"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/40 px-3 py-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            File Outline
          </span>
          <button
            type="button"
            onClick={() => {
              setIsAddingSection(true);
              setSidebarError(null);
            }}
            aria-label="Add new section"
            title="Add new section"
            className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-0.5 overflow-y-auto px-2 py-2">
          {outlineSections.map((item, idx) => {
            const isActive = item.sectionId === activeSectionId;
            const isRenaming = renamingSectionId === item.sectionId;
            const isConfirmingDel = confirmDeleteSecId === item.sectionId;

            return (
              <div key={item.sectionId} className="space-y-0.5">
                {isRenaming ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleRenameSection(item.sectionId);
                    }}
                    className="rounded-[var(--radius-sm)] border border-[var(--ring-focus)] bg-[var(--bg-canvas)] p-1.5 space-y-1"
                  >
                    <input
                      type="text"
                      value={renameSectionValue}
                      onChange={(e) => setRenameSectionValue(e.target.value)}
                      maxLength={100}
                      autoFocus
                      className="w-full bg-transparent text-xs text-[var(--text-primary)] focus:outline-none"
                    />
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setRenamingSectionId(null)}
                        className="rounded px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="rounded bg-[var(--primary)] px-1.5 py-0.5 text-[10px] text-[var(--on-primary)] cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                ) : (
                  <div
                    className={[
                      'group flex items-center justify-between gap-1 rounded-[var(--radius-sm)] border px-2 py-1.5 text-xs transition-colors',
                      isActive
                        ? 'border-[var(--primary-fixed-dim)] bg-[var(--primary-fixed)] font-semibold text-[var(--secondary)]'
                        : 'border-transparent text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]',
                    ].join(' ')}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveSectionId(item.sectionId);
                        triggerJump({
                          sectionId: item.sectionId,
                          headingText: item.title,
                          line: item.globalLine,
                        });
                      }}
                      aria-current={isActive ? 'true' : undefined}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left cursor-pointer"
                      title={`${item.title} (${item.wordCount} words · line ${item.globalLine})`}
                    >
                      <span className="truncate">{item.title}</span>
                    </button>

                    {/* Grounding Badge (✓N / !N) */}
                    {item.missingCount > 0 ? (
                      <span
                        title={`${item.missingCount} citation key(s) missing from references.bib`}
                        className="shrink-0 rounded bg-[var(--status-warning-bg)] px-1 py-0.5 font-mono text-[10px] font-semibold text-[var(--status-warning)]"
                      >
                        !{item.missingCount}
                      </span>
                    ) : item.verifiedCount > 0 ? (
                      <span
                        title={`${item.verifiedCount} grounded citation key(s) in references.bib`}
                        className="shrink-0 rounded bg-[var(--status-success-bg)] px-1 py-0.5 font-mono text-[10px] font-semibold text-[var(--status-success)]"
                      >
                        ✓{item.verifiedCount}
                      </span>
                    ) : null}

                    {/* Compact Hover Actions: Up / Down / Rename / Delete */}
                    <div className="hidden group-hover:flex group-focus-within:flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleMoveSection(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${item.title} up`}
                        title="Move up"
                        className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveSection(idx, 1)}
                        disabled={idx === outlineSections.length - 1}
                        aria-label={`Move ${item.title} down`}
                        title="Move down"
                        className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingSectionId(item.sectionId);
                          setRenameSectionValue(item.title);
                        }}
                        aria-label={`Rename ${item.title}`}
                        title="Rename section"
                        className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSecId(item.sectionId)}
                        aria-label={`Delete ${item.title}`}
                        title="Delete section"
                        className="rounded p-0.5 text-[var(--text-secondary)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)] cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}

                {isConfirmingDel && (
                  <div className="mx-1 flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-2 py-1 text-[10px] text-[var(--status-danger)]">
                    <span>Delete section?</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSecId(null)}
                        className="rounded px-1.5 py-0.5 text-[var(--text-primary)] hover:bg-[var(--bg-surface)] cursor-pointer"
                      >
                        No
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSection(item.sectionId)}
                        className="rounded bg-[var(--status-danger)] px-1.5 py-0.5 font-semibold text-white cursor-pointer"
                      >
                        Yes
                      </button>
                    </div>
                  </div>
                )}

                {/* Level-2 Subheadings (### or \subsection) */}
                {item.subHeadings.map((sub, subIdx) => (
                  <button
                    key={`${item.sectionId}-sub-${subIdx}`}
                    type="button"
                    onClick={() => {
                      setActiveSectionId(item.sectionId);
                      triggerJump({
                        sectionId: item.sectionId,
                        headingText: sub.raw,
                        line: sub.globalLine,
                      });
                    }}
                    className="flex w-full items-center gap-1 rounded-[var(--radius-sm)] pl-5 pr-2 py-0.5 text-left text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    title={`${sub.title} (line ${sub.globalLine})`}
                  >
                    <span className="shrink-0 opacity-60">└</span>
                    <span className="truncate">{sub.title}</span>
                  </button>
                ))}
              </div>
            );
          })}

          {/* Add New Section Inline Form (C-16 + maxLength=100) */}
          {isAddingSection && (
            <form
              onSubmit={handleAddSection}
              className="mt-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-2 space-y-1.5"
            >
              <label htmlFor="new-section-title" className="sr-only">
                New section title
              </label>
              <input
                id="new-section-title"
                type="text"
                maxLength={100}
                value={newSectionTitle}
                onChange={(e) => setNewSectionTitle(e.target.value)}
                placeholder="e.g., 6. Limitations"
                className="w-full rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:border-[var(--ring-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--ring-focus)]/20"
                autoFocus
              />
              <div className="flex items-center justify-between text-[10px] text-[var(--text-secondary)]">
                <span>{newSectionTitle.length}/100</span>
                <div className="flex gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => {
                      setIsAddingSection(false);
                      setNewSectionTitle('');
                      setSidebarError(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={addingSectionBusy}
                    className="h-6 px-2.5 text-[11px]"
                  >
                    {addingSectionBusy ? 'Adding…' : 'Add'}
                  </Button>
                </div>
              </div>
            </form>
          )}
        </div>
      </nav>

      {/* Figure Asset Preview Modal */}
      <Modal
        open={Boolean(previewAsset)}
        onClose={() => setPreviewAsset(null)}
        title={previewAsset?.filename || 'Figure Preview'}
        description={
          previewAsset
            ? `\\includegraphics[width=0.9\\linewidth]{figures/${previewAsset.filename}}`
            : undefined
        }
        size="md"
        footer={
          previewAsset && (
            <div className="flex w-full items-center justify-between">
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleCopyIncludeGraphics(previewAsset)}
                leftIcon={<Copy className="h-3.5 w-3.5" />}
              >
                Copy LaTeX Include
              </Button>
              <Button variant="outline" size="sm" onClick={() => setPreviewAsset(null)}>
                Close
              </Button>
            </div>
          )
        }
      >
        <div className="flex min-h-[220px] items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-4">
          {previewAsset?.mime_type === 'application/pdf' && activePreviewBlobUrl ? (
            <iframe
              src={activePreviewBlobUrl}
              title={previewAsset.filename}
              className="h-[360px] w-full rounded border-0"
            />
          ) : activePreviewBlobUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={activePreviewBlobUrl}
              alt={previewAsset?.filename || 'Figure'}
              className="max-h-[360px] max-w-full rounded object-contain"
            />
          ) : (
            <div className="text-xs text-[var(--text-secondary)]">Loading figure preview…</div>
          )}
        </div>
      </Modal>
    </aside>
  );
};
