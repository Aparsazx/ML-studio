import copy
import json
import os
import threading
import time
from typing import Any, Callable, Dict, List, Optional
import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset

from preprocessing.processor import fit_and_transform
from training.evaluator import evaluate_classification, evaluate_regression

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(BASE_DIR, "models")
TEMP_DIR = os.path.join(MODELS_DIR, "_tmp")
os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(TEMP_DIR, exist_ok=True)


def safe_resolve_dir(base: str, name: str) -> str:
    clean_name = "".join(c for c in name if c.isalnum() or c in ("_", "-"))
    if not clean_name:
        raise ValueError("Invalid identifier")
    target = os.path.abspath(os.path.join(base, clean_name))
    base_abs = os.path.abspath(base)
    if not target.startswith(base_abs + os.sep):
        raise ValueError("Path traversal blocked")
    return target


def _activation_module(name: str) -> Optional[nn.Module]:
    if name == "relu":
        return nn.ReLU()
    if name == "sigmoid":
        return nn.Sigmoid()
    if name == "tanh":
        return nn.Tanh()
    if name == "gelu":
        return nn.GELU()
    if name == "softmax":
        return nn.Softmax(dim=-1)
    return None


def build_torch_model(
    layers: List[Dict[str, Any]],
    input_dim: int,
    output_dim: int,
    task_type: str,
    loss_fn: str,
) -> nn.Module:
    modules: List[nn.Module] = []
    curr_dim = input_dim

    for spec in layers:
        l_type = spec.get("type", "dense")
        if l_type == "input":
            continue
        elif l_type == "output":
            modules.append(nn.Linear(curr_dim, output_dim))
            curr_dim = output_dim
            # Keep logits raw for BCEWithLogits / CrossEntropyLoss during training
            act = spec.get("activation", "linear")
            if task_type == "regression" and act != "linear":
                mod = _activation_module(act)
                if mod is not None:
                    modules.append(mod)
        elif l_type in ("dense", "hidden"):
            units = int(spec.get("units", 64))
            modules.append(nn.Linear(curr_dim, units))
            curr_dim = units
            if spec.get("batchNormEnabled"):
                modules.append(nn.BatchNorm1d(curr_dim))
            mod = _activation_module(spec.get("activation", "relu"))
            if mod is not None:
                modules.append(mod)
            dr = float(spec.get("dropoutRate", 0.0))
            if dr > 0.0:
                modules.append(nn.Dropout(p=min(0.9, dr)))
        elif l_type == "batch_norm":
            modules.append(nn.BatchNorm1d(curr_dim))
        elif l_type == "dropout":
            dr = float(spec.get("dropoutRate", 0.2))
            if dr > 0.0:
                modules.append(nn.Dropout(p=min(0.9, dr)))

    # Ensure there is always a final linear projection to output_dim
    has_output = any(s.get("type") == "output" for s in layers)
    if not has_output or curr_dim != output_dim:
        modules.append(nn.Linear(curr_dim, output_dim))

    return nn.Sequential(*modules)


def compute_gradient_importance(
    model: nn.Module,
    X_sample: np.ndarray,
    expanded_names: List[str],
    feature_columns: List[str],
    task_type: str,
    device: torch.device,
) -> List[Dict[str, Any]]:
    model.eval()
    X_t = torch.tensor(X_sample[: min(128, len(X_sample))], dtype=torch.float32, device=device, requires_grad=True)
    out = model(X_t)
    if task_type == "regression":
        target_scalar = out.sum()
    else:
        max_logits = out.max(dim=-1).values
        target_scalar = max_logits.sum()
    model.zero_grad()
    target_scalar.backward()
    grads = X_t.grad.abs().mean(dim=0).detach().cpu().numpy()

    method = "gradient_input"
    try:
        import shap  # type: ignore

        if len(X_sample) >= 16:
            bg = torch.tensor(X_sample[: min(32, len(X_sample))], dtype=torch.float32, device=device)
            ev = torch.tensor(X_sample[: min(32, len(X_sample))], dtype=torch.float32, device=device)
            explainer = shap.GradientExplainer(model, bg)
            shap_vals = explainer.shap_values(ev)
            if isinstance(shap_vals, list):
                stacked = np.mean([np.abs(sv) for sv in shap_vals], axis=0)
                grads = np.mean(stacked, axis=0)
            else:
                grads = np.mean(np.abs(shap_vals), axis=0)
                if grads.ndim > 1:
                    grads = np.mean(grads, axis=-1)
            method = "shap"
    except Exception:
        method = "gradient_input"

    # Aggregate one-hot expanded features back to original featureColumns
    agg: Dict[str, float] = {col: 0.0 for col in feature_columns}
    for idx, exp_name in enumerate(expanded_names):
        base = exp_name.split("=", 1)[0]
        if base not in agg:
            base = exp_name
        agg[base] = agg.get(base, 0.0) + float(grads[idx] if idx < len(grads) else 0.0)

    total = sum(agg.values()) or 1.0
    items = [
        {"feature": col, "importance": round(val / total, 4), "method": method}
        for col, val in agg.items()
    ]
    items.sort(key=lambda x: x["importance"], reverse=True)
    return items


