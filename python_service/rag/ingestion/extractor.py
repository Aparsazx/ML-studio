import io
import json
import os
import re
from typing import Any, Dict, List, Tuple

from .cleaner import clean_extracted_text, split_markdown_frontmatter


def _extract_pdf_bytes(data: bytes, enable_ocr: bool = False) -> Tuple[str, int, Dict[str, Any], List[str]]:
    warnings: List[str] = []
    try:
        import fitz  # PyMuPDF
    except ImportError as exc:
        raise RuntimeError("PyMuPDF (fitz) is required for PDF extraction in Python.") from exc

    doc = fitz.open(stream=data, filetype="pdf")
    if doc.is_encrypted:
        raise ValueError("Encrypted/password-protected PDF cannot be extracted without decryption.")
    pages: List[str] = []
    for idx, page in enumerate(doc):
        txt = page.get_text("text") or ""
        if not txt.strip() and enable_ocr:
            try:
                import pytesseract
                from PIL import Image

                pix = page.get_pixmap(dpi=200)
                img = Image.open(io.BytesIO(pix.tobytes("png")))
                txt = pytesseract.image_to_string(img, lang="eng+fas")
            except Exception as ocr_exc:
                warnings.append(f"OCR unavailable on page {idx + 1}: {ocr_exc}")
        if txt.strip():
            pages.append(f"--- Page {idx + 1} ---\n{txt.strip()}")
    page_count = max(1, len(doc))
    meta = {k: v for k, v in (doc.metadata or {}).items() if v}
    full_text = clean_extracted_text("\n\n".join(pages), normalize_whitespace=False)
    if not full_text:
        raise ValueError("PDF appears to contain scanned images with no extractable text layer.")
    return full_text, page_count, meta, warnings


def _extract_docx_bytes(data: bytes) -> Tuple[str, int, Dict[str, Any], List[str]]:
    try:
        import docx
    except ImportError as exc:
        raise RuntimeError("python-docx is required for DOCX extraction.") from exc

    document = docx.Document(io.BytesIO(data))
    parts: List[str] = []
    for p in document.paragraphs:
        if p.text.strip():
            style_name = (p.style.name or "").lower() if p.style else ""
            if "heading" in style_name:
                level = "".join(ch for ch in style_name if ch.isdigit()) or "2"
                parts.append(f"{'#' * min(6, int(level))} {p.text.strip()}")
            else:
                parts.append(p.text.strip())
    for table in document.tables:
        for row in table.rows:
            cells = [c.text.strip().replace("\n", " ") for c in row.cells]
            if any(cells):
                parts.append(" | ".join(cells))
    text = clean_extracted_text("\n\n".join(parts), normalize_whitespace=False)
    if not text:
        raise ValueError("DOCX file contains no extractable text.")
    return text, max(1, len(parts) // 30 + 1), {"paragraphs": len(document.paragraphs)}, []


def _extract_html_text(raw: str) -> Tuple[str, Dict[str, Any]]:
    try:
        from bs4 import BeautifulSoup

        soup = BeautifulSoup(raw, "html.parser")
        for tag in soup(["script", "style", "noscript", "svg"]):
            tag.decompose()
        title = soup.title.string.strip() if soup.title and soup.title.string else ""
        lines: List[str] = []
        for el in soup.find_all(["h1", "h2", "h3", "h4", "p", "li", "pre", "td", "th"]):
            txt = el.get_text(" ", strip=True)
            if not txt:
                continue
            if el.name.startswith("h") and el.name[1:].isdigit():
                lines.append(f"{'#' * int(el.name[1:])} {txt}")
            else:
                lines.append(txt)
        body = "\n\n".join(lines) if lines else soup.get_text("\n", strip=True)
        return clean_extracted_text(body, normalize_whitespace=False), {"title": title}
    except ImportError:
        stripped = re.sub(r"<(script|style)[^>]*>[\s\S]*?</\1>", " ", raw, flags=re.I)
        stripped = re.sub(r"<[^>]+>", "\n", stripped)
        return clean_extracted_text(stripped), {}


def extract_document_content(
    filename: str,
    raw_bytes: bytes | None = None,
    raw_text: str | None = None,
    enable_ocr: bool = False,
) -> Dict[str, Any]:
    ext = os.path.splitext(filename)[1].lower().lstrip(".") or "txt"
    warnings: List[str] = []
    meta: Dict[str, Any] = {}
    page_count = 1
    title = os.path.splitext(os.path.basename(filename))[0]

    if ext == "pdf":
        if not raw_bytes:
            raise ValueError("Binary bytes required for PDF extraction.")
        text, page_count, meta, warnings = _extract_pdf_bytes(raw_bytes, enable_ocr=enable_ocr)
    elif ext == "docx":
        if not raw_bytes:
            raise ValueError("Binary bytes required for DOCX extraction.")
        text, page_count, meta, warnings = _extract_docx_bytes(raw_bytes)
    elif ext in ("xlsx", "xls"):
        if not raw_bytes:
            raise ValueError("Binary bytes required for Excel extraction.")
        import pandas as pd

        xls = pd.ExcelFile(io.BytesIO(raw_bytes))
        sheet_blocks: List[str] = []
        for sheet in xls.sheet_names:
            df = xls.parse(sheet)
            sheet_blocks.append(f"## Sheet: {sheet}\n{df.to_csv(index=False)}")
        text = clean_extracted_text("\n\n".join(sheet_blocks), normalize_whitespace=False)
        page_count = len(xls.sheet_names)
        meta["sheets"] = xls.sheet_names
    else:
        decoded = raw_text if raw_text is not None else (raw_bytes.decode("utf-8", errors="replace") if raw_bytes else "")
        if ext in ("html", "htm"):
            text, h_meta = _extract_html_text(decoded)
            meta.update(h_meta)
            if h_meta.get("title"):
                title = h_meta["title"]
        elif ext == "json":
            parsed = json.loads(decoded)
            text = json.dumps(parsed, indent=2, ensure_ascii=False)
        elif ext in ("md", "markdown"):
            fm, body = split_markdown_frontmatter(decoded)
            meta.update(fm)
            text = clean_extracted_text(body, normalize_whitespace=False)
        else:
            text = clean_extracted_text(decoded, normalize_whitespace=False)

    if not text.strip():
        raise ValueError(f"Document '{filename}' yielded empty text after extraction.")

    return {
        "title": title,
        "file_type": ext,
        "text": text,
        "page_count": page_count,
        "char_count": len(text),
        "metadata": meta,
        "warnings": warnings,
    }
