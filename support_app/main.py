"""FastAPI application: chat API, workspace APIs and the static product UI."""

from __future__ import annotations

import csv
import io
import time
from datetime import datetime

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

from . import config, demo_data
from .engine import SupportEngine
from .knowledge import document_detail, load_chunks, summarize_knowledge
from .metrics import STATUS_LABELS, TICKET_STATUSES, MetricsStore
from .models import (
    ChatRequest,
    ChatResponse,
    FeedbackRequest,
    FeedbackResponse,
    TicketUpdate,
)
from .retrieval import BM25Index

chunks = load_chunks(config.KNOWLEDGE_DIR)
index = BM25Index(chunks)
store = MetricsStore(config.DATA_DIR / "metrics.json")
engine = SupportEngine(index, store)
STARTED_AT = time.time()

app = FastAPI(
    title=config.APP_NAME,
    description=(
        "Grounded customer-support agent with citations, confidence scoring, "
        "human handoff, ticket management and analytics."
    ),
    version=config.APP_VERSION,
)


# ----------------------------------------------------------------------
# System
# ----------------------------------------------------------------------
@app.get("/api/health", tags=["system"])
def health() -> dict:
    tickets = store.tickets()
    return {
        "status": "ok",
        "app": config.APP_NAME,
        "version": config.APP_VERSION,
        "brand": config.BRAND_NAME,
        "documents": len({chunk.doc for chunk in chunks}),
        "chunks": len(chunks),
        "llm_mode": "enabled" if config.LLM_API_KEY else "offline-demo",
        "demo_mode": config.DEMO_MODE,
        "uptime_seconds": int(time.time() - STARTED_AT),
        "open_tickets": sum(1 for t in tickets if t.get("status") == "open"),
        "conversations": len(store.conversations(limit=500)),
    }


@app.get("/health", include_in_schema=False, tags=["system"])
def health_probe() -> dict:
    """Alias used by uptime monitors and local preview health checks."""
    return health()


@app.get("/api/settings", tags=["system"])
def settings() -> dict:
    """Expose safe, non-secret configuration for the settings screen."""
    return {
        "app": config.APP_NAME,
        "version": config.APP_VERSION,
        "brand": config.BRAND_NAME,
        "support_email": config.SUPPORT_EMAIL,
        "llm": {
            "enabled": bool(config.LLM_API_KEY),
            "mode": "llm" if config.LLM_API_KEY else "offline-demo",
            "model": config.LLM_MODEL if config.LLM_API_KEY else None,
            "base_url": config.LLM_BASE_URL if config.LLM_API_KEY else None,
            "timeout_seconds": config.LLM_TIMEOUT,
        },
        "retrieval": {
            "top_k": config.TOP_K,
            "confidence_threshold": config.CONFIDENCE_THRESHOLD,
            "ranking": "BM25 (pure Python)",
            "documents": len({chunk.doc for chunk in chunks}),
            "chunks": len(chunks),
        },
        "demo_mode": config.DEMO_MODE,
        "ticket_statuses": [
            {"value": status, "label": STATUS_LABELS[status]}
            for status in TICKET_STATUSES
        ],
    }


_FAVICON_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
    '<rect width="64" height="64" rx="16" fill="#4f46e5"/>'
    '<path d="M18 44V20h7l14 16V20h7v24h-7L25 28v16z" fill="white"/>'
    "</svg>"
)


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> Response:
    return Response(content=_FAVICON_SVG, media_type="image/svg+xml")


# ----------------------------------------------------------------------
# Chat and feedback
# ----------------------------------------------------------------------
@app.post("/api/chat", response_model=ChatResponse, tags=["chat"])
async def chat(request: ChatRequest) -> ChatResponse:
    return ChatResponse(**await engine.handle(request.message, request.session_id))


@app.post("/api/feedback", response_model=FeedbackResponse, tags=["chat"])
def feedback(request: FeedbackRequest) -> FeedbackResponse:
    ok = store.add_feedback(request.message_id, request.rating, request.comment)
    if not ok:
        raise HTTPException(status_code=404, detail="message_id not found")
    return FeedbackResponse(ok=True, message="Thanks for your rating")


# ----------------------------------------------------------------------
# Analytics
# ----------------------------------------------------------------------
@app.get("/api/analytics", tags=["analytics"])
def analytics(days: int = Query(config.ANALYTICS_DAYS, ge=1, le=90)) -> dict:
    return store.analytics(days)


@app.get("/api/metrics", tags=["analytics"])
def metrics() -> dict:
    """All-time snapshot kept for compatibility with the first release."""
    return store.snapshot()


