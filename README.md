# AI Customer Support — grounded answers, citations & smart handoff

A portfolio-ready support agent. A customer asks a question; the agent returns an **answer linked to a source from the knowledge base**, shows a **confidence score**, and — when no reliable answer exists — **creates a ticket and routes the request to the right team**. Live analytics included.

> English-first by design. It runs immediately **without an API key** in demo mode (answers extracted from the documents). Add an OpenAI-compatible key and it switches to generative answers using the same sources and the same handoff logic. If the key fails, it silently falls back. Arabic queries still work through the synonym layer.
>
> Be precise when pitching to a client: demo mode is **classical retrieval (BM25) + extractive answers**, not a language model. The generative AI part is LLM mode. Both modes share citations, confidence scoring and human handoff.

---

## Why a client should care

| Client problem | What this project does |
|---|---|
| Generic replies unrelated to their business | RAG over their own markdown docs, with article and section cited in the reply |
| Fear of AI hallucinations | Confidence score + refusal when retrieval is weak |
| Lost customer requests | Automatic handoff to the right team + ticket reference + ticket log |
| No way to measure value | CSAT, direct-resolution rate, and response-time dashboard |
| Hard to evaluate | English RTL-free demo UI, 6 ready examples, and `/docs` for the API |

---

## Quick start

```powershell
# from inside this folder
pip install -r requirements.txt
.\run.ps1
```

Or from `cmd`: `run.bat`. Open <http://127.0.0.1:8000> for the chat UI and <http://127.0.0.1:8000/docs> for the API.

### Enable generative mode (optional)

```powershell
copy .env.example .env
```

```env
LLM_API_KEY=your-key
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
```

`OpenRouter`, `Groq`, and `Together` also work — just change `LLM_BASE_URL` and `LLM_MODEL`. A bad key or a network failure falls back to extracted answers instead of crashing.

---

## Architecture

```mermaid
flowchart LR
    A[Customer question] --> B[Lowercase + punctuation + light stemming + synonyms]
    B --> C[BM25 over markdown chunks]
    C --> D{Confidence >= 0.42?}
    D -->|Yes| E[Optional LLM or extractive answer]
    D -->|No| F[Ticket + team routing]
    E --> G[Answer + sources + confidence]
    F --> G
    G --> H[CSAT + live metrics]
```

### Files worth reading

| File | Role |
|---|---|
| `support_app/retrieval.py` | Normalization, English/Arabic synonyms, BM25 from scratch (no sklearn) |
| `support_app/knowledge.py` | Splits markdown into citable chunks with section titles |
| `support_app/engine.py` | Confidence scoring, answer/handoff decision, extractive answer |
| `support_app/llm.py` | OpenAI-compatible client with silent fallback |
| `support_app/metrics.py` | Persists conversations, ratings, and tickets to `data/metrics.json` |
| `support_app/main.py` | API endpoints + static UI |
| `static/` | Chat UI + analytics + knowledge manager (no CDN, no external assets) |

---

## API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Status, document count, LLM mode |
| `POST` | `/api/chat` | `{message, session_id}` → answer, sources, confidence, action |
| `POST` | `/api/feedback` | `{message_id, rating, comment}` updates CSAT |
| `GET` | `/api/metrics` | Resolution rate, handoffs, CSAT, avg confidence and latency |
| `GET` | `/api/tickets` | Tickets created by handoffs |
| `GET` | `/api/knowledge` | Documents and chunk counts |
| `POST` | `/api/knowledge/reload` | Re-index after editing the markdown files |

Example:

```bash
curl -X POST http://127.0.0.1:8000/api/chat \
  -H "Content-Type: application/json" \
  -d "{\"message\":\"How long do returns take?\"}"
```

---

## Evaluation

```bash
python scripts/evaluate.py
python -m pytest -q
```

Results saved in [`demo/eval_results.json`](demo/eval_results.json):

- **Top-1 source accuracy: 100%** over 14 English questions.
- **Answer/handoff decision accuracy: 100%**.
- Out-of-scope questions become tickets instead of invented answers.

> Numbers come from demo mode (no API key). Re-run after enabling an LLM if you want to compare.

---

## Customize for a client

1. Replace `knowledge/*.md` with the client's policies. Same shape: frontmatter with `title` and `keywords`, then `##` sections.
2. Set `BRAND_NAME` and `SUPPORT_EMAIL` in `.env`.
3. Add domain terms to `SYNONYMS` in `support_app/retrieval.py`.
4. Click "Re-index" in the UI or call `POST /api/knowledge/reload`.
5. Replace `tests/eval_set.json` with real questions from their domain and re-run `python scripts/evaluate.py`.

That turns this into a **service template** you can pitch on LinkedIn as: *"I'll build you a support agent that reads your knowledge, not a generic chatbot."*

---

## Deploy (Render example)

- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn support_app.main:app --host 0.0.0.0 --port $PORT`
- **Environment Variables:** `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `BRAND_NAME`, `SUPPORT_EMAIL`

Put the live URL in the first comment of your LinkedIn post for extra reach. A ready-to-post draft is in [`linkedin-post.md`](linkedin-post.md).

---

## Production notes

- Storage is in-memory plus a JSON file, good for a demo. In production swap `MetricsStore` for a database and keep sessions in Redis.
- Add rate limiting and auth to `/api/chat` before opening it to the public.
- For a large corpus, replace BM25 with embeddings + a vector DB while keeping the same `search()` interface.
