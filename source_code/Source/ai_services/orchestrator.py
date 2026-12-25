"""
Lightweight Multi-Step Workflow Orchestrator (Spec §2.2, §3.2, §4.4) for SciStudio v2.0.

Executes a persisted 3-step research workflow:
  Step 1: Retrieve / Gather compressed Paper Cards (reranked for the research goal)
  Step 2: Synthesize Literature Matrix & cross-paper Research Gaps
  Step 3: Build Studio-ready Paper Blueprint & pause at Human-in-the-Loop approval (`waiting_approval`)

Safety & Persistence Guarantees:
- Every step transition is persisted to PostgreSQL/SQLite `workflow_runs` so F5 or
  navigating between `/chat` and `/studio` never loses state.
- Enforces `max_iterations <= 2` (`clamp_iterations`).
- `approve_workflow_run` validates strict tenant ownership of both `WorkflowRun` and
  target `/studio` `Project`/`PaperSection`, writes approved Blueprint/Matrix/Gaps into
  Studio sections, creates `SectionVersion` snapshots (`source="orchestrator"`), and
  attaches BibTeX references cleanly.
"""

from __future__ import annotations

import logging
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Sequence
from uuid import UUID

from sqlalchemy import func
from sqlalchemy.orm import Session

from ai_services.dual_engine import MAX_ITERATIONS, clamp_iterations
from ai_services.literature_gap import (
    analyze_literature,
    render_synthesis_markdown,
    resolve_paper_cards,
)
from ai_services.reranker import get_reranker
from backend.models import (
    PaperCard,
    PaperSection,
    Project,
    ProjectReference,
    SectionVersion,
    WorkflowRun,
)

logger = logging.getLogger(__name__)


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _iso_now() -> str:
    return _utc_now().isoformat().replace("+00:00", "Z")


def _make_slug(title: str, explicit_slug: Optional[str] = None) -> str:
    raw = (explicit_slug or title or "section").strip().lower()
    cleaned = re.sub(r"[^a-z0-9-]+", "-", raw).strip("-")
    if not cleaned:
        cleaned = f"section-{uuid.uuid4().hex[:8]}"
    return cleaned[:100]


def _next_version_number(db: Session, section_id: UUID) -> int:
    current_max = (
        db.query(func.max(SectionVersion.version_number))
        .filter(SectionVersion.section_id == section_id)
        .scalar()
    )
    return int(current_max or 0) + 1


def create_section_version_snapshot(
    db: Session,
    *,
    section: PaperSection,
    user_id: UUID,
    content_markdown: Optional[str] = None,
    change_summary: str = "",
    source: str = "manual",
) -> SectionVersion:
    """Persists an incremented `SectionVersion` snapshot for rollback safety."""
    ver = SectionVersion(
        section_id=section.id,
        project_id=section.project_id,
        user_id=user_id,
        version_number=_next_version_number(db, section.id),
        content_markdown=section.content_markdown if content_markdown is None else content_markdown,
        change_summary=(change_summary or "")[:255],
        source=source,
    )
    db.add(ver)
    db.flush()
    return ver


def _initial_steps() -> List[Dict[str, Any]]:
    return [
        {
            "step": 1,
            "name": "retrieve_paper_cards",
            "label": "Bước 1/3: Truy xuất & nén Thẻ bài báo (Paper Cards)",
            "status": "pending",
            "detail": "",
        },
        {
            "step": 2,
            "name": "literature_matrix_and_gaps",
            "label": "Bước 2/3: Lập Ma trận đa bài báo & Khoảng trống nghiên cứu",
            "status": "pending",
            "detail": "",
        },
        {
            "step": 3,
            "name": "paper_blueprint_preview",
            "label": "Bước 3/3: Sinh Dàn ý bài báo & chờ duyệt đẩy sang Studio",
            "status": "pending",
            "detail": "",
        },
    ]


def _save_run_state(db: Session, run: WorkflowRun) -> None:
    run.updated_at = _utc_now()
    db.add(run)
    db.commit()
    db.refresh(run)


