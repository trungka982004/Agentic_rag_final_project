'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useStudioStore } from '@/lib/studioStore';
import { useTheme } from '@/lib/theme';
import { apiListProjects, apiCreateProject, apiGetProject } from '@/services/api';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button } from '@/components/ui';
import { ProjectSidebar } from '@/components/studio/Zone1_Outline/ProjectSidebar';
import { AcademicEditor } from '@/components/studio/Zone2_Canvas/AcademicEditor';
import { Zone3Pane } from '@/components/studio/Zone3_Verifier/Zone3Pane';
import { ExportModal } from '@/components/studio/ExportModal';
import { Loader2, Download, PanelLeft, PanelRight } from 'lucide-react';

const ZONE1_MIN = 200;
const ZONE1_MAX = 420;
const ZONE1_DEFAULT = 260;

const ZONE3_MIN = 340;
const ZONE3_MAX = 700;
const ZONE3_DEFAULT = 460;

export default function StudioPage() {
  const {
    currentProject,
    setProject,
    zone1Width,
    setZone1Width,
    zone3Width,
    setZone3Width,
    isZone3Open,
    toggleZone3,
    isSaving,
    lastSavedAt,
    saveError,
  } = useStudioStore();

  // Synchronize with global Light/Dark theme context
  useTheme();

  const [loading, setLoading] = useState(true);
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [isZone1Open, setIsZone1Open] = useState(true);

  // Drag-to-resize states
  const [isDraggingLeft, setIsDraggingLeft] = useState(false);
  const [isDraggingRight, setIsDraggingRight] = useState(false);
  const workspaceRef = useRef<HTMLDivElement>(null);

  const handleMouseDownLeft = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingLeft(true);
  }, []);

  const handleMouseDownRight = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingRight(true);
  }, []);

  // Keyboard resize for Zone 1 <-> Zone 2 separator (WCAG 2.2 AA)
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

  // Keyboard resize for Zone 2 <-> Zone 3 separator (WCAG 2.2 AA)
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

  useEffect(() => {
    async function initProject() {
      try {
        setLoading(true);
        const projects = await apiListProjects();
        if (projects && projects.length > 0) {
          const full = await apiGetProject(projects[0].id);
          setProject(full);
        } else {
          // Initialize starter paper project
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
          const full = await apiGetProject(created.id);
          setProject(full);
        }
      } catch (err) {
        console.warn('Backend not ready or auth required, creating local mock project:', err);
        setProject({
          id: 'demo-proj-001',
          user_id: 'user-001',
          title: 'Empirical Evaluation of Tri-Tier Agentic RAG for Scientific Discovery',
          template_type: 'ieee_conference',
          target_venue: 'IEEE Transactions on Software Engineering',
          primary_domain: 'it',
          keywords: ['Agentic RAG', 'Empirical Study'],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          sections: [
            {
              id: 'sec-1',
              project_id: 'demo-proj-001',
              title: 'Abstract',
              slug: 'abstract',
              order_index: 0,
              content_markdown:
                '## Abstract\n\nRetrieval-Augmented Generation (RAG) paradigms frequently struggle with grounded multi-tier retrieval when operating over vast academic corpora. In this paper, we present an end-to-end tri-tier Agentic RAG architecture that unites deterministic vector similarity, BM25 keyword matching, and iterative agent self-correction. Through extensive benchmarking over 618 computer science, medicine, and economics papers, our approach achieves 94.8% retrieval precision and decreases citation hallucination to under 2.1%.',
              word_count: 73,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            {
              id: 'sec-2',
              project_id: 'demo-proj-001',
              title: '1. Introduction',
              slug: 'introduction',
              order_index: 1,
              content_markdown:
                '## 1. Introduction\n\nWriting peer-reviewed literature demands stringent factual grounding, accurate bibliographical indexing, and rigorous mathematical formulations. Traditional LLM-based writing assistants routinely hallucinate references and lack spatial page grounding.\n\nAs established by \\cite{vaswani2017attention}, self-attention mechanisms allow cross-modal representation. However, spatial text extraction using PyMuPDF and bounding-box validation is critical for reproducible academic work.',
              word_count: 52,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            {
              id: 'sec-3',
              project_id: 'demo-proj-001',
              title: '2. Related Work',
              slug: 'related-work',
              order_index: 2,
              content_markdown:
                '## 2. Related Work\n\nDense passage retrieval and hybrid BM25 architectures have been explored extensively in prior literature \\cite{karpukhin2020dense}. Nonetheless, existing systems fail to maintain interactive bounding box coordinates across split-screen editing canvases.',
              word_count: 31,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            {
              id: 'sec-4',
              project_id: 'demo-proj-001',
              title: '3. Methodology',
              slug: 'methodology',
              order_index: 3,
              content_markdown:
                '## 3. Methodology\n\nLet $\\mathcal{D} = \\{d_1, d_2, \\dots, d_N\\}$ be the indexed repository of 618 academic manuscripts. The objective function combines dense embedding similarity and lexical BM25 scores:\n\n$$\n\\mathcal{S}(q, d) = \\lambda \\cdot \\text{Sim}_{\\text{dense}}(q, d) + (1 - \\lambda) \\cdot \\text{Score}_{\\text{BM25}}(q, d)\n$$\n\nwhere $\\lambda \\in [0, 1]$ represents the balancing parameter.',
              word_count: 48,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            {
              id: 'sec-5',
              project_id: 'demo-proj-001',
              title: '4. Experiments and Results',
              slug: 'experiments',
              order_index: 4,
              content_markdown:
                '## 4. Experiments and Results\n\nWe benchmark our architecture against state-of-the-art baselines across 618 multi-domain PDFs.\n\n| Model Architecture | Precision (%) | Recall (%) | F1-Score | Latency (ms) |\n| :--- | :---: | :---: | :---: | :---: |\n| Standard Chatbot | 78.4 | 74.2 | 76.2 | 1250 |\n| Tri-Tier Agentic RAG | **94.8** | **92.3** | **93.5** | **420** |\n\nEmpirical latency analysis demonstrates that pickle disk caching reduces retriever startup from 17.2s to 0.86s.',
              word_count: 62,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
            {
              id: 'sec-6',
              project_id: 'demo-proj-001',
              title: '5. Conclusion',
              slug: 'conclusion',
              order_index: 5,
              content_markdown:
                '## 5. Conclusion\n\nIn this study, we demonstrated the design and realization of an All-in-One Academic Studio IDE. By harmonizing WYSIWYG canvas editing with split-screen PDF bounding-box verification, researchers can author verifiable papers with minimal friction.',
              word_count: 36,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            },
          ],
          references: [
            {
              id: 'ref-1',
              project_id: 'demo-proj-001',
              bibtex_key: 'vaswani2017attention',
              title: 'Attention Is All You Need',
              authors: 'Vaswani et al.',
              year: 2017,
              venue: 'NeurIPS',
              bibtex_raw:
                '@article{vaswani2017attention, title={Attention Is All You Need}, author={Vaswani, Ashish and others}, journal={NeurIPS}, year={2017}}',
              created_at: new Date().toISOString(),
            },
            {
              id: 'ref-2',
              project_id: 'demo-proj-001',
              bibtex_key: 'karpukhin2020dense',
              title: 'Dense Passage Retrieval for Open-Domain Question Answering',
              authors: 'Karpukhin et al.',
              year: 2020,
              venue: 'EMNLP',
              bibtex_raw:
                '@inproceedings{karpukhin2020dense, title={Dense Passage Retrieval for Open-Domain Question Answering}, author={Karpukhin, Vladimir and others}, booktitle={EMNLP}, year={2020}}',
              created_at: new Date().toISOString(),
            },
          ],
        });
      } finally {
        setLoading(false);
      }
    }

    initProject();
  }, [setProject]);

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
    ? `${currentProject.template_type}${currentProject.target_venue ? ` · ${currentProject.target_venue}` : ''}`
    : 'ieee_conference';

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
          onClick={() => setIsZone1Open((open) => !open)}
          aria-pressed={isZone1Open}
          aria-label={isZone1Open ? 'Hide outline sidebar' : 'Show outline sidebar'}
          title={isZone1Open ? 'Hide outline sidebar' : 'Show outline sidebar'}
        >
          <PanelLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </Button>
      }
      actions={
        <div className="flex items-center gap-1.5">
          <Button
            variant={isZone3Open ? 'outline' : 'ghost'}
            size="sm"
            onClick={() => toggleZone3()}
            aria-pressed={isZone3Open}
            aria-label={isZone3Open ? 'Hide PDF verifier pane' : 'Show PDF verifier pane'}
            title={isZone3Open ? 'Hide PDF Verifier & Copilot pane' : 'Show PDF Verifier & Copilot pane'}
            leftIcon={<PanelRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <span className="hidden sm:inline">Verifier</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsExportOpen(true)}
            leftIcon={<Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <span>Export Paper</span>
          </Button>
        </div>
      }
    >
      {/* 3-Zone Academic Studio Layout with Accessible Resizable Dividers */}
      <div
        ref={workspaceRef}
        className={[
          'relative flex flex-1 min-h-0 overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]',
          isDraggingLeft || isDraggingRight ? 'select-none cursor-col-resize' : '',
        ].join(' ')}
      >
        {/* Zone 1: Outline Tree */}
        {isZone1Open && (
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
        )}

        {/* Zone 2: WYSIWYG Academic Canvas */}
        <div className="h-full min-w-[320px] flex-1 overflow-hidden">
          <AcademicEditor />
        </div>

        {/* Accessible Resizer Handle: Zone 2 <-> Zone 3 */}
        {isZone3Open && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize PDF Verifier Pane (use Left and Right arrow keys, or Enter to reset)"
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
            title="Drag or use Left/Right arrow keys to resize PDF Verifier Pane (double-click to reset)"
          />
        )}

        {/* Zone 3: Grounded PDF Verifier & AI Copilot */}
        <Zone3Pane />
      </div>

      <ExportModal isOpen={isExportOpen} onClose={() => setIsExportOpen(false)} />
    </AppShell>
  );
}
