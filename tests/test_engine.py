import asyncio
from pathlib import Path

from support_app import config
from support_app.engine import SupportEngine, department_for
from support_app.knowledge import load_chunks
from support_app.metrics import MetricsStore
from support_app.retrieval import BM25Index

ROOT = Path(__file__).resolve().parents[1]


def make_engine(tmp_path):
    return SupportEngine(
        BM25Index(load_chunks(config.KNOWLEDGE_DIR)),
        MetricsStore(tmp_path / "metrics.json"),
    )


def test_grounded_question_gets_answer_with_sources(tmp_path):
    result = asyncio.run(make_engine(tmp_path).handle("How long can I return an item?"))
    assert result["action"] == "answer"
    assert result["sources"]
    assert result["sources"][0]["doc"] == "returns-and-refunds"
    assert "14" in result["answer"]


def test_unknown_question_escalates_with_ticket(tmp_path):
    result = asyncio.run(make_engine(tmp_path).handle("What is the capital of France?"))
    assert result["action"] == "escalate"
    assert result["ticket_id"]
    assert result["department"] == "General Support"


def test_question_routes_to_the_right_department():
    assert department_for("My package is late, where is it?") == "Shipping & Delivery"
    assert department_for("I need a refund for a damaged item") == "Returns & Refunds"
    assert department_for("What is the weather in Paris?") == "General Support"
