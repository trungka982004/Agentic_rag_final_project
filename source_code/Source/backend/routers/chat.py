import json
import logging
import asyncio
import re
import os
from uuid import UUID
from typing import Dict, Any, List, Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends, HTTPException
from sqlalchemy.orm import Session
import jwt as pyjwt

from backend.database import get_db
from backend.models import User, ChatSession, Message
from backend.auth import SECRET_KEY, ALGORITHM, get_current_user
from agent.graph import create_agent_graph
from agent.nodes import extract_citations_from_documents

logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/ws",
    tags=["WebSocket Chat"]
)

# Initialize LangGraph compilation
agent_app = create_agent_graph()

# Per-session lock to prevent concurrent overlapping turns on the same session
_session_locks: Dict[str, asyncio.Lock] = {}


def _get_session_lock(session_key: str) -> asyncio.Lock:
    lock = _session_locks.get(session_key)
    if lock is None:
        lock = asyncio.Lock()
        _session_locks[session_key] = lock
    return lock


async def get_current_user_ws(token: str, db: Session) -> Optional[User]:
    """Extracts and validates user from JWT token during WebSocket handshake.

    Args:
        token: Authorization token string.
        db: Database session.

    Returns:
        The matched User database object or None.
    """
    try:
        payload = pyjwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        email: str = payload.get("sub")
        if email is None:
            return None
    except Exception as e:
        logger.warning(f"WebSocket token validation failed: {e}")
        return None
    user = db.query(User).filter(User.email == email).first()
    return user


def generate_chat_summary(question: str, answer: str, model: Optional[str] = None) -> str:
    """Generates a concise 6-word summary of the first turn to serve as chat session title.

    Args:
        question: User query.
        answer: Agent response.
        model: Optional user-configured Ollama model.

    Returns:
        A short title string.
    """
    try:
        from local_rag import get_llm, llm
        active_llm = get_llm(model=model) if model else llm
        if active_llm:
            prompt = (
                "You are a professional academic assistant. Summarize the user's question and response "
                "into a brief title (no more than 6 words, e.g., 'Attention Algorithm in Transformers', "
                "'Deep Learning & NLP', etc.). Return ONLY the summarized title, with no further explanation.\n\n"
                f"Question: {question}\n"
                f"Answer: {answer[:150]}"
            )
            response = active_llm.invoke(prompt)
            summary = response.content.strip().replace('"', '').replace("'", "")
            summary = summary.rstrip(".")
            if summary and 3 < len(summary) < 60:
                return summary
    except Exception as e:
        logger.error(f"Error generating chat session summary: {e}")
    
    return question[:40] + "..." if len(question) > 40 else question


