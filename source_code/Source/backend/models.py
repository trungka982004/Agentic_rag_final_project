import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Column,
    String,
    DateTime,
    ForeignKey,
    Text,
    JSON,
    Integer,
    Float,
    Boolean,
    UniqueConstraint,
    Uuid as UUID,
)
from sqlalchemy.orm import relationship
from sqlalchemy.types import TypeDecorator
from backend.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class UTCDateTime(TypeDecorator):
    """Stores naive UTC in DB (compatible with existing TIMESTAMP columns) and returns timezone-aware UTC."""

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is not None and value.tzinfo is not None:
            return value.astimezone(timezone.utc).replace(tzinfo=None)
        return value

    def process_result_value(self, value, dialect):
        if value is not None and value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value


class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    created_at = Column(UTCDateTime, default=utc_now)

    # Relationships
    sessions = relationship("ChatSession", back_populates="user", cascade="all, delete-orphan")
    profile = relationship("Profile", uselist=False, back_populates="user", cascade="all, delete-orphan")
    projects = relationship("Project", back_populates="user", cascade="all, delete-orphan")
    workflow_runs = relationship("WorkflowRun", back_populates="user", cascade="all, delete-orphan")
    section_versions = relationship("SectionVersion", back_populates="user", cascade="all, delete-orphan")
    data_artifacts = relationship("DataAnalysisArtifact", back_populates="user", cascade="all, delete-orphan")


class ChatSession(Base):
    __tablename__ = "chat_sessions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), nullable=False, default="New Conversation")
    updated_at = Column(UTCDateTime, default=utc_now, onupdate=utc_now)

    # Relationships
    user = relationship("User", back_populates="sessions")
    messages = relationship("Message", back_populates="session", cascade="all, delete-orphan", order_by="Message.created_at")


class Message(Base):
    __tablename__ = "messages"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    session_id = Column(UUID(as_uuid=True), ForeignKey("chat_sessions.id", ondelete="CASCADE"), nullable=False)
    role = Column(String(50), nullable=False)  # 'user' or 'agent'
    content = Column(Text, nullable=False)
    export_links = Column(JSON, nullable=True)  # e.g., {"docs": "url", "sheets": "url"}
    flags = Column(JSON, nullable=True)         # e.g., {"expert_required": True, "python_repl": False}
    created_at = Column(UTCDateTime, default=utc_now)

    # Relationships
    session = relationship("ChatSession", back_populates="messages")


class Profile(Base):
    __tablename__ = "profiles"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    name = Column(String(255), nullable=True)
    title = Column(String(255), nullable=True)
    email = Column(String(255), nullable=True)
    org = Column(String(255), nullable=True)
    avatar_url = Column(String(500), nullable=True)
    preferences = Column(JSON, nullable=True, default=dict)

    # Relationships
    user = relationship("User", back_populates="profile")


class Project(Base):
    __tablename__ = "projects"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(500), nullable=False)
    template_type = Column(String(50), nullable=False, default="ieee_conference")
    target_venue = Column(String(255), nullable=True)
    primary_domain = Column(String(50), nullable=False, default="it")
    abstract_text = Column(Text, nullable=True, default="")
    keywords = Column(JSON, nullable=True, default=list)
    created_at = Column(UTCDateTime, default=utc_now)
    updated_at = Column(UTCDateTime, default=utc_now, onupdate=utc_now)

    # Relationships
    user = relationship("User", back_populates="projects")
    sections = relationship("PaperSection", back_populates="project", cascade="all, delete-orphan", order_by="PaperSection.order_index")
    references = relationship("ProjectReference", back_populates="project", cascade="all, delete-orphan")
    assets = relationship("ProjectAsset", back_populates="project", cascade="all, delete-orphan", order_by="ProjectAsset.created_at")
    section_versions = relationship("SectionVersion", back_populates="project", cascade="all, delete-orphan")


class ProjectAsset(Base):
    __tablename__ = "project_assets"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    filename = Column(String(255), nullable=False)
    file_path = Column(String(500), nullable=False)
    mime_type = Column(String(100), nullable=False)
    size_bytes = Column(Integer, nullable=False, default=0)
    created_at = Column(UTCDateTime, default=utc_now)

    # Relationships
    project = relationship("Project", back_populates="assets")


class PaperSection(Base):
    __tablename__ = "paper_sections"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    slug = Column(String(100), nullable=False)
    order_index = Column(Integer, nullable=False, default=0)
    content_markdown = Column(Text, nullable=False, default="")
    content_latex = Column(Text, nullable=False, default="")
    word_count = Column(Integer, nullable=False, default=0)
    created_at = Column(UTCDateTime, default=utc_now)
    updated_at = Column(UTCDateTime, default=utc_now, onupdate=utc_now)

    # Relationships
    project = relationship("Project", back_populates="sections")
    citations = relationship("InlineCitation", back_populates="section", cascade="all, delete-orphan")
    versions = relationship(
        "SectionVersion",
        back_populates="section",
        cascade="all, delete-orphan",
        order_by="SectionVersion.version_number.desc()",
    )


