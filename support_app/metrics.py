"""Persistent store for conversations, feedback, tickets and analytics.

The store is intentionally dependency-free: a single JSON document guarded by a
re-entrant lock and written atomically. It is designed for a single-process demo
deployment; swap this class for a database-backed repository in production.
"""

from __future__ import annotations

import copy
import json
import threading
import uuid
from collections import Counter
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any, Iterable

TICKET_STATUSES = ("open", "in_progress", "resolved")

STATUS_LABELS = {
    "open": "Open",
    "in_progress": "In progress",
    "resolved": "Resolved",
}


class MetricsStore:
    def __init__(self, path: Path):
        self.path = path
        self.lock = threading.RLock()
        self.state: dict[str, Any] = {"messages": [], "feedback": {}, "tickets": {}}
        if path.exists():
            try:
                loaded = json.loads(path.read_text(encoding="utf-8"))
                for key in self.state:
                    if key in loaded:
                        self.state[key] = loaded[key]
            except (json.JSONDecodeError, OSError):
                pass

    # ------------------------------------------------------------------
    # Persistence
    # ------------------------------------------------------------------
    def _save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temp = self.path.with_suffix(".tmp")
        temp.write_text(
            json.dumps(self.state, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        temp.replace(self.path)

    def record(self, entry: dict[str, Any]) -> None:
        with self.lock:
            self.state["messages"].append(entry)
            self.state["messages"] = self.state["messages"][-2000:]
            self._save()

    def add_feedback(self, message_id: str, rating: int, comment: str | None) -> bool:
        with self.lock:
            exists = any(m["message_id"] == message_id for m in self.state["messages"])
            if not exists:
                return False
            self.state["feedback"][message_id] = {
                "rating": rating,
                "comment": comment or "",
                "at": datetime.now().isoformat(timespec="seconds"),
            }
            self._save()
            return True

    def replace_state(self, state: dict[str, Any]) -> None:
        """Replace the whole workspace state (used by the demo seeder)."""
        with self.lock:
            self.state = {
                "messages": list(state.get("messages", [])),
                "feedback": dict(state.get("feedback", {})),
                "tickets": dict(state.get("tickets", {})),
            }
            self._save()

    def reset(self) -> None:
        self.replace_state({"messages": [], "feedback": {}, "tickets": {}})

    # ------------------------------------------------------------------
    # Tickets
    # ------------------------------------------------------------------
    def create_ticket(
        self,
        message: str,
        department: str,
        confidence: float,
        sources: list[dict],
        session_id: str | None = None,
    ) -> str:
        with self.lock:
            ticket_id = (
                "T-"
                + datetime.now().strftime("%Y%m%d")
                + "-"
                + uuid.uuid4().hex[:4].upper()
            )
            now = datetime.now().isoformat(timespec="seconds")
            self.state["tickets"][ticket_id] = {
                "id": ticket_id,
                "message": message,
                "department": department,
                "confidence": round(confidence, 3),
                "suggested_sources": [s.get("doc") for s in sources],
                "session_id": session_id,
                "status": "open",
                "priority": "high" if confidence < 0.2 else "normal",
                "created_at": now,
                "updated_at": now,
            }
            self._save()
            return ticket_id

    def update_ticket(self, ticket_id: str, status: str) -> dict[str, Any] | None:
        if status not in TICKET_STATUSES:
            raise ValueError(f"Unsupported ticket status: {status}")
        with self.lock:
            ticket = self.state["tickets"].get(ticket_id)
            if not ticket:
                return None
            ticket["status"] = status
            ticket["updated_at"] = datetime.now().isoformat(timespec="seconds")
            self._save()
            return copy.deepcopy(ticket)

    def ticket(self, ticket_id: str) -> dict[str, Any] | None:
        with self.lock:
            ticket = self.state["tickets"].get(ticket_id)
            return copy.deepcopy(ticket) if ticket else None

    def tickets(
        self,
        status: str | None = None,
        department: str | None = None,
        query: str | None = None,
    ) -> list[dict[str, Any]]:
        with self.lock:
            tickets = copy.deepcopy(list(self.state["tickets"].values()))
        if status:
            tickets = [t for t in tickets if t.get("status") == status]
        if department:
            tickets = [t for t in tickets if t.get("department") == department]
        if query:
            needle = query.strip().lower()
            tickets = [
                t
                for t in tickets
                if needle in str(t.get("message", "")).lower()
                or needle in str(t.get("id", "")).lower()
                or needle in str(t.get("department", "")).lower()
            ]
        tickets.sort(key=lambda t: str(t.get("created_at", "")), reverse=True)
        return tickets

    # ------------------------------------------------------------------
    # Conversations
    # ------------------------------------------------------------------
    def _grouped_sessions(self, messages: list[dict[str, Any]]) -> dict[str, list[dict]]:
        sessions: dict[str, list[dict]] = {}
        for message in messages:
            session_id = str(message.get("session_id") or "unassigned")
            sessions.setdefault(session_id, []).append(message)
        for items in sessions.values():
            items.sort(key=lambda m: str(m.get("at", "")))
        return sessions

    def conversations(
        self, limit: int = 100, query: str | None = None, status: str | None = None
    ) -> list[dict[str, Any]]:
        with self.lock:
            messages = copy.deepcopy(self.state["messages"])
            feedback = copy.deepcopy(self.state["feedback"])

        sessions = self._grouped_sessions(messages)
        items: list[dict[str, Any]] = []
        for session_id, entries in sessions.items():
            first = entries[0]
            last = entries[-1]
            handoffs = sum(1 for m in entries if m.get("action") == "escalate")
            answered = sum(1 for m in entries if m.get("action") == "answer")
            ratings = [
                float(feedback[m["message_id"]]["rating"])
                for m in entries
                if m.get("message_id") in feedback
            ]
            status_value = "handoff" if handoffs else "resolved"
            title = str(first.get("message") or "Conversation").strip()
            items.append(
                {
                    "session_id": session_id,
                    "title": title[:120],
                    "preview": str(last.get("answer") or last.get("message") or "")[:180],
                    "status": status_value,
                    "message_count": len(entries),
                    "answered": answered,
                    "handoffs": handoffs,
                    "avg_confidence": round(
                        sum(float(m.get("confidence", 0)) for m in entries)
                        / max(1, len(entries)),
                        2,
                    ),
                    "rating": round(sum(ratings) / len(ratings), 1) if ratings else None,
                    "department": last.get("department") or "General Support",
                    "started_at": first.get("at"),
                    "last_at": last.get("at"),
                }
            )

        if query:
            needle = query.strip().lower()
            items = [
                item
                for item in items
                if needle in item["title"].lower()
                or needle in item["preview"].lower()
                or needle in item["session_id"].lower()
            ]
        if status in ("resolved", "handoff"):
            items = [item for item in items if item["status"] == status]

        items.sort(key=lambda item: str(item["last_at"] or ""), reverse=True)
        return items[: max(1, min(limit, 500))]

    def conversation(self, session_id: str) -> dict[str, Any] | None:
        with self.lock:
            messages = copy.deepcopy(self.state["messages"])
            feedback = copy.deepcopy(self.state["feedback"])
            tickets = copy.deepcopy(list(self.state["tickets"].values()))

        entries = [
            m for m in messages if str(m.get("session_id") or "unassigned") == session_id
        ]
        if not entries:
            return None
        entries.sort(key=lambda m: str(m.get("at", "")))
        for entry in entries:
            item = feedback.get(entry.get("message_id"))
            entry["feedback"] = item
        related = [t for t in tickets if t.get("session_id") == session_id]
        handoffs = sum(1 for m in entries if m.get("action") == "escalate")
        return {
            "session_id": session_id,
            "title": str(entries[0].get("message") or "Conversation")[:120],
            "status": "handoff" if handoffs else "resolved",
            "started_at": entries[0].get("at"),
            "last_at": entries[-1].get("at"),
            "messages": entries,
            "tickets": related,
        }

    # ------------------------------------------------------------------
    # Analytics
    # ------------------------------------------------------------------
    @staticmethod
    def _parse_date(value: str | None) -> date | None:
        if not value:
            return None
        try:
            return datetime.fromisoformat(value).date()
        except (TypeError, ValueError):
            return None

    def analytics(self, days: int = 14) -> dict[str, Any]:
        """Return a client-ready analytics payload for the requested window."""
        days = max(1, min(int(days), 90))
        with self.lock:
            messages = copy.deepcopy(self.state["messages"])
            feedback = copy.deepcopy(self.state["feedback"])
            tickets = copy.deepcopy(list(self.state["tickets"].values()))

        today = date.today()
        start = today - timedelta(days=days - 1)
        window: list[tuple[dict[str, Any], date]] = []
        for message in messages:
            day = self._parse_date(message.get("at"))
            if day and start <= day <= today:
                window.append((message, day))

        def average(values: Iterable[float]) -> float:
            values = list(values)
            return round(sum(values) / len(values), 2) if values else 0.0

        def rate(part: int, whole: int) -> float:
            return round(part / whole * 100, 1) if whole else 0.0

        total = len(window)
        sessions = {m.get("session_id") for m, _ in window if m.get("session_id")}
        answered = sum(1 for m, _ in window if m.get("action") == "answer")
        escalated = sum(1 for m, _ in window if m.get("action") == "escalate")
        confidences = [float(m.get("confidence", 0)) for m, _ in window]
        latencies = [float(m.get("latency_ms", 0)) for m, _ in window]

        ratings: list[float] = []
        for message, _ in window:
            item = feedback.get(message.get("message_id"))
            if item:
                ratings.append(float(item.get("rating", 0)))
        positive = sum(1 for rating in ratings if rating >= 4)

        daily = []
        for offset in range(days):
            day = start + timedelta(days=offset)
            day_messages = [m for m, d in window if d == day]
            day_answered = sum(1 for m in day_messages if m.get("action") == "answer")
            day_escalated = sum(1 for m in day_messages if m.get("action") == "escalate")
            day_feedback = [
                float(feedback[m["message_id"]].get("rating", 0))
                for m in day_messages
                if m.get("message_id") in feedback
            ]
            day_positive = sum(1 for rating in day_feedback if rating >= 4)
            daily.append(
                {
                    "date": day.isoformat(),
                    "label": day.strftime("%b %d"),
                    "conversations": len({m.get("session_id") for m in day_messages}),
                    "total": len(day_messages),
                    "answered": day_answered,
                    "escalated": day_escalated,
                    "csat": rate(day_positive, len(day_feedback)),
                    "avg_confidence": average(
                        [float(m.get("confidence", 0)) for m in day_messages]
                    ),
                    "avg_latency_ms": average(
                        [float(m.get("latency_ms", 0)) for m in day_messages]
                    ),
                }
            )

        departments = Counter(
            m.get("department") or "General Support" for m, _ in window
        )

        question_counter: Counter[str] = Counter()
        question_meta: dict[str, dict[str, Any]] = {}
        for message, _ in window:
            text = str(message.get("message", "")).strip()
            key = text.lower()
            if not key:
                continue
            question_counter[key] += 1
            question_meta.setdefault(
                key,
                {
                    "question": text,
                    "action": message.get("action"),
                    "confidence": float(message.get("confidence", 0)),
                },
            )

        buckets = [
            {"label": "0–20%", "count": 0},
            {"label": "20–40%", "count": 0},
            {"label": "40–60%", "count": 0},
            {"label": "60–80%", "count": 0},
            {"label": "80–100%", "count": 0},
        ]
        for confidence in confidences:
            index = min(4, max(0, int(confidence * 5)))
            buckets[index]["count"] += 1

        status_counts = {status: 0 for status in TICKET_STATUSES}
        for ticket in tickets:
            status = ticket.get("status", "open")
            status_counts[status] = status_counts.get(status, 0) + 1

        return {
            "period": {"days": days, "start": start.isoformat(), "end": today.isoformat()},
            "generated_at": datetime.now().isoformat(timespec="seconds"),
            "total_messages": total,
            "total_conversations": len(sessions),
            "answered": answered,
            "escalated": escalated,
            "resolution_rate": rate(answered, total),
            "escalation_rate": rate(escalated, total),
            "avg_confidence": average(confidences),
            "avg_latency_ms": average(latencies),
            "avg_rating": average(ratings),
            "csat": rate(positive, len(ratings)),
            "feedback_count": len(ratings),
            "ticket_status": status_counts,
            "tickets_total": sum(status_counts.values()),
            "departments": [
                {"name": name, "count": count}
                for name, count in departments.most_common()
            ],
            "confidence_buckets": buckets,
            "top_questions": [
                {
                    **question_meta[key],
                    "count": count,
                }
                for key, count in question_counter.most_common(8)
            ],
            "recent": [
                {
                    **message,
                    "at": message.get("at"),
                }
                for message, _ in window[-8:][::-1]
            ],
            "daily": daily,
        }

    def snapshot(self) -> dict[str, Any]:
        """Compact all-time snapshot kept for backwards compatibility."""
        with self.lock:
            messages = copy.deepcopy(self.state["messages"])
            feedback = copy.deepcopy(self.state["feedback"])
            total = len(messages)
            answered = sum(1 for m in messages if m.get("action") == "answer")
            escalated = sum(1 for m in messages if m.get("action") == "escalate")
            confidences = [m.get("confidence", 0) for m in messages]
            latencies = [m.get("latency_ms", 0) for m in messages]
            ratings = [f["rating"] for f in feedback.values()]
            positive = sum(1 for r in ratings if r >= 4)

            def average(values: list[float]) -> float:
                return round(sum(values) / len(values), 2) if values else 0.0

            return {
                "total_conversations": total,
                "answered": answered,
                "escalated": escalated,
                "resolution_rate": round(answered / total * 100, 1) if total else 0.0,
                "escalation_rate": round(escalated / total * 100, 1) if total else 0.0,
                "avg_confidence": average(confidences),
                "avg_latency_ms": average(latencies),
                "avg_rating": average([float(r) for r in ratings]),
                "csat": round(positive / len(ratings) * 100, 1) if ratings else 0.0,
                "feedback_count": len(ratings),
                "tickets_count": len(self.state["tickets"]),
                "recent": messages[-5:][::-1],
            }

    def export_state(self) -> dict[str, Any]:
        with self.lock:
            return copy.deepcopy(self.state)
