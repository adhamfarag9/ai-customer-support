from support_app.knowledge import load_chunks
from support_app.retrieval import BM25Index, normalize


def test_normalize_unifies_arabic_variants_and_articles():
    assert "المنتج" in normalize("المنتج")
    assert "منتج" in normalize("المنتج")
    assert normalize("الإرجاع") == normalize("الارجاع")


def test_bm25_finds_the_right_article():
    index = BM25Index(load_chunks(__import__("pathlib").Path(__file__).parents[1] / "knowledge"))
    cases = {
        "كم مدة الإرجاع؟": "returns-and-refunds",
        "متى يوصل الطلب؟": "shipping-and-delivery",
        "كيف أغيّر الباسورد؟": "account-and-security",
        "باقة المحترف تكلف كم؟": "pricing-and-plans",
    }
    for query, expected in cases.items():
        results = index.search(query, top_k=1)
        assert results, f"no result for {query}"
        assert results[0].chunk.doc == expected, (query, results[0].chunk.doc)


def test_no_results_for_unrelated_query():
    index = BM25Index(load_chunks(__import__("pathlib").Path(__file__).parents[1] / "knowledge"))
    assert index.search("طقس الغد في المريخ", top_k=1) == []
