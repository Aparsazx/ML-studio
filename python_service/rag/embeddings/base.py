import hashlib
import math
import re
from typing import List


def l2_normalize(vec: List[float]) -> List[float]:
    norm = math.sqrt(sum(x * x for x in vec))
    if norm <= 1e-12:
        return vec
    return [x / norm for x in vec]


def local_multilingual_embed(texts: List[str], dimensions: int = 384, normalize: bool = True) -> List[List[float]]:
    """Deterministic feature-hashed Unicode word + char-ngram projection supporting English and Persian."""
    dim = max(64, min(2048, dimensions))
    vectors: List[List[float]] = []
    for text in texts:
        vec = [0.0] * dim
        tokens = re.findall(r"[\w\u0600-\u06FF]+", text.lower())
        features: List[tuple[str, float]] = []
        for tok in tokens:
            features.append((f"w:{tok}", 1.5))
            if len(tok) >= 3:
                for i in range(len(tok) - 2):
                    features.append((f"g:{tok[i:i+3]}", 0.5))
        for feat, weight in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            h1 = int.from_bytes(digest[:4], "little")
            h2 = int.from_bytes(digest[4:], "little")
            idx = h1 % dim
            sign = 1.0 if (h2 & 1) == 0 else -1.0
            vec[idx] += sign * weight
        vectors.append(l2_normalize(vec) if normalize else vec)
    return vectors
