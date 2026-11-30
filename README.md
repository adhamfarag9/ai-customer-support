<div align="center">

# AI Customer Support

**Grounded answers, visible sources, confidence scoring and automatic human handoff — in a local, portfolio-ready demo.**

[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110%2B-009485?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
![Tests](https://img.shields.io/badge/tests-15%20passed-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)
![PRs](https://img.shields.io/badge/PRs-welcome-orange)


</div>

> **Status: local demo only.** This project runs on `127.0.0.1` for portfolio/demo purposes. It is **not** a hosted service and is **not** ready for commercial production use. No uptime/SLA, security, or compliance guarantees are provided. The "Nova Store" policies in [`knowledge/`](knowledge/) are **fictional sample data**, not real business commitments. See [Production notes](#deployment) and the [roadmap](#roadmap).

---

## The pitch

Most support bots either invent answers or send everyone to a human. This one does neither:

- It retrieves from **the client's own knowledge base**, not from a generic model memory.
- Every answer shows **the article and section it came from**.
- A **confidence score** decides whether to answer or to create a ticket.
- Out-of-scope questions are **routed to the right team** with a ticket reference.
- A live dashboard shows **resolution rate, CSAT, handoffs and latency**.

Built as a portfolio piece that can be re-branded for a real client in under an hour.

| Client problem | What this project delivers |
|---|---|
| "Our bot gives generic answers" | RAG over markdown docs, with citations in each reply |
| "We're afraid of hallucinations" | Confidence threshold + refusal when retrieval is weak |
| "Requests get lost" | Ticket + team routing + ticket log |
| "We can't measure the value" | CSAT, direct-resolution rate and response-time analytics |
| "We need it in our language" | English-first UI; hidden Arabic synonym layer for bilingual customers |

---

## Highlights

- **Zero-key startup.** Runs offline with BM25 retrieval and extractive answers.
- **Optional LLM mode.** Drop in an OpenAI-compatible key and answers become generative — same sources, same handoff rules.
- **No heavy ML dependencies.** Retrieval is pure Python (`bm25` from scratch); no sklearn, no vector DB required to demo.
- **Self-contained UI.** Vanilla HTML/CSS/JS — no CDN, no build step, no framework lock-in.
- **Evaluated.** 14 English questions, 100% top-1 source accuracy and 100% answer/handoff accuracy.
- **Tested.** 15 tests covering retrieval, engine decisions, API, LLM path and failure fallback.

---

## Screenshots

Captured from a **local demo run** on `127.0.0.1` — not from a hosted service.

![Nova Store AI Support — demo screenshot 1](assets/screenshots/Screenshot%202026-11-30%20013228.png)

![Nova Store AI Support — demo screenshot 2](assets/screenshots/Screenshot%202026-11-30%20013235.png)

![Nova Store AI Support — demo screenshot 3](assets/screenshots/Screenshot%202026-11-30%20013246.png)

---

## Quick start

```powershell
git clone https://github.com/adhamfarag9/ai-customer-support.git
cd ai-customer-support

python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

.\run.ps1
```

Open:

| URL | What it is |
|---|---|
| <http://127.0.0.1:8000> | Chat UI + Analytics + Knowledge Base |
| <http://127.0.0.1:8000/docs> | Interactive Swagger API |
| <http://127.0.0.1:8000/health> | Health probe |

Try one of the suggested chips, e.g. **"How long do returns take?"**

<details>
<summary><strong>Example response</strong></summary>

```json
{
  "answer": "Any unused item in its original condition can be returned within 14 days of delivery. After that window, a return cannot be started from the customer account...",
  "sources": [
    {
      "doc": "returns-and-refunds",
      "title": "Returns and Refunds Policy",
      "section": "Return window",
      "excerpt": "Any unused item in its original condition can be returned within 14 days..."
    }
  ],
  "confidence": 0.702,
  "action": "answer",
  "mode": "offline",
  "latency_ms": 6
}

```

</details>

---

## Demo mode vs LLM mode

Be precise when presenting this project: the two modes are genuinely different.

| | Demo mode (default) | LLM mode |
|---|---|---|
| Requires key | No | Yes |
| How answers are made | BM25 ranking + extractive sentences | OpenAI-compatible model, grounded in retrieved context |
| Citations | Yes | Yes |
| Confidence + handoff | Yes | Yes |
| Honest label | `demo mode: answers extracted from documents` | `LLM connected` |
| `mode` field | `offline` | `llm` |

Enable LLM mode:

```powershell
copy .env.example .env
```

```env
LLM_API_KEY=your-key
LLM_BASE_URL=https://api.openai.com/v1
LLM_MODEL=gpt-4o-mini
```

Restart the app. OpenAI, OpenRouter, Groq and Together all work — change `LLM_BASE_URL` and `LLM_MODEL`. A bad key or a network failure falls back to extracted answers instead of crashing.

> Suggested client-facing wording: *"A grounded support agent that reads your documents, cites sources, and hands off when unsure. It runs in a zero-key demo mode and switches to a live LLM as soon as a key is added."*

---

## How it works

```mermaid
flowchart LR
    Q[Customer question] --> N[Normalize + light stemming + synonyms]
    N --> B[BM25 over markdown chunks]
    B --> C{Confidence ≥ 0.42?}
    C -->|Yes| L{LLM key present?}
    L -->|Yes| G[LLM answer from context]
    L -->|No| E[Extractive answer]
    C -->|No| T[Ticket + team routing]
    G --> R[Answer + sources + confidence]
    E --> R
    T --> R
    R --> M[CSAT + live metrics]
```

### Retrieval

`support_app/retrieval.py` implements normalization, a curated synonym layer and BM25 ranking from scratch. English is primary; Arabic variants are normalized and matched as a bonus, so bilingual customers still get an English answer.

### Decision

`support_app/engine.py` combines retrieval score, query coverage and the gap between the top two results. Below the threshold, no answer is generated — a ticket is created and the question is routed to Shipping, Returns, Billing, Security, or General Support.

### Persistence

Conversations, ratings and tickets are written to `data/metrics.json`. Swap `MetricsStore` for a database in production.

---

## API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Status, document/chunk counts, LLM mode |
| `GET` | `/health` | Health probe alias |
| `POST` | `/api/chat` | `{message, session_id}` → answer, sources, confidence, action |
| `POST` | `/api/feedback` | `{message_id, rating, comment}` → updates CSAT |
| `GET` | `/api/metrics` | Resolution rate, handoffs, CSAT, averages |
| `GET` | `/api/tickets` | Tickets created by handoffs |
| `GET` | `/api/knowledge` | Documents and chunk counts |
| `POST` | `/api/knowledge/reload` | Re-index after editing markdown files |
| `GET` | `/favicon.ico` | SVG icon |

```bash
curl -X POST http://127.0.0.1:8000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "When will my order arrive?"}'
```

---

## Evaluation

```bash
python scripts/evaluate.py
python -m pytest -q
```

| Metric | Result |
|---|---|
| Top-1 source accuracy | **100%** — 14/14 English questions |
| Answer vs handoff decision | **100%** — 14/14 |
| Tests | **15 passed** |
| Out-of-scope handling | Escalated to tickets, no invented answers |

Full report: [`demo/eval_results.json`](demo/eval_results.json) · Test set: [`tests/eval_set.json`](tests/eval_set.json)

---

## Project layout

```text
ai-customer-support/
├── support_app/
│   ├── main.py          # API + static UI mounting
│   ├── engine.py        # Confidence, answer/escalation, routing
│   ├── retrieval.py     # Normalization, synonyms, BM25
│   ├── knowledge.py     # Markdown → citable chunks
│   ├── llm.py           # OpenAI-compatible client + fallback
│   ├── metrics.py       # Conversations, ratings, tickets
│   ├── models.py        # Pydantic request/response schemas
│   └── config.py        # Environment configuration
├── knowledge/           # 5 fictional English policy documents (sample data)
├── static/              # Chat, analytics and knowledge UI
├── tests/               # Retrieval, engine, API and LLM tests
├── scripts/evaluate.py  # Evaluation runner
├── demo/eval_results.json
├── tests/eval_set.json
├── assets/screenshots/  # Demo screenshots shown above
├── render.yaml          # Optional deployment blueprint
├── run.ps1 / run.bat
├── Dockerfile
└── README.md
```

---

## Adapt it to a client

1. Replace `knowledge/*.md` with their policies. Keep the frontmatter shape: `title`, `keywords`, then `##` sections.
2. Set `BRAND_NAME` and `SUPPORT_EMAIL` in `.env`.
3. Add domain terms to `SYNONYMS` in `support_app/retrieval.py`.
4. Click **Re-index** in the UI or call `POST /api/knowledge/reload`.
5. Replace `tests/eval_set.json` with real questions from their domain and re-run the evaluator.
6. Change the UI copy in `static/index.html` and `static/app.js` if the brand voice differs.

That turns this repo into a **service template**, not just a demo: *"I'll build you a support agent that reads your knowledge, not a generic chatbot."*

---

## Deployment

**Nothing in this repository is deployed.** The instructions below are examples for you to run yourself if you choose to host a copy.

### Docker

```bash
docker build -t ai-customer-support .
docker run -p 8000:8000 --env-file .env ai-customer-support
```

### Render

This repo includes [`render.yaml`](render.yaml), so **New → Blueprint → Import repository** fills in everything below automatically. You only add `LLM_API_KEY` if you want generative mode.

| Setting | Value |
|---|---|
| Build Command | `pip install -r requirements.txt` |
| Start Command | `uvicorn support_app.main:app --host 0.0.0.0 --port $PORT` |
| Env Vars | `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `BRAND_NAME`, `SUPPORT_EMAIL` |

Once you host a copy, replace the local URLs in [Quick start](#quick-start) with your live URL.

---

## Roadmap

- [ ] Swap BM25 for embeddings + a vector DB behind the same `search()` interface
- [ ] Add API auth and rate limiting before public exposure
- [ ] Persist metrics to PostgreSQL and sessions to Redis
- [ ] Embeddable chat widget for client websites
- [ ] Email notifications for created tickets
- [ ] Optional multilingual UI switch

---

## Contributing

Contributions are welcome. Fork the repo, create a branch, add tests for any behaviour change, and run:

```bash
python -m pytest -q
python scripts/evaluate.py
```

---

## License

[MIT](LICENSE) — free to use, modify and ship for client work.

---

<div align="center">

Built as a portfolio project for custom AI/automation work.
**Questions or a client idea? Open an issue in this repository.**

</div>
