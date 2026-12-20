from typing import Any, Dict, List


def format_citations(retrieved_chunks: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return [
        {
            "index": idx,
            "chunkId": ch.get("chunkId", ""),
            "documentId": ch.get("documentId", ""),
            "documentName": ch.get("documentName", ""),
            "chunkIndex": ch.get("chunkIndex", 0),
            "pageNumber": ch.get("pageNumber"),
            "section": ch.get("section", ""),
            "score": round(float(ch.get("finalScore", ch.get("denseScore", 0.0))), 4),
            "snippet": str(ch.get("content", ""))[:260],
        }
        for idx, ch in enumerate(retrieved_chunks, start=1)
    ]
