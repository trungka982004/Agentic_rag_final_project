import { create } from 'zustand';
import {
  Project,
  PaperSection,
  ProjectReference,
  ActiveCitation,
  ClaimVerificationBadge,
  ProactiveVerifyResponse,
  ConsistencyAuditResponse,
  SectionVersion,
} from '@/types';

export interface StudioProjectAsset {
  id: string;
  project_id: string;
  filename: string;
  file_path: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface StudioActiveCitation extends ActiveCitation {
  citedSnippet?: string;
}

export interface PendingAiDiff {
  sectionId: string;
  sectionTitle?: string;
  original: string;
  replacement: string;
  mode: string;
  reason?: string;
  selectionStart?: number;
  selectionEnd?: number;
}

export interface CompileMeta {
  engine?: string;
  cache?: string;
  status?: string;
  compiledAt?: string;
}

export interface CopilotPrefill {
  prompt: string;
  mode?: 'citation' | 'polish' | 'matrix' | 'audit' | 'expand' | 'condense';
  autoRun?: boolean;
  nonce: number;
}

export interface JumpTarget {
  sectionId?: string;
  headingText?: string;
  line?: number;
  nonce: number;
}

export type Zone3Tab = 'preview' | 'verifier' | 'copilot' | 'bibtex';
export type EditorMode = 'full' | 'focus';
export type PreviewMode = 'live' | 'pdf';

interface StudioState {
  // Projects & Active Project State
  projects: Project[];
  currentProject: Project | null;
  activeSectionId: string | null;
  sections: PaperSection[];
  references: ProjectReference[];
  assets: StudioProjectAsset[];

  // Dirty Tracking & Auto-Save Status
  dirtySectionIds: string[];
  isSaving: boolean;
  lastSavedAt: string | null;
  saveError: string | null;

  // Editor & Zone 3 State (ADR-01..05)
  editorMode: EditorMode;
  zone3Tab: Zone3Tab;
  previewMode: PreviewMode;
  compiledPdfUrl: string | null;
  compileLogs: string;
  compileMeta: CompileMeta | null;
  isCompiling: boolean;
  autoCompileEnabled: boolean;
  autoCompilePausedError: string | null;
  compileRequestNonce: number;

  // AI Copilot & Inline Diff
  pendingAiDiff: PendingAiDiff | null;
  copilotPrefill: CopilotPrefill | null;

  // Proactive Verifier AI (2-tier)
  claimBadges: ClaimVerificationBadge[];
  verifyTier: 'tier1' | 'tier2' | string | null;
  verifyElapsedMs: number | null;
  verifyEngineUsed: string | null;
  isVerifyingClaims: boolean;
  verifyError: string | null;
  lastVerifiedAt: string | null;

  // Multi-Reviewer & Consistency AI ("Kiểm tra toàn bài")
  consistencyAudit: ConsistencyAuditResponse | null;
  isAuditingConsistency: boolean;
  auditError: string | null;
  auditRequestNonce: number;

  // SectionVersion Rollback Cache
  sectionVersionsBySection: Record<string, SectionVersion[]>;

  // Outline Navigation
  jumpToLine: number | null;
  jumpTarget: JumpTarget | null;

  // Active Citation & Grounding
  activeCitation: StudioActiveCitation | null;

  // Split-Screen Layout & Resizable Panel Widths
  isZone3Open: boolean;
  zone1Width: number;
  zone3Width: number;

  // Actions
  setProjects: (projects: Project[]) => void;
  setProject: (project: Project) => void;
  updateCurrentProjectMeta: (patch: Partial<Project>) => void;
  setActiveSectionId: (sectionId: string | null) => void;
  updateSectionContent: (sectionId: string, markdown: string, markDirty?: boolean) => void;
  markSectionsClean: (sectionIds: string[]) => void;
  addSection: (section: PaperSection) => void;
  updateSectionMeta: (sectionId: string, patch: Partial<PaperSection>) => void;
  removeSection: (sectionId: string) => void;
  reorderSections: (orderedIds: string[]) => void;

