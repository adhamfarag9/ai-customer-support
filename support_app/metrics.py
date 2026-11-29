"""Small persistent store for conversations, feedback and escalation tickets."""

from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any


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
            self.state["messages"] = self.state["messages"][-500:]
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

    def create_ticket(
        self, message: str, department: str, confidence: float, sources: list[dict]
    ) -> str:
        with self.lock:
            ticket_id = "T-" + datetime.now().strftime("%Y%m%d") + "-" + uuid.uuid4().hex[:4].upper()
            self.state["tickets"][ticket_id] = {
                "id": ticket_id,
                "message": message,
                "department": department,
                "confidence": round(confidence, 3),
                "suggested_sources": [s["doc"] for s in sources],
                "status": "open",
                "created_at": datetime.now().isoformat(timespec="seconds"),
            }
            self._save()
            return ticket_id

    def snapshot(self) -> dict[str, Any]:
        with self.lock:
            messages = self.state["messages"]
            total = len(messages)
            answered = sum(1 for m in messages if m.get("action") == "answer")
            escalated = sum(1 for m in messages if m.get("action") == "escalate")
            confidences = [m.get("confidence", 0) for m in messages]
            latencies = [m.get("latency_ms", 0) for m in messages]

            ratings = [f["rating"] for f in self.state["feedback"].values()]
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

    def tickets(self) -> list[dict[str, Any]]:
        with self.lock:
            return list(self.state["tickets"].values())[::-1]
