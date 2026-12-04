"""Configuration loaded from environment variables or a local .env file."""

from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

try:
    from dotenv import load_dotenv

    load_dotenv(ROOT / ".env")
except ImportError:  # python-dotenv is optional
    pass


KNOWLEDGE_DIR = Path(os.getenv("KNOWLEDGE_DIR", str(ROOT / "knowledge")))
STATIC_DIR = ROOT / "static"
DATA_DIR = ROOT / "data"

# Any OpenAI-compatible endpoint works (OpenAI, OpenRouter, Groq, Together...).
LLM_API_KEY = os.getenv("LLM_API_KEY") or os.getenv("OPENAI_API_KEY", "")
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
LLM_MODEL = os.getenv("LLM_MODEL", "gpt-4o-mini")
LLM_TIMEOUT = float(os.getenv("LLM_TIMEOUT", "20"))

TOP_K = int(os.getenv("TOP_K", "3"))
CONFIDENCE_THRESHOLD = float(os.getenv("CONFIDENCE_THRESHOLD", "0.42"))

BRAND_NAME = os.getenv("BRAND_NAME", "Nova Store")
SUPPORT_EMAIL = os.getenv("SUPPORT_EMAIL", "support@novastore.example")

APP_NAME = os.getenv("APP_NAME", "Nova Desk")
APP_VERSION = "2.0.0"
DEMO_MODE = os.getenv("DEMO_MODE", "true").lower() not in {"0", "false", "no"}
ANALYTICS_DAYS = int(os.getenv("ANALYTICS_DAYS", "14"))
