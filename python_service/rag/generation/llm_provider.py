import httpx


def call_local_llm(provider: str, model: str, base_url: str, system: str, user: str) -> str:
    clean = base_url.rstrip("/")
    with httpx.Client(timeout=45.0) as client:
        if provider == "ollama":
            r = client.post(
                f"{clean}/api/chat",
                json={
                    "model": model,
                    "stream": False,
                    "messages": [
                        {"role": "system", "content": system},
                        {"role": "user", "content": user},
                    ],
                },
            )
            r.raise_for_status()
            return str(r.json().get("message", {}).get("content", "")).strip()
        r = client.post(
            f"{clean}/chat/completions",
            json={
                "model": model,
                "stream": False,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            },
        )
        r.raise_for_status()
        choices = r.json().get("choices", [])
        return str(choices[0].get("message", {}).get("content", "")).strip() if choices else ""
