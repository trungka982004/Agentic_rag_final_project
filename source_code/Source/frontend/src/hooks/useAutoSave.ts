import { useEffect, useRef, useCallback } from 'react';
import { apiUpdateSection } from '@/services/api';
import { useStudioStore } from '@/lib/studioStore';

/**
 * Dirty-section aware auto-save hook (fixes C-15 & implements ADR-02).
 *
 * Guarantees:
 * 1. Resets baseline content tracking whenever `sectionId` or `projectId` changes
 *    so viewing an unmodified section NEVER triggers spurious "Saving…" or PUTs.
 * 2. Immediately flushes any pending unsaved edits BEFORE switching `sectionId`,
 *    switching `projectId`, or unmounting the editor (zero silent data loss within debounce).
 * 3. Supports dirty-section saving in BOTH `Full Document` mode (multiple modified sections)
 *    and `Focus Section` mode (single modified section).
 */
export function useAutoSave(
  projectId: string | null | undefined,
  sectionId: string | null | undefined,
  content: string,
  delay: number = 2000
) {
  const sections = useStudioStore((s) => s.sections);
  const dirtySectionIds = useStudioStore((s) => s.dirtySectionIds);
  const setSaving = useStudioStore((s) => s.setSaving);
  const setLastSaved = useStudioStore((s) => s.setLastSaved);
  const setSaveError = useStudioStore((s) => s.setSaveError);
  const markSectionsClean = useStudioStore((s) => s.markSectionsClean);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedContentRef = useRef<string>(content);
  const prevSectionIdRef = useRef<string | null | undefined>(sectionId);
  const prevProjectIdRef = useRef<string | null | undefined>(projectId);

  // Keep latest snapshot in ref inside an effect (React 19 compiler safe)
  const latestRef = useRef({
    projectId,
    sectionId,
    content,
    sections,
    dirtySectionIds,
  });
  useEffect(() => {
    latestRef.current = { projectId, sectionId, content, sections, dirtySectionIds };
  }, [projectId, sectionId, content, sections, dirtySectionIds]);

  const flushDirtySections = useCallback(
    async (overrideProjectId?: string | null, onlySectionIds?: string[]) => {
      const targetProjectId = overrideProjectId ?? latestRef.current.projectId;
      if (!targetProjectId || targetProjectId === 'demo-proj-001') return;

      const storeState = useStudioStore.getState();
      const targetIds = onlySectionIds
        ? onlySectionIds.filter((id) => storeState.dirtySectionIds.includes(id))
        : [...storeState.dirtySectionIds];

      if (targetIds.length === 0) return;

      const toSave = targetIds
        .map((id) => storeState.sections.find((s) => s.id === id))
        .filter((s): s is NonNullable<typeof s> => Boolean(s));

      if (toSave.length === 0) return;

      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      setSaving(true);
      setSaveError(null);
      try {
        await Promise.all(
          toSave.map((sec) =>
            apiUpdateSection(targetProjectId, sec.id, {
              content_markdown: sec.content_markdown,
            })
          )
        );

        // Only mark clean if content didn't change further while PUT was in flight
        const postState = useStudioStore.getState();
        const stillMatchingIds = toSave
          .filter((saved) => {
            const current = postState.sections.find((s) => s.id === saved.id);
            return current && current.content_markdown === saved.content_markdown;
          })
          .map((s) => s.id);

        if (stillMatchingIds.length > 0) {
          markSectionsClean(stillMatchingIds);
        }

        if (
          latestRef.current.sectionId &&
          stillMatchingIds.includes(latestRef.current.sectionId)
        ) {
          const activeSec = postState.sections.find(
            (s) => s.id === latestRef.current.sectionId
          );
          if (activeSec) {
            lastSavedContentRef.current = activeSec.content_markdown;
          }
        }

        setSaving(false);
        setLastSaved(new Date().toLocaleTimeString());
      } catch (err: unknown) {
        console.error('Auto-save failed:', err);
        setSaving(false);
        const errorMessage = err instanceof Error ? err.message : 'Auto-save failed';
        setSaveError(errorMessage);
      }
    },
    [setSaving, setSaveError, setLastSaved, markSectionsClean]
  );

  // Immediately flush previous section before switching sectionId or projectId,
  // and reset lastSavedContentRef for the newly selected section (C-15).
  useEffect(() => {
    const prevSec = prevSectionIdRef.current;
    const prevProj = prevProjectIdRef.current;

    if (prevProj && prevProj !== projectId) {
      void flushDirtySections(prevProj);
    } else if (prevSec && prevSec !== sectionId && prevProj) {
      void flushDirtySections(prevProj, [prevSec]);
    }

    prevSectionIdRef.current = sectionId;
    prevProjectIdRef.current = projectId;
    lastSavedContentRef.current = content;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionId, projectId]);

  // Debounced auto-save for any dirty sections (works in both Full Document & Focus Section)
  useEffect(() => {
    if (!projectId || projectId === 'demo-proj-001' || dirtySectionIds.length === 0) {
      return;
    }

    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }

    setSaving(true);
    timerRef.current = setTimeout(() => {
      void flushDirtySections(projectId);
    }, delay);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [dirtySectionIds, sections, projectId, delay, setSaving, flushDirtySections]);

  // Flush any remaining dirty edits on unmount or browser tab hide/unload
  useEffect(() => {
    const handleBeforeUnload = () => {
      const { projectId: pid, dirtySectionIds: dirty } = latestRef.current;
      if (pid && pid !== 'demo-proj-001' && dirty.length > 0) {
        void flushDirtySections(pid);
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const { projectId: pid, dirtySectionIds: dirty } = latestRef.current;
      if (pid && pid !== 'demo-proj-001' && dirty.length > 0) {
        void flushDirtySections(pid);
      }
    };
  }, [flushDirtySections]);

  // Manual save immediately (Ctrl+S or Save button)
  const saveNow = useCallback(async () => {
    if (!projectId || projectId === 'demo-proj-001') return;
    const storeState = useStudioStore.getState();
    if (storeState.dirtySectionIds.length > 0) {
      await flushDirtySections(projectId);
      return;
    }
    if (!sectionId || content === lastSavedContentRef.current) return;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setSaving(true);
    try {
      await apiUpdateSection(projectId, sectionId, { content_markdown: content });
      lastSavedContentRef.current = content;
      setSaving(false);
      setLastSaved(new Date().toLocaleTimeString());
    } catch (err: unknown) {
      console.error('Manual save failed:', err);
      setSaving(false);
      const errorMessage = err instanceof Error ? err.message : 'Save failed';
      setSaveError(errorMessage);
    }
  }, [projectId, sectionId, content, flushDirtySections, setSaving, setLastSaved, setSaveError]);

  return { saveNow, hasUnsavedChanges: dirtySectionIds.length > 0 };
}
