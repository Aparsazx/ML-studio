from typing import Any, Dict, List
import numpy as np


def evaluate_regression(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, Any]:
    y_t = y_true.astype(np.float64).reshape(-1)
    y_p = y_pred.astype(np.float64).reshape(-1)
    n = len(y_t)
    if n == 0:
        return {
            "metrics": {"mae": 0.0, "mse": 0.0, "rmse": 0.0, "r2": 0.0},
            "visuals": {"actualVsPredicted": [], "residuals": []},
        }

    err = y_t - y_p
    mae = float(np.mean(np.abs(err)))
    mse = float(np.mean(err ** 2))
    rmse = float(np.sqrt(mse))
    ss_tot = float(np.sum((y_t - np.mean(y_t)) ** 2))
    ss_res = float(np.sum(err ** 2))
    r2 = float(1.0 - ss_res / ss_tot) if ss_tot > 1e-12 else 0.0

    limit = min(n, 250)
    actual_vs_pred = [
        {"actual": round(float(y_t[i]), 4), "predicted": round(float(y_p[i]), 4)}
        for i in range(limit)
    ]
    residuals = [
        {"predicted": round(float(y_p[i]), 4), "residual": round(float(err[i]), 4)}
        for i in range(limit)
    ]

    return {
        "metrics": {
            "mae": round(mae, 4),
            "mse": round(mse, 4),
            "rmse": round(rmse, 4),
            "r2": round(r2, 4),
        },
        "visuals": {
            "actualVsPredicted": actual_vs_pred,
            "residuals": residuals,
        },
    }


def evaluate_classification(
    y_true: np.ndarray,
    y_pred: np.ndarray,
    probs: np.ndarray,
    class_labels: List[str],
) -> Dict[str, Any]:
    n = len(y_true)
    k = len(class_labels)
    matrix = [[0 for _ in range(k)] for _ in range(k)]
    correct = 0

    for i in range(n):
        t = int(y_true[i])
        p = int(y_pred[i])
        if 0 <= t < k and 0 <= p < k:
            matrix[t][p] += 1
            if t == p:
                correct += 1

    prec_sum = 0.0
    rec_sum = 0.0
    f1_sum = 0.0
    active = 0

    for c in range(k):
        tp = matrix[c][c]
        fp = sum(matrix[r][c] for r in range(k) if r != c)
        fn = sum(matrix[c][r] for r in range(k) if r != c)
        if tp + fn == 0 and tp + fp == 0:
            continue
        active += 1
        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * prec * rec) / (prec + rec) if (prec + rec) > 0 else 0.0
        prec_sum += prec
        rec_sum += rec
        f1_sum += f1

    accuracy = (correct / n) if n > 0 else 0.0
    precision = (prec_sum / active) if active > 0 else 0.0
    recall = (rec_sum / active) if active > 0 else 0.0
    f1_score = (f1_sum / active) if active > 0 else 0.0

    return {
        "metrics": {
            "accuracy": round(float(accuracy), 4),
            "precision": round(float(precision), 4),
            "recall": round(float(recall), 4),
            "f1": round(float(f1_score), 4),
        },
        "visuals": {
            "confusionMatrix": {
                "labels": class_labels,
                "matrix": matrix,
            }
        },
    }
