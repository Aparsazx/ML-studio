from typing import List
import httpx

from .base import l2_normalize


def embed_with_ollama(
    texts: List[str],
    model_name: str = "nomic-embed-text",
    base_url: str = "http://127.0.0.1:11434",
    normalize: bool = True,
) -> List[List[float]]:
    clean_url = base_url.rstrip("/")
    vectors: List[List[float]] = []
    with httpx.Client(timeout=30.0) as client:
        for t in texts:
            resp = client.post(f"{clean_url}/api/embeddings", json={"model": model_name, "prompt": t})
            resp.raise_for_status()
            vec = resp.json().get("embedding", [])
            vectors.append(l2_normalize(vec) if normalize else vec)
    return vectors
