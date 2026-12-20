import math
from typing import List, Sequence


def compute_retrieval_metrics(retrieved_doc_ids: Sequence[str], relevant_doc_ids: Sequence[str], k: int = 5) -> dict:
    top = list(retrieved_doc_ids[:k])
    rel = set(relevant_doc_ids)
    if not top or not rel:
        return {"precisionAtK": 0.0, "recallAtK": 0.0, "mrr": 0.0, "ndcgAtK": 0.0, "hit": False}

    hits = [1 if d in rel else 0 for d in top]
    precision = sum(hits) / len(top)
    unique_hits = len(set(top) & rel)
    recall = unique_hits / len(rel)
    mrr = 0.0
    for idx, h in enumerate(hits, start=1):
        if h:
            mrr = 1.0 / idx
            break
    dcg = sum(h / math.log2(idx + 1) for idx, h in enumerate(hits, start=1))
    ideal_hits = [1] * min(len(rel), len(top))
    idcg = sum(h / math.log2(idx + 1) for idx, h in enumerate(ideal_hits, start=1))
    ndcg = dcg / idcg if idcg > 0 else 0.0
    return {
        "precisionAtK": round(precision, 4),
        "recallAtK": round(recall, 4),
        "mrr": round(mrr, 4),
        "ndcgAtK": round(ndcg, 4),
        "hit": any(hits),
    }