def train_pytorch_job(
    job_id: str,
    payload: Dict[str, Any],
    pause_event: threading.Event,
    cancel_event: threading.Event,
    emit: Callable[[Dict[str, Any]], None],
) -> None:
    start_time = time.time()
    torch.manual_seed(int(payload.get("randomSeed", 42)))
    np.random.seed(int(payload.get("randomSeed", 42)))

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    device_name = "cuda" if device.type == "cuda" else "cpu"

    emit({"type": "status", "status": "preparing"})
    prep = fit_and_transform(
        rows=payload["rows"],
        feature_columns=payload["featureColumns"],
        target_column=payload["targetColumn"],
        task_type=payload["taskType"],
        missing_strategy=payload["preprocessing"]["missingStrategy"],
        scaling_strategy=payload["preprocessing"]["scalingStrategy"],
        test_split=float(payload["preprocessing"]["testSplit"]),
        validation_split=float(payload["validationSplit"]),
        random_seed=int(payload["randomSeed"]),
    )

    X_train = prep["X_train"]
    X_val = prep["X_val"]
    X_test = prep["X_test"]
    y_train = prep["y_train"]
    y_val = prep["y_val"]
    y_test = prep["y_test"]
    class_labels: List[str] = prep["class_labels"]

    input_dim = X_train.shape[1]
    task_type: str = payload["taskType"]
    loss_name: str = payload["lossFunction"]
    output_dim = 1 if task_type == "regression" else len(class_labels)

    if task_type == "classification" and loss_name == "binary_crossentropy" and len(class_labels) == 2:
        output_dim = 1

    model = build_torch_model(payload["layers"], input_dim, output_dim, task_type, loss_name).to(device)
    total_params = sum(p.numel() for p in model.parameters() if p.requires_grad)

    if task_type == "regression":
        criterion = nn.L1Loss() if loss_name == "mae" else nn.MSELoss()
    else:
        if output_dim == 1:
            criterion = nn.BCEWithLogitsLoss()
        else:
            criterion = nn.CrossEntropyLoss()

    lr = float(payload["learningRate"])
    opt_name = payload["optimizer"]
    if opt_name == "sgd":
        optimizer = torch.optim.SGD(model.parameters(), lr=lr, momentum=0.9)
    elif opt_name == "rmsprop":
        optimizer = torch.optim.RMSprop(model.parameters(), lr=lr)
    elif opt_name == "adamw":
        optimizer = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=1e-4)
    else:
        optimizer = torch.optim.Adam(model.parameters(), lr=lr)

    batch_size = min(len(X_train), max(1, int(payload["batchSize"])))
    train_ds = TensorDataset(
        torch.tensor(X_train, dtype=torch.float32),
        torch.tensor(y_train, dtype=torch.float32 if (task_type == "regression" or output_dim == 1) else torch.long),
    )
    train_loader = DataLoader(train_ds, batch_size=batch_size, shuffle=True, drop_last=False)

    X_val_t = torch.tensor(X_val, dtype=torch.float32, device=device)
    y_val_t = torch.tensor(
        y_val,
        dtype=torch.float32 if (task_type == "regression" or output_dim == 1) else torch.long,
        device=device,
    )

    epochs = int(payload["epochs"])
    early_stopping = bool(payload.get("earlyStopping", True))
    patience = int(payload.get("earlyStoppingPatience", 10))
    best_val_loss = float("inf")
    best_state = copy.deepcopy(model.state_dict())
    no_improve = 0
    history: List[Dict[str, Any]] = []

    emit({"type": "status", "status": "training", "device": device_name, "totalParameters": total_params})

    for epoch in range(1, epochs + 1):
        while pause_event.is_set():
            if cancel_event.is_set():
                break
            emit({"type": "status", "status": "paused"})
            time.sleep(0.2)

        if cancel_event.is_set():
            emit({"type": "status", "status": "cancelled"})
            return

        model.train()
        running_loss = 0.0
        train_correct = 0
        train_total = 0

        for bx, by in train_loader:
            bx = bx.to(device)
            by = by.to(device)
            if len(bx) == 1 and any(isinstance(m, nn.BatchNorm1d) for m in model.modules()):
                model.eval()
            else:
                model.train()

            optimizer.zero_grad()
            out = model(bx)
            if task_type == "regression" or output_dim == 1:
                loss = criterion(out.view(-1), by.view(-1))
            else:
                loss = criterion(out, by)
            loss.backward()
            optimizer.step()

            running_loss += float(loss.item()) * len(bx)
            train_total += len(bx)
            if task_type == "classification":
                if output_dim == 1:
                    preds = (torch.sigmoid(out.view(-1)) >= 0.5).long()
                    train_correct += int((preds == by.long()).sum().item())
                else:
                    preds = out.argmax(dim=-1)
                    train_correct += int((preds == by).sum().item())

        train_loss = running_loss / max(1, train_total)
        train_acc = (train_correct / max(1, train_total)) if task_type == "classification" else None

        model.eval()
        with torch.no_grad():
            val_out = model(X_val_t)
            if task_type == "regression" or output_dim == 1:
                v_loss = float(criterion(val_out.view(-1), y_val_t.view(-1)).item())
            else:
                v_loss = float(criterion(val_out, y_val_t).item())

            val_acc = None
            if task_type == "classification":
                if output_dim == 1:
                    v_preds = (torch.sigmoid(val_out.view(-1)) >= 0.5).long()
                    val_acc = float((v_preds == y_val_t.long()).float().mean().item())
                else:
                    v_preds = val_out.argmax(dim=-1)
                    val_acc = float((v_preds == y_val_t).float().mean().item())

        elapsed_ms = int((time.time() - start_time) * 1000)
        ep_entry: Dict[str, Any] = {
            "epoch": epoch,
            "trainLoss": round(train_loss, 6),
            "valLoss": round(v_loss, 6),
            "learningRate": lr,
            "elapsedMs": elapsed_ms,
        }
        if train_acc is not None and val_acc is not None:
            ep_entry["trainAcc"] = round(train_acc, 4)
            ep_entry["valAcc"] = round(val_acc, 4)
        history.append(ep_entry)

        emit({"type": "epoch", "metric": ep_entry})

        if v_loss < best_val_loss - 1e-6:
            best_val_loss = v_loss
            best_state = copy.deepcopy(model.state_dict())
            no_improve = 0
        else:
            no_improve += 1
            if early_stopping and no_improve >= patience:
                break

    model.load_state_dict(best_state)
    model.eval()

    X_test_t = torch.tensor(X_test, dtype=torch.float32, device=device)
    with torch.no_grad():
        test_out = model(X_test_t)

    if task_type == "regression":
        y_pred = test_out.view(-1).cpu().numpy()
        eval_res = evaluate_regression(y_test, y_pred)
    else:
        if output_dim == 1:
            p1 = torch.sigmoid(test_out.view(-1)).cpu().numpy()
            probs = np.stack([1.0 - p1, p1], axis=1)
        else:
            probs = torch.softmax(test_out, dim=-1).cpu().numpy()
        y_pred = np.argmax(probs, axis=1)
        eval_res = evaluate_classification(y_test, y_pred, probs, class_labels)

    importance = compute_gradient_importance(
        model,
        X_train,
        prep["prep_state"]["expandedFeatureNames"],
        payload["featureColumns"],
        task_type,
        device,
    )

    temp_id = f"tmp_{job_id}"
    temp_dir = safe_resolve_dir(TEMP_DIR, temp_id)
    os.makedirs(temp_dir, exist_ok=True)
    torch.save({k: v.cpu() for k, v in model.state_dict().items()}, os.path.join(temp_dir, "weights.pt"))
    meta = {
        "taskType": task_type,
        "lossFunction": loss_name,
        "layers": payload["layers"],
        "inputDim": input_dim,
        "outputDim": output_dim,
        "totalParameters": total_params,
        "classLabels": class_labels,
        "preprocessing": prep["prep_state"],
        "featureImportance": importance,
        "metrics": eval_res["metrics"],
    }
    with open(os.path.join(temp_dir, "metadata.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f)

    duration_ms = int((time.time() - start_time) * 1000)
    emit(
        {
            "type": "completed",
            "result": {
                "jobId": job_id,
                "taskType": task_type,
                "backendEngine": "pytorch-fastapi",
                "device": device_name,
                "metrics": eval_res["metrics"],
                "visuals": {**eval_res["visuals"], "featureImportance": importance},
                "history": history,
                "featureImportance": importance,
                "resolvedInputDim": input_dim,
                "resolvedOutputDim": output_dim,
                "totalParameters": total_params,
                "durationMs": duration_ms,
                "tempArtifactId": temp_id,
                "classLabels": class_labels,
                "preprocessingSummary": prep["prep_state"],
            },
        }
    )
