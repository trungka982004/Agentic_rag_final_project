"""
FastAPI Router for SciStudio AI Services v2.0 (`/api/ai/*`).

Provides authenticated, tenant-isolated REST endpoints for:
- Dual-Engine, FastReranker, and Priority Job Queue status & job listing
- Smart Ingestion Paper Cards & 1-click Domain override
- Literature & Gap AI synthesis
- Data-to-Paper AI (Isolated Python Sandbox CSV/XLSX analysis) & artifact listing
- Multi-step Workflow Orchestrator & Human-in-the-Loop Studio approval
- Studio 2-tier Proactive Verifier, Multi-Reviewer & Consistency Audit
- SectionVersion snapshots & 1-click Rollback
"""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import UUID

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ai_services.data_to_paper import MAX_DATA_FILE_BYTES, analyze_data_file
from ai_services.dual_engine import get_dual_engine
from ai_services.job_queue import get_job_queue
from ai_services.literature_gap import analyze_literature
from ai_services.orchestrator import (
    approve_workflow_run,
    create_and_run_workflow,
    create_section_version_snapshot,
    get_workflow_run,
    list_workflow_runs,
)
from ai_services.reranker import get_reranker
from ai_services.smart_ingestion import (
    ingest_paper,
    update_paper_card_domain,
    validate_domain_name,
)
from backend.auth import get_current_user
from backend.database import get_db
from backend.models import (
    ChatSession,
    DataAnalysisArtifact,
    PaperCard,
    PaperSection,
    Profile,
    Project,
    SectionVersion,
    User,
)
from backend.schemas import (
    AiJobResponse,
    ConsistencyAuditRequest,
    ConsistencyAuditResponse,
    DataAnalysisArtifactResponse,
    DualEngineStatusResponse,
    LiteratureAnalyzeRequest,
    LiteratureAnalyzeResponse,
    PaperCardDomainUpdate,
    PaperCardExtractRequest,
    PaperCardResponse,
    PaperSectionResponse,
    ProactiveVerifyRequest,
    ProactiveVerifyResponse,
    SectionVersionCreate,
    SectionVersionResponse,
    WorkflowRunApproveRequest,
    WorkflowRunCreate,
    WorkflowRunResponse,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/ai",
    tags=["AI Services v2.0"],
)


# ---------------------------------------------------------------------------
# Internal Helpers (Tenant Isolation & User Preferences)
# ---------------------------------------------------------------------------

def _get_user_ai_prefs(db: Session, user: User) -> Tuple[bool, str, bool]:
    """Returns `(strict_offline_mode, ai_engine_mode, reranker_enabled)` for the current user."""
    engine = get_dual_engine()
    reranker = get_reranker()
    profile = db.query(Profile).filter(Profile.user_id == user.id).first()
    prefs = (profile.preferences or {}) if profile else {}

    strict_offline = bool(prefs.get("strict_offline_mode", engine.strict_offline_mode))
    engine_mode = str(prefs.get("ai_engine_mode", engine.mode) or engine.mode).strip().lower()
    if engine_mode not in ("local", "hybrid", "cloud"):
        engine_mode = engine.mode
    reranker_enabled = bool(prefs.get("reranker_enabled", reranker.enabled))
    return strict_offline, engine_mode, reranker_enabled


def _get_owned_project(db: Session, project_id: UUID, current_user: User) -> Project:
    project = (
        db.query(Project)
        .filter(Project.id == project_id, Project.user_id == current_user.id)
        .first()
    )
    if not project:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Project not found")
    return project


def _get_owned_session(db: Session, session_id: UUID, current_user: User) -> ChatSession:
    sess = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.user_id == current_user.id)
        .first()
    )
    if not sess:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat session not found")
    return sess


def _get_owned_section(db: Session, section_id: UUID, current_user: User) -> PaperSection:
    section = (
        db.query(PaperSection)
        .join(Project, PaperSection.project_id == Project.id)
        .filter(PaperSection.id == section_id, Project.user_id == current_user.id)
        .first()
    )
    if not section:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Section not found")
    return section


