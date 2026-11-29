import asyncio
from pathlib import Path

from support_app import config
from support_app.engine import SupportEngine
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
    result = asyncio.run(make_engine(tmp_path).handle("كم مدة الإرجاع؟"))
    assert result["action"] == "answer"
    assert result["sources"]
    assert result["sources"][0]["doc"] == "returns-and-refunds"
    assert "14" in result["answer"]


def test_unknown_question_escalates_with_ticket(tmp_path):
    result = asyncio.run(make_engine(tmp_path).handle("ما هي عاصمة فرنسا؟"))
    assert result["action"] == "escalate"
    assert result["ticket_id"]
    assert "الدعم العام" in result["department"]


def test_escalation_routes_to_the_right_department(tmp_path):
    result = asyncio.run(make_engine(tmp_path).handle("هل تبيعون قطع غيار للطائرات؟"))
    assert result["action"] == "escalate"
    assert result["department"]
