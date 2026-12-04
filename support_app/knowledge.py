"""Load markdown knowledge articles and split them into citable chunks."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Chunk:
    chunk_id: str
    doc: str
    title: str
    section: str
    text: str
    keywords: str


def _parse_frontmatter(raw: str) -> tuple[dict[str, str], str]:
    """Parse a minimal YAML-like frontmatter block without extra dependencies."""
    meta: dict[str, str] = {}
    body = raw
    if raw.startswith("---"):
        parts = raw.split("---", 2)
        if len(parts) == 3:
            for line in parts[1].splitlines():
                if ":" in line:
                    key, value = line.split(":", 1)
                    meta[key.strip().lower()] = value.strip()
            body = parts[2]
    return meta, body


def _chunk_text(text: str, max_chars: int = 700, overlap: int = 120) -> list[str]:
    sentences = [s.strip() for s in re.split(r"(?<=[.!؟?])\s+|\n+", text) if s.strip()]
    if not sentences:
        return []

    pieces: list[str] = []
    current: list[str] = []
    length = 0
    for sentence in sentences:
        if current and length + len(sentence) > max_chars:
            pieces.append(" ".join(current))
            # Keep the last sentence as context for the next chunk.
            tail = current[-1]
            while len(tail) > overlap and " " in tail:
                tail = tail.split(" ", 1)[1]
            current, length = [tail], len(tail)
        current.append(sentence)
        length += len(sentence) + 1
    if current:
        pieces.append(" ".join(current))
    return pieces


def load_file(path: Path) -> list[Chunk]:
    meta, body = _parse_frontmatter(path.read_text(encoding="utf-8"))
    doc = path.stem
    title = meta.get("title", doc.replace("-", " ").title())
    keywords = meta.get("keywords", "")

    sections: list[tuple[str, str]] = []
    section_title = title
    buffer: list[str] = []
    for line in body.splitlines():
        if line.startswith("## "):
            if buffer:
                sections.append((section_title, "\n".join(buffer).strip()))
            section_title = line[3:].strip()
            buffer = []
        elif line.startswith("# "):
            continue
        else:
            buffer.append(line)
    if buffer:
        sections.append((section_title, "\n".join(buffer).strip()))

    chunks: list[Chunk] = []
    for sec_title, sec_body in sections:
        for piece in _chunk_text(sec_body):
            chunks.append(
                Chunk(
                    chunk_id=f"{doc}-{len(chunks) + 1}",
                    doc=doc,
                    title=title,
                    section=sec_title,
                    text=piece,
                    keywords=keywords,
                )
            )
    return chunks


def load_chunks(directory: Path) -> list[Chunk]:
    if not directory.exists():
        return []
    chunks: list[Chunk] = []
    for path in sorted(directory.glob("*.md")):
        chunks.extend(load_file(path))
    return chunks


def summarize_knowledge(chunks: list[Chunk]) -> dict:
    docs: dict[str, dict] = {}
    for chunk in chunks:
        entry = docs.setdefault(
            chunk.doc,
            {
                "doc": chunk.doc,
                "title": chunk.title,
                "keywords": chunk.keywords,
                "chunks": 0,
                "sections": [],
            },
        )
        entry["chunks"] += 1
        if chunk.section not in entry["sections"]:
            entry["sections"].append(chunk.section)
    return {
        "documents": list(docs.values()),
        "total_documents": len(docs),
        "total_chunks": len(chunks),
        "total_sections": sum(len(doc["sections"]) for doc in docs.values()),
    }


def document_detail(chunks: list[Chunk], doc: str) -> dict | None:
    """Reconstruct one article as ordered sections for the knowledge browser."""
    entries = [chunk for chunk in chunks if chunk.doc == doc]
    if not entries:
        return None
    sections: list[dict] = []
    seen: dict[str, dict] = {}
    for chunk in entries:
        section = seen.get(chunk.section)
        if section is None:
            section = {
                "title": chunk.section,
                "text": chunk.text,
                "chunks": 1,
            }
            seen[chunk.section] = section
            sections.append(section)
        else:
            section["text"] += "\n" + chunk.text
            section["chunks"] += 1
    first = entries[0]
    return {
        "doc": doc,
        "title": first.title,
        "keywords": first.keywords,
        "sections": sections,
        "chunks": len(entries),
    }
