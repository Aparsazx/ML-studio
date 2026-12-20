from typing import Any, Dict, List, Optional
from pydantic import BaseModel


class ExtractResponse(BaseModel):
    title: str
    file_type: str
    text: str
    page_count: int
    char_count: int
    metadata: Dict[str, Any]
    warnings: List[str] = []


class EmbedResponse(BaseModel):
    vectors: List[List[float]]
    dimensions: int
    provider: str
    model_name: str
    device: str
    elapsed_ms: float
