"""FastAPI application: chat API, metrics API, and the static demo UI."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

from . import config
from .engine import SupportEngine
from .knowledge import load_chunks, summarize_knowledge
from .metrics import MetricsStore
from .models import (
    ChatRequest,
    ChatResponse,
    FeedbackRequest,
    FeedbackResponse,
)
from .retrieval import BM25Index

chunks = load_chunks(config.KNOWLEDGE_DIR)
index = BM25Index(chunks)
store = MetricsStore(config.DATA_DIR / "metrics.json")
engine = SupportEngine(index, store)

app = FastAPI(
    title="AI Customer Support",
    description="Grounded support agent with sources, confidence scoring and human handoff.",
    version="1.0.0",
)


@app.get("/api/health", tags=["system"])
def health() -> dict:
    return {
        "status": "ok",
        "documents": len({chunk.doc for chunk in chunks}),
        "chunks": len(chunks),
        "llm_mode": "enabled" if config.LLM_API_KEY else "offline-demo",
        "brand": config.BRAND_NAME,
    }


@app.get("/health", include_in_schema=False, tags=["system"])
def health_probe() -> dict:
    """Alias used by uptime monitors and local preview health checks."""
    return health()


_FAVICON_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
    '<rect width="64" height="64" rx="16" fill="#2563eb"/>'
    '<text x="50%" y="55%" text-anchor="middle" font-family="Arial" '
    'font-size="34" font-weight="700" fill="white">N</text>'
    "</svg>"
)


@app.get("/favicon.ico", include_in_schema=False)
def favicon() -> Response:
    return Response(content=_FAVICON_SVG, media_type="image/svg+xml")


@app.post("/api/chat", response_model=ChatResponse, tags=["chat"])
async def chat(request: ChatRequest) -> ChatResponse:
    return ChatResponse(**await engine.handle(request.message, request.session_id))


@app.post("/api/feedback", response_model=FeedbackResponse, tags=["chat"])
def feedback(request: FeedbackRequest) -> FeedbackResponse:
    ok = store.add_feedback(request.message_id, request.rating, request.comment)
    if not ok:
        raise HTTPException(status_code=404, detail="message_id not found")
    return FeedbackResponse(ok=True, message="Thanks for your rating")


@app.get("/api/metrics", tags=["analytics"])
def metrics() -> dict:
    return store.snapshot()


@app.get("/api/tickets", tags=["analytics"])
def tickets() -> list[dict]:
    return store.tickets()


@app.get("/api/knowledge", tags=["knowledge"])
def knowledge() -> dict:
    return summarize_knowledge(load_chunks(config.KNOWLEDGE_DIR))


@app.post("/api/knowledge/reload", tags=["knowledge"])
def reload_knowledge() -> dict:
    global chunks, index, engine
    chunks = load_chunks(config.KNOWLEDGE_DIR)
    index = BM25Index(chunks)
    engine = SupportEngine(index, store)
    return {"reloaded": True, "chunks": len(chunks)}


app.mount("/", StaticFiles(directory=config.STATIC_DIR, html=True), name="ui")
