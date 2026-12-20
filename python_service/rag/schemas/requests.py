from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class ExtractRequest(BaseModel):
    filename: str
    content_base64: Optional[str] = None
    raw_text: Optional[str] = None
    source_url: Optional[str] = None
    enable_ocr: bool = False


class ChunkConfigModel(BaseModel):
    strategy: Literal[
        "fixed",
        "recursive",
        "paragraph",
        "sentence",
        "markdown_heading",
        "structure_aware",
    ] = "recursive"
    chunkSize: int = Field(default=512, ge=50, le=8000)
    chunkOverlap: int = Field(default=64, ge=0, le=2000)
    minChunkLength: int = Field(default=40, ge=1, le=2000)
    maxChunkLength: int = Field(default=2000, ge=100, le=16000)
    separators: List[str] = Field(default_factory=lambda: ["\n\n", "\n", ". ", " "])
    preserveHeadings: bool = True
    preserveMetadata: bool = True
    removeEmptyChunks: bool = True


class ChunkRequest(BaseModel):
    text: str
    document_name: str = "document.txt"
    page_count: int = 1
    config: ChunkConfigModel = Field(default_factory=ChunkConfigModel)


class EmbedRequest(BaseModel):
    texts: List[str]
    provider: Literal[
        "local_multilingual",
        "sentence_transformers",
        "ollama",
        "openai_compatible",
        "gemini",
    ] = "sentence_transformers"
    model_name: str = "BAAI/bge-small-en-v1.5"
    dimensions: int = 384
    normalize: bool = True
    device: str = "auto"
    base_url: Optional[str] = None


class VectorUpsertRequest(BaseModel):
    knowledge_base_id: str
    backend_type: Literal["faiss_local", "chroma_local", "sqlite_meta_vectors"] = "faiss_local"
    dimensions: int
    embedding_model: str
    items: List[Dict[str, Any]]


class VectorSearchRequest(BaseModel):
    knowledge_base_id: str
    backend_type: Literal["faiss_local", "chroma_local", "sqlite_meta_vectors"] = "faiss_local"
    query_vector: List[float]
    query_text: str = ""
    top_k: int = 5
    search_mode: Literal["dense", "keyword", "hybrid"] = "hybrid"
    rerank_enabled: bool = False
    metadata_filter: Optional[Dict[str, Any]] = None


class PipelineExecuteRequest(BaseModel):
    pipeline_id: str
    nodes: List[Dict[str, Any]]
    edges: List[Dict[str, str]]
    query: Optional[str] = None
    knowledge_base_id: Optional[str] = None
