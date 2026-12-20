import math
import re
from typing import Any, Dict, List


def estimate_tokens(text: str) -> int:
    if not text:
        return 0
    return max(1, math.ceil(len(text) / 3.8))


def _apply_overlap(chunks: List[Dict[str, Any]], overlap: int, max_len: int) -> List[Dict[str, Any]]:
    if overlap <= 0 or len(chunks) <= 1:
        return chunks
    out: List[Dict[str, Any]] = []
    for i, item in enumerate(chunks):
        content = item["content"]
        if i > 0:
            prev = chunks[i - 1]["content"]
            tail = prev[-overlap:].lstrip()
            if tail and not content.startswith(tail):
                candidate = f"{tail} {content}".strip()
                if len(candidate) <= max_len:
                    content = candidate
        out.append({**item, "content": content})
    return out


def split_fixed_size(text: str, chunk_size: int, overlap: int) -> List[Dict[str, Any]]:
    step = max(20, chunk_size - min(overlap, chunk_size - 10))
    chunks: List[Dict[str, Any]] = []
    idx = 0
    while idx < len(text):
        piece = text[idx : idx + chunk_size].strip()
        if piece:
            chunks.append({"content": piece, "section": "", "page_number": None})
        idx += step
    return chunks


def split_recursive(text: str, chunk_size: int, overlap: int, separators: List[str]) -> List[Dict[str, Any]]:
    def _rec(segment: str, seps: List[str]) -> List[str]:
        if len(segment) <= chunk_size or not seps:
            return [segment]
        sep = seps[0]
        parts = segment.split(sep) if sep else list(segment)
        merged: List[str] = []
        buf = ""
        for part in parts:
            joiner = sep if buf and sep else ""
            cand = f"{buf}{joiner}{part}"
            if len(cand) <= chunk_size:
                buf = cand
            else:
                if buf:
                    merged.append(buf)
                if len(part) > chunk_size and len(seps) > 1:
                    merged.extend(_rec(part, seps[1:]))
                    buf = ""
                else:
                    buf = part
        if buf:
            merged.append(buf)
        return merged

    raw_pieces = [p.strip() for p in _rec(text, separators or ["\n\n", "\n", ". ", " "]) if p.strip()]
    return _apply_overlap(
        [{"content": p, "section": "", "page_number": None} for p in raw_pieces],
        overlap,
        max(chunk_size * 2, chunk_size + overlap + 100),
    )


def split_paragraphs(text: str, chunk_size: int, overlap: int) -> List[Dict[str, Any]]:
    paras = [p.strip() for p in re.split(r"\n\s*\n+", text) if p.strip()]
    chunks: List[Dict[str, Any]] = []
    buf = ""
    for p in paras:
        if len(buf) + len(p) + 2 <= chunk_size:
            buf = f"{buf}\n\n{p}".strip() if buf else p
        else:
            if buf:
                chunks.append({"content": buf, "section": "", "page_number": None})
            buf = p
    if buf:
        chunks.append({"content": buf, "section": "", "page_number": None})
    return _apply_overlap(chunks, overlap, max(chunk_size * 2, chunk_size + overlap + 100))


def split_sentences(text: str, chunk_size: int, overlap: int) -> List[Dict[str, Any]]:
    sents = [s.strip() for s in re.split(r"(?<=[.!?؟])\s+", text) if s.strip()]
    chunks: List[Dict[str, Any]] = []
    buf = ""
    for s in sents:
        if len(buf) + len(s) + 1 <= chunk_size:
            buf = f"{buf} {s}".strip() if buf else s
        else:
            if buf:
                chunks.append({"content": buf, "section": "", "page_number": None})
            buf = s
    if buf:
        chunks.append({"content": buf, "section": "", "page_number": None})
    return _apply_overlap(chunks, overlap, max(chunk_size * 2, chunk_size + overlap + 100))


def split_markdown_headings(text: str, chunk_size: int, overlap: int, preserve_headings: bool) -> List[Dict[str, Any]]:
    sections: List[Dict[str, Any]] = []
    current_heading = "Introduction"
    buf_lines: List[str] = []
    for line in text.splitlines():
        if re.match(r"^#{1,6}\s+", line.strip()):
            if buf_lines:
                sections.append({"heading": current_heading, "body": "\n".join(buf_lines).strip()})
                buf_lines = []
            current_heading = line.strip().lstrip("#").strip()
            if preserve_headings:
                buf_lines.append(line.strip())
        else:
            buf_lines.append(line)
    if buf_lines:
        sections.append({"heading": current_heading, "body": "\n".join(buf_lines).strip()})

    out: List[Dict[str, Any]] = []
    for sec in sections:
        if not sec["body"]:
            continue
        sub = split_recursive(sec["body"], chunk_size, overlap, ["\n\n", "\n", ". ", " "])
        for item in sub:
            out.append({**item, "section": sec["heading"]})
    return out


def split_structure_aware(text: str, chunk_size: int, overlap: int, preserve_headings: bool) -> List[Dict[str, Any]]:
    page_blocks = re.split(r"---\s*Page\s+(\d+)\s*---", text)
    if len(page_blocks) > 1:
        out: List[Dict[str, Any]] = []
        # page_blocks alternates [pre, page_num, body, page_num, body, ...]
        if page_blocks[0].strip():
            for item in split_markdown_headings(page_blocks[0], chunk_size, overlap, preserve_headings):
                out.append({**item, "page_number": 1})
        for i in range(1, len(page_blocks), 2):
            pnum = int(page_blocks[i])
            body = page_blocks[i + 1] if i + 1 < len(page_blocks) else ""
            for item in split_markdown_headings(body, chunk_size, overlap, preserve_headings):
                out.append({**item, "page_number": pnum})
        return out
    return split_markdown_headings(text, chunk_size, overlap, preserve_headings)
