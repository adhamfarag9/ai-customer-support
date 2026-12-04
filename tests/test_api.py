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


def test_conversation_history_and_analytics(client):
    for message in ("How long can I return an item?", "How do I track my order?"):
        client.post("/api/chat", json={"message": message, "session_id": "session-1"})

    conversations = client.get("/api/conversations").json()
    assert len(conversations) == 1
    assert conversations[0]["session_id"] == "session-1"
    assert conversations[0]["message_count"] == 2

    detail = client.get("/api/conversations/session-1").json()
    assert len(detail["messages"]) == 2
    assert detail["messages"][0]["answer"]
    assert client.get("/api/conversations/missing").status_code == 404

    analytics = client.get("/api/analytics?days=14").json()
    assert analytics["total_conversations"] == 1
    assert analytics["total_messages"] == 2
    assert len(analytics["daily"]) == 14
    assert analytics["departments"]


def test_ticket_status_update_and_csv_export(client):
    chat = client.post("/api/chat", json={"message": "What is the capital of France?"}).json()
    ticket_id = chat["ticket_id"]
    assert ticket_id

    updated = client.patch(f"/api/tickets/{ticket_id}", json={"status": "resolved"}).json()
    assert updated["status"] == "resolved"
    assert client.patch("/api/tickets/missing", json={"status": "open"}).status_code == 404

    export = client.get("/api/export?kind=tickets")
    assert export.status_code == 200
    assert "text/csv" in export.headers["content-type"]
    assert ticket_id in export.text
    assert "attachment" in export.headers["content-disposition"]

    conversations = client.get("/api/export?kind=conversations")
    assert conversations.status_code == 200


def test_chat_returns_follow_up_suggestions(client):
    data = client.post("/api/chat", json={"message": "How do I reset my password?"}).json()
    assert data["action"] == "answer"
    assert len(data["suggestions"]) == 3


def test_settings_exposes_safe_configuration(client):
    data = client.get("/api/settings").json()
    assert data["brand"] == "Nova Store"
    assert data["retrieval"]["documents"] >= 5
    assert "llm" in data
    assert "ticket_statuses" in data


def test_knowledge_document_detail(client):
    data = client.get("/api/knowledge/returns-and-refunds").json()
    assert data["title"] == "Returns and Refunds Policy"
    assert data["sections"]
    assert client.get("/api/knowledge/missing").status_code == 404


def test_demo_seed_and_reset(client):
    seeded = client.post("/api/demo/seed?days=14").json()
    assert seeded["ok"] is True
    assert seeded["conversations"] > 0
    assert seeded["tickets"] > 0

    analytics = client.get("/api/analytics?days=14").json()
    assert analytics["total_messages"] > 0

    reset = client.post("/api/demo/reset").json()
    assert reset["ok"] is True
    assert client.get("/api/conversations").json() == []
