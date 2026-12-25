'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useStudioStore, StudioProjectAsset } from '@/lib/studioStore';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/lib/theme';
import api, { apiListProjects, apiCreateProject, apiGetProject } from '@/services/api';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button } from '@/components/ui';
import { ProjectSidebar } from '@/components/studio/Zone1_Outline/ProjectSidebar';
import { AcademicEditor } from '@/components/studio/Zone2_Canvas/AcademicEditor';
import { Zone3Pane } from '@/components/studio/Zone3_Verifier/Zone3Pane';
import { ExportModal } from '@/components/studio/ExportModal';
import {
  Loader2,
  Download,
  PanelLeft,
  PanelRight,
  Play,
  AlertCircle,
  ShieldCheck,
} from 'lucide-react';

const ZONE1_MIN = 200;
const ZONE1_MAX = 420;
const ZONE1_DEFAULT = 260;

const ZONE3_MIN = 340;
const ZONE3_MAX = 700;
const ZONE3_DEFAULT = 460;

export default function StudioPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  useTheme();

  const {
    currentProject,
    setProjects,
    setProject,
    setAssets,
    zone1Width,
    setZone1Width,
    zone3Width,
    setZone3Width,
    isZone3Open,
    toggleZone3,
    isSaving,
    lastSavedAt,
    saveError,
    isCompiling,
    requestCompile,
    isAuditingConsistency,
    requestConsistencyAudit,
  } = useStudioStore();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isZone1Open, setIsZone1Open] = useState(true);
  const [isNarrowViewport, setIsNarrowViewport] = useState(false);

  // Drag-to-resize states
  const [isDraggingLeft, setIsDraggingLeft] = useState(false);
  const [isDraggingRight, setIsDraggingRight] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);

  // Auth Guard (fixes M-04 — never flash mock project when unauthenticated!)
  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [authLoading, user, router]);

  // Responsive layout auto-collapse on <1200px / 1024px / 768px / 390px (fixes H-19!)
  useEffect(() => {
    const applyViewportMode = () => {
      const w = window.innerWidth;
      const narrow = w < 1200;
      setIsNarrowViewport(narrow);
      if (w < 1200) {
        setIsZone1Open(false);
      }
      if (w < 1024) {
        toggleZone3(false);
      }
    };

    applyViewportMode();
    const handleResize = () => {
      const narrow = window.innerWidth < 1200;
      setIsNarrowViewport(narrow);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [toggleZone3]);

  const handleMouseDownLeft = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingLeft(true);
  }, []);

  const handleMouseDownRight = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingRight(true);
  }, []);

  const handleLeftSeparatorKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 40 : 20;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setZone1Width(zone1Width + step);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setZone1Width(zone1Width - step);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setZone1Width(ZONE1_MIN);
      } else if (e.key === 'End') {
        e.preventDefault();
        setZone1Width(ZONE1_MAX);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setZone1Width(ZONE1_DEFAULT);
      }
    },
    [zone1Width, setZone1Width]
  );

  const handleRightSeparatorKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      const step = e.shiftKey ? 40 : 20;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setZone3Width(zone3Width + step);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setZone3Width(zone3Width - step);
      } else if (e.key === 'Home') {
        e.preventDefault();
        setZone3Width(ZONE3_MIN);
      } else if (e.key === 'End') {
        e.preventDefault();
        setZone3Width(ZONE3_MAX);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setZone3Width(ZONE3_DEFAULT);
      }
    },
    [zone3Width, setZone3Width]
  );

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const rect = workspaceRef.current?.getBoundingClientRect();
      if (isDraggingLeft) {
        const nextWidth = rect ? e.clientX - rect.left : e.clientX;
        setZone1Width(nextWidth);
      } else if (isDraggingRight) {
        const nextWidth = rect ? rect.right - e.clientX : window.innerWidth - e.clientX;
        setZone3Width(nextWidth);
      }
    };

    const handleMouseUp = () => {
      setIsDraggingLeft(false);
      setIsDraggingRight(false);
    };

    if (isDraggingLeft || isDraggingRight) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingLeft, isDraggingRight, setZone1Width, setZone3Width]);

  // Load real projects + assets ONLY once user is authenticated (fixes M-04)
  useEffect(() => {
    if (authLoading || !user) return;
    let active = true;

    async function initProject() {
      try {
        setLoading(true);
        setLoadError(null);
        const projects = await apiListProjects();
        if (!active) return;

        if (projects && projects.length > 0) {
          setProjects(projects);
          const full = await apiGetProject(projects[0].id);
          if (!active) return;
          setProject(full);
          try {
            const assetsRes = await api.get<StudioProjectAsset[]>(
              `/api/projects/${full.id}/assets`
            );
            if (active) setAssets(Array.isArray(assetsRes.data) ? assetsRes.data : []);
          } catch {
            if (active) setAssets([]);
          }
        } else {
          const created = await apiCreateProject({
            title: 'Empirical Evaluation of Tri-Tier Agentic RAG for Scientific Discovery',
            template_type: 'ieee_conference',
            target_venue: 'IEEE Transactions on Software Engineering',
            primary_domain: 'it',
            abstract_text:
              'Recent advances in retrieval-augmented generation have enabled AI agents to autonomously query multi-domain corpora...',
            keywords: [
              'Agentic RAG',
              'Retrieval-Augmented Generation',
              'Academic Writing',
              'Verification',
            ],
          });
          if (!active) return;
          const full = await apiGetProject(created.id);
          if (!active) return;
          setProjects([created]);
          setProject(full);
          setAssets([]);
        }
      } catch (err) {
        if (!active) return;
        console.error('Failed to load Studio projects:', err);
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Unable to load your Academic Studio workspace from backend.'
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    initProject();
    return () => {
      active = false;
    };
  }, [authLoading, user, setProjects, setProject, setAssets]);

  const saveStatusBadge = isSaving ? (
    <Badge variant="warning" dot>
      Saving…
    </Badge>
  ) : saveError ? (
    <Badge variant="danger" dot title={saveError}>
      Save failed
    </Badge>
  ) : lastSavedAt ? (
    <Badge variant="success" dot>
      Saved {lastSavedAt}
    </Badge>
  ) : (
    <Badge variant="default" dot>
      Draft ready
    </Badge>
  );

  const templateSubtitle = currentProject?.template_type
    ? `${currentProject.template_type}${
        currentProject.target_venue ? ` · ${currentProject.target_venue}` : ''
      }`
    : 'ieee_conference';

  // Wait for auth guard before mounting Studio content (M-04)
  if (authLoading || !user) {
    return (
      <div className="flex h-screen w-full flex-col items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
        <Loader2
          className="mb-3 h-7 w-7 animate-spin text-[var(--secondary)]"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <p className="text-xs font-medium text-[var(--text-primary)]">
          {authLoading ? 'Verifying session…' : 'Redirecting to login…'}
        </p>
      </div>
    );
  }

  if (loading) {
    return (
      <AppShell
        fullBleed={true}
        title="SciStudio"
        subtitle="Loading workspace…"
        statusBadge={<Badge variant="default">Initializing</Badge>}
      >
        <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
          <Loader2
            className="mb-3 h-8 w-8 animate-spin text-[var(--secondary)]"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Loading Academic Studio Workspace…
          </p>
        </div>
      </AppShell>
    );
  }

  if (loadError && !currentProject) {
    return (
      <AppShell
        fullBleed={true}
        title="SciStudio"
        subtitle="Connection issue"
        statusBadge={<Badge variant="danger">Offline</Badge>}
      >
        <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--bg-canvas)] p-6 text-center">
          <AlertCircle className="mb-3 h-8 w-8 text-[var(--status-danger)]" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Could not load Studio workspace
          </p>
          <p className="mt-1 max-w-md text-xs text-[var(--text-secondary)]">{loadError}</p>
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="mt-4"
            onClick={() => window.location.reload()}
          >
            Retry
          </Button>
        </div>
      </AppShell>
    );
  }

  const handleToggleZone1 = () => {
    setIsZone1Open((open) => {
      const next = !open;
      // On narrow viewports, close Zone 3 drawer if opening Zone 1 drawer
      if (next && isNarrowViewport && isZone3Open) {
        toggleZone3(false);
      }
      return next;
    });
  };

  const handleToggleZone3 = () => {
    const next = !isZone3Open;
    if (next && isNarrowViewport && isZone1Open) {
      setIsZone1Open(false);
    }
    toggleZone3(next);
  };

  return (
    <AppShell
      fullBleed={true}
      title={currentProject?.title || 'SciStudio Academic IDE'}
      subtitle={templateSubtitle}
      statusBadge={saveStatusBadge}
      leftSlot={
        <Button
          variant={isZone1Open ? 'ghost' : 'outline'}
          size="icon"
          className="h-8 w-8"
          onClick={handleToggleZone1}
          aria-pressed={isZone1Open}
          aria-label={isZone1Open ? 'Hide files and outline sidebar' : 'Show files and outline sidebar'}
          title={isZone1Open ? 'Hide Files & Outline' : 'Show Files & Outline'}
        >
          <PanelLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </Button>
      }
      actions={
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            disabled={isAuditingConsistency || !currentProject}
            onClick={() => {
              if (isNarrowViewport && isZone1Open) setIsZone1Open(false);
              requestConsistencyAudit();
            }}
            title="Kiểm tra nhất quán số liệu & phản biện 3 góc nhìn toàn bài"
            leftIcon={
              isAuditingConsistency ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--secondary)]" strokeWidth={1.75} aria-hidden="true" />
              )
            }
          >
            <span className="hidden lg:inline">
              {isAuditingConsistency ? 'Đang kiểm tra…' : 'Kiểm tra toàn bài'}
            </span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={isCompiling}
            onClick={() => {
              if (isNarrowViewport && isZone1Open) setIsZone1Open(false);
              requestCompile();
            }}
            title={isCompiling ? 'Đang căn chỉnh định dạng xuất bản...' : 'Biên dịch bản thảo sang PDF'}
            leftIcon={
              isCompiling ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              )
            }
          >
            <span className="hidden md:inline">
              {isCompiling ? 'Đang căn chỉnh định dạng xuất bản...' : 'Compile PDF'}
            </span>
          </Button>
          <Button
            variant={isZone3Open ? 'outline' : 'ghost'}
            size="sm"
            onClick={handleToggleZone3}
            aria-pressed={isZone3Open}
            aria-label={isZone3Open ? 'Hide output and verifier pane' : 'Show output and verifier pane'}
            title={isZone3Open ? 'Hide Preview & Verifier' : 'Show Preview & Verifier'}
            leftIcon={<PanelRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <span className="hidden sm:inline">Output</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsExportOpen(true)}
            leftIcon={<Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <span className="hidden sm:inline">Export</span>
          </Button>
        </div>
      }
    >
      {/* Unified 3-Zone Academic Studio Layout (Desktop docked, <1200px overlay drawers — fixes H-19) */}
      <div
        ref={workspaceRef}
        className={[
          'relative flex flex-1 min-h-0 overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]',
          isDraggingLeft || isDraggingRight ? 'select-none cursor-col-resize' : '',
        ].join(' ')}
      >
        {/* Backdrop when an overlay drawer is open on narrow screens (<1200px) */}
        {isNarrowViewport && (isZone1Open || isZone3Open) && (
          <div
            aria-hidden="true"
            onClick={() => {
              setIsZone1Open(false);
              toggleZone3(false);
            }}
            className="absolute inset-0 z-30 bg-black/35 backdrop-blur-[1px]"
          />
        )}

        {/* Zone 1: 2-Tier File Tree & Global Outline */}
        {isZone1Open &&
          (isNarrowViewport ? (
            <div className="absolute inset-y-0 left-0 z-40 h-full">
              <ProjectSidebar isOverlay onCollapse={() => setIsZone1Open(false)} />
            </div>
          ) : (
            <>
              <ProjectSidebar onCollapse={() => setIsZone1Open(false)} />

              {/* Accessible Resizer Handle: Zone 1 <-> Zone 2 */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize Outline Pane (use Left and Right arrow keys, or Enter to reset)"
                aria-valuenow={zone1Width}
                aria-valuemin={ZONE1_MIN}
                aria-valuemax={ZONE1_MAX}
                tabIndex={0}
                onMouseDown={handleMouseDownLeft}
                onKeyDown={handleLeftSeparatorKeyDown}
                onDoubleClick={() => setZone1Width(ZONE1_DEFAULT)}
                className={[
                  'group relative z-10 w-1.5 shrink-0 cursor-col-resize bg-[var(--border-default)]/60 transition-colors',
                  'hover:bg-[var(--secondary)] focus-visible:bg-[var(--ring-focus)] focus-visible:outline-none',
                  isDraggingLeft ? 'bg-[var(--secondary)]' : '',
                ].join(' ')}
                title="Drag or use Left/Right arrow keys to resize Outline Pane (double-click to reset)"
              />
            </>
          ))}

        {/* Zone 2: Clean Source Editor (Full Document default / Focus Section optional) */}
        <div className="h-full min-w-0 flex-1 overflow-hidden">
          <AcademicEditor />
        </div>

        {/* Zone 3: Unified Preview/PDF, PDF Verifier, AI Copilot & BibTeX */}
        {isZone3Open &&
          (isNarrowViewport ? (
            <div className="absolute inset-y-0 right-0 z-40 h-full">
              <Zone3Pane isOverlay />
            </div>
          ) : (
            <>
              {/* Accessible Resizer Handle: Zone 2 <-> Zone 3 */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize Output and Verifier Pane (use Left and Right arrow keys, or Enter to reset)"
                aria-valuenow={zone3Width}
                aria-valuemin={ZONE3_MIN}
                aria-valuemax={ZONE3_MAX}
                tabIndex={0}
                onMouseDown={handleMouseDownRight}
                onKeyDown={handleRightSeparatorKeyDown}
                onDoubleClick={() => setZone3Width(ZONE3_DEFAULT)}
                className={[
                  'group relative z-10 w-1.5 shrink-0 cursor-col-resize bg-[var(--border-default)]/60 transition-colors',
                  'hover:bg-[var(--secondary)] focus-visible:bg-[var(--ring-focus)] focus-visible:outline-none',
                  isDraggingRight ? 'bg-[var(--secondary)]' : '',
                ].join(' ')}
                title="Drag or use Left/Right arrow keys to resize Output Pane (double-click to reset)"
              />
              <Zone3Pane />
            </>
          ))}
      </div>

      <ExportModal isOpen={isExportOpen} onClose={() => setIsExportOpen(false)} />
    </AppShell>
  );
}
