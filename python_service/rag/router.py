import base64
import time
from fastapi import APIRouter, HTTPException

from .chunking.splitter import chunk_document
from .embeddings.api_embeddings import embed_with_openai_compatible
from .embeddings.base import local_multilingual_embed
from .embeddings.ollama import embed_with_ollama
from .embeddings.sentence_transformers import embed_with_sentence_transformers, resolve_device
from .ingestion.extractor import extract_document_content
from .ingestion.loaders import load_from_url
from .pipelines.engine import execute_pipeline_trace
from .pipelines.validator import validate_pipeline_graph
from .retrieval.retriever import retrieve_ranked_chunks
from .schemas.requests import (
    ChunkRequest,
    EmbedRequest,
    ExtractRequest,
    PipelineExecuteRequest,
    VectorSearchRequest,
    VectorUpsertRequest,
)
from .vectorstores.chroma_store import search_chroma_index, upsert_chroma_index
from .vectorstores.faiss_store import search_faiss_index, upsert_faiss_index

rag_router = APIRouter(tags=["RAG Studio"])


@rag_router.get("/capabilities")
def rag_capabilities():
    caps = {"pymupdf": False, "docx": False, "bs4": False, "faiss": False, "chromadb": False, "sentence_transformers": False}
    for mod, key in [
        ("fitz", "pymupdf"),
        ("docx", "docx"),
        ("bs4", "bs4"),
        ("faiss", "faiss"),
        ("chromadb", "chromadb"),
        ("sentence_transformers", "sentence_transformers"),
    ]:
        try:
            __import__(mod)
            caps[key] = True
        except ImportError:
            pass
    return {"status": "ok", "device": resolve_device("auto"), "capabilities": caps}


@rag_router.post("/extract")
def extract_doc(req: ExtractRequest):
    try:
        if req.source_url:
            return load_from_url(req.source_url)
        raw_bytes = base64.b64decode(req.content_base64) if req.content_base64 else None
        return extract_document_content(
            filename=req.filename,
            raw_bytes=raw_bytes,
            raw_text=req.raw_text,
            enable_ocr=req.enable_ocr,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@rag_router.post("/chunk")
def chunk_doc(req: ChunkRequest):
    chunks = chunk_document(req.text, req.document_name, req.config.model_dump())
    return {"chunks": chunks, "count": len(chunks)}


@rag_router.post("/embed")
def embed_texts(req: EmbedRequest):
    t0 = time.perf_counter()
    try:
        device = "cpu"
        if req.provider == "sentence_transformers":
            vectors, device = embed_with_sentence_transformers(
                req.texts, model_name=req.model_name, device=req.device, normalize=req.normalize
            )
        elif req.provider == "ollama":
            vectors = embed_with_ollama(
                req.texts,
                model_name=req.model_name,
                base_url=req.base_url or "http://127.0.0.1:11434",
                normalize=req.normalize,
            )
        elif req.provider == "openai_compatible":
            vectors = embed_with_openai_compatible(
                req.texts,
                model_name=req.model_name,
                base_url=req.base_url or "http://127.0.0.1:1234/v1",
                normalize=req.normalize,
            )
        else:
            vectors = local_multilingual_embed(req.texts, dimensions=req.dimensions, normalize=req.normalize)

        dims = len(vectors[0]) if vectors else req.dimensions
        return {
            "vectors": vectors,
            "dimensions": dims,
            "provider": req.provider,
            "model_name": req.model_name,
            "device": device,
            "elapsed_ms": round((time.perf_counter() - t0) * 1000, 2),
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@rag_router.post("/vectors/upsert")
def upsert_vectors(req: VectorUpsertRequest):
    if req.backend_type == "chroma_local":
        count = upsert_chroma_index(req.knowledge_base_id, req.dimensions, req.items)
    else:
        count = upsert_faiss_index(req.knowledge_base_id, req.dimensions, req.items)
    return {"vector_count": count, "backend_type": req.backend_type}


@rag_router.post("/vectors/search")
def search_vectors(req: VectorSearchRequest):
    if req.backend_type == "chroma_local":
        dense = search_chroma_index(req.knowledge_base_id, req.query_vector, max(req.top_k * 3, 15))
    else:
        dense = search_faiss_index(req.knowledge_base_id, req.query_vector, max(req.top_k * 3, 15))
    results = retrieve_ranked_chunks(
        query=req.query_text,
        dense_candidates=dense,
        all_chunks=dense,
        search_mode=req.search_mode,
        top_k=req.top_k,
        rerank_enabled=req.rerank_enabled,
    )
    return {"results": results}


@rag_router.post("/pipeline/validate")
def validate_pipeline(req: PipelineExecuteRequest):
    return validate_pipeline_graph(req.nodes, req.edges)


@rag_router.post("/pipeline/execute")
def execute_pipeline(req: PipelineExecuteRequest):
    return execute_pipeline_trace(req.nodes, req.edges)
