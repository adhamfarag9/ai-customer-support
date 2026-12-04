<div align="center">

# Nova Desk · AI Customer Support

**A grounded AI support workspace: cited answers, confidence-based handoff, ticket management, and analytics — in a self-contained local demo.**

[![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.110%2B-009485?logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
![Tests](https://img.shields.io/badge/tests-21%20passed-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

</div>

> **Status: local demo only.** This project runs on `127.0.0.1` for portfolio/demo purposes. It is **not** a hosted service and is **not** ready for commercial production use. No uptime/SLA, security, privacy, or compliance guarantees are provided. All "Nova Store" policies and workspace data are **fictional sample data**, and seeded conversations are **synthetic**. See [Limitations](#limitations) and the [roadmap](#roadmap).

---

## The pitch

Most support bots either invent answers or send everyone to a human. Nova Desk does neither:

- It answers from **the client's own knowledge base**, not from generic model memory.
- Every reply shows **the article and section it came from**, with an excerpt.
- A **confidence score** decides whether to answer or create a ticket.
- Out-of-scope questions are **routed to a department** with a ticket reference.
- A full workspace tracks **conversations, tickets, CSAT, handoffs, latency, and top questions**.
- Everything runs locally with **no API key, no database, and no build step**.

| Client problem | What this project delivers |
|---|---|
| "Our bot gives generic answers" | RAG over markdown docs, with citations in each reply |
| "We're afraid of hallucinations" | Confidence threshold + refusal when retrieval is weak |
| "Requests get lost" | Ticket creation, department routing, status management |
| "We can't measure the value" | Resolution rate, CSAT, confidence, latency, top-question analytics |
| "We need it in our language" | English interface; hidden Arabic synonym layer for bilingual customers |

---

## What's in the workspace

| Page | What it does |
|---|---|
| **Overview** | Greeting, KPI cards, message-volume chart, resolution donut, top questions, department mix, recent conversations |
| **Live chat** | Grounded assistant with source panels, confidence badges, follow-up chips, feedback, and in-chat ticket cards |
| **Conversations** | Searchable transcript list with status, confidence, department, and a full transcript modal |
| **Tickets** | Handoff queue with status KPIs, status filters, department filter, search, inline status updates, and ticket detail |
| **Knowledge** | Article cards, keywords, sections, chunk counts, full article reader, and re-index action |
| **Analytics** | 7/14/30-day windows, volume trend, resolution split, confidence histogram, CSAT gauge, departments, question table |
| **Settings** | Workspace identity, AI engine configuration, demo-data seeding/reset, build details |

Also included:

- **Light and dark themes** with saved preference.
- **CSV exports** for tickets and conversations.
- **Synthetic demo seeder** (`30 days` by default) for a populated dashboard.
- **Responsive layout** with a collapsible sidebar and mobile-friendly tables/chat.
- **Honest labels.** Demo data is marked `DEMO` in the UI and explained in Settings.

---

## Highlights

- **Zero-key startup.** Runs offline with BM25 retrieval and extractive answers.
- **Optional LLM mode.** Add an OpenAI-compatible key and answers become generative — same sources, same handoff rules.
- **No heavy ML dependencies.** Retrieval is pure Python (`bm25` from scratch); no vector DB required to demo.
- **Self-contained UI.** Vanilla HTML/CSS/JS — no CDN, no build step, no framework lock-in.
- **Keyboard-friendly.** `/` focuses search, `Esc` closes modals, visible focus rings.
- **Accessible.** Lighthouse Accessibility 100 / Best Practices 100 / SEO 100 on the overview page in light and dark mode.
- **Evaluated.** 14 English questions, 100% top-1 source accuracy and 100% answer/handoff accuracy.
- **Tested.** 21 tests covering retrieval, engine decisions, API routes, ticket updates, exports, demo seeding, LLM path, and failure fallback.

---

## Screenshots

Captured from a **local demo run** on `127.0.0.1` with synthetic seeded data — not from a hosted service.

### Overview

![Nova Desk workspace overview](assets/screenshots/workspace-overview.png)

### Live chat with sources and handoff

![Nova Desk live chat](assets/screenshots/live-chat.png)

### Tickets

![Nova Desk tickets](assets/screenshots/tickets.png)

### Knowledge base

![Nova Desk knowledge base](assets/screenshots/knowledge-base.png)

### Analytics

![Nova Desk analytics](assets/screenshots/analytics.png)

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
| <http://127.0.0.1:8000> | Nova Desk workspace |
| <http://127.0.0.1:8000/docs> | Interactive Swagger API |
| <http://127.0.0.1:8000/health> | Health probe |

The first run starts with an empty workspace. To preview the dashboard with data, either click **Settings → Load demo data** or run:

```powershell
python scripts/seed_demo.py 30
```

That creates clearly labelled synthetic conversations, ratings, and tickets across the last 30 days. It replaces the current local conversation data; reset it any time from **Settings → Reset workspace**.

Try one of the suggested chips, e.g. **"How long do I have to return an item?"** or **"What is the capital of France?"** (the second one demonstrates a handoff).

<details>
<summary><strong>Example response</strong></summary>

```json
{
  "message_id": "m_01J...",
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
  "department": "Returns & Refunds",
  "ticket_id": null,
  "latency_ms": 6,
  "suggestions": [
    "How do I start a return?",
    "When will I receive my refund?",
    "Which items are excluded from returns?"
  ]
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
| Honest label | `Demo mode` / `Extractive demo` | `LLM connected` / `LLM grounded` |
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

Restart the app. OpenAI, OpenRouter, Groq, and Together all work — change `LLM_BASE_URL` and `LLM_MODEL`. A bad key or a network failure falls back to extracted answers instead of crashing.

> Suggested client-facing wording: *"A grounded support agent that reads your documents, cites sources, and hands off when unsure. It runs in a zero-key demo mode and switches to a live LLM as soon as a key is added."*

---

## How it works

```mermaid
flowchart LR
    Q[Customer question] --> N[Normalize + light stemming + synonyms]
    N --> B[BM25 over markdown chunks]
    B --> C{Confidence ≥ threshold?}
    C -->|Yes| L{LLM key present?}
    L -->|Yes| G[LLM answer from retrieved context]
    L -->|No| E[Extractive answer]
    C -->|No| T[Ticket + department routing]
    G --> R[Answer + sources + confidence + suggestions]
    E --> R
    T --> R
    R --> M[(Local JSON store)]
    M --> W[Overview · Conversations · Tickets · Analytics]
```

### Retrieval

`support_app/retrieval.py` implements normalization, a curated synonym layer, and BM25 ranking from scratch. English is primary; Arabic variants are normalized and matched as a bonus, so bilingual customers still get an English answer.

### Decision

`support_app/engine.py` combines retrieval score, query coverage, and the gap between the top two results. Below the threshold, no answer is generated — a ticket is created and the question is routed to Shipping, Returns, Billing, Security, or General Support.

### Workspace data

`support_app/metrics.py` groups message events into conversations, exposes ticket filters and status updates, and computes analytics for any 1–90 day window. The store is a local JSON file (`data/metrics.json`, gitignored). `support_app/demo_data.py` generates fictional conversations from realistic support topics — no real customer data is bundled.

### Analytics definitions

- **Resolution rate** — share of stored answers where the assistant answered without a handoff.
- **CSAT** — share of ratings of 4–5 out of all ratings, plus the average rating.
- **Average confidence** — mean retrieval confidence across answered and escalated messages.
- **Average response time** — server-side retrieval/generation latency, not network or human-response time.
- **Top questions** — grouped normalized question text, with count, action, and mean confidence.

All numbers are computed from events in the local store. In demo mode those events are synthetic; nothing here is presented as real traffic or a business result.

---

## API

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Status, version, uptime, documents/chunks, LLM mode, open tickets |
| `GET` | `/api/settings` | Safe public configuration (brand, retrieval, LLM status) |
| `POST` | `/api/chat` | `{message, session_id}` → answer, sources, confidence, action, department, ticket, suggestions |
| `POST` | `/api/feedback` | `{message_id, rating, comment}` → updates CSAT |
| `GET` | `/api/analytics?days=14` | KPIs, daily series, departments, top questions, confidence buckets |
| `GET` | `/api/metrics` | All-time snapshot (backwards-compatible) |
| `GET` | `/api/conversations?status=&q=&limit=` | Grouped conversation list |
| `GET` | `/api/conversations/{session_id}` | Full transcript with sources and tickets |
| `GET` | `/api/tickets?status=&department=&q=` | Filterable ticket list |
| `PATCH` | `/api/tickets/{ticket_id}` | `{status}` → update ticket status |
| `GET` | `/api/knowledge` | Document summaries, sections, chunk counts |
| `GET` | `/api/knowledge/{doc}` | Full article with sections |
| `POST` | `/api/knowledge/reload` | Re-index after editing markdown files |
| `GET` | `/api/export?kind=tickets\|conversations` | UTF-8 CSV download |
| `POST` | `/api/demo/seed?days=30` | Replace local data with synthetic demo data |
| `POST` | `/api/demo/reset` | Clear local conversations, ratings, and tickets |
| `GET` | `/health` | Health probe alias |
| `GET` | `/favicon.ico` | SVG icon |

```bash
curl -X POST http://127.0.0.1:8000/api/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "When will my order arrive?"}'
```

Demo seeding is gated by `DEMO_MODE` (default `true`). Set `DEMO_MODE=false` to disable the seed/reset endpoints.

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
| Tests | **21 passed** |
| Lighthouse (overview, light + dark) | Accessibility **100**, Best Practices **100**, SEO **100** |
| Out-of-scope handling | Escalated to tickets, no invented answers |

Full report: [`demo/eval_results.json`](demo/eval_results.json) · Test set: [`tests/eval_set.json`](tests/eval_set.json)

---

## Project layout

```text
ai-customer-support/
├── support_app/
│   ├── main.py          # API routes + static UI mounting
│   ├── engine.py        # Confidence, answer/escalation, routing, suggestions
│   ├── retrieval.py     # Normalization, synonyms, BM25
│   ├── knowledge.py     # Markdown → citable chunks, article details
│   ├── llm.py           # OpenAI-compatible client + fallback
│   ├── metrics.py       # Conversations, tickets, analytics, persistence
│   ├── demo_data.py     # Synthetic 30-day workspace seeder
│   ├── models.py        # Pydantic request/response schemas
│   └── config.py        # Environment configuration
├── knowledge/           # 5 fictional English policy documents (sample data)
├── static/
│   ├── index.html       # Workspace shell + icon sprite
│   ├── styles.css       # Design tokens, themes, responsive layout
│   └── app.js           # Routing, views, charts, modals, exports
├── tests/               # Retrieval, engine, API, demo and LLM tests
├── scripts/
│   ├── evaluate.py      # Evaluation runner
│   └── seed_demo.py     # CLI demo seeder
├── demo/eval_results.json
├── tests/eval_set.json
├── assets/screenshots/  # Demo screenshots shown above
├── render.yaml
├── run.ps1 / run.bat
├── Dockerfile
└── README.md
```

---

## Adapt it to a client

1. Replace `knowledge/*.md` with their policies. Keep the frontmatter shape: `title`, `keywords`, then `##` sections.
2. Set `BRAND_NAME` and `SUPPORT_EMAIL` in `.env`.
3. Add domain terms to `SYNONYMS` in `support_app/retrieval.py`.
4. Click **Re-index** on the Knowledge page or call `POST /api/knowledge/reload`.
5. Replace `tests/eval_set.json` with real questions from their domain and re-run the evaluator.
6. Adjust brand colors in `static/styles.css` and copy in `static/index.html`.
7. Wire real ticket delivery (email/Slack/CRM) before promising handoff outcomes.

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
| Env Vars | `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `BRAND_NAME`, `SUPPORT_EMAIL`, `DEMO_MODE` |

Before exposing this publicly, add authentication, rate limiting, a real database, and a privacy review. The local JSON store is not safe for multi-user hosting.

---

## Limitations

- **No authentication or multi-tenancy.** Anyone who can reach the server can read and change the workspace.
- **No database.** Data lives in a local JSON file and is not designed for concurrent writers.
- **No production monitoring, backups, or SLAs.**
- **Handoff is recorded locally only.** Tickets are not delivered by email, Slack, or a helpdesk integration.
- **Retrieval is lexical.** BM25 is fast and transparent but weaker than embeddings on paraphrased questions.
- **Demo data is synthetic.** It is generated to exercise the UI and must not be presented as real customer results.
- **Analytics are simple event aggregates**, not a validated business-intelligence layer.

---

## Roadmap

- [ ] Swap BM25 for embeddings + a vector DB behind the same `search()` interface
- [ ] Add API auth, tenant scoping, and rate limiting before public exposure
- [ ] Persist to PostgreSQL and move sessions to Redis
- [ ] Email/Slack/CRM delivery for created tickets
- [ ] Embeddable chat widget for client websites
- [ ] Human agent replies inside the conversation view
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

[MIT](LICENSE) — free to use, modify, and ship for client work.

---

<div align="center">

Built as a portfolio project for custom AI/automation work.
**Questions or a client idea? Open an issue in this repository.**

</div>
