import pytest
from fastapi.testclient import TestClient

from support_app import main
from support_app.engine import SupportEngine
from support_app.metrics import MetricsStore


@pytest.fixture()
def client(tmp_path, monkeypatch):
    store = MetricsStore(tmp_path / "metrics.json")
    monkeypatch.setattr(main, "store", store)
    monkeypatch.setattr(main, "engine", SupportEngine(main.index, store))
    return TestClient(main.app)


def test_health(client):
    data = client.get("/api/health").json()
    assert data["status"] == "ok"
    assert data["documents"] >= 5
    assert data["chunks"] > 5


def test_health_probe_alias(client):
    assert client.get("/health").json()["status"] == "ok"


def test_chat_endpoint_returns_citations(client):
    data = client.post("/api/chat", json={"message": "How long can I return an item?"}).json()
    assert data["action"] == "answer"
    assert data["sources"][0]["title"]
    assert data["message_id"]
    assert data["latency_ms"] >= 0


def test_feedback_and_metrics(client):
    chat = client.post("/api/chat", json={"message": "How do I enable two-factor authentication?"}).json()
    response = client.post(
        "/api/feedback", json={"message_id": chat["message_id"], "rating": 5}
    )
    assert response.status_code == 200
    assert client.post(
        "/api/feedback", json={"message_id": "missing", "rating": 5}
    ).status_code == 404

    metrics = client.get("/api/metrics").json()
    assert metrics["total_conversations"] == 1
    assert metrics["csat"] == 100.0


def test_escalation_creates_ticket(client):
    chat = client.post("/api/chat", json={"message": "What is the capital of France?"}).json()
    assert chat["action"] == "escalate"
    assert chat["ticket_id"]
    tickets = client.get("/api/tickets").json()
    assert tickets[0]["id"] == chat["ticket_id"]


def test_knowledge_endpoints(client):
    knowledge = client.get("/api/knowledge").json()
    assert knowledge["total_chunks"] > 5
    reloaded = client.post("/api/knowledge/reload").json()
    assert reloaded["reloaded"] is True