# ----------------------------------------------------------------------
# Conversations
# ----------------------------------------------------------------------
@app.get("/api/conversations", tags=["conversations"])
def conversations(
    limit: int = Query(100, ge=1, le=500),
    q: str | None = None,
    status: str | None = Query(None, pattern="^(resolved|handoff)$"),
) -> list[dict]:
    return store.conversations(limit=limit, query=q, status=status)


@app.get("/api/conversations/{session_id}", tags=["conversations"])
def conversation(session_id: str) -> dict:
    item = store.conversation(session_id)
    if item is None:
        raise HTTPException(status_code=404, detail="conversation not found")
    return item


# ----------------------------------------------------------------------
# Tickets
# ----------------------------------------------------------------------
@app.get("/api/tickets", tags=["tickets"])
def tickets(
    status: str | None = Query(None, pattern="^(open|in_progress|resolved)$"),
    department: str | None = None,
    q: str | None = None,
) -> list[dict]:
    return store.tickets(status=status, department=department, query=q)


@app.patch("/api/tickets/{ticket_id}", tags=["tickets"])
def update_ticket(ticket_id: str, payload: TicketUpdate) -> dict:
    try:
        updated = store.update_ticket(ticket_id, payload.status)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if updated is None:
        raise HTTPException(status_code=404, detail="ticket not found")
    return updated


# ----------------------------------------------------------------------
# Knowledge base
# ----------------------------------------------------------------------
@app.get("/api/knowledge", tags=["knowledge"])
def knowledge() -> dict:
    return summarize_knowledge(load_chunks(config.KNOWLEDGE_DIR))


@app.get("/api/knowledge/{doc}", tags=["knowledge"])
def knowledge_document(doc: str) -> dict:
    detail = document_detail(load_chunks(config.KNOWLEDGE_DIR), doc)
    if detail is None:
        raise HTTPException(status_code=404, detail="document not found")
    return detail


@app.post("/api/knowledge/reload", tags=["knowledge"])
def reload_knowledge() -> dict:
    global chunks, index, engine
    chunks = load_chunks(config.KNOWLEDGE_DIR)
    index = BM25Index(chunks)
    engine = SupportEngine(index, store)
    return {
        "reloaded": True,
        "documents": len({chunk.doc for chunk in chunks}),
        "chunks": len(chunks),
    }


# ----------------------------------------------------------------------
# Exports and demo data
# ----------------------------------------------------------------------
def _csv_response(rows: list[dict], filename: str) -> Response:
    if not rows:
        content = ""
    else:
        buffer = io.StringIO()
        writer = csv.DictWriter(buffer, fieldnames=list(rows[0].keys()))
        writer.writeheader()
        writer.writerows(rows)
        content = buffer.getvalue()
    return Response(
        content="\ufeff" + content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@app.get("/api/export", tags=["analytics"])
def export(kind: str = Query("tickets", pattern="^(tickets|conversations)$")) -> Response:
    stamp = datetime.now().strftime("%Y%m%d")
    if kind == "tickets":
        rows = [
            {
                "id": t.get("id"),
                "status": t.get("status"),
                "department": t.get("department"),
                "question": t.get("message"),
                "confidence": t.get("confidence"),
                "created_at": t.get("created_at"),
                "updated_at": t.get("updated_at"),
            }
            for t in store.tickets()
        ]
        return _csv_response(rows, f"tickets-{stamp}.csv")

    rows = [
        {
            "session_id": c.get("session_id"),
            "status": c.get("status"),
            "department": c.get("department"),
            "title": c.get("title"),
            "messages": c.get("message_count"),
            "avg_confidence": c.get("avg_confidence"),
            "rating": c.get("rating"),
            "started_at": c.get("started_at"),
            "last_at": c.get("last_at"),
        }
        for c in store.conversations(limit=500)
    ]
    return _csv_response(rows, f"conversations-{stamp}.csv")


@app.post("/api/demo/seed", tags=["system"])
def seed_demo(days: int = Query(30, ge=7, le=90)) -> dict:
    if not config.DEMO_MODE:
        raise HTTPException(status_code=403, detail="demo mode is disabled")
    result = demo_data.seed_demo(store, days=days)
    return {"ok": True, **result}


@app.post("/api/demo/reset", tags=["system"])
def reset_demo() -> dict:
    if not config.DEMO_MODE:
        raise HTTPException(status_code=403, detail="demo mode is disabled")
    store.reset()
    return {"ok": True}


app.mount("/", StaticFiles(directory=config.STATIC_DIR, html=True), name="ui")
