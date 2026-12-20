import re
from typing import Any, Dict, List


def rerank_candidates(query: str, candidates: List[Dict[str, Any]], top_n: int = 5) -> List[Dict[str, Any]]:
    q_terms = set(re.findall(r"[\w\u0600-\u06FF]+", query.lower()))
    reranked: List[Dict[str, Any]] = []
    for cand in candidates:
        text = str(cand.get("content", "")).lower()
        c_terms = set(re.findall(r"[\w\u0600-\u06FF]+", text))
        overlap = len(q_terms & c_terms) / max(1, len(q_terms))
        phrase_bonus = 0.25 if query.strip().lower() in text else 0.0
        base = float(cand.get("rrfScore") or cand.get("denseScore") or 0.0)
        score = min(1.0, 0.55 * base + 0.35 * overlap + phrase_bonus)
        reranked.append({**cand, "rerankScore": score, "finalScore": score})
    reranked.sort(key=lambda x: x["finalScore"], reverse=True)
    return reranked[:top_n]