  addReference: (ref: ProjectReference) => void;
  updateReference: (refId: string, patch: Partial<ProjectReference>) => void;
  removeReference: (refId: string) => void;

  setAssets: (assets: StudioProjectAsset[]) => void;
  addAsset: (asset: StudioProjectAsset) => void;
  removeAsset: (assetId: string) => void;

  setEditorMode: (mode: EditorMode) => void;
  setZone3Tab: (tab: Zone3Tab) => void;
  setPreviewMode: (mode: PreviewMode) => void;
  setCompiledPdfUrl: (url: string | null) => void;
  setCompileLogs: (logs: string) => void;
  setCompileMeta: (meta: CompileMeta | null) => void;
  setIsCompiling: (compiling: boolean) => void;
  setAutoCompileEnabled: (enabled: boolean) => void;
  setAutoCompilePausedError: (error: string | null) => void;
  requestCompile: () => void;

  setPendingAiDiff: (diff: PendingAiDiff | null) => void;
  setCopilotPrefill: (prefill: Omit<CopilotPrefill, 'nonce'> | null) => void;
  setClaimVerificationResult: (result: ProactiveVerifyResponse | null) => void;
  setIsVerifyingClaims: (verifying: boolean) => void;
  setVerifyError: (error: string | null) => void;
  setConsistencyAudit: (audit: ConsistencyAuditResponse | null) => void;
  setIsAuditingConsistency: (auditing: boolean) => void;
  setAuditError: (error: string | null) => void;
  requestConsistencyAudit: () => void;
  setSectionVersions: (sectionId: string, versions: SectionVersion[]) => void;
  setJumpToLine: (line: number | null) => void;
  triggerJump: (target: Omit<JumpTarget, 'nonce'>) => void;

  setSaving: (saving: boolean) => void;
  setLastSaved: (timestamp: string | null) => void;
  setSaveError: (error: string | null) => void;
  setActiveCitation: (citation: StudioActiveCitation | null) => void;
  toggleZone3: (open?: boolean) => void;
  setZone1Width: (width: number) => void;
  setZone3Width: (width: number) => void;
}

function revokeBlobIfNeeded(url: string | null) {
  if (url && url.startsWith('blob:') && typeof URL !== 'undefined') {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // ignore revoke errors
    }
  }
}

