import json
from pathlib import Path
from typing import Any, Dict, List
import numpy as np

from .base import resolve_kb_storage_path

DEFAULT_INDEX_ROOT = str(Path(__file__).resolve().parents[3] / "data" / "rag_storage" / "indexes")


def upsert_faiss_index(
    kb_id: str,
    dimensions: int,
    items: List[Dict[str, Any]],
    root_dir: str = DEFAULT_INDEX_ROOT,
) -> int:
    kb_dir = resolve_kb_storage_path(root_dir, kb_id)
    meta_path = kb_dir / "faiss_meta.json"
    vec_path = kb_dir / "vectors.npy"

    vectors = np.array([item["vector"] for item in items], dtype="float32") if items else np.zeros((0, dimensions), dtype="float32")
    if vectors.shape[0] > 0:
        norms = np.linalg.norm(vectors, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        vectors = vectors / norms

    np.save(vec_path, vectors)
    metadata = [{k: v for k, v in item.items() if k != "vector"} for item in items]
    meta_path.write_text(json.dumps(metadata, ensure_ascii=False), encoding="utf-8")

    try:
        import faiss

        index = faiss.IndexFlatIP(dimensions)
        if vectors.shape[0] > 0:
            index.add(vectors)
        faiss.write_index(index, str(kb_dir / "index.faiss"))
    except ImportError:
        pass

    return int(vectors.shape[0])


def search_faiss_index(
    kb_id: str,
    query_vector: List[float],
    top_k: int = 5,
    root_dir: str = DEFAULT_INDEX_ROOT,
) -> List[Dict[str, Any]]:
    kb_dir = resolve_kb_storage_path(root_dir, kb_id)
    meta_path = kb_dir / "faiss_meta.json"
    vec_path = kb_dir / "vectors.npy"
    if not meta_path.exists() or not vec_path.exists():
        return []

    metadata = json.loads(meta_path.read_text(encoding="utf-8"))
    if not metadata:
        return []

    q = np.array(query_vector, dtype="float32").reshape(1, -1)
    q_norm = np.linalg.norm(q)
    if q_norm > 0:
        q = q / q_norm

    faiss_file = kb_dir / "index.faiss"
    try:
        import faiss

        if faiss_file.exists():
            index = faiss.read_index(str(faiss_file))
            k = min(top_k, len(metadata))
            scores, indices = index.search(q, k)
            out: List[Dict[str, Any]] = []
            for rank_i, idx in enumerate(indices[0]):
                if idx < 0 or idx >= len(metadata):
                    continue
                out.append({**metadata[idx], "denseScore": float(scores[0][rank_i])})
            return out
    except ImportError:
        pass

    vectors = np.load(vec_path)
    if vectors.shape[0] == 0 or vectors.shape[1] != q.shape[1]:
        return []
    sims = (vectors @ q.T).reshape(-1)
    top_indices = np.argsort(-sims)[:top_k]
    return [{**metadata[int(i)], "denseScore": float(sims[int(i)])} for i in top_indices]
