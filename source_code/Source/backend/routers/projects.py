import io
import logging
import os
import re
import uuid
from datetime import datetime, timezone
from typing import List, Optional
from uuid import UUID

import pymupdf as fitz
from PIL import Image, UnidentifiedImageError
from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile, status
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.auth import get_current_user, get_current_user_from_header_or_query
from backend.database import get_db
from backend.export_service import (
    build_project_latex_source,
    compile_pdf_with_metadata,
    generate_overleaf_zip_bundle,
)
from backend.models import (
    DocumentSpan,
    InlineCitation,
    PaperSection,
    Project,
    ProjectAsset,
    ProjectReference,
    SectionVersion,
    User,
)
from backend.schemas import (
    InlineCitationCreate,
    InlineCitationResponse,
    InlineCitationUpdate,
    PaperSectionCreate,
    PaperSectionResponse,
    PaperSectionUpdate,
    ProjectAssetResponse,
    ProjectCreate,
    ProjectDetailResponse,
    ProjectReferenceCreate,
    ProjectReferenceResponse,
    ProjectReferenceUpdate,
    ProjectResponse,
    ProjectUpdate,
    SectionReorderRequest,
)

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/projects",
    tags=["Academic Studio Projects"]
)

PROJECT_ASSETS_ROOT = "temp_assets/project_assets"
MAX_ASSET_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB
ALLOWED_ASSET_EXTENSIONS = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".pdf": "application/pdf",
    ".svg": "image/svg+xml",
}

DEFAULT_SECTIONS = [
    ("Abstract", "abstract", 0, "## Abstract\n\nWrite your paper abstract here summarizing background, approach, key findings, and contributions."),
    ("Introduction", "introduction", 1, "## 1. Introduction\n\nIntroduce the domain problem, motivation, limitations of prior work, and clear list of primary contributions."),
    ("Related Work", "related-work", 2, "## 2. Related Work\n\nReview existing methodologies and position this work in the literature with accurate citations."),
    ("Methodology", "methodology", 3, "## 3. Methodology\n\nDetail the proposed architectural formulation, algorithms, mathematical definitions, and system parameters."),
    ("Experiments and Results", "experiments", 4, "## 4. Experiments and Results\n\nPresent experimental setup, baseline comparisons, ablation studies, and qualitative analysis with tables and figures."),
    ("Conclusion", "conclusion", 5, "## 5. Conclusion\n\nSummarize findings, practical implications, and future research directions.")
]


def _get_owned_project(db: Session, project_id: UUID, current_user: User) -> Project:
    """Fetch a project only if it belongs to the authenticated user."""
    project = db.query(Project).filter(
        Project.id == project_id,
        Project.user_id == current_user.id
    ).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def _make_slug(title: str, explicit_slug: Optional[str] = None) -> str:
    raw = (explicit_slug or title or "section").strip().lower()
    cleaned = re.sub(r"[^a-z0-9-]+", "-", raw).strip("-")
    if not cleaned:
        cleaned = f"section-{uuid.uuid4().hex[:8]}"
    return cleaned[:100]


