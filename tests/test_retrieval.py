from pathlib import Path

from support_app.knowledge import load_chunks
from support_app.retrieval import BM25Index, normalize


KNOWLEDGE = Path(__file__).resolve().parents[1] / "knowledge"


def test_normalize_unifies_arabic_variants_and_articles():
    assert "product" in normalize("The product")
    assert "المنتج" in normalize("المنتج")
    assert "منتج" in normalize("المنتج")
    assert normalize("الإرجاع") == normalize("الارجاع")


def test_bm25_finds_the_right_article():
    index = BM25Index(load_chunks(KNOWLEDGE))
    cases = {
        "How long can I return an item?": "returns-and-refunds",
        "When will my order arrive?": "shipping-and-delivery",
        "How do I reset my password?": "account-and-security",
        "How much is the Pro plan?": "pricing-and-plans",
    }
    for query, expected in cases.items():
        results = index.search(query, top_k=1)
        assert results, f"no result for {query}"
        assert results[0].chunk.doc == expected, (query, results[0].chunk.doc)


def test_no_results_for_unrelated_query():
    index = BM25Index(load_chunks(KNOWLEDGE))
    assert index.search("What is the weather on Mars tomorrow?", top_k=1) == []