def create_and_run_workflow(
    db: Session,
    *,
    user_id: UUID,
    goal: str,
    workflow_type: str = "literature_to_studio",
    session_id: Optional[UUID] = None,
    project_id: Optional[UUID] = None,
    domain: Optional[str] = None,
    paper_card_ids: Optional[Sequence[UUID]] = None,
    papers: Optional[Sequence[Dict[str, str]]] = None,
    strict_offline: Optional[bool] = None,
    engine_mode: Optional[str] = None,
    max_iterations: int = 1,
    use_llm: bool = True,
) -> WorkflowRun:
    """
    Creates a `WorkflowRun` in DB and runs Steps 1->3, persisting every transition
    and stopping cleanly at `waiting_approval` for Human-in-the-Loop review.
    """
    capped_iters = clamp_iterations(max_iterations, maximum=MAX_ITERATIONS)
    steps = _initial_steps()

    run = WorkflowRun(
        user_id=user_id,
        session_id=session_id,
        project_id=project_id,
        workflow_type=workflow_type or "literature_to_studio",
        goal=goal.strip(),
        current_step=0,
        total_steps=3,
        status="running",
        steps_json=steps,
        preview_payload_json={},
        result_json={"max_iterations": capped_iters},
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    try:
        # --- STEP 1: Retrieve & rank compressed Paper Cards ---
        steps[0]["status"] = "running"
        steps[0]["started_at"] = _iso_now()
        run.current_step = 1
        run.steps_json = list(steps)
        _save_run_state(db, run)

        cards = resolve_paper_cards(
            db,
            paper_card_ids=paper_card_ids,
            papers=papers,
            domain=domain,
            strict_offline=strict_offline,
            engine_mode=engine_mode,
            limit=15,
        )

        # Rank cards by relevance to goal using FastReranker when no explicit subset was pinned
        if cards and not paper_card_ids and not papers:
            reranker = get_reranker()
            card_texts = [
                f"{c.get('title', '')} {c.get('objective', '')} {c.get('method', '')} {c.get('limitations', '')}"
                for c in cards
            ]
            ranked = reranker.rerank(goal, card_texts, top_k=min(len(cards), 10))
            cards = [cards[idx] for idx, _score in ranked]

        steps[0]["status"] = "completed"
        steps[0]["finished_at"] = _iso_now()
        steps[0]["detail"] = f"Collected {len(cards)} compressed Paper Card(s)."
        run.steps_json = list(steps)
        _save_run_state(db, run)

        # --- STEP 2: Literature Matrix & Research Gaps (capped at <= 2 iterations) ---
        steps[1]["status"] = "running"
        steps[1]["started_at"] = _iso_now()
        run.current_step = 2
        run.steps_json = list(steps)
        _save_run_state(db, run)

        analysis: Dict[str, Any] = {}
        iterations_executed = 0
        for iteration in range(capped_iters):
            iterations_executed = iteration + 1
            analysis = analyze_literature(
                db=None,
                cards=cards,
                research_goal=goal,
                strict_offline=strict_offline,
                engine_mode=engine_mode,
                use_llm=use_llm,
            )
            if analysis.get("research_gaps") and analysis.get("blueprint"):
                break

        steps[1]["status"] = "completed"
        steps[1]["finished_at"] = _iso_now()
        steps[1]["detail"] = (
            f"Built matrix ({len(analysis.get('literature_matrix', []))} papers) and "
            f"{len(analysis.get('research_gaps', []))} research gap(s) "
            f"in {iterations_executed} iteration(s) via {analysis.get('engine_used', 'deterministic_fallback')}."
        )
        run.steps_json = list(steps)
        _save_run_state(db, run)

        # --- STEP 3: Blueprint Preview & Human-in-the-Loop Checkpoint ---
        steps[2]["status"] = "waiting_approval"
        steps[2]["started_at"] = _iso_now()
        steps[2]["detail"] = (
            f"Generated {len(analysis.get('blueprint', []))} Blueprint section(s). "
            "Ready for researcher approval to push into Studio."
        )

        bibtex_entries = [
            {
                "bibtex_key": c.get("bibtex_key", ""),
                "title": c.get("title", ""),
                "authors": c.get("authors", ""),
                "year": c.get("year"),
                "domain": c.get("domain", "it"),
                "doc_name": c.get("doc_name", ""),
                "bibtex_raw": c.get("bibtex", ""),
            }
            for c in cards
            if c.get("bibtex_key")
        ]

        preview_payload = {
            "paper_count": analysis.get("paper_count", len(cards)),
            "literature_matrix": analysis.get("literature_matrix", []),
            "research_gaps": analysis.get("research_gaps", []),
            "blueprint": analysis.get("blueprint", []),
            "markdown_preview": analysis.get("synthesis_markdown", ""),
            "bibtex_entries": bibtex_entries,
            "engine_used": analysis.get("engine_used", "deterministic_fallback"),
            "iterations_used": iterations_executed,
        }

        run.current_step = 3
        run.status = "waiting_approval"
        run.steps_json = list(steps)
        run.preview_payload_json = preview_payload
        run.result_json = {
            "max_iterations": capped_iters,
            "iterations_used": iterations_executed,
            "engine_used": analysis.get("engine_used", "deterministic_fallback"),
        }
        _save_run_state(db, run)
        return run

    except Exception as exc:
        logger.exception("WorkflowRun %s failed: %s", run.id, exc)
        for st in steps:
            if st["status"] == "running":
                st["status"] = "failed"
                st["finished_at"] = _iso_now()
                st["detail"] = str(exc)
        run.status = "failed"
        run.error_message = str(exc)
        run.steps_json = list(steps)
        _save_run_state(db, run)
        return run


def list_workflow_runs(
    db: Session,
    *,
    user_id: UUID,
    session_id: Optional[UUID] = None,
    project_id: Optional[UUID] = None,
    limit: int = 50,
) -> List[WorkflowRun]:
    q = db.query(WorkflowRun).filter(WorkflowRun.user_id == user_id)
    if session_id is not None:
        q = q.filter(WorkflowRun.session_id == session_id)
    if project_id is not None:
        q = q.filter(WorkflowRun.project_id == project_id)
    return q.order_by(WorkflowRun.updated_at.desc()).limit(max(1, min(limit, 200))).all()


def get_workflow_run(
    db: Session,
    *,
    run_id: UUID,
    user_id: UUID,
) -> Optional[WorkflowRun]:
    return (
        db.query(WorkflowRun)
        .filter(WorkflowRun.id == run_id, WorkflowRun.user_id == user_id)
        .first()
    )


def _format_matrix_and_gaps_markdown(
    preview: Dict[str, Any],
    *,
    include_matrix: bool = True,
    include_gaps: bool = True,
) -> str:
    matrix = preview.get("literature_matrix") or [] if include_matrix else []
    gaps = preview.get("research_gaps") or [] if include_gaps else []
    if not matrix and not gaps:
        return ""
    return render_synthesis_markdown(matrix=matrix, gaps=gaps, blueprint=[], research_goal=None)


def approve_workflow_run(
    db: Session,
    *,
    run_id: UUID,
    user_id: UUID,
    project_id: UUID,
    target_section_id: Optional[UUID] = None,
    create_sections_from_blueprint: bool = True,
    include_matrix: bool = True,
    include_gaps: bool = True,
    change_summary: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Human-in-the-Loop approval handler:
    Writes approved Blueprint / Literature Matrix / Research Gaps into the user's
    `/studio` Project & PaperSections AND records `SectionVersion` snapshots for rollback.
    """
    run = get_workflow_run(db, run_id=run_id, user_id=user_id)
    if run is None:
        raise LookupError("Workflow run not found")
    if run.status == "failed":
        raise ValueError("Cannot approve a failed workflow run")

    project = (
        db.query(Project)
        .filter(Project.id == project_id, Project.user_id == user_id)
        .first()
    )
    if project is None:
        raise LookupError("Target project not found")

    preview: Dict[str, Any] = dict(run.preview_payload_json or {})
    matrix = preview.get("literature_matrix") or []
    gaps = preview.get("research_gaps") or []
    blueprint = preview.get("blueprint") or []
    bibtex_entries = preview.get("bibtex_entries") or []

    summary_label = (change_summary or f"Approved WorkflowRun: {run.goal[:80]}").strip()[:255]
    updated_section_ids: List[str] = []
    created_section_ids: List[str] = []
    version_ids: List[str] = []

    now = _utc_now()

    if target_section_id is not None:
        section = (
            db.query(PaperSection)
            .filter(
                PaperSection.id == target_section_id,
                PaperSection.project_id == project.id,
            )
            .first()
        )
        if section is None:
            raise LookupError("Target section not found in project")

        # Snapshot pre-change state if no version exists yet so user can always roll back
        existing_ver_count = (
            db.query(SectionVersion).filter(SectionVersion.section_id == section.id).count()
        )
        if existing_ver_count == 0 and (section.content_markdown or "").strip():
            pre_ver = create_section_version_snapshot(
                db,
                section=section,
                user_id=user_id,
                content_markdown=section.content_markdown,
                change_summary="Auto-snapshot before Orchestrator insert",
                source="manual",
            )
            version_ids.append(str(pre_ver.id))

        inserted_md = render_synthesis_markdown(
            matrix=matrix if include_matrix else [],
            gaps=gaps if include_gaps else [],
            blueprint=blueprint,
            research_goal=run.goal,
        )
        existing_md = (section.content_markdown or "").rstrip()
        combined_md = f"{existing_md}\n\n{inserted_md}\n" if existing_md else f"{inserted_md}\n"
        section.content_markdown = combined_md
        section.word_count = len(combined_md.split())
        section.updated_at = now
        db.flush()

        ver = create_section_version_snapshot(
            db,
            section=section,
            user_id=user_id,
            content_markdown=combined_md,
            change_summary=summary_label,
            source="orchestrator",
        )
        version_ids.append(str(ver.id))
        updated_section_ids.append(str(section.id))

    else:
        existing_sections = (
            db.query(PaperSection)
            .filter(PaperSection.project_id == project.id)
            .order_by(PaperSection.order_index)
            .all()
        )
        by_slug = {s.slug.lower(): s for s in existing_sections}
        max_order = max((s.order_index for s in existing_sections), default=-1)

        matrix_gaps_md = _format_matrix_and_gaps_markdown(
            preview, include_matrix=include_matrix, include_gaps=include_gaps
        )
        matrix_attached = False

        if create_sections_from_blueprint and blueprint:
            for idx, bp in enumerate(blueprint):
                bp_title = str(bp.get("title") or f"Section {idx + 1}").strip()
                bp_slug = _make_slug(bp_title, bp.get("slug"))
                bp_md = str(bp.get("content_markdown") or "").strip()
                if not bp_md:
                    bullets = "\n".join(f"- {b}" for b in (bp.get("bullets") or []))
                    bp_md = f"## {bp_title}\n\n{bp.get('summary', '')}\n\n{bullets}".strip()

                # Attach Literature Matrix & Research Gaps into Related Work (or first matching section)
                if not matrix_attached and matrix_gaps_md and ("related" in bp_slug or "literature" in bp_slug):
                    bp_md = f"{bp_md}\n\n{matrix_gaps_md}".strip()
                    matrix_attached = True

                matched = by_slug.get(bp_slug.lower())
                if matched is not None:
                    existing_ver_count = (
                        db.query(SectionVersion).filter(SectionVersion.section_id == matched.id).count()
                    )
                    if existing_ver_count == 0 and (matched.content_markdown or "").strip():
                        pre_ver = create_section_version_snapshot(
                            db,
                            section=matched,
                            user_id=user_id,
                            content_markdown=matched.content_markdown,
                            change_summary="Auto-snapshot before Orchestrator update",
                            source="manual",
                        )
                        version_ids.append(str(pre_ver.id))

                    prev_md = (matched.content_markdown or "").rstrip()
                    new_md = f"{prev_md}\n\n{bp_md}\n" if prev_md else f"{bp_md}\n"
                    matched.content_markdown = new_md
                    matched.word_count = len(new_md.split())
                    matched.updated_at = now
                    db.flush()

                    ver = create_section_version_snapshot(
                        db,
                        section=matched,
                        user_id=user_id,
                        content_markdown=new_md,
                        change_summary=summary_label,
                        source="orchestrator",
                    )
                    version_ids.append(str(ver.id))
                    updated_section_ids.append(str(matched.id))
                else:
                    max_order += 1
                    new_sec = PaperSection(
                        project_id=project.id,
                        title=bp_title[:255],
                        slug=bp_slug,
                        order_index=max_order,
                        content_markdown=bp_md + "\n",
                        word_count=len(bp_md.split()),
                        created_at=now,
                        updated_at=now,
                    )
                    db.add(new_sec)
                    db.flush()
                    by_slug[bp_slug.lower()] = new_sec

                    ver = create_section_version_snapshot(
                        db,
                        section=new_sec,
                        user_id=user_id,
                        content_markdown=new_sec.content_markdown,
                        change_summary=summary_label,
                        source="orchestrator",
                    )
                    version_ids.append(str(ver.id))
                    created_section_ids.append(str(new_sec.id))

        # Ensure Matrix & Gaps are always written even if no Related Work slug existed
        if not matrix_attached and matrix_gaps_md:
            fallback_sec = by_slug.get("related-work") or (existing_sections[0] if existing_sections else None)
            if fallback_sec is not None:
                prev_md = (fallback_sec.content_markdown or "").rstrip()
                new_md = f"{prev_md}\n\n{matrix_gaps_md}\n" if prev_md else f"{matrix_gaps_md}\n"
                fallback_sec.content_markdown = new_md
                fallback_sec.word_count = len(new_md.split())
                fallback_sec.updated_at = now
                db.flush()
                ver = create_section_version_snapshot(
                    db,
                    section=fallback_sec,
                    user_id=user_id,
                    content_markdown=new_md,
                    change_summary=summary_label,
                    source="orchestrator",
                )
                version_ids.append(str(ver.id))
                if str(fallback_sec.id) not in updated_section_ids:
                    updated_section_ids.append(str(fallback_sec.id))
            else:
                max_order += 1
                new_sec = PaperSection(
                    project_id=project.id,
                    title="Literature Synthesis & Research Gaps",
                    slug="literature-synthesis",
                    order_index=max_order,
                    content_markdown=matrix_gaps_md + "\n",
                    word_count=len(matrix_gaps_md.split()),
                    created_at=now,
                    updated_at=now,
                )
                db.add(new_sec)
                db.flush()
                ver = create_section_version_snapshot(
                    db,
                    section=new_sec,
                    user_id=user_id,
                    content_markdown=new_sec.content_markdown,
                    change_summary=summary_label,
                    source="orchestrator",
                )
                version_ids.append(str(ver.id))
                created_section_ids.append(str(new_sec.id))

    # Attach BibTeX references from reviewed Paper Cards (deduplicated by bibtex_key)
    attached_references: List[str] = []
    if bibtex_entries:
        existing_keys = {
            r[0]
            for r in db.query(ProjectReference.bibtex_key)
            .filter(ProjectReference.project_id == project.id)
            .all()
        }
        for entry in bibtex_entries:
            key = str(entry.get("bibtex_key") or "").strip()
            if not key or key in existing_keys:
                continue
            ref = ProjectReference(
                project_id=project.id,
                bibtex_key=key[:100],
                title=str(entry.get("title") or key)[:500],
                authors=str(entry.get("authors") or "")[:1000],
                year=entry.get("year") if isinstance(entry.get("year"), int) else None,
                pdf_source_path=f"{entry.get('domain', 'it')}/{entry.get('doc_name', '')}".strip("/"),
                bibtex_raw=str(entry.get("bibtex_raw") or ""),
            )
            db.add(ref)
            existing_keys.add(key)
            attached_references.append(key)

    # Mark workflow completed
    steps = list(run.steps_json or _initial_steps())
    if len(steps) >= 3:
        steps[2]["status"] = "completed"
        steps[2]["finished_at"] = _iso_now()
        steps[2]["detail"] = (
            f"Approved and pushed to project '{project.title}' "
            f"({len(updated_section_ids)} updated, {len(created_section_ids)} created)."
        )

    result_payload = dict(run.result_json or {})
    result_payload.update({
        "approved_at": _iso_now(),
        "project_id": str(project.id),
        "updated_section_ids": updated_section_ids,
        "created_section_ids": created_section_ids,
        "version_ids": version_ids,
        "attached_references": attached_references,
    })

    run.project_id = project.id
    run.status = "completed"
    run.steps_json = steps
    run.result_json = result_payload
    run.updated_at = now
    project.updated_at = now

    db.commit()
    db.refresh(run)

    return {
        "workflow": run,
        "project_id": str(project.id),
        "updated_section_ids": updated_section_ids,
        "created_section_ids": created_section_ids,
        "version_ids": version_ids,
        "attached_references": attached_references,
        "message": (
            f"Đã chuyển Dàn ý & Ma trận vào dự án '{project.title}' "
            f"({len(updated_section_ids)} mục cập nhật, {len(created_section_ids)} mục tạo mới)."
        ),
    }
