import json
import logging
from typing import Any, Dict, Optional
from uuid import UUID

import jwt as pyjwt
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session, sessionmaker

from agent.studio_graph import create_studio_agent_graph
from ai_services.consistency_reviewer import run_consistency_and_review_audit
from ai_services.job_queue import Priority, get_job_queue
from ai_services.proactive_verifier import verify_claims
from backend.auth import ALGORITHM, SECRET_KEY
from backend.database import SessionLocal, get_db
from backend.models import Project, User

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/ws/studio",
    tags=["Academic Studio WebSocket Copilot"]
)

studio_agent = create_studio_agent_graph()


def _json_safe(obj: Any) -> Any:
    """Convert UUIDs and other non-JSON-native values recursively for WebSocket payloads."""
    if isinstance(obj, UUID):
        return str(obj)
    if isinstance(obj, dict):
        return {k: _json_safe(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_json_safe(v) for v in obj]
    return obj


def _format_verify_deep_markdown(result: Dict[str, Any]) -> str:
    badges = result.get("badges") or []
    lines = [
        f"### Kiểm chứng chuyên sâu (Tầng 2) — {result.get('total_claims', 0)} nhận định",
        (
            f"- ✓ Đã xác thực: **{result.get('verified_count', 0)}** | "
            f"⚠ Hỗ trợ yếu: **{result.get('weak_support_count', 0)}** | "
            f"! Cần nguồn: **{result.get('needs_citation_count', 0)}** | "
            f"✕ Mâu thuẫn: **{result.get('contradicted_count', 0)}**"
        ),
        "",
    ]
    for idx, b in enumerate(badges, start=1):
        src = f" *(Nguồn: {b['doc_name']}, tr.{b['page']})*" if b.get("doc_name") else ""
        reason = f" — {b['reason']}" if b.get("reason") else ""
        lines.append(f"{idx}. **{b.get('label_vi') or b.get('status')}** (`{b.get('score', 0):.2f}`): {b.get('claim_text')}{src}{reason}")
    return "\n".join(lines)


def _format_consistency_markdown(result: Dict[str, Any]) -> str:
    mode_tag = (
        "Parallel Dual-Review (Qwen + Gemini Pro)"
        if result.get("parallel_dual_review_used")
        else ", ".join(result.get("engines_used") or ["local_qwen"])
    )
    lines = [
        f"### Kiểm tra toàn bài & Phản biện 3 góc nhìn — {result.get('overall_score', 0)}/10",
        f"*Động cơ đánh giá:* `{mode_tag}`",
        "",
        result.get("summary") or "",
        "",
        "#### Điểm theo 3 góc nhìn học thuật",
    ]
    for p in result.get("perspectives") or []:
        lines.append(f"- **{p.get('label_vi') or p.get('perspective')}**: **{p.get('score', 0)}/10** — {p.get('summary', '')}")

    issues = result.get("consistency_issues") or []
    if issues:
        lines.append("")
        lines.append(f"#### Cảnh báo nhất quán ({len(issues)})")
        for iss in issues:
            lines.append(f"- **[{iss.get('severity', 'warning').upper()}]** {iss.get('description', '')}")

    diffs = result.get("inline_diffs") or []
    if diffs:
        lines.append("")
        lines.append(f"#### Đề xuất bản vá trực tiếp ({len(diffs)})")
        for d in diffs[:5]:
            lines.append(f"- **{d.get('section_title', 'Section')}**: {d.get('reason', '')}")

    return "\n".join(lines)


def _run_verify_deep_job(
    db_bind: Any,
    project_id: UUID,
    section_id: Optional[str],
    text: str,
    strict_offline: bool,
    domain: str,
) -> Dict[str, Any]:
    session = sessionmaker(bind=db_bind)() if db_bind is not None else SessionLocal()
    try:
        return verify_claims(
            db=session,
            project_id=project_id,
            section_id=section_id,
            text=text,
            tier="tier2",
            strict_offline=strict_offline,
            domain=domain,
        )
    finally:
        session.close()


def _run_consistency_job(
    db_bind: Any,
    project_id: UUID,
    user_id: UUID,
    strict_offline: bool,
    engine_mode: str,
) -> Dict[str, Any]:
    session = sessionmaker(bind=db_bind)() if db_bind is not None else SessionLocal()
    try:
        return run_consistency_and_review_audit(
            db=session,
            project_id=project_id,
            user_id=user_id,
            strict_offline=strict_offline,
            engine_mode=engine_mode,
        )
    finally:
        session.close()


async def get_current_user_ws(token: str, db: Session) -> Optional[User]:
    try:
        payload = pyjwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            return None
        return db.query(User).filter(User.email == email).first()
    except Exception as e:
        logger.warning(f"Studio WebSocket auth warning: {e}")
        return None


@router.websocket("/{project_id}")
async def studio_websocket_endpoint(
    websocket: WebSocket,
    project_id: str,
    token: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """Real-time streaming WebSocket endpoint for Academic Studio Canvas AI Copilot (Priority.INTERACTIVE)."""
    # M-13: Accept BEFORE closing with 1008 so browsers receive clean close code 1008
    await websocket.accept()

    if not token:
        await websocket.close(code=1008, reason="Missing authentication token")
        return

    user = await get_current_user_ws(token, db)
    if not user:
        await websocket.close(code=1008, reason="Invalid authentication token")
        return

    try:
        project_uuid = UUID(project_id)
    except ValueError:
        await websocket.close(code=1008, reason="Invalid project ID")
        return

    project = db.query(Project).filter(
        Project.id == project_uuid,
        Project.user_id == user.id
    ).first()
    if not project:
        await websocket.close(code=1008, reason="Project not found or access denied")
        return

    logger.info(f"Studio WebSocket connected for project: {project_id} (user: {user.email})")

    node_map = {
        "matrix": "literature_matrix",
        "citation": "citation_suggest",
        "polish": "tone_polish",
        "expand": "expand",
        "condense": "condense",
        "audit": "reviewer2_audit",
        "consistency": "consistency_audit",
        "verify_deep": "proactive_verify_tier2",
        "dual_review": "parallel_dual_review",
    }
    queue = get_job_queue()

    try:
        while True:
            raw_data = await websocket.receive_text()
            try:
                data = json.loads(raw_data)
            except Exception:
                await websocket.send_json({"type": "error", "message": "Invalid JSON format"})
                continue

            if not isinstance(data, dict):
                await websocket.send_json({"type": "error", "message": "Invalid JSON payload"})
                continue

            raw_mode = data.get("mode", "matrix")
            mode = raw_mode.strip().lower() if isinstance(raw_mode, str) and raw_mode.strip() else "matrix"
            if mode not in node_map:
                mode = "matrix"

            raw_text = data.get("text")
            if mode in ("consistency", "dual_review"):
                input_text = raw_text.strip() if isinstance(raw_text, str) else ""
            else:
                if not isinstance(raw_text, str) or not raw_text.strip():
                    await websocket.send_json({"type": "error", "message": "Invalid text input"})
                    continue
                input_text = raw_text.strip()

            raw_domain = data.get("domain", project.primary_domain or "it")
            domain = raw_domain.strip().lower() if isinstance(raw_domain, str) and raw_domain.strip() else "it"
            section_id = data.get("section_id")

            active_node = node_map[mode]

            # 1. Dispatch Status
            await websocket.send_json({
                "type": "status",
                "detail": f"Studio Copilot executing: {active_node.replace('_', ' ').title()}..."
            })
            await websocket.send_json({
                "type": "node_update",
                "node": active_node,
                "status": "running"
            })

            db.refresh(user)
            user_prefs = (user.profile.preferences or {}) if (user and user.profile) else {}
            strict_offline = bool(
                data.get("strict_offline")
                if data.get("strict_offline") is not None
                else user_prefs.get("strict_offline_mode", False)
            )
            engine_mode = str(
                data.get("engine_mode")
                or user_prefs.get("ai_engine_mode")
                or "hybrid"
            ).strip().lower()

            # 2. Execute Studio v2.0 AI modes or LangGraph Copilot via PriorityJobQueue (INTERACTIVE)
            db_bind = db.get_bind() if hasattr(db, "get_bind") else None
            try:
                if mode == "verify_deep":
                    payload = await queue.submit_and_wait(
                        _run_verify_deep_job,
                        db_bind,
                        project_uuid,
                        section_id,
                        input_text,
                        strict_offline,
                        domain,
                        priority=Priority.INTERACTIVE,
                        name=f"studio_ws:verify_deep:{project_id}",
                        metadata={"project_id": project_id, "mode": mode},
                    )
                    await websocket.send_json({
                        "type": "final_answer",
                        "content": _format_verify_deep_markdown(payload),
                        "mode": mode,
                        "payload": _json_safe(payload),
                    })
                elif mode in ("consistency", "dual_review"):
                    effective_engine_mode = "local" if strict_offline else ("hybrid" if mode == "dual_review" else engine_mode)
                    payload = await queue.submit_and_wait(
                        _run_consistency_job,
                        db_bind,
                        project_uuid,
                        user.id,
                        strict_offline,
                        effective_engine_mode,
                        priority=Priority.INTERACTIVE,
                        name=f"studio_ws:{mode}:{project_id}",
                        metadata={"project_id": project_id, "mode": mode},
                    )
                    await websocket.send_json({
                        "type": "final_answer",
                        "content": _format_consistency_markdown(payload),
                        "mode": mode,
                        "payload": _json_safe(payload),
                    })
                else:
                    state_input = {
                        "question": input_text,
                        "domain": domain,
                        "selected_doc": mode,
                        "documents": [],
                        "generation": "",
                        "chat_history": [],
                    }
                    config = {
                        "configurable": {
                            "thread_id": f"studio-{project_id}",
                            "llm_model": user_prefs.get("ollama_model"),
                            "temperature": user_prefs.get("temperature"),
                            "max_tokens": user_prefs.get("max_tokens"),
                        }
                    }
                    final_state = await queue.submit_and_wait(
                        studio_agent.invoke,
                        state_input,
                        config,
                        priority=Priority.INTERACTIVE,
                        name=f"studio_ws:{mode}:{project_id}",
                        metadata={"project_id": project_id, "mode": mode},
                    )
                    result_text = (final_state or {}).get("generation", "No generation produced.")
                    await websocket.send_json({
                        "type": "final_answer",
                        "content": result_text,
                        "mode": mode
                    })

                await websocket.send_json({
                    "type": "node_update",
                    "node": active_node,
                    "status": "done"
                })
            except WebSocketDisconnect:
                raise
            except Exception as exec_err:
                logger.error(f"Studio Copilot execution error: {exec_err}", exc_info=True)
                try:
                    await websocket.send_json({"type": "error", "message": "Studio Copilot failed to process request"})
                    await websocket.send_json({
                        "type": "node_update",
                        "node": active_node,
                        "status": "error"
                    })
                except Exception:
                    break
                continue

    except WebSocketDisconnect:
        logger.info(f"Studio WebSocket disconnected for project: {project_id}")
    except Exception as e:
        logger.error(f"Studio WebSocket exception: {e}", exc_info=True)
        try:
            await websocket.send_json({"type": "error", "message": "Internal Studio WebSocket error"})
        except Exception:
            pass
