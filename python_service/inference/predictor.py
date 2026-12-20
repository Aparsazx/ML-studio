import json
import os
import shutil
import time
from typing import Any, Dict, List
import numpy as np
import torch

from preprocessing.processor import transform_rows
from training.trainer import (
    MODELS_DIR,
    TEMP_DIR,
    build_torch_model,
    safe_resolve_dir,
)


def _locate_model_dir(model_id: str) -> str:
    if model_id.startswith("tmp_"):
        d = safe_resolve_dir(TEMP_DIR, model_id)
    else:
        d = safe_resolve_dir(MODELS_DIR, model_id)
    if not os.path.exists(os.path.join(d, "metadata.json")):
        raise FileNotFoundError(f"Model artifact '{model_id}' not found")
    return d


def save_temp_model(temp_id: str, target_model_id: str) -> str:
    src = safe_resolve_dir(TEMP_DIR, temp_id)
    if not os.path.exists(os.path.join(src, "weights.pt")):
        raise FileNotFoundError("Temporary trained model weights not found")
    dst = safe_resolve_dir(MODELS_DIR, target_model_id)
    os.makedirs(dst, exist_ok=True)
    shutil.copy2(os.path.join(src, "weights.pt"), os.path.join(dst, "weights.pt"))
    shutil.copy2(os.path.join(src, "metadata.json"), os.path.join(dst, "metadata.json"))
    return target_model_id


def delete_saved_model(model_id: str) -> None:
    dst = safe_resolve_dir(MODELS_DIR, model_id)
    if os.path.exists(dst):
        shutil.rmtree(dst, ignore_errors=True)


def run_prediction(model_id: str, rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    t0 = time.time()
    model_dir = _locate_model_dir(model_id)
    with open(os.path.join(model_dir, "metadata.json"), "r", encoding="utf-8") as f:
        meta = json.load(f)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    model = build_torch_model(
        layers=meta["layers"],
        input_dim=int(meta["inputDim"]),
        output_dim=int(meta["outputDim"]),
        task_type=meta["taskType"],
        loss_fn=meta.get("lossFunction", "crossentropy"),
    )
    # Strictly load tensors only with weights_only=True
    state_dict = torch.load(os.path.join(model_dir, "weights.pt"), map_location="cpu", weights_only=True)
    model.load_state_dict(state_dict)
    model.to(device)
    model.eval()

    X, notes_per_row = transform_rows(rows, meta["preprocessing"])
    X_t = torch.tensor(X, dtype=torch.float32, device=device)

    with torch.no_grad():
        out = model(X_t)

    task_type: str = meta["taskType"]
    class_labels: List[str] = meta.get("classLabels", [])
    predictions: List[Dict[str, Any]] = []

    if task_type == "regression":
        vals = out.view(-1).cpu().numpy()
        for i, val in enumerate(vals):
            predictions.append(
                {
                    "prediction": round(float(val), 6),
                    "confidence": None,  # Never invent confidence for regression
                    "validationNotes": notes_per_row[i],
                }
            )
    else:
        if int(meta["outputDim"]) == 1 and len(class_labels) == 2:
            p1 = torch.sigmoid(out.view(-1)).cpu().numpy()
            probs = np.stack([1.0 - p1, p1], axis=1)
        else:
            probs = torch.softmax(out, dim=-1).cpu().numpy()

        for i in range(len(rows)):
            row_probs = probs[i]
            best_idx = int(np.argmax(row_probs))
            prob_items = sorted(
                [
                    {"label": class_labels[c], "probability": round(float(row_probs[c]), 4)}
                    for c in range(len(class_labels))
                ],
                key=lambda x: x["probability"],
                reverse=True,
            )
            predictions.append(
                {
                    "prediction": class_labels[best_idx] if best_idx < len(class_labels) else str(best_idx),
                    "confidence": round(float(row_probs[best_idx]), 4),
                    "probabilities": prob_items,
                    "validationNotes": notes_per_row[i],
                }
            )

    latency_ms = max(1, int((time.time() - t0) * 1000))
    return {
        "predictions": predictions,
        "featureImportance": meta.get("featureImportance", []),
        "metrics": meta.get("metrics", {}),
        "device": "cuda" if device.type == "cuda" else "cpu",
        "latencyMs": latency_ms,
    }
