"""RAG orchestration: retrieve, score confidence, answer or escalate."""

from __future__ import annotations

import re
import time
import uuid
from datetime import datetime
from typing import Any

from . import config
from .llm import build_context, generate_answer
from .metrics import MetricsStore
from .retrieval import SYNONYMS, BM25Index, SearchResult, expand_query, normalize

DEPARTMENTS: tuple[tuple[str, tuple[str, ...]], ...] = (
    (
        "Shipping & Delivery",
        ("shipping", "delivery", "order", "arrive", "arrival", "track", "tracking", "ship", "package", "parcel", "late", "delay", "شحن", "توصيل"),
    ),
    (
        "Returns & Refunds",
        ("return", "refund", "exchange", "send", "back", "refunded", "ارجاع", "استرداد"),
    ),
    (
        "Billing & Subscriptions",
        ("price", "pricing", "invoice", "payment", "subscription", "plan", "coupon", "charge", "سعر", "دفع"),
    ),
    (
        "Account & Security",
        ("password", "login", "account", "security", "privacy", "delete", "باسورد", "دخول"),
    ),
)


def department_for(message: str) -> str:
    tokens = set(normalize(message))
    for department, keywords in DEPARTMENTS:
        if tokens & set(keywords):
            return department
    return "General Support"


def _sources(results: list[SearchResult]) -> list[dict[str, str]]:
    return [
        {
            "doc": result.chunk.doc,
            "title": result.chunk.title,
            "section": result.chunk.section,
            "excerpt": result.chunk.text[:240],
        }
        for result in results
    ]


def _extractive_answer(message: str, results: list[SearchResult]) -> str:
    """Deterministic grounded answer for the no-API-key demo mode."""
    _, weighted = expand_query(message)
    weights = dict(weighted)
    lowered = message.lower()
    wants_number = any(
        word in lowered
        for word in ("how much", "how long", "when", "price", "cost", "per month", "how many")
    )

    best_chunk = None
    best_score = -1.0
    best_sentences: list[tuple[float, str]] = []

    # Stay inside the article that won retrieval; otherwise a numeric sentence
    # from an unrelated document can outrank the correct one.
    top_doc = results[0].chunk.doc if results else None

    for result in results[:5]:
        if result.chunk.doc != top_doc:
            continue
        section_bonus = 2.5 * sum(
            weights.get(term, 0.0) for term in normalize(result.chunk.section)
        )
        sentences: list[tuple[float, str]] = []
        for sentence in re.split(r"(?<=[.!؟?])\s+", result.chunk.text):
            sentence = sentence.strip()
            if len(sentence) < 18:
                continue
            term_score = sum(weights.get(term, 0.0) for term in normalize(sentence))
            score = term_score + section_bonus
            if wants_number and term_score > 0 and re.search(r"\d", sentence):
                score += 2.5
            sentences.append((score, sentence))
        total = max((score for score, _ in sentences), default=0.0)
        if total > best_score:
            best_score, best_chunk = total, result.chunk
            best_sentences = sentences

    if not best_chunk:
        return "I don't have enough information to confirm that. I'm routing your request to a specialist."

    best_sentences.sort(key=lambda item: item[0], reverse=True)
    picked: list[str] = []
    for _, sentence in best_sentences[:3]:
        if sentence not in picked:
            picked.append(sentence)
    return " ".join(picked)


class SupportEngine:
    def __init__(self, index: BM25Index, store: MetricsStore):
        self.index = index
        self.store = store

    async def handle(self, message: str, session_id: str | None = None) -> dict[str, Any]:
        started = time.perf_counter()
        session = session_id or str(uuid.uuid4())
        message_id = str(uuid.uuid4())

        results = self.index.search(message, max(config.TOP_K, 5))
        primary, _ = expand_query(message)
        matched = results[0].matched if results else set()
        covered = sum(
            1
            for term in primary
            if term in matched or any(syn in matched for syn in SYNONYMS.get(term, ()))
        )
        coverage = covered / max(1, len(primary)) if primary else 0.0

        top_score = results[0].score if results else 0.0
        second_score = results[1].score if len(results) > 1 else 0.0
        score_signal = top_score / (top_score + 3.0)
        margin_signal = (top_score - second_score) / top_score if top_score > 0 else 0.0
        confidence = 0.45 * score_signal + 0.35 * coverage + 0.20 * margin_signal

        sources = _sources(results[: config.TOP_K])
        department = department_for(message)
        confident = confidence >= config.CONFIDENCE_THRESHOLD and top_score > 0.8

        if confident:
            llm_result = await generate_answer(message, build_context(results[: config.TOP_K]))
            if llm_result.text:
                answer = llm_result.text
                mode = "llm"
            else:
                answer = _extractive_answer(message, results)
                mode = "offline" if llm_result.error == "no_api_key" else "offline-fallback"
            ticket_id = None
            action = "answer"
        else:
            action = "escalate"
            ticket_id = self.store.create_ticket(message, department, confidence, sources)
            answer = (
                f"I couldn't find a reliable answer in {config.BRAND_NAME}'s knowledge base "
                f"for that. I've routed your request to the {department} team and you'll "
                f"hear back at {config.SUPPORT_EMAIL}. Ticket reference: {ticket_id}."
            )
            mode = "routing"

        latency_ms = int((time.perf_counter() - started) * 1000)
        confidence = round(confidence, 3)

        self.store.record(
            {
                "message_id": message_id,
                "session_id": session,
                "message": message,
                "action": action,
                "confidence": confidence,
                "latency_ms": latency_ms,
                "mode": mode,
                "sources": [source["doc"] for source in sources],
                "at": datetime.now().isoformat(timespec="seconds"),
            }
        )

        return {
            "message_id": message_id,
            "session_id": session,
            "answer": answer,
            "sources": sources,
            "confidence": confidence,
            "action": action,
            "ticket_id": ticket_id,
            "department": department if action == "escalate" else None,
            "mode": mode,
            "latency_ms": latency_ms,
        }
