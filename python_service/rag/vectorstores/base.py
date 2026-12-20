import os
import re
from pathlib import Path


def resolve_kb_storage_path(base_dir: str, kb_id: str) -> Path:
    if not re.match(r"^[a-zA-Z0-9_-]{3,80}$", kb_id):
        raise ValueError("Invalid knowledge base ID")
    base = Path(base_dir).resolve()
    target = (base / kb_id).resolve()
    if not str(target).startswith(str(base) + os.sep):
        raise ValueError("Path traversal rejected")
    target.mkdir(parents=True, exist_ok=True)
    return target
