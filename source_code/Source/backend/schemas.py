from datetime import datetime, timezone
from typing import Optional, Dict, Any, List
from uuid import UUID
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


def _strip_non_empty(value: Optional[str], field_name: str = "Field") -> Optional[str]:
    if value is None:
        return None
    stripped = value.strip()
    if not stripped:
        raise ValueError(f"{field_name} must not be empty or whitespace-only")
    return stripped


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


# Token schemas
class Token(BaseModel):
    access_token: str
    token_type: str


class TokenData(BaseModel):
    email: Optional[str] = None


# User schemas
class UserCreate(BaseModel):
    email: EmailStr = Field(..., max_length=255)
    password: str = Field(..., min_length=6, max_length=512, description="Password must be at least 6 characters")

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, v: Any) -> Any:
        if isinstance(v, str):
            return v.strip().lower()
        return v

    @field_validator("password")
    @classmethod
    def validate_password_non_blank(cls, v: str) -> str:
        if len(v.strip()) < 6:
            raise ValueError("Password must contain at least 6 non-whitespace characters")
        return v


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=512)
    new_password: str = Field(..., min_length=6, max_length=512)

    @field_validator("new_password")
    @classmethod
    def validate_new_password(cls, v: str) -> str:
        if len(v.strip()) < 6:
            raise ValueError("New password must contain at least 6 non-whitespace characters")
        return v


class ProfileResponse(BaseModel):
    name: Optional[str] = None
    title: Optional[str] = None
    email: Optional[str] = None
    org: Optional[str] = None
    avatar_url: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class ProfileUpdate(BaseModel):
    name: Optional[str] = Field(None, max_length=255)
    title: Optional[str] = Field(None, max_length=255)
    email: Optional[EmailStr] = Field(None, max_length=255)
    org: Optional[str] = Field(None, max_length=255)
    avatar_url: Optional[str] = Field(None, max_length=500)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_optional_email(cls, v: Any) -> Any:
        if isinstance(v, str):
            stripped = v.strip()
            return stripped.lower() if stripped else None
        return v

    @field_validator("name", "title", "org", "avatar_url", mode="before")
    @classmethod
    def strip_optional_text(cls, v: Any) -> Any:
        if isinstance(v, str):
            return v.strip()
        return v


class SystemConfigResponse(BaseModel):
    ollama_model: str = "qwen2.5:7b"
    temperature: float = 0.2
    max_tokens: int = 2048
    gpu_boost: bool = True
    auto_analyze: bool = True
    strict_offline_mode: bool = False
    ai_engine_mode: str = "hybrid"
    reranker_enabled: bool = True


class SystemConfigUpdate(BaseModel):
    ollama_model: Optional[str] = Field(None, min_length=1, max_length=100, pattern=r"^[a-zA-Z0-9._:-]+$")
    temperature: Optional[float] = Field(None, ge=0.0, le=1.0)
    max_tokens: Optional[int] = Field(None, ge=256, le=8192)
    gpu_boost: Optional[bool] = None
    auto_analyze: Optional[bool] = None
    strict_offline_mode: Optional[bool] = None
    ai_engine_mode: Optional[str] = Field(None, pattern=r"^(local|hybrid|cloud)$")
    reranker_enabled: Optional[bool] = None


