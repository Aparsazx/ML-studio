from typing import Any, Dict, List, Optional, Tuple
import numpy as np


def _is_missing(val: Any) -> bool:
    if val is None:
        return True
    if isinstance(val, float) and (np.isnan(val) or np.isinf(val)):
        return True
    if isinstance(val, str) and val.strip() == "":
        return True
    return False


def _to_float(val: Any) -> Optional[float]:
    if isinstance(val, bool):
        return 1.0 if val else 0.0
    if isinstance(val, (int, float)):
        return float(val) if np.isfinite(val) else None
    if isinstance(val, str):
        s = val.strip()
        if not s:
            return None
        try:
            f = float(s)
            return f if np.isfinite(f) else None
        except ValueError:
            return None
    return None


def fit_and_transform(
    rows: List[Dict[str, Any]],
    feature_columns: List[str],
    target_column: str,
    task_type: str,
    missing_strategy: str,
    scaling_strategy: str,
    test_split: float,
    validation_split: float,
    random_seed: int,
) -> Dict[str, Any]:
    rng = np.random.default_rng(random_seed)

    # Filter rows with valid targets
    valid_rows: List[Dict[str, Any]] = []
    for r in rows:
        t_val = r.get(target_column)
        if _is_missing(t_val):
            continue
        if task_type == "regression":
            if _to_float(t_val) is None:
                continue
        if missing_strategy == "drop":
            if any(_is_missing(r.get(col)) for col in feature_columns):
                continue
        valid_rows.append(r)

    if len(valid_rows) < 12:
        raise ValueError(
            f"At least 12 valid rows are required after filtering target/missing values (found {len(valid_rows)})."
        )

    perm = rng.permutation(len(valid_rows))
    shuffled = [valid_rows[int(i)] for i in perm]

    n_total = len(shuffled)
    n_test = max(2, min(n_total - 4, int(round(n_total * test_split))))
    n_rem = n_total - n_test
    n_val = max(2, min(n_rem - 4, int(round(n_rem * validation_split))))
    n_train = n_rem - n_val

    train_rows = shuffled[:n_train]
    val_rows = shuffled[n_train : n_train + n_val]
    test_rows = shuffled[n_train + n_val :]

    # Detect numeric vs categorical columns purely from train_rows
    is_numeric_col: Dict[str, bool] = {}
    categorical_maps: Dict[str, List[str]] = {}
    expanded_names: List[str] = []

    for col in feature_columns:
        non_null = [r.get(col) for r in train_rows if not _is_missing(r.get(col))]
        num_count = sum(1 for v in non_null if _to_float(v) is not None)
        is_num = len(non_null) > 0 and (num_count / len(non_null)) >= 0.85
        is_numeric_col[col] = is_num
        if is_num:
            expanded_names.append(col)
        else:
            cats = sorted({str(v) for v in non_null})[:24]
            categorical_maps[col] = cats
            if cats:
                for c in cats:
                    expanded_names.append(f"{col}={c}")
            else:
                expanded_names.append(col)

    def encode_raw(split_rows: List[Dict[str, Any]]) -> np.ndarray:
        dim = len(expanded_names)
        mat = np.full((len(split_rows), dim), np.nan, dtype=np.float32)
        for i, row in enumerate(split_rows):
            pos = 0
            for col in feature_columns:
                val = row.get(col)
                if is_numeric_col[col]:
                    parsed = _to_float(val)
                    mat[i, pos] = parsed if parsed is not None else np.nan
                    pos += 1
                else:
                    cats = categorical_maps.get(col, [])
                    if not cats:
                        mat[i, pos] = 0.0
                        pos += 1
                    else:
                        s_val = "" if _is_missing(val) else str(val)
                        for c in cats:
                            mat[i, pos] = 1.0 if s_val == c else 0.0
                            pos += 1
        return mat

    X_train_raw = encode_raw(train_rows)
    X_val_raw = encode_raw(val_rows)
    X_test_raw = encode_raw(test_rows)

    dim = X_train_raw.shape[1]
    medians = np.zeros(dim, dtype=np.float32)
    means = np.zeros(dim, dtype=np.float32)
    stds = np.ones(dim, dtype=np.float32)
    mins = np.zeros(dim, dtype=np.float32)
    maxs = np.ones(dim, dtype=np.float32)

    for d in range(dim):
        col_vals = X_train_raw[:, d]
        valid = col_vals[~np.isnan(col_vals)]
        if len(valid) == 0:
            fill_val = 0.0
        elif missing_strategy == "mean":
            fill_val = float(np.mean(valid))
        elif missing_strategy == "mode":
            vals, counts = np.unique(valid, return_counts=True)
            fill_val = float(vals[int(np.argmax(counts))])
        else:
            fill_val = float(np.median(valid))
        medians[d] = fill_val

    def impute(arr: np.ndarray) -> np.ndarray:
        out = arr.copy()
        for d in range(dim):
            mask = np.isnan(out[:, d])
            out[mask, d] = medians[d]
        return out

    X_train_imp = impute(X_train_raw)
    X_val_imp = impute(X_val_raw)
    X_test_imp = impute(X_test_raw)

    for d in range(dim):
        col = X_train_imp[:, d]
        means[d] = float(np.mean(col))
        sd = float(np.std(col))
        stds[d] = sd if sd > 1e-8 else 1.0
        mins[d] = float(np.min(col))
        mx = float(np.max(col))
        maxs[d] = mx if abs(mx - mins[d]) > 1e-8 else mins[d] + 1.0

    def scale(arr: np.ndarray) -> np.ndarray:
        if scaling_strategy == "standard":
            return (arr - means) / stds
        if scaling_strategy == "minmax":
            return (arr - mins) / (maxs - mins)
        return arr

    X_train = scale(X_train_imp).astype(np.float32)
    X_val = scale(X_val_imp).astype(np.float32)
    X_test = scale(X_test_imp).astype(np.float32)

    class_labels: List[str] = []
    if task_type == "classification":
        class_labels = sorted({str(r.get(target_column)) for r in shuffled})
        if len(class_labels) < 2:
            raise ValueError("Classification requires at least 2 distinct target classes.")
        if len(class_labels) > 50:
            raise ValueError(
                f"Target column has {len(class_labels)} unique classes; consider Regression instead."
            )
        label_map = {lbl: idx for idx, lbl in enumerate(class_labels)}
        y_train = np.array([label_map[str(r.get(target_column))] for r in train_rows], dtype=np.int64)
        y_val = np.array([label_map[str(r.get(target_column))] for r in val_rows], dtype=np.int64)
        y_test = np.array([label_map[str(r.get(target_column))] for r in test_rows], dtype=np.int64)
    else:
        y_train = np.array([_to_float(r.get(target_column)) for r in train_rows], dtype=np.float32)
        y_val = np.array([_to_float(r.get(target_column)) for r in val_rows], dtype=np.float32)
        y_test = np.array([_to_float(r.get(target_column)) for r in test_rows], dtype=np.float32)

    prep_state = {
        "featureColumns": list(feature_columns),
        "isNumericCol": is_numeric_col,
        "categoricalMaps": categorical_maps,
        "expandedFeatureNames": expanded_names,
        "medians": [float(x) for x in medians],
        "means": [float(x) for x in means],
        "stds": [float(x) for x in stds],
        "mins": [float(x) for x in mins],
        "maxs": [float(x) for x in maxs],
        "scalingStrategy": scaling_strategy,
    }

    return {
        "X_train": X_train,
        "X_val": X_val,
        "X_test": X_test,
        "y_train": y_train,
        "y_val": y_val,
        "y_test": y_test,
        "class_labels": class_labels,
        "prep_state": prep_state,
    }


