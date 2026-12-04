"""Request/response schemas for the public API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: str | None = None


class Source(BaseModel):
    doc: str
    title: str
    section: str
    excerpt: str


class ChatResponse(BaseModel):
    message_id: str
    session_id: str
    answer: str
    sources: list[Source]
    confidence: float
    action: Literal["answer", "escalate"]
    ticket_id: str | None = None
    department: str | None = None
    mode: str
    latency_ms: int
    suggestions: list[str] = []


class FeedbackRequest(BaseModel):
    message_id: str
    rating: int = Field(ge=1, le=5)
    comment: str | None = None


class FeedbackResponse(BaseModel):
    ok: bool
    message: str


class TicketUpdate(BaseModel):
    status: Literal["open", "in_progress", "resolved"]
