from typing import Dict, List, Tuple
import torch

_ST_MODEL_CACHE: Dict[Tuple[str, str], object] = {}


def resolve_device(requested: str = "auto") -> str:
    if requested == "cuda" and torch.cuda.is_available():
        return "cuda"
    if requested == "cpu":
        return "cpu"
    return "cuda" if torch.cuda.is_available() else "cpu"


def embed_with_sentence_transformers(
    texts: List[str],
    model_name: str = "BAAI/bge-small-en-v1.5",
    device: str = "auto",
    normalize: bool = True,
) -> Tuple[List[List[float]], str]:
    try:
        from sentence_transformers import SentenceTransformer
    except ImportError as exc:
        raise RuntimeError("sentence-transformers is not installed in this Python environment.") from exc

    resolved = resolve_device(device)
    key = (model_name, resolved)
    if key not in _ST_MODEL_CACHE:
        _ST_MODEL_CACHE[key] = SentenceTransformer(model_name, device=resolved)
    model = _ST_MODEL_CACHE[key]
    arr = model.encode(texts, normalize_embeddings=normalize, show_progress_bar=False)
    return [row.tolist() for row in arr], resolved
