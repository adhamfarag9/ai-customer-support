"""Optional OpenAI-compatible generator. Falls back silently when unavailable."""

from __future__ import annotations

from dataclasses import dataclass

import httpx

from . import config

SYSTEM_PROMPT = """You are a professional customer support agent for {brand}. Strict rules:
1. Answer in English, in a professional and friendly tone, in 1 to 6 sentences.
2. Use only the information in the CONTEXT. Never invent numbers, policies, or dates.
3. If the context does not contain a clear answer, say exactly: "I don't have enough information to confirm that. I'm routing your request to a specialist."
4. Cite the article or section you relied on in parentheses at the end of the answer.
5. Never mention the context, retrieval, or that you are an AI model."""


@dataclass
class LLMResult:
    text: str | None
    error: str | None = None


def build_context(results) -> str:
    blocks = []
    for result in results:
        chunk = result.chunk
        blocks.append(f"### Source: {chunk.title} — {chunk.section}\n{chunk.text}")
    return "\n\n".join(blocks)


async def generate_answer(message: str, context: str) -> LLMResult:
    if not config.LLM_API_KEY:
        return LLMResult(None, "no_api_key")

    payload = {
        "model": config.LLM_MODEL,
        "temperature": 0.2,
        "max_tokens": 500,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT.format(brand=config.BRAND_NAME)},
            {
                "role": "user",
                "content": f"Customer question:\n{message}\n\nContext:\n{context}",
            },
        ],
    }
    headers = {
        "Authorization": f"Bearer {config.LLM_API_KEY}",
        "Content-Type": "application/json",
    }

    try:
        async with httpx.AsyncClient(timeout=config.LLM_TIMEOUT) as client:
            response = await client.post(
                f"{config.LLM_BASE_URL}/chat/completions",
                headers=headers,
                json=payload,
            )
            response.raise_for_status()
            data = response.json()
            text = data["choices"][0]["message"]["content"].strip()
            return LLMResult(text or None, None if text else "empty_response")
    except Exception as exc:  # network, auth, quota, schema, ...
        return LLMResult(None, f"{type(exc).__name__}: {exc}")
