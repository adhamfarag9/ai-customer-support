"""Run the offline evaluation set and write a shareable JSON report."""

from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from support_app import config
from support_app.engine import SupportEngine
from support_app.knowledge import load_chunks
from support_app.metrics import MetricsStore
from support_app.retrieval import BM25Index


async def main() -> None:
    engine = SupportEngine(
        BM25Index(load_chunks(config.KNOWLEDGE_DIR)),
        MetricsStore(ROOT / "data" / "eval-metrics.json"),
    )
    cases = json.loads((ROOT / "tests" / "eval_set.json").read_text(encoding="utf-8"))

    rows = []
    for case in cases:
        result = await engine.handle(case["query"])
        top_doc = result["sources"][0]["doc"] if result["sources"] else None
        expected = case["expected_doc"]
        doc_hit = top_doc == expected if expected else True
        action_hit = result["action"] == case["expected_action"]
        rows.append(
            {
                "query": case["query"],
                "expected_doc": expected,
                "top_doc": top_doc,
                "expected_action": case["expected_action"],
                "action": result["action"],
                "confidence": result["confidence"],
                "doc_hit": doc_hit,
                "action_hit": action_hit,
            }
        )

    doc_accuracy = round(sum(r["doc_hit"] for r in rows) / len(rows) * 100, 1)
    action_accuracy = round(sum(r["action_hit"] for r in rows) / len(rows) * 100, 1)

    for row in rows:
        mark = "PASS" if row["doc_hit"] and row["action_hit"] else "FAIL"
        print(
            f"{mark} {row['query'][:48]:<48} "
            f"doc={str(row['top_doc']):<24} "
            f"action={row['action']:<8} conf={row['confidence']}"
        )
    print(f"\nTop-1 source accuracy: {doc_accuracy}%")
    print(f"Action accuracy:       {action_accuracy}%")

    report = {
        "cases": len(rows),
        "top1_source_accuracy": doc_accuracy,
        "action_accuracy": action_accuracy,
        "mode": "offline (no API key)",
        "rows": rows,
    }
    output = ROOT / "demo" / "eval_results.json"
    output.parent.mkdir(exist_ok=True)
    output.write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(f"Report: {output.relative_to(ROOT)}")


if __name__ == "__main__":
    asyncio.run(main())
