import ipaddress
import socket
from urllib.parse import urlparse
import httpx

from .extractor import extract_document_content

MAX_DOWNLOAD_BYTES = 10 * 1024 * 1024


def validate_public_http_url(url: str) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise ValueError("Only public http:// or https:// URLs are permitted.")
    host = parsed.hostname.lower()
    if host in ("localhost", "127.0.0.1", "::1", "0.0.0.0"):
        raise ValueError("SSRF protection: loopback hostnames are blocked.")
    try:
        infos = socket.getaddrinfo(host, None)
        for info in infos:
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
                raise ValueError(f"SSRF protection: resolved private/reserved IP ({ip}) is blocked.")
    except socket.gaierror as exc:
        raise ValueError(f"Unable to resolve host '{host}'.") from exc
    return parsed.geturl()


def load_from_url(url: str) -> dict:
    safe_url = validate_public_http_url(url)
    with httpx.Client(timeout=15.0, follow_redirects=False) as client:
        resp = client.get(safe_url, headers={"User-Agent": "ML-Studio-AI-RAG-Loader/1.0"})
        resp.raise_for_status()
        content = resp.content
        if len(content) > MAX_DOWNLOAD_BYTES:
            raise ValueError("Remote URL payload exceeds 10 MB safety limit.")
        ctype = resp.headers.get("content-type", "").lower()
        ext = "html" if "html" in ctype else ("json" if "json" in ctype else "txt")
        filename = f"url_document.{ext}"
        return extract_document_content(filename=filename, raw_bytes=content)
