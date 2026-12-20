from typing import List
import httpx

from .base import l2_normalize


def embed_with_openai_compatible(
    texts: List[str],
    model_name: str,
    base_url: str,
    api_key: str = "",
    normalize: bool = True,
) -> List[List[float]]:
    clean_url = base_url.rstrip("/")
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    with httpx.Client(timeout=30.0) as client:
        resp = client.post(
            f"{clean_url}/embeddings",
            headers=headers,
            json={"model": model_name, "input": texts},
        )
        resp.raise_for_status()
        data = sorted(resp.json().get("data", []), key=lambda x: x.get("index", 0))
        vectors = [item["embedding"] for item in data]
        return [l2_normalize(v) if normalize else v for v in vectors]