@router.websocket("/chat/{session_id}")
async def websocket_chat(
    websocket: WebSocket,
    session_id: str,
    token: Optional[str] = None,
    db: Session = Depends(get_db),
) -> None:
    """Handles real-time WebSocket chat connections, streaming LangGraph nodes non-blockingly, and persisting history."""
    # H-07: Accept BEFORE closing with 1008 so browsers receive close code 1008 (not 1006)
    await websocket.accept()

    if not token:
        logger.warning(f"Missing WebSocket token for session {session_id}.")
        await websocket.close(code=1008, reason="Missing authentication token")
        return

    user = await get_current_user_ws(token, db)
    if not user:
        logger.warning(f"Unauthorized WebSocket access attempt for session {session_id}.")
        await websocket.close(code=1008, reason="Invalid authentication token")
        return

    try:
        session_uuid = UUID(session_id)
    except ValueError:
        logger.warning(f"Invalid session UUID on WebSocket: {session_id}")
        await websocket.close(code=1008, reason="Invalid session ID")
        return

    # Verify session ownership
    session = db.query(ChatSession).filter(ChatSession.id == session_uuid, ChatSession.user_id == user.id).first()
    if not session:
        logger.warning(f"Forbidden WebSocket session access for user {user.email} and session {session_id}.")
        await websocket.close(code=1008, reason="Session not found or access denied")
        return

    ws_connected = True

    async def safe_send(payload: dict) -> bool:
        nonlocal ws_connected
        if not ws_connected:
            return False
        try:
            await websocket.send_json(payload)
            return True
        except Exception as e:
            logger.debug(f"Failed to send JSON over WebSocket: {e}")
            ws_connected = False
            return False

    session_lock = _get_session_lock(str(session.id))

    try:
        while True:
            data = await websocket.receive_text()
            try:
                payload = json.loads(data)
                if not isinstance(payload, dict):
                    if not await safe_send({"type": "error", "message": "Invalid JSON payload"}):
                        break
                    continue

                raw_question = payload.get("question")
                if not isinstance(raw_question, str) or not raw_question.strip():
                    if not await safe_send({"type": "error", "message": "Message cannot be empty"}):
                        break
                    continue
                question = raw_question.strip()

                raw_domain = payload.get("domain")
                preferred_domain = raw_domain.strip() if isinstance(raw_domain, str) else ""

                raw_selected_doc = payload.get("selected_doc")
                selected_doc = raw_selected_doc.strip() if isinstance(raw_selected_doc, str) else ""
                if not selected_doc:
                    selected_doc = None
            except json.JSONDecodeError:
                if not await safe_send({"type": "error", "message": "Invalid JSON format"}):
                    break
                continue

            async with session_lock:
                # Save user prompt
                user_msg = Message(session_id=session.id, role="user", content=question)
                db.add(user_msg)
                db.commit()

                # Retrieve prior session context
                messages = db.query(Message).filter(Message.session_id == session.id).order_by(Message.created_at).all()
                chat_history = []

                # Format to user-agent pairs
                current_user_msg = None
                for msg in messages:
                    if msg.role == "user":
                        current_user_msg = msg.content
                    elif msg.role == "agent" and current_user_msg is not None:
                        chat_history.append({"user": current_user_msg, "agent": msg.content})
                        current_user_msg = None

                # H-13: Refresh user profile to honor latest /settings/config preferences
                db.refresh(user)
                user_prefs = (user.profile.preferences or {}) if (user and user.profile) else {}
                strict_offline = bool(user_prefs.get("strict_offline_mode", False))
                ollama_model = user_prefs.get("ollama_model")
                temperature = user_prefs.get("temperature")
                max_tokens = user_prefs.get("max_tokens")

                inputs = {
                    "question": question,
                    "original_question": None,
                    "chat_history": chat_history,
                    "preferred_domain": preferred_domain,
                    "use_tavily": not strict_offline,
                    "export_to_workspace": not strict_offline,
                    "expert_required": not strict_offline,
                    "python_repl": True,
                    "web_fallback": not strict_offline,
                    "documents": [],
                    "generation": "",
                    "structured_data": None,
                    "selected_doc": selected_doc,
                    "strict_offline_mode": strict_offline,
                }

                config = {
                    "configurable": {
                        "thread_id": str(session.id),
                        "llm_model": ollama_model,
                        "temperature": temperature,
                        "max_tokens": max_tokens,
                    },
                    "recursion_limit": 10,
                }

                await safe_send({"type": "status", "message": "Agent processing started..."})

                # C-06: Run synchronous LangGraph stream in a background thread pushing
                # updates into an asyncio.Queue via call_soon_threadsafe so FastAPI's
                # event loop NEVER blocks!
                loop = asyncio.get_running_loop()
                event_queue: asyncio.Queue = asyncio.Queue()

                def _run_graph_stream() -> None:
                    try:
                        for ev in agent_app.stream(inputs, config=config, stream_mode="updates"):
                            loop.call_soon_threadsafe(event_queue.put_nowait, ("event", ev))
                    except Exception as exc:
                        loop.call_soon_threadsafe(event_queue.put_nowait, ("error", exc))
                    finally:
                        loop.call_soon_threadsafe(event_queue.put_nowait, ("done", None))

                worker_fut = loop.run_in_executor(None, _run_graph_stream)

                state: Dict[str, Any] = {}
                stream_error: Optional[Exception] = None
                try:
                    while True:
                        kind, item = await event_queue.get()
                        if kind == "done":
                            break
                        if kind == "error":
                            stream_error = item
                            break
                        if isinstance(item, dict):
                            for node_name, node_state in item.items():
                                logger.info(f"LangGraph executed node: {node_name}")
                                # C-09: Always update state independent of safe_send
                                if node_state is not None:
                                    state.update(node_state)
                                await safe_send({
                                    "type": "node_update",
                                    "node": node_name,
                                    "message": f"Completed node: {node_name}",
                                })
                finally:
                    try:
                        await worker_fut
                    except Exception:
                        pass

                if stream_error is not None:
                    logger.error(f"Error during LangGraph streaming: {stream_error}", exc_info=True)
                    await safe_send({"type": "error", "message": f"Error during processing: {str(stream_error)}"})
                    if not ws_connected:
                        break
                    continue

                final_state = state
                raw_generation = final_state.get("generation")
                generation = raw_generation.strip() if isinstance(raw_generation, str) else ""

                # C-09: Never persist bogus "No answer generated." to Postgres when generation is empty
                if not generation:
                    logger.warning(f"Empty generation for session {session.id}; skipping DB persistence.")
                    await safe_send({"type": "error", "message": "Unable to generate a response. Please try again."})
                    if not ws_connected:
                        break
                    continue

                export_links = final_state.get("export_links") or {}
                original_question = final_state.get("original_question")
                corrected_question = final_state.get("question") if original_question else None
                citations = final_state.get("citations") or extract_citations_from_documents(
                    final_state.get("documents", []),
                    domain=final_state.get("domain") or preferred_domain or "it",
                )
                flags = {
                    "expert_required": final_state.get("expert_required"),
                    "python_repl": final_state.get("python_repl"),
                    "web_fallback": final_state.get("web_fallback"),
                    "export_to_workspace": final_state.get("export_to_workspace"),
                    "citations": citations,
                }

                # Save valid generated agent response
                agent_msg = Message(
                    session_id=session.id,
                    role="agent",
                    content=generation,
                    export_links=export_links,
                    flags=flags,
                )
                db.add(agent_msg)

                is_first_message = session.title in ["New Conversation", "New Chat"]

                db.commit()
                db.refresh(agent_msg)

                sent = await safe_send({
                    "type": "final_answer",
                    "id": str(agent_msg.id),
                    "content": generation,
                    "export_links": export_links,
                    "flags": flags,
                    "citations": citations,
                    "original_question": original_question,
                    "corrected_question": corrected_question,
                })

                # H-12: Generate title off the event loop and push live `title_updated` WS event
                if is_first_message:
                    from backend.database import get_db as _get_db_factory

                    async def _update_title_bg(q: str, ans: str, sess_id: UUID, model_name: Optional[str]) -> None:
                        try:
                            title = await asyncio.to_thread(generate_chat_summary, q, ans, model_name)
                            bg_db = next(_get_db_factory())
                            updated_title = None
                            try:
                                from backend.models import ChatSession as _CS
                                bg_sess = bg_db.query(_CS).filter(_CS.id == sess_id).first()
                                if bg_sess and bg_sess.title in ["New Conversation", "New Chat"]:
                                    bg_sess.title = title
                                    bg_db.add(bg_sess)
                                    bg_db.commit()
                                    updated_title = title
                            finally:
                                bg_db.close()

                            if updated_title and ws_connected:
                                await safe_send({
                                    "type": "title_updated",
                                    "session_id": str(sess_id),
                                    "title": updated_title,
                                })
                        except Exception as _e:
                            logger.error(f"Background title generation failed: {_e}")

                    asyncio.create_task(_update_title_bg(question, generation, session.id, ollama_model))

                if not sent:
                    break

    except WebSocketDisconnect:
        ws_connected = False
        logger.info(f"Client disconnected from session: {session_id}")


