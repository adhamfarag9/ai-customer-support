"""Proof that the generative path exists and stays grounded in retrieved context."""

import asyncio
import json

import httpx

from support_app import config, llm


CONTEXT = "### Source: Returns and Refunds Policy — Return window\n14 days from delivery."


def test_no_key_returns_explicit_fallback(monkeypatch):
    monkeypatch.setattr(config, "LLM_API_KEY", "")
    result = asyncio.run(llm.generate_answer("How long do returns take?", CONTEXT))
    assert result.text is None
    assert result.error == "no_api_key"


def test_llm_generates_grounded_answer(monkeypatch):
    real_client = httpx.AsyncClient
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["payload"] = json.loads(request.content)
        seen["auth"] = request.headers.get("authorization")
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": "You can return items within 14 days of delivery. (Return window)"
                        }
                    }
                ]
            },
        )

    def fake_client(*args, **kwargs):
        kwargs.pop("timeout", None)
        return real_client(transport=httpx.MockTransport(handler), timeout=5)

    monkeypatch.setattr(config, "LLM_API_KEY", "test-key")
    monkeypatch.setattr(config, "LLM_BASE_URL", "https://api.openai.com/v1")
    monkeypatch.setattr(config, "LLM_MODEL", "gpt-4o-mini")
    monkeypatch.setattr(llm.httpx, "AsyncClient", fake_client)

    result = asyncio.run(llm.generate_answer("How long do returns take?", CONTEXT))

    assert result.error is None
    assert "14 days" in result.text
    assert seen["path"] == "/v1/chat/completions"
    assert seen["auth"] == "Bearer test-key"
    system = seen["payload"]["messages"][0]["content"]
    assert "professional customer support agent" in system
    assert "Never invent numbers" in system
    user = seen["payload"]["messages"][1]["content"]
    assert CONTEXT in user
    assert "How long do returns take?" in user


def test_llm_failure_returns_error_instead_of_crashing(monkeypatch):
    real_client = httpx.AsyncClient

    def fake_client(*args, **kwargs):
        kwargs.pop("timeout", None)
        return real_client(transport=httpx.MockTransport(lambda r: httpx.Response(401)), timeout=5)

    monkeypatch.setattr(config, "LLM_API_KEY", "bad-key")
    monkeypatch.setattr(llm.httpx, "AsyncClient", fake_client)

    result = asyncio.run(llm.generate_answer("Any question?", CONTEXT))
    assert result.text is None
    assert result.error
