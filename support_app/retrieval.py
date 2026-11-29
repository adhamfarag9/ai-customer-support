"""Normalization, query expansion and BM25 ranking for English-first support."""

from __future__ import annotations

import math
import re
import unicodedata
from collections import Counter
from dataclasses import dataclass

from .knowledge import Chunk

_ARABIC_RANGE = r"\u0600-\u06ff"

# Unify Arabic letter variants so Arabic fallback queries still match.
_TRANSLATION = str.maketrans(
    {"أ": "ا", "إ": "ا", "آ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي"}
)

# Arabic entries are stored in their normalized form (أ/إ/آ→ا, ى→ي, ة→ه).
STOPWORDS = set(
    """من في علي الي عن مع هذا هذه ذلك كان كانت هو هي انا انت كيف ما الذي التي
    ليس لا نعم متي اين لماذا كم هل ماذا تم بي لها له بعد قبل بين عند غير دون
    a an the of to in for on at is are was were be been being what when where
    how why who do does did doing have has had there here and or but with about
    after before then than also just now any some my our your their its this
    that these those i you we they it will would could should please need want
    much many get got take can cannot much very""".split()
)

# Curated synonyms make the demo work without an embedding model.
# English is primary; Arabic entries keep backward compatibility for bilingual
# customers and are harmless for English queries.
SYNONYMS: dict[str, tuple[str, ...]] = {
    "return": ("refund", "exchange", "send", "back", "ارجاع", "مرتجع"),
    "refund": ("return", "استرداد", "استرجاع"),
    "exchange": ("replace", "swap", "return", "استبدال"),
    "replace": ("exchange", "swap", "استبدال"),
    "send": ("ship", "post", "ارسال"),
    "long": ("duration", "days", "مده", "مدة"),
    "arrive": ("delivery", "shipping", "arrival", "وصول", "يوصل"),
    "arrival": ("delivery", "shipping", "arrive", "وصول"),
    "delivery": ("shipping", "ship", "arrive", "arrival", "توصيل"),
    "shipping": ("delivery", "shipment", "ship", "شحن"),
    "ship": ("shipping", "delivery", "shipment"),
    "track": ("tracking", "shipment", "تتبع"),
    "tracking": ("track", "shipment", "تتبع"),
    "order": ("purchase", "shipment", "طلب", "اوردر"),
    "price": ("cost", "pricing", "fee", "charge", "سعر"),
    "pricing": ("price", "cost", "fee", "charge"),
    "cost": ("price", "pricing", "fee", "charge"),
    "fee": ("price", "cost", "charge"),
    "charge": ("price", "cost", "fee", "billing"),
    "plan": ("subscription", "pricing", "باقه", "خطة"),
    "subscription": ("plan", "billing", "اشتراك"),
    "billing": ("payment", "charge", "invoice", "فاتورة"),
    "invoice": ("billing", "receipt", "فاتورة"),
    "payment": ("billing", "charge", "card", "دفع"),
    "failed": ("error", "issue", "problem", "declined"),
    "fail": ("failed", "error", "issue", "problem", "declined"),
    "error": ("issue", "problem", "failed"),
    "applied": ("apply", "coupon", "discount"),
    "coupon": ("promo", "voucher", "discount", "كوبون"),
    "promo": ("coupon", "voucher", "discount"),
    "voucher": ("coupon", "promo", "discount"),
    "discount": ("coupon", "promo", "voucher", "خصم"),
    "cancel": ("cancellation", "refund", "الغاء", "الغي"),
    "cancellation": ("cancel", "refund"),
    "password": ("login", "signin", "access", "باسورد", "مرور"),
    "login": ("signin", "password", "access", "دخول"),
    "signin": ("login", "password", "access"),
    "account": ("profile", "حساب"),
    "delete": ("remove", "close", "حذف"),
    "privacy": ("data", "security", "خصوصية"),
    "security": ("privacy", "account", "امان"),
    "app": ("application", "mobile", "تطبيق"),
    "crash": ("error", "freeze", "close"),
}


def normalize(text: str) -> list[str]:
    """Lowercase, strip punctuation, unify Arabic letters, remove stopwords, unfold articles."""
    text = unicodedata.normalize("NFKD", text)
    text = "".join(char for char in text if not unicodedata.combining(char))
    text = text.translate(_TRANSLATION).lower()
    for mark in "؟،؛:.!?()[]{}«»\"'/,":
        text = text.replace(mark, " ")
    tokens = re.findall(rf"[{_ARABIC_RANGE}a-z0-9]+", text)

    expanded: list[str] = []
    for token in tokens:
        if token in STOPWORDS:
            continue
        variants = {token}
        for prefix in ("و", "ف", "ب", "ل", "ك"):
            if len(token) > 3 and token.startswith(prefix):
                variants.add(token[1:])
        for variant in list(variants):
            if len(variant) > 4 and variant.startswith("ال"):
                variants.add(variant[2:])
            # Drop possessive suffixes: اشتراكي → اشتراك.
            if len(variant) > 5 and variant.endswith("ي"):
                variants.add(variant[:-1])
            # Light stemming: returns → return, days → day, returned → return.
            if len(variant) > 3 and variant.endswith("s") and variant.isascii():
                variants.add(variant[:-1])
            if len(variant) > 5 and variant.endswith("ed") and variant.isascii():
                stem = variant[:-2]
                variants.add(stem)
                variants.add(stem + "e")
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
