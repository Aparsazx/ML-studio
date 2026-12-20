import math
import re
from collections import Counter
from typing import Any, Dict, List


def _tokenize(text: str) -> List[str]:
    return re.findall(r"[\w\u0600-\u06FF]+", text.lower())


def bm25_rank(query: str, chunks: List[Dict[str, Any]], k1: float = 1.5, b: float = 0.75) -> List[Dict[str, Any]]:
    q_tokens = _tokenize(query)
    if not q_tokens or not chunks:
        return []
    doc_tokens = [_tokenize(str(c.get("content", ""))) for c in chunks]
    avgdl = sum(len(d) for d in doc_tokens) / max(1, len(doc_tokens))
    df: Counter[str] = Counter()
    for d in doc_tokens:
        for t in set(d):
            df[t] += 1
    n_docs = len(doc_tokens)
    scored: List[Dict[str, Any]] = []
    for idx, c in enumerate(chunks):
        d = doc_tokens[idx]
        tf = Counter(d)
        score = 0.0
        matched: List[str] = []
        for qt in set(q_tokens):
            if tf[qt] == 0:
                continue
            matched.append(qt)
            idf = math.log((n_docs - df[qt] + 0.5) / (df[qt] + 0.5) + 1.0)
            denom = tf[qt] + k1 * (1.0 - b + b * (len(d) / max(1.0, avgdl)))
            score += idf * ((tf[qt] * (k1 + 1.0)) / max(1e-9, denom))
        scored.append({**c, "keywordScore": score, "matchedTerms": matched})
    scored.sort(key=lambda x: x["keywordScore"], reverse=True)
    return scored


def reciprocal_rank_fusion(
    dense_list: List[Dict[str, Any]],
    keyword_list: List[Dict[str, Any]],
    rrf_k: int = 60,
    dense_weight: float = 0.65,
    keyword_weight: float = 0.35,
) -> List[Dict[str, Any]]:
    merged: Dict[str, Dict[str, Any]] = {}
    for rank, item in enumerate(dense_list, start=1):
        cid = str(item["chunkId"])
        entry = merged.setdefault(cid, {**item, "denseScore": item.get("denseScore", 0.0), "keywordScore": 0.0, "rrfScore": 0.0, "matchedTerms": []})
        entry["denseScore"] = item.get("denseScore", 0.0)
        entry["rrfScore"] += dense_weight * (1.0 / (rrf_k + rank))
    for rank, item in enumerate(keyword_list, start=1):
        cid = str(item["chunkId"])
        entry = merged.setdefault(cid, {**item, "denseScore": 0.0, "keywordScore": item.get("keywordScore", 0.0), "rrfScore": 0.0, "matchedTerms": []})
        entry["keywordScore"] = item.get("keywordScore", 0.0)
        entry["matchedTerms"] = item.get("matchedTerms", [])
        entry["rrfScore"] += keyword_weight * (1.0 / (rrf_k + rank))
    out = list(merged.values())
    out.sort(key=lambda x: x["rrfScore"], reverse=True)
    return out
