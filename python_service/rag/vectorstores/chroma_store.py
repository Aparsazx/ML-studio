from pathlib import Path
from typing import Any, Dict, List

from .base import resolve_kb_storage_path
from .faiss_store import DEFAULT_INDEX_ROOT, search_faiss_index, upsert_faiss_index


def upsert_chroma_index(
    kb_id: str,
    dimensions: int,
    items: List[Dict[str, Any]],
    root_dir: str = DEFAULT_INDEX_ROOT,
) -> int:
    try:
        import chromadb
    except ImportError:
        return upsert_faiss_index(kb_id, dimensions, items, root_dir)

    kb_dir = resolve_kb_storage_path(root_dir, kb_id)
    client = chromadb.PersistentClient(path=str(kb_dir / "chroma_db"))
    col_name = f"kb_{kb_id}"
    try:
        client.delete_collection(col_name)
    except Exception:
        pass
    col = client.create_collection(name=col_name, metadata={"hnsw:space": "cosine"})
    if not items:
        return 0
    col.add(
        ids=[str(it["chunkId"]) for it in items],
        embeddings=[it["vector"] for it in items],
        documents=[str(it.get("content", "")) for it in items],
        metadatas=[
            {
                "documentId": str(it.get("documentId", "")),
                "documentName": str(it.get("documentName", "")),
                "fileType": str(it.get("fileType", "")),
                "chunkIndex": int(it.get("chunkIndex", 0)),
                "pageNumber": int(it["pageNumber"]) if it.get("pageNumber") is not None else -1,
                "section": str(it.get("section", "")),
            }
            for it in items
        ],
    )
    return len(items)


def search_chroma_index(
    kb_id: str,
    query_vector: List[float],
    top_k: int = 5,
    root_dir: str = DEFAULT_INDEX_ROOT,
) -> List[Dict[str, Any]]:
    try:
        import chromadb
    except ImportError:
        return search_faiss_index(kb_id, query_vector, top_k, root_dir)

    kb_dir = resolve_kb_storage_path(root_dir, kb_id)
    chroma_path = kb_dir / "chroma_db"
    if not chroma_path.exists():
        return search_faiss_index(kb_id, query_vector, top_k, root_dir)
    client = chromadb.PersistentClient(path=str(chroma_path))
    col = client.get_collection(name=f"kb_{kb_id}")
    res = col.query(query_embeddings=[query_vector], n_results=max(1, top_k))
    ids = (res.get("ids") or [[]])[0]
    docs = (res.get("documents") or [[]])[0]
    metas = (res.get("metadatas") or [[]])[0]
    dists = (res.get("distances") or [[]])[0]
    out: List[Dict[str, Any]] = []
    for i, cid in enumerate(ids):
        m = metas[i] if i < len(metas) else {}
        dist = float(dists[i]) if i < len(dists) else 1.0
        out.append(
            {
                "chunkId": cid,
                "content": docs[i] if i < len(docs) else "",
                "documentId": m.get("documentId", ""),
                "documentName": m.get("documentName", ""),
                "fileType": m.get("fileType", ""),
                "chunkIndex": m.get("chunkIndex", 0),
                "pageNumber": None if m.get("pageNumber", -1) == -1 else m.get("pageNumber"),
                "section": m.get("section", ""),
                "denseScore": max(0.0, 1.0 - dist),
            }
        )
    return out