def transform_rows(
    rows: List[Dict[str, Any]], prep_state: Dict[str, Any]
) -> Tuple[np.ndarray, List[List[str]]]:
    feature_columns: List[str] = prep_state["featureColumns"]
    is_numeric_col: Dict[str, bool] = prep_state["isNumericCol"]
    categorical_maps: Dict[str, List[str]] = prep_state["categoricalMaps"]
    medians = np.array(prep_state["medians"], dtype=np.float32)
    means = np.array(prep_state["means"], dtype=np.float32)
    stds = np.array(prep_state["stds"], dtype=np.float32)
    mins = np.array(prep_state["mins"], dtype=np.float32)
    maxs = np.array(prep_state["maxs"], dtype=np.float32)
    scaling_strategy: str = prep_state.get("scalingStrategy", "standard")
    dim = len(prep_state["expandedFeatureNames"])

    out = np.zeros((len(rows), dim), dtype=np.float32)
    notes_per_row: List[List[str]] = []

    for i, row in enumerate(rows):
        notes: List[str] = []
        pos = 0
        for col in feature_columns:
            val = row.get(col)
            if is_numeric_col.get(col, True):
                parsed = _to_float(val)
                if parsed is None:
                    notes.append(f"Missing or invalid numeric value for '{col}', imputed with training fill.")
                    out[i, pos] = medians[pos]
                else:
                    out[i, pos] = parsed
                pos += 1
            else:
                cats = categorical_maps.get(col, [])
                if not cats:
                    out[i, pos] = 0.0
                    pos += 1
                else:
                    s_val = "" if _is_missing(val) else str(val)
                    if s_val not in cats:
                        notes.append(f"Unseen or empty category '{s_val}' for '{col}'.")
                    for c in cats:
                        out[i, pos] = 1.0 if s_val == c else 0.0
                        pos += 1
        notes_per_row.append(notes)

    if scaling_strategy == "standard":
        out = (out - means) / np.where(stds > 1e-8, stds, 1.0)
    elif scaling_strategy == "minmax":
        denom = np.where(np.abs(maxs - mins) > 1e-8, maxs - mins, 1.0)
        out = (out - mins) / denom

    return out.astype(np.float32), notes_per_row