def _sanitize_svg(content: bytes) -> bytes:
    """Basic SVG sanitization stripping scripts, inline event handlers, and dangerous elements."""
    try:
        text = content.decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="SVG file must be valid UTF-8")
    if "<svg" not in text.lower():
        raise HTTPException(status_code=400, detail="Invalid SVG file: missing <svg> element")

    # Strip dangerous elements and event handlers
    text = re.sub(r"<\s*script\b[^>]*>.*?<\s*/\s*script\s*>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"<\s*(?:foreignObject|iframe|embed|object)\b[^>]*>.*?<\s*/\s*(?:foreignObject|iframe|embed|object)\s*>", "", text, flags=re.IGNORECASE | re.DOTALL)
    text = re.sub(r"<\s*(?:script|foreignObject|iframe|embed|object)\b[^>]*/\s*>", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s+on[a-z]+\s*=\s*(?:\"[^\"]*\"|'[^']*'|[^\s>]+)", "", text, flags=re.IGNORECASE)
    text = re.sub(r"(?:xlink:)?href\s*=\s*([\"'])\s*javascript:[^\"']*\1", "", text, flags=re.IGNORECASE)
    return text.encode("utf-8")


def _validate_and_prepare_asset(filename: str, content: bytes) -> tuple[str, str, bytes]:
    """Validate uploaded project asset (<=10MB, allowed ext + magic/content checks)."""
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded asset file is empty")
    if len(content) > MAX_ASSET_SIZE_BYTES:
        raise HTTPException(status_code=413, detail="Asset exceeds maximum size of 10MB")

    base = os.path.basename((filename or "").replace("\\", "/")).strip()
    stem, ext = os.path.splitext(base)
    ext_lower = ext.lower()
    if ext_lower not in ALLOWED_ASSET_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported asset type. Allowed: .png, .jpg, .jpeg, .pdf, .svg",
        )

    safe_stem = re.sub(r"[^a-zA-Z0-9._-]+", "_", stem).strip("._-") or "figure"
    safe_name = f"{safe_stem[:180]}{ext_lower}"

    if ext_lower in (".png", ".jpg", ".jpeg"):
        try:
            with Image.open(io.BytesIO(content)) as img:
                fmt = (img.format or "").upper()
                img.verify()
        except (UnidentifiedImageError, Exception):
            raise HTTPException(status_code=400, detail="Invalid or corrupted image file")
        if fmt not in {"PNG", "JPEG"}:
            raise HTTPException(status_code=400, detail="Image content does not match allowed PNG/JPEG formats")
        mime_type = "image/png" if fmt == "PNG" else "image/jpeg"
        return safe_name, mime_type, content

    if ext_lower == ".pdf":
        if not content.startswith(b"%PDF-"):
            raise HTTPException(status_code=400, detail="Invalid PDF asset header")
        try:
            pdf_doc = fitz.open(stream=content, filetype="pdf")
            try:
                if len(pdf_doc) < 1:
                    raise HTTPException(status_code=400, detail="PDF asset has no pages")
            finally:
                pdf_doc.close()
        except HTTPException:
            raise
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid or corrupted PDF asset")
        return safe_name, "application/pdf", content

    # SVG
    sanitized = _sanitize_svg(content)
    return safe_name, "image/svg+xml", sanitized


def _commit_or_400(db: Session, conflict_detail: str = "Database constraint violation") -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail=conflict_detail)


