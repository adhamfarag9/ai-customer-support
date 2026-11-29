"""Optional OpenAI-compatible generator. Falls back silently when unavailable."""

from __future__ import annotations

from dataclasses import dataclass

import httpx

from . import config

SYSTEM_PROMPT = """أنت مساعد خدمة عملاء محترف لمتجر «{brand}». قواعد صارمة:
1. أجب بالعربية بأسلوب مهني ودي ومختصر (من جملة إلى 6 جمل).
2. استخدم المعلومات الموجودة في «السياق» فقط. لا تخترع أرقاماً أو سياسات أو مواعيد.
3. إن لم يحتوِ السياق على إجابة واضحة، قل حرفياً: «لا أملك معلومات كافية لتأكيد ذلك وسأحوّل طلبك إلى فريق مختص.»
4. اذكر اسم المقالة أو القسم الذي استندت إليه بين قوسين في نهاية الإجابة.
5. لا تذكر أنك تقرأ سياقاً مرفقاً أو أنك نموذج ذكاء اصطناعي."""


@dataclass
class LLMResult:
    text: str | None
    error: str | None = None


def build_context(results) -> str:
    blocks = []
    for result in results:
        chunk = result.chunk
        blocks.append(
            f"### المصدر: {chunk.title} — {chunk.section}\n{chunk.text}"
        )
    return "\n\n".join(blocks)


async def generate_answer(message: str, context: str) -> LLMResult:
    if not config.LLM_API_KEY:
        return LLMResult(None, "no_api_key")

    payload = {
        "model": config.LLM_MODEL,
        "temperature": 0.2,
        "max_tokens": 500,
        "messages": [
            {
                "role": "system",
                "content": SYSTEM_PROMPT.format(brand=config.BRAND_NAME),
            },
            {
                "role": "user",
                "content": f"سؤال العميل:\n{message}\n\nالسياق:\n{context}",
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