export const useStudioStore = create<StudioState>((set) => ({
  projects: [],
  currentProject: null,
  activeSectionId: null,
  sections: [],
  references: [],
  assets: [],

  dirtySectionIds: [],
  isSaving: false,
  lastSavedAt: null,
  saveError: null,

  editorMode: 'full',
  zone3Tab: 'preview',
  previewMode: 'live',
  compiledPdfUrl: null,
  compileLogs: '',
  compileMeta: null,
  isCompiling: false,
  autoCompileEnabled: false,
  autoCompilePausedError: null,
  compileRequestNonce: 0,

  pendingAiDiff: null,
  copilotPrefill: null,

  claimBadges: [],
  verifyTier: null,
  verifyElapsedMs: null,
  verifyEngineUsed: null,
  isVerifyingClaims: false,
  verifyError: null,
  lastVerifiedAt: null,

  consistencyAudit: null,
  isAuditingConsistency: false,
  auditError: null,
  auditRequestNonce: 0,

  sectionVersionsBySection: {},

  jumpToLine: null,
  jumpTarget: null,

  activeCitation: null,
  isZone3Open: true,
  zone1Width: 260,
  zone3Width: 460,

  setProjects: (projects) => set({ projects }),

  setProject: (project) =>
    set((state) => {
      revokeBlobIfNeeded(state.compiledPdfUrl);
      const sortedSections = project.sections
        ? [...project.sections].sort((a, b) => a.order_index - b.order_index)
        : [];
      return {
        currentProject: project,
        sections: sortedSections,
        references: project.references || [],
        assets: [],
        activeSectionId: sortedSections.length > 0 ? sortedSections[0].id : null,
        dirtySectionIds: [],
        isSaving: false,
        lastSavedAt: null,
        saveError: null,
        activeCitation: null,
        compiledPdfUrl: null,
        compileLogs: '',
        compileMeta: null,
        autoCompilePausedError: null,
        pendingAiDiff: null,
        claimBadges: [],
        verifyTier: null,
        verifyElapsedMs: null,
        verifyEngineUsed: null,
        isVerifyingClaims: false,
        verifyError: null,
        lastVerifiedAt: null,
        consistencyAudit: null,
        isAuditingConsistency: false,
        auditError: null,
        sectionVersionsBySection: {},
        jumpToLine: null,
        jumpTarget: null,
      };
    }),

  updateCurrentProjectMeta: (patch) =>
    set((state) => {
      if (!state.currentProject) return state;
      const updated = { ...state.currentProject, ...patch };
      return {
        currentProject: updated,
        projects: state.projects.map((p) => (p.id === updated.id ? { ...p, ...patch } : p)),
      };
    }),

  setActiveSectionId: (sectionId) => set({ activeSectionId: sectionId }),

  updateSectionContent: (sectionId, markdown, markDirty = true) =>
    set((state) => {
      const target = state.sections.find((sec) => sec.id === sectionId);
      if (target && target.content_markdown === markdown) {
        return state;
      }
      const nextDirty =
        markDirty && !state.dirtySectionIds.includes(sectionId)
          ? [...state.dirtySectionIds, sectionId]
          : state.dirtySectionIds;
      return {
        sections: state.sections.map((sec) =>
          sec.id === sectionId
            ? {
                ...sec,
                content_markdown: markdown,
                word_count: markdown.trim().split(/\s+/).filter(Boolean).length,
                updated_at: new Date().toISOString(),
              }
            : sec
        ),
        dirtySectionIds: nextDirty,
      };
    }),

  markSectionsClean: (sectionIds) =>
    set((state) => {
      const cleanSet = new Set(sectionIds);
      return {
        dirtySectionIds: state.dirtySectionIds.filter((id) => !cleanSet.has(id)),
      };
    }),

  addSection: (section) =>
    set((state) => {
      const exists = state.sections.some((s) => s.id === section.id);
      const next = exists
        ? state.sections.map((s) => (s.id === section.id ? section : s))
        : [...state.sections, section];
      next.sort((a, b) => a.order_index - b.order_index);
      return {
        sections: next,
        activeSectionId: section.id,
      };
    }),

  updateSectionMeta: (sectionId, patch) =>
    set((state) => ({
      sections: state.sections.map((sec) =>
        sec.id === sectionId ? { ...sec, ...patch } : sec
      ),
    })),

  removeSection: (sectionId) =>
    set((state) => {
      const idx = state.sections.findIndex((s) => s.id === sectionId);
      const nextSections = state.sections
        .filter((s) => s.id !== sectionId)
        .map((s, i) => ({ ...s, order_index: i }));
      let nextActive = state.activeSectionId;
      if (state.activeSectionId === sectionId) {
        const fallback = nextSections[Math.min(idx, nextSections.length - 1)] || null;
        nextActive = fallback ? fallback.id : null;
      }
      return {
        sections: nextSections,
        activeSectionId: nextActive,
        dirtySectionIds: state.dirtySectionIds.filter((id) => id !== sectionId),
      };
    }),

  reorderSections: (orderedIds) =>
    set((state) => {
      const byId = new Map(state.sections.map((s) => [s.id, s]));
      const reordered: PaperSection[] = [];
      orderedIds.forEach((id, index) => {
        const found = byId.get(id);
        if (found) {
          reordered.push({ ...found, order_index: index });
          byId.delete(id);
        }
      });
      // Append any remaining sections not in orderedIds
      byId.forEach((sec) => {
        reordered.push({ ...sec, order_index: reordered.length });
      });
      return { sections: reordered };
    }),

  addReference: (ref) =>
    set((state) => ({
      references: [...state.references, ref],
    })),

  updateReference: (refId, patch) =>
    set((state) => ({
      references: state.references.map((r) => (r.id === refId ? { ...r, ...patch } : r)),
    })),

  removeReference: (refId) =>
    set((state) => ({
      references: state.references.filter((r) => r.id !== refId),
    })),

  setAssets: (assets) => set({ assets }),

  addAsset: (asset) =>
    set((state) => ({
      assets: [asset, ...state.assets.filter((a) => a.id !== asset.id)],
    })),

  removeAsset: (assetId) =>
    set((state) => ({
      assets: state.assets.filter((a) => a.id !== assetId),
    })),

  setEditorMode: (editorMode) => set({ editorMode }),
  setZone3Tab: (zone3Tab) => set({ zone3Tab, isZone3Open: true }),
  setPreviewMode: (previewMode) => set({ previewMode, zone3Tab: 'preview', isZone3Open: true }),

  setCompiledPdfUrl: (url) =>
    set((state) => {
      if (state.compiledPdfUrl !== url) {
        revokeBlobIfNeeded(state.compiledPdfUrl);
      }
      return { compiledPdfUrl: url };
    }),

  setCompileLogs: (compileLogs) => set({ compileLogs }),
  setCompileMeta: (compileMeta) => set({ compileMeta }),
  setIsCompiling: (isCompiling) => set({ isCompiling }),
  setAutoCompileEnabled: (autoCompileEnabled) =>
    set({
      autoCompileEnabled,
      autoCompilePausedError: autoCompileEnabled ? null : null,
    }),
  setAutoCompilePausedError: (autoCompilePausedError) => set({ autoCompilePausedError }),
  requestCompile: () =>
    set((state) => ({
      isZone3Open: true,
      zone3Tab: 'preview',
      previewMode: 'pdf',
      compileRequestNonce: state.compileRequestNonce + 1,
    })),

  setPendingAiDiff: (pendingAiDiff) => set({ pendingAiDiff }),
  setCopilotPrefill: (prefill) =>
    set({
      copilotPrefill: prefill ? { ...prefill, nonce: Date.now() } : null,
    }),

  setClaimVerificationResult: (result) =>
    set({
      claimBadges: result?.badges || [],
      verifyTier: result?.tier ?? null,
      verifyElapsedMs: result?.latency_ms ?? result?.elapsed_ms ?? null,
      verifyEngineUsed: result?.engine_used ?? null,
      verifyError: null,
      lastVerifiedAt: result ? new Date().toLocaleTimeString() : null,
    }),

  setIsVerifyingClaims: (isVerifyingClaims) => set({ isVerifyingClaims }),
  setVerifyError: (verifyError) => set({ verifyError }),

  setConsistencyAudit: (consistencyAudit) =>
    set({
      consistencyAudit,
      auditError: null,
    }),
  setIsAuditingConsistency: (isAuditingConsistency) => set({ isAuditingConsistency }),
  setAuditError: (auditError) => set({ auditError }),
  requestConsistencyAudit: () =>
    set((state) => ({
      isZone3Open: true,
      zone3Tab: 'copilot',
      auditRequestNonce: state.auditRequestNonce + 1,
    })),

  setSectionVersions: (sectionId, versions) =>
    set((state) => ({
      sectionVersionsBySection: {
        ...state.sectionVersionsBySection,
        [sectionId]: versions,
      },
    })),

  setJumpToLine: (jumpToLine) => set({ jumpToLine }),
  triggerJump: (target) =>
    set({
      jumpToLine: target.line ?? null,
      jumpTarget: { ...target, nonce: Date.now() },
    }),

  setSaving: (isSaving) => set({ isSaving }),
  setLastSaved: (lastSavedAt) => set({ lastSavedAt, saveError: null }),
  setSaveError: (saveError) => set({ saveError }),

  setActiveCitation: (citation) =>
    set({
      activeCitation: citation,
      isZone3Open: true,
      zone3Tab: 'verifier',
    }),

  toggleZone3: (open) =>
    set((state) => ({
      isZone3Open: open !== undefined ? open : !state.isZone3Open,
    })),

  setZone1Width: (width) => set({ zone1Width: Math.max(200, Math.min(420, width)) }),
  setZone3Width: (width) => set({ zone3Width: Math.max(340, Math.min(700, width)) }),
}));