@router.post("/messages/{message_id}/export")
def export_message(
    message_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """Trigger manual export of a specific assistant response.

    Args:
        message_id: Message UUID.
        current_user: Logged-in User.
        db: Database session.

    Returns:
        Export URLs dictionary.
    """
    msg = db.query(Message).filter(Message.id == message_id).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
        
    session = db.query(ChatSession).filter(ChatSession.id == msg.session_id, ChatSession.user_id == current_user.id).first()
    if not session:
        raise HTTPException(status_code=403, detail="Not authorized to access this message")
        
    if msg.role != "agent":
        raise HTTPException(status_code=400, detail="Only agent responses can be exported")
        
    preceding_user_msg = db.query(Message).filter(
        Message.session_id == msg.session_id,
        Message.created_at < msg.created_at,
        Message.role == "user"
    ).order_by(Message.created_at.desc()).first()
    
    question = preceding_user_msg.content if preceding_user_msg else "Scientific Query"
    generation = msg.content
    
    from tools.mermaid_renderer import render_mermaid_to_image
    from tools.google_workspace import export_to_google_docs, export_to_google_sheets, upload_image_to_drive, _get_google_credentials
    
    # H-08: Never hang on interactive OAuth in HTTP handler; never swallow HTTPException
    try:
        creds = _get_google_credentials(allow_interactive=False)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=400,
            detail=f"Authentication Credentials Error: {str(e)}"
        )

    if not creds:
        raise HTTPException(
            status_code=400,
            detail="Google Workspace OAuth token is missing or expired. Please configure a valid token.json before exporting."
        )

    try:
        image_urls = []
        mermaid_blocks = list(set(re.findall(r"```mermaid\s*(.*?)\s*```", generation, re.DOTALL)))
        for mmd_code in mermaid_blocks:
            image_path = render_mermaid_to_image(mmd_code.strip())
            if image_path:
                drive_url = upload_image_to_drive(image_path, allow_interactive=False)
                if drive_url:
                    image_urls.append(drive_url)
                if os.path.exists(image_path):
                    try:
                        os.remove(image_path)
                    except Exception:
                        pass

        def generate_short_title_helper(text: str, prefix: str = "doc") -> str:
            clean = re.sub(r'[^\w\s-]', '', text).strip()
            words = clean.split()
            title_words = words[:5]
            return f"SIS_{prefix.upper()}_" + "_".join(title_words)
            
        doc_title = generate_short_title_helper(question, "docs")
        clean_content = re.sub(r"```mermaid\s*(.*?)\s*```", "", generation, flags=re.DOTALL).strip()
        
        doc_content = f"QUESTION:\n{question}\n\n"
        if clean_content:
            doc_content += f"ANSWER:\n{clean_content}\n"
        else:
            doc_content += "ANSWER:\n(Please refer to the diagram below)\n"
            
        doc_result = export_to_google_docs(title=doc_title, content=doc_content, image_urls=image_urls, allow_interactive=False)
        if "Error" in doc_result or "Credentials" in doc_result:
            raise HTTPException(status_code=502, detail=doc_result)
        
        sheet_title = generate_short_title_helper(question, "sheets")
        clean_generation = re.sub(r"```mermaid\s*(.*?)\s*```", "[Diagram Rendered in Doc]", generation, flags=re.DOTALL).strip()
        
        sheet_data = [
            ["Field", "Value"],
            ["Question", question],
            ["Answer", clean_generation],
            ["Status", "Completed"]
        ]
        sheet_result = export_to_google_sheets(title=sheet_title, data=sheet_data, allow_interactive=False)
        if "Error" in sheet_result or "Credentials" in sheet_result:
            raise HTTPException(status_code=502, detail=sheet_result)
        
        export_links = {"docs": None, "sheets": None}
        doc_match = re.search(r"https?://\S+", doc_result)
        if doc_match:
            export_links["docs"] = doc_match.group(0).rstrip(".")
        sheet_match = re.search(r"https?://\S+", sheet_result)
        if sheet_match:
            export_links["sheets"] = sheet_match.group(0).rstrip(".")
            
        msg.export_links = export_links
        db.add(msg)
        db.commit()
        db.refresh(msg)
        
        return {"export_links": export_links}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Google Workspace export failed: {str(e)}"
        )
