from typing import Any, Dict, List

from .strategies import (
    estimate_tokens,
    split_fixed_size,
    split_markdown_headings,
    split_paragraphs,
    split_recursive,
    split_sentences,
    split_structure_aware,
)


def chunk_document(text: str, document_name: str, config: Dict[str, Any]) -> List[Dict[str, Any]]:
    strategy = config.get("strategy", "recursive")
    chunk_size = int(config.get("chunkSize", 512))
    overlap = int(config.get("chunkOverlap", 64))
    min_len = int(config.get("minChunkLength", 40))
    max_len = int(config.get("maxChunkLength", 2000))
    separators = config.get("separators", ["\n\n", "\n", ". ", " "])
    preserve_headings = bool(config.get("preserveHeadings", True))
    preserve_metadata = bool(config.get("preserveMetadata", True))
    remove_empty = bool(config.get("removeEmptyChunks", True))

    if strategy == "fixed":
        raw = split_fixed_size(text, chunk_size, overlap)
    elif strategy == "paragraph":
        raw = split_paragraphs(text, chunk_size, overlap)
    elif strategy == "sentence":
        raw = split_sentences(text, chunk_size, overlap)
    elif strategy == "markdown_heading":
        raw = split_markdown_headings(text, chunk_size, overlap, preserve_headings)
    elif strategy == "structure_aware":
        raw = split_structure_aware(text, chunk_size, overlap, preserve_headings)
    else:
        raw = split_recursive(text, chunk_size, overlap, separators)

    final_chunks: List[Dict[str, Any]] = []
    for item in raw:
        content = item["content"].strip()
        if remove_empty and not content:
            continue
        if len(content) < min_len and len(raw) > 1:
            if final_chunks and len(final_chunks[-1]["content"]) + len(content) + 1 <= max_len:
                final_chunks[-1]["content"] = f"{final_chunks[-1]['content']}\n{content}".strip()
                final_chunks[-1]["char_count"] = len(final_chunks[-1]["content"])
                final_chunks[-1]["token_estimate"] = estimate_tokens(final_chunks[-1]["content"])
                continue
        if len(content) > max_len:
            content = content[:max_len]
        idx = len(final_chunks)
        final_chunks.append(
            {
                "chunk_index": idx,
                "content": content,
                "char_count": len(content),
                "token_estimate": estimate_tokens(content),
                "page_number": item.get("page_number") if preserve_metadata else None,
                "section": item.get("section", "") if preserve_metadata else "",
                "metadata": {"document_name": document_name, "strategy": strategy} if preserve_metadata else {},
            }
        )
    return final_chunks
