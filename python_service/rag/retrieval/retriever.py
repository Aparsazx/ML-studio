from typing import Any, Dict, List

from .hybrid import bm25_rank, reciprocal_rank_fusion
from .reranker import rerank_candidates


def retrieve_ranked_chunks(
    query: str,
    dense_candidates: List[Dict[str, Any]],
    all_chunks: List[Dict[str, Any]],
    search_mode: str = "hybrid",
    top_k: int = 5,
    rerank_enabled: bool = False,
) -> List[Dict[str, Any]]:
    if search_mode == "dense":
        results = [{**c, "finalScore": c.get("denseScore", 0.0)} for c in dense_candidates[:top_k]]
    elif search_mode == "keyword":
        kw = bm25_rank(query, all_chunks)[:top_k]
        max_kw = max((x["keywordScore"] for x in kw), default=1.0) or 1.0
        results = [{**c, "finalScore": c["keywordScore"] / max_kw} for c in kw]
    else:
        kw = bm25_rank(query, all_chunks)[: max(top_k * 3, 15)]
        fused = reciprocal_rank_fusion(dense_candidates, kw)
        results = [{**c, "finalScore": c["rrfScore"]} for c in fused[: max(top_k * 2, top_k)]]

    if rerank_enabled and results:
        results = rerank_candidates(query, results, top_n=top_k)
    else:
        results = results[:top_k]

    for idx, item in enumerate(results, start=1):
        item["rank"] = idx
    return results
