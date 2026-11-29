"""Arabic/English aware normalization, query expansion and BM25 ranking."""

from __future__ import annotations

import math
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass

from .knowledge import Chunk

_ARABIC_RANGE = r"\u0600-\u06ff"

# Unify Arabic letter variants so "الإرجاع" and "الارجاع" match.
_TRANSLATION = str.maketrans(
    {"أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي"}
)

# Stopwords are written in their normalized form (أ/إ/آ→ا, ى→ي, ة→ه).
STOPWORDS = set(
    """من في علي الي عن مع هذا هذه ذلك كان كانت هو هي انا انت كيف ما الذي التي
    ليس لا نعم متي اين لماذا كم هل ماذا تم بي لها له بعد قبل بين عند غير دون
    the a an of to in for on is are what when how why do does did take my your
    it this and or with about can i you we""".split()
)

# Hand-curated synonyms keep the demo useful without an embedding model.
SYNONYMS: dict[str, tuple[str, ...]] = {
    "long": ("مده", "مدة"),
    "ارجاع": ("مرتجع", "استرجاع", "استرداد", "return", "refund"),
    "استرجاع": ("ارجاع", "استرداد", "مرتجع", "refund"),
    "استرداد": ("ارجاع", "استرجاع", "return", "refund"),
    "مرتجع": ("ارجاع", "استرجاع", "return"),
    "شحن": ("توصيل", "delivery", "shipping", "ارسال"),
    "توصيل": ("شحن", "delivery", "shipping", "يوصل", "وصول"),
    "يوصل": ("توصيل", "شحن", "delivery", "وصول"),
    "طلب": ("اوردر", "order", "طلبية"),
    "سعر": ("تكلفة", "pricing", "price", "مبلغ", "رسوم"),
    "اشتراك": ("باقه", "خطة", "plan", "subscription"),
    "باقه": ("اشتراك", "خطة", "plan", "package"),
    "دفع": ("payment", " pays", "فاتورة", "billing"),
    "فاتورة": ("دفع", "billing", "payment"),
    "باسورد": ("كلمة", "مرور", "password", "دخول"),
    "دخول": ("login", "باسورد", "تسجيل"),
    "حساب": ("account", "تسجيل"),
    "تطبيق": ("app", "موقع", "برنامج"),
    "كوبون": ("قسيمة", "خصم", "coupon", "promo"),
    "غاء": ("cancel", "الغاء", "الفاء"),
    "الغي": ("غاء", "الغاء", "cancel", "الفاء"),
    "تاكيد": ("confirmed", "تأكيد", "status"),
}


def normalize(text: str) -> list[str]:
    """Lowercase, strip diacritics, unify letters, remove stopwords, unfold articles."""
    text = unicodedata.normalize("NFKD", text)
    text = "".join(char for char in text if not unicodedata.combining(char))
    text = text.translate(_TRANSLATION).lower()
    for mark in "؟،؛:.!?()[]{}«»\"'":
        text = text.replace(mark, " ")
    tokens = re.findall(rf"[{_ARABIC_RANGE}a-z0-9]+", text)

    expanded: list[str] = []
    for token in tokens:
        variants = {token}
        for prefix in ("و", "ف", "ب", "ل", "ك"):
            if len(token) > 3 and token.startswith(prefix):
                variants.add(token[1:])
        for variant in list(variants):
            if len(variant) > 4 and variant.startswith("ال"):
                variants.add(variant[2:])
            # Drop possessive suffixes: اشتراكي → اشتراك، بطاقتي → بطاقة.
            if len(variant) > 5 and variant.endswith("ي"):
                variants.add(variant[:-1])
        for variant in variants:
            if len(variant) > 1 and variant not in STOPWORDS:
                expanded.append(variant)
    return list(dict.fromkeys(expanded))


def expand_query(query: str) -> tuple[list[str], list[tuple[str, float]]]:
    """Return (primary terms, weighted terms including synonyms)."""
    primary = normalize(query)
    weighted: list[tuple[str, float]] = [(term, 1.0) for term in primary]
    for term in primary:
        for synonym in SYNONYMS.get(term, ()):
            weighted.append((synonym, 0.55))
    return primary, list(dict.fromkeys(weighted))


@dataclass
class SearchResult:
    chunk: Chunk
    score: float
    matched: set[str]


class BM25Index:
    def __init__(self, chunks: list[Chunk], k1: float = 1.5, b: float = 0.75):
        self.chunks = list(chunks)
        self.k1 = k1
        self.b = b
        self.term_freqs: list[Counter[str]] = []
        self.doc_freqs: Counter[str] = Counter()
        self.lengths: list[int] = []

        for chunk in self.chunks:
            tokens = normalize(f"{chunk.title} {chunk.section} {chunk.keywords} {chunk.text}")
            freqs = Counter(tokens)
            self.term_freqs.append(freqs)
            self.doc_freqs.update(freqs.keys())
            self.lengths.append(len(tokens))

        self.avgdl = sum(self.lengths) / max(1, len(self.lengths))
        self.size = len(self.chunks)

    def search(self, query: str, top_k: int = 3) -> list[SearchResult]:
        _, terms = expand_query(query)
        scores = [0.0] * self.size
        matched: set[str] = set()

        for term, weight in terms:
            df = self.doc_freqs.get(term, 0)
            if not df:
                continue
            idf = math.log(1 + (self.size - df + 0.5) / (df + 0.5))
            matched.add(term)
            for idx, freqs in enumerate(self.term_freqs):
                freq = freqs.get(term, 0)
                if not freq:
                    continue
                length_ratio = self.lengths[idx] / self.avgdl if self.avgdl else 1.0
                denominator = freq + self.k1 * (1 - self.b + self.b * length_ratio)
                scores[idx] += weight * idf * (freq * (self.k1 + 1)) / denominator

        ranked = sorted(range(self.size), key=lambda i: scores[i], reverse=True)
        return [
            SearchResult(self.chunks[i], scores[i], matched)
            for i in ranked[:top_k]
            if scores[i] > 0
        ]
