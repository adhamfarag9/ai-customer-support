"""Seed the local workspace with synthetic demo conversations and tickets."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from support_app import config
from support_app.demo_data import seed_demo
from support_app.metrics import MetricsStore


def main() -> None:
    days = int(sys.argv[1]) if len(sys.argv) > 1 else 30
    store = MetricsStore(config.DATA_DIR / "metrics.json")
    result = seed_demo(store, days=days)
    print(
        f"Seeded synthetic demo data: {result['conversations']} conversations, "
        f"{result['messages']} messages, {result['tickets']} tickets, "
        f"{result['feedback']} ratings."
    )


if __name__ == "__main__":
    main()
