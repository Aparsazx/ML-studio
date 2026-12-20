import re
from typing import List


def _tokens(text: str) -> set[str]:
    return set(re.findall(r"[\w\u0600-\u06FF]{2,}", text.lower()))


def compute_generation_estimates(question: str, answer: str, contexts: List[str], expected_answer: str = "") -> dict:
    ans_tok = _tokens(answer)
    ctx_tok = _tokens("\n".join(contexts))
    q_tok = _tokens(question)
    exp_tok = _tokens(expected_answer)

    faithfulness = len(ans_tok & ctx_tok) / max(1, len(ans_tok)) if ans_tok else 0.0
    ctx_rel = len(q_tok & ctx_tok) / max(1, len(q_tok)) if q_tok else 0.0
    ans_rel = (
        len(ans_tok & exp_tok) / max(1, len(exp_tok))
        if exp_tok
        else len(ans_tok & q_tok) / max(1, len(q_tok))
    )
    has_cite = 1.0 if re.search(r"\[Source\s+\d+\]|\[Chunk", answer, re.I) else (0.5 if contexts and faithfulness > 0.35 else 0.0)
    return {
        "answerRelevance": round(min(1.0, ans_rel), 4),
        "faithfulness": round(min(1.0, faithfulness), 4),
        "contextRelevance": round(min(1.0, ctx_rel), 4),
        "citationAccuracy": round(min(1.0, has_cite), 4),
        "isAutomatedEstimate": True,
    }