# ---------------------------------------------------------------------------
# 1. INFRASTRUCTURE STATUS & PRIORITY QUEUE
# ---------------------------------------------------------------------------

@router.get("/status", response_model=DualEngineStatusResponse)
def get_ai_status(
    check_live: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Returns Dual-Engine, FastReranker, and Priority Job Queue runtime status."""
    strict_offline, engine_mode, reranker_enabled = _get_user_ai_prefs(db, current_user)
    engine_status = get_dual_engine().get_status(check_live=check_live)
    reranker_status = get_reranker().get_status()
    queue_stats = get_job_queue().get_stats()

    cloud_configured = bool(engine_status.get("cloud_configured", False))
    cloud_available = cloud_configured and (not strict_offline) and (engine_mode != "local")

    return DualEngineStatusResponse(
        mode=engine_mode,
        strict_offline_mode=strict_offline,
        local_available=bool(engine_status.get("local_available", False)),
        local_model=str(engine_status.get("local_model", "qwen2.5:7b")),
        ollama_base_url=str(engine_status.get("ollama_base_url", "http://127.0.0.1:11434")),
        cloud_configured=cloud_configured,
        cloud_available=cloud_available,
        gemini_fast_model=str(engine_status.get("gemini_fast_model", "gemini-2.5-flash")),
        gemini_pro_model=str(engine_status.get("gemini_pro_model", "gemini-2.5-pro")),
        reranker_enabled=reranker_enabled,
        reranker_backend=str(reranker_status.get("backend", "deterministic_fallback")),
        reranker_model=str(reranker_status.get("model", "BAAI/bge-reranker-v2-m3")),
        max_iterations=int(engine_status.get("max_iterations", 2)),
        queue_stats=queue_stats,
    )


@router.get("/jobs", response_model=List[AiJobResponse])
def list_ai_jobs(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
):
    """Lists recent Priority Job Queue items."""
    return get_job_queue().list_jobs(status=status_filter, limit=limit)


# ---------------------------------------------------------------------------
# 2. SMART INGESTION & PAPER CARDS
# ---------------------------------------------------------------------------

@router.get("/paper-cards", response_model=List[PaperCardResponse])
def list_paper_cards(
    domain: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=200, ge=1, le=500),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists extracted Paper Cards, optionally filtered by domain or search keyword."""
    q = db.query(PaperCard)
    if domain and domain.strip().lower() not in ("all", "auto"):
        try:
            clean_domain = validate_domain_name(domain)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        q = q.filter(PaperCard.domain == clean_domain)

    if search and search.strip():
        needle = f"%{search.strip()}%"
        q = q.filter(
            or_(
                PaperCard.title.ilike(needle),
                PaperCard.doc_name.ilike(needle),
                PaperCard.authors.ilike(needle),
                PaperCard.objective.ilike(needle),
                PaperCard.method.ilike(needle),
            )
        )

    return q.order_by(PaperCard.updated_at.desc()).limit(limit).all()


@router.get("/paper-cards/{domain}/{doc_name:path}", response_model=PaperCardResponse)
def get_paper_card(
    domain: str,
    doc_name: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetches a specific Paper Card by `(domain, doc_name)`."""
    try:
        clean_domain = validate_domain_name(domain)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    clean_name = (doc_name or "").strip()
    card = (
        db.query(PaperCard)
        .filter(PaperCard.domain == clean_domain, PaperCard.doc_name == clean_name)
        .first()
    )
    if not card:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Paper Card not found for '{clean_domain}/{clean_name}'",
        )
    return card


@router.post("/paper-cards/extract", response_model=PaperCardResponse)
def extract_paper_card_endpoint(
    payload: PaperCardExtractRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Extracts (or refreshes) a structured Paper Card JSON + DocumentSpans from a library PDF."""
    pref_offline, pref_mode, _ = _get_user_ai_prefs(db, current_user)
    strict_offline = pref_offline if payload.strict_offline is None else payload.strict_offline
    engine_mode = pref_mode if payload.engine_mode is None else payload.engine_mode

    try:
        card = ingest_paper(
            db,
            payload.domain,
            payload.doc_name,
            force_refresh=payload.force_refresh,
            strict_offline=strict_offline,
            engine_mode=engine_mode,
        )
        return card
    except ValueError as exc:
        detail = str(exc)
        code = status.HTTP_404_NOT_FOUND if "not found" in detail.lower() else status.HTTP_400_BAD_REQUEST
        raise HTTPException(status_code=code, detail=detail)
    except Exception as exc:
        logger.exception("Paper card extraction failed for %s/%s: %s", payload.domain, payload.doc_name, exc)
        raise HTTPException(status_code=500, detail=f"Paper card extraction failed: {exc}")


@router.patch("/paper-cards/{card_id}/domain", response_model=PaperCardResponse)
def patch_paper_card_domain(
    card_id: UUID,
    payload: PaperCardDomainUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """1-click user domain override for an extracted Paper Card."""
    try:
        return update_paper_card_domain(
            db,
            card_id=card_id,
            new_domain=payload.domain,
            move_file=payload.move_file,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


# ---------------------------------------------------------------------------
# 3. LITERATURE & GAP AI
# ---------------------------------------------------------------------------

@router.post("/literature/analyze", response_model=LiteratureAnalyzeResponse)
def analyze_literature_endpoint(
    payload: LiteratureAnalyzeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Builds multi-paper Literature Matrix, Research Gaps, and Paper Blueprint from Paper Cards."""
    pref_offline, pref_mode, _ = _get_user_ai_prefs(db, current_user)
    strict_offline = pref_offline if payload.strict_offline is None else payload.strict_offline
    engine_mode = pref_mode if payload.engine_mode is None else payload.engine_mode

    papers_list = (
        [{"domain": p.domain, "doc_name": p.doc_name} for p in payload.papers]
        if payload.papers
        else None
    )

    result = analyze_literature(
        db=db,
        paper_card_ids=payload.paper_card_ids,
        papers=papers_list,
        domain=payload.domain,
        research_goal=payload.research_goal,
        strict_offline=strict_offline,
        engine_mode=engine_mode,
    )
    return LiteratureAnalyzeResponse(**result)


# ---------------------------------------------------------------------------
# 4. DATA-TO-PAPER AI (ISOLATED PYTHON SANDBOX)
# ---------------------------------------------------------------------------

@router.post("/data-to-paper", response_model=DataAnalysisArtifactResponse)
def run_data_to_paper_endpoint(
    file: UploadFile = File(...),
    project_id: Optional[UUID] = Form(default=None),
    session_id: Optional[UUID] = Form(default=None),
    research_question: Optional[str] = Form(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Analyzes an uploaded `.csv`/`.xlsx` file (<=10MB) inside an Isolated Python Sandbox."""
    if project_id is not None:
        _get_owned_project(db, project_id, current_user)
    if session_id is not None:
        _get_owned_session(db, session_id, current_user)

    raw_bytes = file.file.read(MAX_DATA_FILE_BYTES + 1)
    if len(raw_bytes) > MAX_DATA_FILE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Uploaded data file exceeds maximum size of 10MB",
        )

    pref_offline, pref_mode, _ = _get_user_ai_prefs(db, current_user)
    try:
        artifact = analyze_data_file(
            db=db,
            user_id=current_user.id,
            filename=file.filename or "dataset.csv",
            file_bytes=raw_bytes,
            project_id=project_id,
            session_id=session_id,
            research_question=research_question,
            strict_offline=pref_offline,
            engine_mode=pref_mode,
        )
        return artifact
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except TimeoutError as exc:
        raise HTTPException(status_code=status.HTTP_504_GATEWAY_TIMEOUT, detail=str(exc))
    except Exception as exc:
        logger.exception("Data-to-Paper execution failed: %s", exc)
        raise HTTPException(status_code=500, detail=f"Data analysis failed: {exc}")


@router.get("/data-artifacts", response_model=List[DataAnalysisArtifactResponse])
def list_data_artifacts(
    project_id: Optional[UUID] = Query(default=None),
    session_id: Optional[UUID] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists verified Data-to-Paper analysis artifacts owned by the authenticated user."""
    q = db.query(DataAnalysisArtifact).filter(DataAnalysisArtifact.user_id == current_user.id)
    if project_id is not None:
        q = q.filter(DataAnalysisArtifact.project_id == project_id)
    if session_id is not None:
        q = q.filter(DataAnalysisArtifact.session_id == session_id)
    return q.order_by(DataAnalysisArtifact.created_at.desc()).limit(limit).all()


# ---------------------------------------------------------------------------
# 5. WORKFLOW ORCHESTRATOR & HUMAN-IN-THE-LOOP APPROVAL
# ---------------------------------------------------------------------------

@router.post("/workflows", response_model=WorkflowRunResponse, status_code=status.HTTP_201_CREATED)
def create_workflow_endpoint(
    payload: WorkflowRunCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Starts a persisted 3-step research workflow stopping at Human-in-the-Loop approval."""
    if payload.project_id is not None:
        _get_owned_project(db, payload.project_id, current_user)
    if payload.session_id is not None:
        _get_owned_session(db, payload.session_id, current_user)

    pref_offline, pref_mode, _ = _get_user_ai_prefs(db, current_user)
    strict_offline = pref_offline if payload.strict_offline is None else payload.strict_offline
    engine_mode = pref_mode if payload.engine_mode is None else payload.engine_mode

    papers_list = (
        [{"domain": p.domain, "doc_name": p.doc_name} for p in payload.papers]
        if payload.papers
        else None
    )

    run = create_and_run_workflow(
        db=db,
        user_id=current_user.id,
        goal=payload.goal,
        workflow_type=payload.workflow_type,
        session_id=payload.session_id,
        project_id=payload.project_id,
        domain=payload.domain,
        paper_card_ids=payload.paper_card_ids,
        papers=papers_list,
        strict_offline=strict_offline,
        engine_mode=engine_mode,
    )
    return run


@router.get("/workflows", response_model=List[WorkflowRunResponse])
def list_workflows_endpoint(
    session_id: Optional[UUID] = Query(default=None),
    project_id: Optional[UUID] = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists persisted WorkflowRuns belonging to the current user."""
    return list_workflow_runs(
        db=db,
        user_id=current_user.id,
        session_id=session_id,
        project_id=project_id,
        limit=limit,
    )


@router.get("/workflows/{run_id}", response_model=WorkflowRunResponse)
def get_workflow_endpoint(
    run_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Fetches a single persisted WorkflowRun owned by the current user."""
    run = get_workflow_run(db=db, run_id=run_id, user_id=current_user.id)
    if not run:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Workflow run not found")
    return run


@router.post("/workflows/{run_id}/approve")
def approve_workflow_endpoint(
    run_id: UUID,
    payload: WorkflowRunApproveRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Approves a waiting WorkflowRun and writes Blueprint/Matrix/Gaps into Studio with Version snapshots."""
    try:
        outcome = approve_workflow_run(
            db=db,
            run_id=run_id,
            user_id=current_user.id,
            project_id=payload.project_id,
            target_section_id=payload.target_section_id,
            create_sections_from_blueprint=payload.create_sections_from_blueprint,
            include_matrix=payload.include_matrix,
            include_gaps=payload.include_gaps,
            change_summary=payload.change_summary,
        )
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))

    workflow_serialized = WorkflowRunResponse.model_validate(outcome["workflow"]).model_dump(mode="json")
    return {
        **workflow_serialized,
        "workflow": workflow_serialized,
        "updated_section_ids": outcome["updated_section_ids"],
        "created_section_ids": outcome["created_section_ids"],
        "version_ids": outcome["version_ids"],
        "attached_references": outcome["attached_references"],
        "message": outcome["message"],
    }


# ---------------------------------------------------------------------------
# 6. STUDIO PROACTIVE VERIFIER & CONSISTENCY REVIEWER
# ---------------------------------------------------------------------------

@router.post("/studio/verify-claims", response_model=ProactiveVerifyResponse)
def verify_studio_claims_endpoint(
    payload: ProactiveVerifyRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Runs 2-tier Proactive Verifier AI against indexed PDF spans for a Studio project/section."""
    _get_owned_project(db, payload.project_id, current_user)
    if payload.section_id is not None:
        sec = (
            db.query(PaperSection)
            .filter(
                PaperSection.id == payload.section_id,
                PaperSection.project_id == payload.project_id,
            )
            .first()
        )
        if not sec:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Section not found in project")

    try:
        from ai_services.proactive_verifier import verify_claims
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Proactive Verifier service is not available: {exc}",
        )

    result = verify_claims(
        db=db,
        project_id=payload.project_id,
        section_id=payload.section_id,
        text=payload.text,
        tier=payload.tier,
        strict_offline=payload.strict_offline,
    )
    if isinstance(result, ProactiveVerifyResponse):
        return result
    return ProactiveVerifyResponse(**result)


@router.post("/studio/consistency-audit", response_model=ConsistencyAuditResponse)
def run_consistency_audit_endpoint(
    payload: ConsistencyAuditRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Runs Multi-Reviewer & Cross-Section Consistency Audit (with optional Parallel Dual-Review)."""
    _get_owned_project(db, payload.project_id, current_user)
    pref_offline, pref_mode, _ = _get_user_ai_prefs(db, current_user)
    strict_offline = pref_offline if payload.strict_offline is None else payload.strict_offline
    engine_mode = pref_mode if payload.engine_mode is None else payload.engine_mode

    try:
        from ai_services.consistency_reviewer import run_consistency_and_review_audit
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Consistency Reviewer service is not available: {exc}",
        )

    result = run_consistency_and_review_audit(
        db=db,
        project_id=payload.project_id,
        user_id=current_user.id,
        strict_offline=strict_offline,
        engine_mode=engine_mode,
    )
    if isinstance(result, ConsistencyAuditResponse):
        return result
    return ConsistencyAuditResponse(**result)


# ---------------------------------------------------------------------------
# 7. STUDIO SECTION VERSIONING & 1-CLICK ROLLBACK
# ---------------------------------------------------------------------------

@router.get("/studio/sections/{section_id}/versions", response_model=List[SectionVersionResponse])
def list_section_versions(
    section_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lists all saved snapshots for a Studio section owned by the current user (newest first)."""
    section = _get_owned_section(db, section_id, current_user)
    return (
        db.query(SectionVersion)
        .filter(SectionVersion.section_id == section.id)
        .order_by(SectionVersion.version_number.desc())
        .all()
    )


@router.post(
    "/studio/sections/{section_id}/versions",
    response_model=SectionVersionResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_section_version(
    section_id: UUID,
    payload: SectionVersionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Creates a new `SectionVersion` snapshot (before/after AI Diff or manual checkpoint)."""
    section = _get_owned_section(db, section_id, current_user)
    ver = create_section_version_snapshot(
        db,
        section=section,
        user_id=current_user.id,
        content_markdown=payload.content_markdown,
        change_summary=payload.change_summary or "",
        source=payload.source,
    )
    db.commit()
    db.refresh(ver)
    return ver


@router.post(
    "/studio/sections/{section_id}/rollback/{version_id}",
    response_model=PaperSectionResponse,
)
def rollback_section_version(
    section_id: UUID,
    version_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Restores a Studio section to a previously saved `SectionVersion` and logs a rollback snapshot."""
    section = _get_owned_section(db, section_id, current_user)
    target_version = (
        db.query(SectionVersion)
        .filter(
            SectionVersion.id == version_id,
            SectionVersion.section_id == section.id,
        )
        .first()
    )
    if not target_version:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Section version not found")

    section.content_markdown = target_version.content_markdown
    section.word_count = len((target_version.content_markdown or "").split())
    section.updated_at = datetime.now(timezone.utc)
    db.flush()

    create_section_version_snapshot(
        db,
        section=section,
        user_id=current_user.id,
        content_markdown=target_version.content_markdown,
        change_summary=f"Rollback to v{target_version.version_number}",
        source="rollback",
    )

    db.commit()
    db.refresh(section)
    return section
