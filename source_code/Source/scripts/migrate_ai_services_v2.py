"""
Idempotent Database Migration Script for SciStudio AI Services v2.0.

Supports both PostgreSQL and SQLite databases.
Creates and verifies the 4 new AI Services v2.0 tables:
- paper_cards (UniqueConstraint on domain + doc_name)
- workflow_runs
- section_versions
- data_analysis_artifacts

Usage:
    python scripts/migrate_ai_services_v2.py
    python scripts/migrate_ai_services_v2.py --database-url sqlite:///./scistudio_live.db
    python scripts/migrate_ai_services_v2.py --sqlite-test
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
import uuid
from pathlib import Path
from typing import Any, Dict, List

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

SOURCE_ROOT = Path(__file__).resolve().parent.parent
if str(SOURCE_ROOT) not in sys.path:
    sys.path.insert(0, str(SOURCE_ROOT))

from dotenv import load_dotenv
from sqlalchemy import create_engine, inspect
from sqlalchemy.orm import sessionmaker

# Load .env before importing backend.models so DATABASE_URL is available if configured
_env_path = SOURCE_ROOT / ".env"
if _env_path.exists():
    load_dotenv(dotenv_path=_env_path)
load_dotenv()

TARGET_TABLES: Dict[str, List[str]] = {
    "paper_cards": [
        "id", "domain", "doc_name", "title", "authors", "year",
        "objective", "method", "dataset", "limitations", "bibtex",
        "card_json", "status", "created_at", "updated_at",
    ],
    "workflow_runs": [
        "id", "user_id", "session_id", "project_id", "workflow_type",
        "goal", "current_step", "total_steps", "status", "steps_json",
        "preview_payload_json", "result_json", "error_message",
        "created_at", "updated_at",
    ],
    "section_versions": [
        "id", "section_id", "project_id", "user_id", "version_number",
        "content_markdown", "change_summary", "source", "created_at",
    ],
    "data_analysis_artifacts": [
        "id", "user_id", "session_id", "project_id", "filename",
        "stats_json", "summary_text", "chart_base64", "created_at",
    ],
}


def migrate_database(database_url: str) -> Dict[str, Any]:
    """Idempotently creates and verifies AI Services v2.0 tables on PostgreSQL or SQLite."""
    # Ensure backend.database can import even when DATABASE_URL wasn't pre-set in env
    os.environ.setdefault("DATABASE_URL", database_url)

    from backend.database import Base
    # Import all ORM models so metadata registers every table and FK target
    from backend import models as _models  # noqa: F401

    connect_args: Dict[str, Any] = {}
    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False

    engine = create_engine(database_url, connect_args=connect_args)
    inspector_before = inspect(engine)
    existing_before = set(inspector_before.get_table_names())

    # Idempotent table creation (checkfirst=True by default)
    Base.metadata.create_all(bind=engine, checkfirst=True)

    inspector_after = inspect(engine)
    existing_after = set(inspector_after.get_table_names())

    report: Dict[str, Any] = {
        "dialect": engine.dialect.name,
        "created_tables": sorted(existing_after - existing_before),
        "verified_tables": {},
        "missing_columns": {},
        "ok": True,
    }

    for table_name, expected_cols in TARGET_TABLES.items():
        if table_name not in existing_after:
            report["verified_tables"][table_name] = False
            report["missing_columns"][table_name] = expected_cols
            report["ok"] = False
            continue
        actual_cols = {col["name"] for col in inspector_after.get_columns(table_name)}
        missing = [c for c in expected_cols if c not in actual_cols]
        report["verified_tables"][table_name] = len(missing) == 0
        if missing:
            report["missing_columns"][table_name] = missing
            report["ok"] = False

    engine.dispose()
    return report


def run_sqlite_sanity_test() -> Dict[str, Any]:
    """Runs an isolated temporary SQLite migration + CRUD round-trip verification."""
    with tempfile.TemporaryDirectory(prefix="scistudio_v2_mig_") as tmpdir:
        db_file = Path(tmpdir) / "sanity_v2.db"
        db_url = f"sqlite:///{db_file.as_posix()}"

        # Run migration twice to guarantee idempotency
        first = migrate_database(db_url)
        second = migrate_database(db_url)
        assert first["ok"], f"First migration failed: {first}"
        assert second["ok"], f"Second (idempotent) migration failed: {second}"
        assert second["created_tables"] == [], f"Expected 0 tables created on 2nd run: {second}"

        from backend.models import (
            DataAnalysisArtifact,
            PaperCard,
            PaperSection,
            Project,
            SectionVersion,
            User,
            WorkflowRun,
        )

        engine = create_engine(db_url, connect_args={"check_same_thread": False})
        SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
        db = SessionLocal()
        try:
            user = User(email=f"v2_{uuid.uuid4().hex[:8]}@scistudio.local", hashed_password="hash")
            db.add(user)
            db.commit()
            db.refresh(user)

            project = Project(user_id=user.id, title="SciStudio v2 Sanity Paper", primary_domain="it")
            db.add(project)
            db.commit()
            db.refresh(project)

            section = PaperSection(
                project_id=project.id,
                title="1. Introduction",
                slug="introduction",
                order_index=1,
                content_markdown="Initial draft.",
            )
            db.add(section)
            db.commit()
            db.refresh(section)

            card = PaperCard(
                domain="it",
                doc_name="attention_2017.pdf",
                title="Attention Is All You Need",
                authors="Vaswani et al.",
                year=2017,
                objective="Sequence transduction without recurrence",
                method="Multi-head self-attention Transformer",
                dataset="WMT 2014 EN-DE",
                limitations="Quadratic memory complexity in sequence length",
                bibtex="@inproceedings{vaswani2017attention, title={Attention Is All You Need}}",
                card_json={"keywords": ["transformer", "attention"]},
                status="ready",
            )
            wf = WorkflowRun(
                user_id=user.id,
                project_id=project.id,
                workflow_type="literature_to_studio",
                goal="Survey attention architectures",
                current_step=2,
                total_steps=3,
                status="waiting_approval",
                steps_json=[{"step": 1, "status": "completed"}],
                preview_payload_json={"blueprint": [{"title": "Introduction"}]},
            )
            ver = SectionVersion(
                section_id=section.id,
                project_id=project.id,
                user_id=user.id,
                version_number=1,
                content_markdown="Initial draft.",
                change_summary="Baseline snapshot",
                source="manual",
            )
            art = DataAnalysisArtifact(
                user_id=user.id,
                project_id=project.id,
                filename="metrics.csv",
                stats_json={"accuracy": {"mean": 94.2, "std": 1.1}},
                summary_text="Mean accuracy reached 94.2% (SD=1.1%).",
                chart_base64="",
            )
            db.add_all([card, wf, ver, art])
            db.commit()

            assert db.query(PaperCard).filter_by(domain="it", doc_name="attention_2017.pdf").count() == 1
            assert db.query(WorkflowRun).filter_by(user_id=user.id).count() == 1
            assert db.query(SectionVersion).filter_by(section_id=section.id).count() == 1
            assert db.query(DataAnalysisArtifact).filter_by(user_id=user.id).count() == 1
        finally:
            db.close()
            engine.dispose()

        return {
            "sqlite_sanity_test": "passed",
            "first_run": first,
            "second_run_idempotent": second["created_tables"] == [],
        }


def main() -> int:
    parser = argparse.ArgumentParser(description="Idempotent AI Services v2.0 DB migration.")
    parser.add_argument(
        "--database-url",
        default=None,
        help="Target SQLAlchemy DATABASE_URL (defaults to env DATABASE_URL).",
    )
    parser.add_argument(
        "--sqlite-test",
        action="store_true",
        help="Run an isolated temporary SQLite idempotency + CRUD sanity test.",
    )
    args = parser.parse_args()

    if args.sqlite_test:
        res = run_sqlite_sanity_test()
        print(json.dumps(res, indent=2))
        return 0

    db_url = args.database_url or os.getenv("DATABASE_URL")
    if not db_url:
        print(
            "ERROR: DATABASE_URL is not set. Pass --database-url or --sqlite-test.",
            file=sys.stderr,
        )
        return 1

    res = migrate_database(db_url)
    print(json.dumps(res, indent=2))
    return 0 if res.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())