@router.get("", response_model=List[ProjectResponse])
def get_user_projects(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retrieve all academic paper projects created by the authenticated user."""
    projects = db.query(Project).filter(Project.user_id == current_user.id).order_by(Project.updated_at.desc()).all()
    return projects


@router.post("", response_model=ProjectDetailResponse, status_code=status.HTTP_201_CREATED)
def create_project(
    project_in: ProjectCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Create a new academic paper project and initialize standard IEEE/ACM paper sections."""
    new_project = Project(
        user_id=current_user.id,
        title=project_in.title,
        template_type=project_in.template_type or "ieee_conference",
        target_venue=project_in.target_venue,
        primary_domain=project_in.primary_domain or "it",
        abstract_text=project_in.abstract_text or "",
        keywords=project_in.keywords or []
    )
    db.add(new_project)
    db.flush()

    # Seed standard sections for immediate writing
    for title, slug, idx, content in DEFAULT_SECTIONS:
        sec = PaperSection(
            project_id=new_project.id,
            title=title,
            slug=slug,
            order_index=idx,
            content_markdown=content,
            word_count=len(content.split())
        )
        db.add(sec)

    _commit_or_400(db, "Could not create project due to invalid input")
    db.refresh(new_project)
    return new_project


@router.get("/{project_id}", response_model=ProjectDetailResponse)
def get_project_detail(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Fetch complete academic project details including all sections, references, and assets."""
    project = _get_owned_project(db, project_id, current_user)
    project.sections.sort(key=lambda s: s.order_index)
    return project


@router.put("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: UUID,
    project_in: ProjectUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Update project metadata such as title, venue, or abstract."""
    project = _get_owned_project(db, project_id, current_user)

    update_data = project_in.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(project, key, value)

    project.updated_at = datetime.now(timezone.utc)
    _commit_or_400(db, "Could not update project")
    db.refresh(project)
    return project


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Delete an academic project and cascade delete all associated sections and references."""
    project = _get_owned_project(db, project_id, current_user)
    db.delete(project)
    db.commit()
    return None


# --- SECTION MANAGEMENT (AUTO-SAVE SYNC) ---

@router.get("/{project_id}/sections", response_model=List[PaperSectionResponse])
def list_sections(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retrieve all sections of a project ordered by order_index."""
    _get_owned_project(db, project_id, current_user)
    sections = db.query(PaperSection).filter(PaperSection.project_id == project_id).order_by(PaperSection.order_index).all()
    return sections


@router.post("/{project_id}/sections", response_model=PaperSectionResponse, status_code=status.HTTP_201_CREATED)
def create_section(
    project_id: UUID,
    section_in: PaperSectionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Add a new section to an academic project."""
    _get_owned_project(db, project_id, current_user)

    slug = _make_slug(section_in.title, section_in.slug)
    content = section_in.content_markdown or ""
    new_sec = PaperSection(
        project_id=project_id,
        title=section_in.title,
        slug=slug,
        order_index=section_in.order_index or 0,
        content_markdown=content,
        word_count=len(content.split())
    )
    db.add(new_sec)
    _commit_or_400(db, "Could not create section")
    db.refresh(new_sec)
    return new_sec


@router.post("/{project_id}/sections/reorder", response_model=List[PaperSectionResponse])
def reorder_sections(
    project_id: UUID,
    payload: SectionReorderRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Reorder sections of a project according to an explicit list of section IDs (H-16)."""
    _get_owned_project(db, project_id, current_user)
    sections = db.query(PaperSection).filter(PaperSection.project_id == project_id).order_by(PaperSection.order_index).all()
    by_id = {sec.id: sec for sec in sections}

    seen = set()
    ordered: List[PaperSection] = []
    for sid in payload.section_ids:
        if sid not in by_id:
            raise HTTPException(status_code=404, detail=f"Section {sid} not found in project")
        if sid not in seen:
            seen.add(sid)
            ordered.append(by_id[sid])

    # Preserve any remaining sections not explicitly listed
    for sec in sections:
        if sec.id not in seen:
            ordered.append(sec)

    now = datetime.now(timezone.utc)
    for idx, sec in enumerate(ordered):
        sec.order_index = idx
        sec.updated_at = now

    _commit_or_400(db, "Could not reorder sections")
    return ordered


@router.put("/{project_id}/sections/{section_id}", response_model=PaperSectionResponse)
def update_section(
    project_id: UUID,
    section_id: UUID,
    section_in: PaperSectionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Update section content and markdown; auto-snapshots SectionVersion on major edits or record_version=True."""
    _get_owned_project(db, project_id, current_user)
    section = db.query(PaperSection).filter(
        PaperSection.id == section_id,
        PaperSection.project_id == project_id
    ).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")

    update_data = section_in.model_dump(exclude_unset=True)
    record_version = update_data.pop("record_version", None)
    change_summary = update_data.pop("change_summary", None)
    version_source = update_data.pop("version_source", None)

    old_markdown = section.content_markdown or ""
    old_words = len(old_markdown.split())
    new_markdown = update_data.get("content_markdown")

    if new_markdown is not None:
        section.word_count = len(new_markdown.split())

    for key, value in update_data.items():
        setattr(section, key, value)

    now = datetime.now(timezone.utc)
    section.updated_at = now

    # Auto-create SectionVersion snapshot when explicitly requested or on significant markdown edit (Spec §3.5)
    should_snapshot = False
    if record_version is True:
        should_snapshot = True
    elif record_version is not False and new_markdown is not None and new_markdown != old_markdown:
        char_delta = abs(len(new_markdown) - len(old_markdown))
        word_delta = abs(len(new_markdown.split()) - old_words)
        if char_delta >= 120 or word_delta >= 20:
            should_snapshot = True

    if should_snapshot:
        max_ver = (
            db.query(func.max(SectionVersion.version_number))
            .filter(SectionVersion.section_id == section.id)
            .scalar()
        )
        next_ver = int(max_ver or 0) + 1
        snapshot = SectionVersion(
            section_id=section.id,
            project_id=project_id,
            user_id=current_user.id,
            version_number=next_ver,
            content_markdown=section.content_markdown or "",
            change_summary=(change_summary or f"Auto-snapshot v{next_ver}")[:255],
            source=version_source or "manual",
            created_at=now,
        )
        db.add(snapshot)

    _commit_or_400(db, "Could not update section")
    db.refresh(section)
    return section


@router.delete("/{project_id}/sections/{section_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_section(
    project_id: UUID,
    section_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Delete a section from a project."""
    _get_owned_project(db, project_id, current_user)
    section = db.query(PaperSection).filter(
        PaperSection.id == section_id,
        PaperSection.project_id == project_id
    ).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")

    db.delete(section)
    db.commit()
    return None


# --- REFERENCES MANAGEMENT ---

@router.get("/{project_id}/references", response_model=List[ProjectReferenceResponse])
def list_references(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Retrieve all bibliographical references attached to a project."""
    _get_owned_project(db, project_id, current_user)
    refs = db.query(ProjectReference).filter(ProjectReference.project_id == project_id).order_by(ProjectReference.created_at).all()
    return refs


@router.post("/{project_id}/references", response_model=ProjectReferenceResponse, status_code=status.HTTP_201_CREATED)
def attach_reference(
    project_id: UUID,
    ref_in: ProjectReferenceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Attach a bibliographical paper reference (BibTeX) to the project."""
    _get_owned_project(db, project_id, current_user)

    new_ref = ProjectReference(
        project_id=project_id,
        bibtex_key=ref_in.bibtex_key,
        title=ref_in.title,
        authors=ref_in.authors,
        year=ref_in.year,
        venue=ref_in.venue,
        doi=ref_in.doi,
        pdf_source_path=ref_in.pdf_source_path,
        bibtex_raw=ref_in.bibtex_raw or ""
    )
    db.add(new_ref)
    _commit_or_400(db, "Could not create reference")
    db.refresh(new_ref)
    return new_ref


@router.put("/{project_id}/references/{ref_id}", response_model=ProjectReferenceResponse)
def update_reference(
    project_id: UUID,
    ref_id: UUID,
    ref_in: ProjectReferenceUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Update an attached bibliographical reference belonging to the project (H-16)."""
    _get_owned_project(db, project_id, current_user)
    ref = db.query(ProjectReference).filter(
        ProjectReference.id == ref_id,
        ProjectReference.project_id == project_id
    ).first()
    if not ref:
        raise HTTPException(status_code=404, detail="Reference not found")

    for key, value in ref_in.model_dump(exclude_unset=True).items():
        setattr(ref, key, value)

    _commit_or_400(db, "Could not update reference")
    db.refresh(ref)
    return ref


@router.delete("/{project_id}/references/{ref_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_reference(
    project_id: UUID,
    ref_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Delete an attached bibliographical reference from the project (H-16)."""
    _get_owned_project(db, project_id, current_user)
    ref = db.query(ProjectReference).filter(
        ProjectReference.id == ref_id,
        ProjectReference.project_id == project_id
    ).first()
    if not ref:
        raise HTTPException(status_code=404, detail="Reference not found")

    db.delete(ref)
    db.commit()
    return None


# --- PROJECT ASSETS / FIGURES MANAGEMENT (ADR-01) ---

@router.get("/{project_id}/assets", response_model=List[ProjectAssetResponse])
def list_project_assets(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """List all uploaded figure/media assets belonging to a project."""
    _get_owned_project(db, project_id, current_user)
    return (
        db.query(ProjectAsset)
        .filter(ProjectAsset.project_id == project_id)
        .order_by(ProjectAsset.created_at)
        .all()
    )


@router.post("/{project_id}/assets", response_model=ProjectAssetResponse, status_code=status.HTTP_201_CREATED)
def upload_project_asset(
    project_id: UUID,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Upload a validated image/PDF/SVG asset into temp_assets/project_assets/{project_id}/."""
    _get_owned_project(db, project_id, current_user)

    raw_bytes = file.file.read(MAX_ASSET_SIZE_BYTES + 1)
    safe_name, mime_type, final_bytes = _validate_and_prepare_asset(file.filename or "", raw_bytes)

    project_dir = os.path.join(PROJECT_ASSETS_ROOT, str(project_id))
    os.makedirs(project_dir, exist_ok=True)

    # Avoid filename collisions inside the project
    target_name = safe_name
    stem, ext = os.path.splitext(safe_name)
    counter = 1
    while os.path.exists(os.path.join(project_dir, target_name)):
        target_name = f"{stem}_{counter}{ext}"
        counter += 1

    real_root = os.path.realpath(PROJECT_ASSETS_ROOT)
    disk_path = os.path.realpath(os.path.join(project_dir, target_name))
    if not disk_path.startswith(real_root + os.sep):
        raise HTTPException(status_code=400, detail="Invalid asset path")

    with open(disk_path, "wb") as out:
        out.write(final_bytes)

    rel_path = os.path.join(PROJECT_ASSETS_ROOT, str(project_id), target_name).replace("\\", "/")
    asset = ProjectAsset(
        project_id=project_id,
        filename=target_name,
        file_path=rel_path,
        mime_type=mime_type,
        size_bytes=len(final_bytes),
    )
    db.add(asset)
    _commit_or_400(db, "Could not save project asset")
    db.refresh(asset)
    return asset


@router.get("/{project_id}/assets/{asset_id}/file")
def get_project_asset_file(
    project_id: UUID,
    asset_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user_from_header_or_query)
):
    """Serve a project figure/asset file (accepts Bearer header OR ?token= query param)."""
    _get_owned_project(db, project_id, current_user)
    asset = db.query(ProjectAsset).filter(
        ProjectAsset.id == asset_id,
        ProjectAsset.project_id == project_id
    ).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Project asset not found")

    real_root = os.path.realpath(PROJECT_ASSETS_ROOT)
    real_file = os.path.realpath(asset.file_path)
    if not real_file.startswith(real_root + os.sep) or not os.path.exists(real_file):
        raise HTTPException(status_code=404, detail="Asset file not found on disk")

    headers = {"X-Content-Type-Options": "nosniff"}
    if asset.mime_type == "image/svg+xml":
        headers["Content-Security-Policy"] = "sandbox"
    return FileResponse(real_file, media_type=asset.mime_type, filename=asset.filename, headers=headers)


@router.delete("/{project_id}/assets/{asset_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_project_asset(
    project_id: UUID,
    asset_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Delete a project asset from disk and database."""
    _get_owned_project(db, project_id, current_user)
    asset = db.query(ProjectAsset).filter(
        ProjectAsset.id == asset_id,
        ProjectAsset.project_id == project_id
    ).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Project asset not found")

    real_root = os.path.realpath(PROJECT_ASSETS_ROOT)
    real_file = os.path.realpath(asset.file_path)
    if real_file.startswith(real_root + os.sep) and os.path.exists(real_file):
        try:
            os.remove(real_file)
        except OSError as exc:
            logger.warning(f"Failed to remove asset file {real_file}: {exc}")

    db.delete(asset)
    db.commit()
    return None


# --- COMPILATION & OVERLEAF EXPORT ---

@router.post("/{project_id}/compile")
def compile_project_pdf(
    project_id: UUID,
    template_type: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Compiles project LaTeX source into camera-ready PDF preprint with SHA-256 caching and concurrency guards."""
    project = _get_owned_project(db, project_id, current_user)

    sections = db.query(PaperSection).filter(PaperSection.project_id == project_id).all()
    references = db.query(ProjectReference).filter(ProjectReference.project_id == project_id).all()
    assets_rows = db.query(ProjectAsset).filter(ProjectAsset.project_id == project_id).all()
    assets = [(a.filename, a.file_path) for a in assets_rows if os.path.exists(a.file_path)]

    effective_tpl = (template_type or project.template_type or "ieee_conference").strip()
    latex_src, bib_src = build_project_latex_source(project, sections, references, template_type=effective_tpl)
    pdf_path, meta = compile_pdf_with_metadata(
        str(project_id),
        latex_src,
        bib_src,
        project_title=project.title,
        template_type=effective_tpl,
        assets=assets,
    )

    return FileResponse(
        pdf_path,
        media_type="application/pdf",
        filename=f"paper_{project.id}.pdf",
        headers={
            "X-Compile-Engine": str(meta["engine"]),
            "X-Compile-Cache": str(meta["cache"]),
            "X-Compile-Status": str(meta["status"]),
            "X-Self-Heal-Attempts": str(meta.get("self_heal_attempts", 0)),
        },
    )


@router.get("/{project_id}/export/overleaf")
def export_overleaf_zip(
    project_id: UUID,
    template_type: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Generates an Overleaf-compatible ZIP package containing main.tex, references.bib, styles, and figures."""
    project = _get_owned_project(db, project_id, current_user)

    sections = db.query(PaperSection).filter(PaperSection.project_id == project_id).all()
    references = db.query(ProjectReference).filter(ProjectReference.project_id == project_id).all()
    assets_rows = db.query(ProjectAsset).filter(ProjectAsset.project_id == project_id).all()
    assets = [(a.filename, a.file_path) for a in assets_rows if os.path.exists(a.file_path)]

    effective_tpl = (template_type or project.template_type or "ieee_conference").strip()
    latex_src, bib_src = build_project_latex_source(project, sections, references, template_type=effective_tpl)
    zip_buffer = generate_overleaf_zip_bundle(
        str(project_id),
        latex_src,
        bib_src,
        template_type=effective_tpl,
        assets=assets,
    )

    return StreamingResponse(
        zip_buffer,
        media_type="application/zip",
        headers={"Content-Disposition": f"attachment; filename=overleaf_project_{project_id}.zip"}
    )


@router.get("/{project_id}/export/latex")
def export_latex_source(
    project_id: UUID,
    template_type: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Returns raw generated LaTeX source for the manuscript."""
    project = _get_owned_project(db, project_id, current_user)

    sections = db.query(PaperSection).filter(PaperSection.project_id == project_id).all()
    references = db.query(ProjectReference).filter(ProjectReference.project_id == project_id).all()

    effective_tpl = (template_type or project.template_type or "ieee_conference").strip()
    latex_src, _ = build_project_latex_source(project, sections, references, template_type=effective_tpl)
    return Response(content=latex_src, media_type="text/plain")


@router.get("/{project_id}/export/bibtex")
def export_bibtex_source(
    project_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Returns aggregated BibTeX bibliography for all project citations."""
    _get_owned_project(db, project_id, current_user)
    references = db.query(ProjectReference).filter(ProjectReference.project_id == project_id).all()
    _, bib_src = build_project_latex_source(None, [], references)
    return Response(content=bib_src, media_type="text/plain")


# --- INLINE CITATIONS GROUNDING API ---

@router.get("/{project_id}/sections/{section_id}/citations", response_model=List[InlineCitationResponse])
def list_inline_citations(
    project_id: UUID,
    section_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """List all inline citations and verification statuses for a section."""
    _get_owned_project(db, project_id, current_user)
    section = db.query(PaperSection).filter(
        PaperSection.id == section_id,
        PaperSection.project_id == project_id
    ).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")
    return db.query(InlineCitation).filter(InlineCitation.section_id == section_id).order_by(InlineCitation.created_at).all()


@router.post("/{project_id}/sections/{section_id}/citations", response_model=InlineCitationResponse, status_code=status.HTTP_201_CREATED)
def create_inline_citation(
    project_id: UUID,
    section_id: UUID,
    payload: InlineCitationCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Create a grounded inline citation linking a claim to an owned project reference and optional PDF span (H-02, C-20)."""
    _get_owned_project(db, project_id, current_user)
    section = db.query(PaperSection).filter(
        PaperSection.id == section_id,
        PaperSection.project_id == project_id
    ).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")

    # Verify reference belongs to this project (H-02 + C-20 FK check)
    reference = db.query(ProjectReference).filter(
        ProjectReference.id == payload.reference_id,
        ProjectReference.project_id == project_id
    ).first()
    if not reference:
        raise HTTPException(status_code=404, detail="Reference not found in this project")

    # Verify optional span exists (C-20 FK check)
    if payload.span_id is not None:
        span = db.query(DocumentSpan).filter(DocumentSpan.id == payload.span_id).first()
        if not span:
            raise HTTPException(status_code=404, detail="Document span not found")

    citation = InlineCitation(
        section_id=section_id,
        reference_id=payload.reference_id,
        span_id=payload.span_id,
        claim_text=payload.claim_text,
        similarity_score=payload.similarity_score,
        verification_status=payload.verification_status or "unverified",
    )
    db.add(citation)
    _commit_or_400(db, "Could not create inline citation")
    db.refresh(citation)
    return citation


@router.put("/{project_id}/sections/{section_id}/citations/{citation_id}", response_model=InlineCitationResponse)
def update_inline_citation(
    project_id: UUID,
    section_id: UUID,
    citation_id: UUID,
    payload: InlineCitationUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Update verification status or linked span for an inline citation (C-01 IDOR fix + C-20 FK check)."""
    _get_owned_project(db, project_id, current_user)
    section = db.query(PaperSection).filter(
        PaperSection.id == section_id,
        PaperSection.project_id == project_id
    ).first()
    if not section:
        raise HTTPException(status_code=404, detail="Section not found")

    citation = db.query(InlineCitation).filter(
        InlineCitation.id == citation_id,
        InlineCitation.section_id == section_id
    ).first()
    if not citation:
        raise HTTPException(status_code=404, detail="Inline citation not found")

    update_data = payload.model_dump(exclude_unset=True)
    if update_data.get("span_id") is not None:
        span = db.query(DocumentSpan).filter(DocumentSpan.id == update_data["span_id"]).first()
        if not span:
            raise HTTPException(status_code=404, detail="Document span not found")

    for key, value in update_data.items():
        setattr(citation, key, value)
    _commit_or_400(db, "Could not update inline citation")
    db.refresh(citation)
    return citation