class UserResponse(BaseModel):
    id: UUID
    email: EmailStr
    created_at: datetime
    profile: Optional[ProfileResponse] = None

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at")
    @classmethod
    def normalize_created_at(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


# Message schemas
class MessageCreate(BaseModel):
    role: str = Field(..., pattern="^(user|agent)$")
    content: str
    export_links: Optional[Dict[str, Any]] = None
    flags: Optional[Dict[str, Any]] = None


class MessageResponse(BaseModel):
    id: UUID
    session_id: UUID
    role: str
    content: str
    export_links: Optional[Dict[str, Any]] = None
    flags: Optional[Dict[str, Any]] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at")
    @classmethod
    def normalize_created_at(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


# ChatSession schemas
class ChatSessionCreate(BaseModel):
    title: Optional[str] = Field("New Conversation", min_length=1, max_length=255)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return "New Conversation"
        return _strip_non_empty(v, "Session title")


class ChatSessionUpdate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _strip_non_empty(v, "Session title")


class ChatSessionResponse(BaseModel):
    id: UUID
    user_id: UUID
    title: str
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("updated_at")
    @classmethod
    def normalize_updated_at(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class ChatSessionDetailResponse(ChatSessionResponse):
    messages: List[MessageResponse] = []

    model_config = ConfigDict(from_attributes=True)


# --- ACADEMIC STUDIO SCHEMAS ---

class ProjectBase(BaseModel):
    title: str = Field(..., min_length=1, max_length=500)
    template_type: Optional[str] = Field("ieee_conference", min_length=1, max_length=50)
    target_venue: Optional[str] = Field(None, max_length=255)
    primary_domain: Optional[str] = Field("it", min_length=1, max_length=50)
    abstract_text: Optional[str] = ""
    keywords: Optional[List[str]] = Field(default_factory=list)

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _strip_non_empty(v, "Project title")

    @field_validator("template_type", "primary_domain")
    @classmethod
    def validate_non_blank_opt(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _strip_non_empty(v, "Field")


class ProjectCreate(ProjectBase):
    pass


class ProjectUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=500)
    template_type: Optional[str] = Field(None, min_length=1, max_length=50)
    target_venue: Optional[str] = Field(None, max_length=255)
    primary_domain: Optional[str] = Field(None, min_length=1, max_length=50)
    abstract_text: Optional[str] = None
    keywords: Optional[List[str]] = None

    @field_validator("title", "template_type", "primary_domain")
    @classmethod
    def validate_non_blank_opt(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _strip_non_empty(v, "Field")


class ProjectReferenceCreate(BaseModel):
    bibtex_key: str = Field(..., min_length=1, max_length=100)
    title: str = Field(..., min_length=1, max_length=500)
    authors: Optional[str] = None
    year: Optional[int] = Field(None, ge=1000, le=3000)
    venue: Optional[str] = Field(None, max_length=255)
    doi: Optional[str] = Field(None, max_length=100)
    pdf_source_path: Optional[str] = Field(None, max_length=500)
    bibtex_raw: str = ""

    @field_validator("bibtex_key", "title")
    @classmethod
    def validate_required_fields(cls, v: str) -> str:
        return _strip_non_empty(v, "Reference field")


class ProjectReferenceUpdate(BaseModel):
    bibtex_key: Optional[str] = Field(None, min_length=1, max_length=100)
    title: Optional[str] = Field(None, min_length=1, max_length=500)
    authors: Optional[str] = None
    year: Optional[int] = Field(None, ge=1000, le=3000)
    venue: Optional[str] = Field(None, max_length=255)
    doi: Optional[str] = Field(None, max_length=100)
    pdf_source_path: Optional[str] = Field(None, max_length=500)
    bibtex_raw: Optional[str] = None

    @field_validator("bibtex_key", "title")
    @classmethod
    def validate_optional_fields(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _strip_non_empty(v, "Reference field")


class PaperSectionResponse(BaseModel):
    id: UUID
    project_id: UUID
    title: str
    slug: str
    order_index: int
    content_markdown: str
    content_latex: Optional[str] = ""
    word_count: int
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at", "updated_at")
    @classmethod
    def normalize_timestamps(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class PaperSectionCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    slug: Optional[str] = Field(None, max_length=100)
    order_index: Optional[int] = 0
    content_markdown: Optional[str] = ""

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        return _strip_non_empty(v, "Section title")

    @field_validator("slug")
    @classmethod
    def validate_slug(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        stripped = v.strip()
        return stripped[:100] if stripped else None


class PaperSectionUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    content_markdown: Optional[str] = None
    content_latex: Optional[str] = None
    order_index: Optional[int] = None
    word_count: Optional[int] = Field(None, ge=0)
    record_version: Optional[bool] = None
    change_summary: Optional[str] = Field(None, max_length=255)
    version_source: Optional[str] = Field(None, pattern=r"^(manual|ai_diff|orchestrator|rollback)$")

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _strip_non_empty(v, "Section title")


class SectionReorderRequest(BaseModel):
    section_ids: List[UUID] = Field(..., min_length=1)


class ProjectReferenceResponse(BaseModel):
    id: UUID
    project_id: UUID
    bibtex_key: str
    title: str
    authors: Optional[str] = None
    year: Optional[int] = None
    venue: Optional[str] = None
    doi: Optional[str] = None
    pdf_source_path: Optional[str] = None
    bibtex_raw: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at")
    @classmethod
    def normalize_created_at(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class ProjectAssetResponse(BaseModel):
    id: UUID
    project_id: UUID
    filename: str
    file_path: str
    mime_type: str
    size_bytes: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at")
    @classmethod
    def normalize_created_at(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class ProjectResponse(ProjectBase):
    id: UUID
    user_id: UUID
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at", "updated_at")
    @classmethod
    def normalize_timestamps(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class ProjectDetailResponse(ProjectResponse):
    sections: List[PaperSectionResponse] = []
    references: List[ProjectReferenceResponse] = []
    assets: List[ProjectAssetResponse] = []

    model_config = ConfigDict(from_attributes=True)


class DocumentSpanResponse(BaseModel):
    id: UUID
    domain: str
    document_name: str
    page_number: int
    bbox_x0: float
    bbox_y0: float
    bbox_x1: float
    bbox_y1: float
    text_content: str
    chunk_id: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class InlineCitationCreate(BaseModel):
    reference_id: UUID
    span_id: Optional[UUID] = None
    claim_text: str = Field(..., min_length=1)
    similarity_score: Optional[float] = Field(None, ge=0.0, le=1.0)
    verification_status: Optional[str] = Field("unverified", min_length=1, max_length=50)

    @field_validator("claim_text")
    @classmethod
    def validate_claim_text(cls, v: str) -> str:
        return _strip_non_empty(v, "Claim text")

    @field_validator("verification_status")
    @classmethod
    def validate_status(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return "unverified"
        return _strip_non_empty(v, "Verification status")


class InlineCitationUpdate(BaseModel):
    span_id: Optional[UUID] = None
    claim_text: Optional[str] = Field(None, min_length=1)
    similarity_score: Optional[float] = Field(None, ge=0.0, le=1.0)
    verification_status: Optional[str] = Field(None, min_length=1, max_length=50)

    @field_validator("claim_text", "verification_status")
    @classmethod
    def validate_optional_text(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        return _strip_non_empty(v, "Field")


class InlineCitationResponse(BaseModel):
    id: UUID
    section_id: UUID
    reference_id: UUID
    span_id: Optional[UUID] = None
    claim_text: str
    similarity_score: Optional[float] = None
    verification_status: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at")
    @classmethod
    def normalize_created_at(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


# --- AI SERVICES v2.0 SCHEMAS ---

class PaperCardResponse(BaseModel):
    id: UUID
    domain: str
    doc_name: str
    title: str
    authors: Optional[str] = ""
    year: Optional[int] = None
    objective: Optional[str] = ""
    method: Optional[str] = ""
    dataset: Optional[str] = ""
    limitations: Optional[str] = ""
    bibtex: Optional[str] = ""
    card_json: Optional[Dict[str, Any]] = None
    status: str = "ready"
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at", "updated_at")
    @classmethod
    def normalize_timestamps(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class PaperCardExtractRequest(BaseModel):
    domain: str = Field(..., min_length=1, max_length=50, pattern=r"^[a-z0-9_-]+$")
    doc_name: str = Field(..., min_length=1, max_length=500)
    force_refresh: bool = False
    strict_offline: Optional[bool] = None
    engine_mode: Optional[str] = Field(None, pattern=r"^(local|hybrid|cloud)$")

    @field_validator("domain", mode="before")
    @classmethod
    def normalize_domain(cls, v: Any) -> Any:
        if isinstance(v, str):
            return v.strip().lower()
        return v

    @field_validator("doc_name")
    @classmethod
    def validate_doc_name(cls, v: str) -> str:
        return _strip_non_empty(v, "Document name")


class PaperCardDomainUpdate(BaseModel):
    domain: str = Field(..., min_length=1, max_length=50, pattern=r"^[a-z0-9_-]+$")
    move_file: bool = False

    @field_validator("domain", mode="before")
    @classmethod
    def normalize_domain(cls, v: Any) -> Any:
        if isinstance(v, str):
            return v.strip().lower()
        return v


class LiteraturePaperRef(BaseModel):
    domain: str = Field(..., min_length=1, max_length=50)
    doc_name: str = Field(..., min_length=1, max_length=500)


class LiteratureAnalyzeRequest(BaseModel):
    paper_card_ids: Optional[List[UUID]] = None
    papers: Optional[List[LiteraturePaperRef]] = None
    domain: Optional[str] = Field(None, max_length=50)
    research_goal: Optional[str] = Field(None, max_length=2000)
    strict_offline: Optional[bool] = None
    engine_mode: Optional[str] = Field(None, pattern=r"^(local|hybrid|cloud)$")


class LiteratureAnalyzeResponse(BaseModel):
    paper_count: int = 0
    literature_matrix: List[Dict[str, Any]] = Field(default_factory=list)
    research_gaps: List[Dict[str, Any]] = Field(default_factory=list)
    blueprint: List[Dict[str, Any]] = Field(default_factory=list)
    synthesis_markdown: str = ""
    engine_used: str = "local"


class WorkflowRunCreate(BaseModel):
    goal: str = Field(..., min_length=1, max_length=4000)
    workflow_type: str = Field("literature_to_studio", min_length=1, max_length=60)
    session_id: Optional[UUID] = None
    project_id: Optional[UUID] = None
    domain: Optional[str] = Field(None, max_length=50)
    paper_card_ids: Optional[List[UUID]] = None
    papers: Optional[List[LiteraturePaperRef]] = None
    strict_offline: Optional[bool] = None
    engine_mode: Optional[str] = Field(None, pattern=r"^(local|hybrid|cloud)$")

    @field_validator("goal")
    @classmethod
    def validate_goal(cls, v: str) -> str:
        return _strip_non_empty(v, "Workflow goal")


class WorkflowRunResponse(BaseModel):
    id: UUID
    user_id: UUID
    session_id: Optional[UUID] = None
    project_id: Optional[UUID] = None
    workflow_type: str
    goal: str
    current_step: int
    total_steps: int
    status: str
    steps_json: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    preview_payload_json: Optional[Dict[str, Any]] = Field(default_factory=dict)
    result_json: Optional[Dict[str, Any]] = Field(default_factory=dict)
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at", "updated_at")
    @classmethod
    def normalize_timestamps(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class WorkflowRunApproveRequest(BaseModel):
    project_id: UUID
    target_section_id: Optional[UUID] = None
    create_sections_from_blueprint: bool = True
    include_matrix: bool = True
    include_gaps: bool = True
    change_summary: Optional[str] = Field(None, max_length=255)


class SectionVersionCreate(BaseModel):
    content_markdown: Optional[str] = None
    change_summary: Optional[str] = Field("", max_length=255)
    source: str = Field("manual", pattern=r"^(manual|ai_diff|orchestrator|rollback)$")


class SectionVersionResponse(BaseModel):
    id: UUID
    section_id: UUID
    project_id: UUID
    user_id: UUID
    version_number: int
    content_markdown: str
    change_summary: Optional[str] = ""
    source: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at")
    @classmethod
    def normalize_created_at(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class DataAnalysisArtifactResponse(BaseModel):
    id: UUID
    user_id: UUID
    session_id: Optional[UUID] = None
    project_id: Optional[UUID] = None
    filename: str
    stats_json: Optional[Dict[str, Any]] = Field(default_factory=dict)
    summary_text: Optional[str] = ""
    chart_base64: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @field_validator("created_at")
    @classmethod
    def normalize_created_at(cls, v: datetime) -> datetime:
        return _ensure_utc(v)


class ProactiveVerifyRequest(BaseModel):
    project_id: UUID
    section_id: Optional[UUID] = None
    text: str = Field(..., min_length=1)
    tier: str = Field("tier1", pattern=r"^(tier1|tier2)$")
    strict_offline: bool = True
    domain: Optional[str] = Field(None, max_length=50)

    @field_validator("text")
    @classmethod
    def validate_text(cls, v: str) -> str:
        return _strip_non_empty(v, "Text")


class ClaimVerificationBadge(BaseModel):
    claim_text: str
    status: str = Field(..., pattern=r"^(verified|needs_citation|weak_support|contradicted)$")
    label_vi: str = ""
    score: float = Field(0.0, ge=0.0, le=1.0)
    tier_used: str = "tier1"
    reason: Optional[str] = None
    domain: Optional[str] = None
    doc_name: Optional[str] = None
    page: Optional[int] = None
    bbox: Optional[List[float]] = None
    snippet: Optional[str] = None
    span_id: Optional[UUID] = None


class ProactiveVerifyResponse(BaseModel):
    project_id: UUID
    section_id: Optional[UUID] = None
    tier: str = "tier1"
    latency_ms: float = 0.0
    total_claims: int = 0
    verified_count: int = 0
    needs_citation_count: int = 0
    weak_support_count: int = 0
    contradicted_count: int = 0
    badges: List[ClaimVerificationBadge] = Field(default_factory=list)


class ConsistencyAuditRequest(BaseModel):
    project_id: UUID
    strict_offline: Optional[bool] = None
    engine_mode: Optional[str] = Field(None, pattern=r"^(local|hybrid|cloud)$")


class ReviewerPerspectiveScore(BaseModel):
    perspective: str
    label_vi: str = ""
    score: float = Field(..., ge=0.0, le=10.0)
    summary: str = ""
    strengths: List[str] = Field(default_factory=list)
    issues: List[str] = Field(default_factory=list)


class ConsistencyIssueItem(BaseModel):
    issue_type: str = "numerical_mismatch"
    severity: str = "warning"
    description: str
    sections_involved: List[str] = Field(default_factory=list)
    expected_value: Optional[str] = None
    found_value: Optional[str] = None
    source_artifact: Optional[str] = None


class InlineDiffSuggestion(BaseModel):
    section_id: Optional[UUID] = None
    section_title: str = ""
    original: str
    suggested: str
    reason: str = ""
    perspective: str = "style"


class ConsistencyAuditResponse(BaseModel):
    project_id: UUID
    engine_mode: str = "hybrid"
    parallel_dual_review_used: bool = False
    engines_used: List[str] = Field(default_factory=list)
    overall_score: float = 0.0
    perspectives: List[ReviewerPerspectiveScore] = Field(default_factory=list)
    consistency_issues: List[ConsistencyIssueItem] = Field(default_factory=list)
    inline_diffs: List[InlineDiffSuggestion] = Field(default_factory=list)
    summary: str = ""
    latency_ms: float = 0.0


class DualEngineStatusResponse(BaseModel):
    mode: str = "hybrid"
    strict_offline_mode: bool = False
    local_available: bool = False
    local_model: str = "qwen2.5:7b"
    ollama_base_url: str = "http://127.0.0.1:11434"
    cloud_configured: bool = False
    cloud_available: bool = False
    gemini_fast_model: str = "gemini-2.5-flash"
    gemini_pro_model: str = "gemini-2.5-pro"
    reranker_enabled: bool = True
    reranker_backend: str = "deterministic_fallback"
    reranker_model: str = "BAAI/bge-reranker-v2-m3"
    max_iterations: int = 2
    queue_stats: Dict[str, Any] = Field(default_factory=dict)


class AiJobResponse(BaseModel):
    job_id: str
    name: str
    priority: int
    status: str
    created_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    error: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)