class ProjectReference(Base):
    __tablename__ = "project_references"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    bibtex_key = Column(String(100), nullable=False, index=True)
    title = Column(String(500), nullable=False)
    authors = Column(Text, nullable=True)
    year = Column(Integer, nullable=True)
    venue = Column(String(255), nullable=True)
    doi = Column(String(100), nullable=True)
    pdf_source_path = Column(String(500), nullable=True)
    bibtex_raw = Column(Text, nullable=False)
    created_at = Column(UTCDateTime, default=utc_now)

    # Relationships
    project = relationship("Project", back_populates="references")
    citations = relationship("InlineCitation", back_populates="reference")


class DocumentSpan(Base):
    __tablename__ = "document_spans"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    domain = Column(String(50), nullable=False, index=True)
    document_name = Column(String(255), nullable=False, index=True)
    page_number = Column(Integer, nullable=False)
    bbox_x0 = Column(Float, nullable=False)
    bbox_y0 = Column(Float, nullable=False)
    bbox_x1 = Column(Float, nullable=False)
    bbox_y1 = Column(Float, nullable=False)
    text_content = Column(Text, nullable=False)
    chunk_id = Column(String(500), nullable=True, index=True)

    # Relationships
    citations = relationship("InlineCitation", back_populates="span")


class InlineCitation(Base):
    __tablename__ = "inline_citations"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    section_id = Column(UUID(as_uuid=True), ForeignKey("paper_sections.id", ondelete="CASCADE"), nullable=False, index=True)
    reference_id = Column(UUID(as_uuid=True), ForeignKey("project_references.id", ondelete="CASCADE"), nullable=False, index=True)
    span_id = Column(UUID(as_uuid=True), ForeignKey("document_spans.id", ondelete="SET NULL"), nullable=True, index=True)
    claim_text = Column(Text, nullable=False)
    similarity_score = Column(Float, nullable=True)
    verification_status = Column(String(50), nullable=False, default="unverified")
    created_at = Column(UTCDateTime, default=utc_now)

    # Relationships
    section = relationship("PaperSection", back_populates="citations")
    reference = relationship("ProjectReference", back_populates="citations")
    span = relationship("DocumentSpan", back_populates="citations")


# --- AI SERVICES v2.0 MODELS ---

class PaperCard(Base):
    __tablename__ = "paper_cards"
    __table_args__ = (
        UniqueConstraint("domain", "doc_name", name="uq_paper_cards_domain_doc_name"),
    )

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    domain = Column(String(50), nullable=False, index=True)
    doc_name = Column(String(500), nullable=False, index=True)
    title = Column(String(500), nullable=False, default="")
    authors = Column(Text, nullable=True, default="")
    year = Column(Integer, nullable=True)
    objective = Column(Text, nullable=True, default="")
    method = Column(Text, nullable=True, default="")
    dataset = Column(Text, nullable=True, default="")
    limitations = Column(Text, nullable=True, default="")
    bibtex = Column(Text, nullable=True, default="")
    card_json = Column(JSON, nullable=True, default=dict)
    status = Column(String(30), nullable=False, default="ready", index=True)
    created_at = Column(UTCDateTime, default=utc_now)
    updated_at = Column(UTCDateTime, default=utc_now, onupdate=utc_now)


class WorkflowRun(Base):
    __tablename__ = "workflow_runs"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id = Column(UUID(as_uuid=True), nullable=True, index=True)
    project_id = Column(UUID(as_uuid=True), nullable=True, index=True)
    workflow_type = Column(String(60), nullable=False, default="literature_to_studio")
    goal = Column(Text, nullable=False)
    current_step = Column(Integer, nullable=False, default=0)
    total_steps = Column(Integer, nullable=False, default=3)
    status = Column(String(40), nullable=False, default="pending", index=True)
    steps_json = Column(JSON, nullable=True, default=list)
    preview_payload_json = Column(JSON, nullable=True, default=dict)
    result_json = Column(JSON, nullable=True, default=dict)
    error_message = Column(Text, nullable=True)
    created_at = Column(UTCDateTime, default=utc_now)
    updated_at = Column(UTCDateTime, default=utc_now, onupdate=utc_now)

    # Relationships
    user = relationship("User", back_populates="workflow_runs")


class SectionVersion(Base):
    __tablename__ = "section_versions"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    section_id = Column(UUID(as_uuid=True), ForeignKey("paper_sections.id", ondelete="CASCADE"), nullable=False, index=True)
    project_id = Column(UUID(as_uuid=True), ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    version_number = Column(Integer, nullable=False, default=1)
    content_markdown = Column(Text, nullable=False, default="")
    change_summary = Column(String(255), nullable=True, default="")
    source = Column(String(40), nullable=False, default="manual")
    created_at = Column(UTCDateTime, default=utc_now)

    # Relationships
    section = relationship("PaperSection", back_populates="versions")
    project = relationship("Project", back_populates="section_versions")
    user = relationship("User", back_populates="section_versions")


class DataAnalysisArtifact(Base):
    __tablename__ = "data_analysis_artifacts"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    session_id = Column(UUID(as_uuid=True), nullable=True, index=True)
    project_id = Column(UUID(as_uuid=True), nullable=True, index=True)
    filename = Column(String(255), nullable=False)
    stats_json = Column(JSON, nullable=True, default=dict)
    summary_text = Column(Text, nullable=True, default="")
    chart_base64 = Column(Text, nullable=True)
    created_at = Column(UTCDateTime, default=utc_now)

    # Relationships
    user = relationship("User", back_populates="data_artifacts")
