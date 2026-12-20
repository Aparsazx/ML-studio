import type { DatasetRecord, TrainingConfig, TransformationStep } from "../types.ts";
import { getAlgorithmSpec } from "./algorithms.ts";

function pyValue(v: unknown): string {
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return String(v);
  return `"${String(v)}"`;
}

export function generatePythonPipeline(
  dataset: DatasetRecord | null,
  config: TrainingConfig,
  history: TransformationStep[] = []
): string {
  const spec = getAlgorithmSpec(config.algorithm);
  const filename = dataset?.filename || "dataset.csv";
  const format = dataset?.format || "csv";
  const featureList = config.featureColumns.length > 0 ? config.featureColumns : ["feature_1", "feature_2"];
  const featuresPy = featureList.map((f) => `"${f}"`).join(", ");

  const hpArgs = Object.entries(config.hyperparameters)
    .map(([k, v]) => `${k}=${pyValue(v)}`)
    .join(", ");

  const loadSnippet =
    format === "xlsx" || format === "xls"
      ? `df = pd.read_excel("${filename}")`
      : format === "json"
      ? `df = pd.read_json("${filename}")`
      : `df = pd.read_csv("${filename}")`;

  const historyComments =
    history.length > 0
      ? history.map((h, i) => `# Step ${i + 1}: ${h.description}`).join("\n")
      : "# No manual pre-cleaning steps recorded; pipeline handles imputation & encoding safely.";

  if (config.problemType === "clustering") {
    return `"""
ML Studio AI — Reproducible Scikit-Learn Clustering Pipeline
Dataset: ${filename}
Algorithm: ${spec.name} (${spec.sklearnClass})
"""

import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.metrics import silhouette_score, davies_bouldin_score, calinski_harabasz_score
${spec.sklearnImport}

# 1. Load Dataset
${loadSnippet}

# Recorded Dataset Transformations
${historyComments}

# 2. Feature Selection
feature_columns = [${featuresPy}]
X = df[feature_columns].copy()

numeric_features = X.select_dtypes(include=[np.number]).columns.tolist()
categorical_features = X.select_dtypes(exclude=[np.number]).columns.tolist()

# 3. Preprocessing Pipeline
preprocessor = ColumnTransformer(
    transformers=[
        ("num", Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ${config.scaleFeatures ? `("scaler", StandardScaler()),` : `# Scaling disabled`}
        ]), numeric_features),
        ("cat", Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore")),
        ]), categorical_features),
    ]
)

# 4. Model & Fit
model = ${spec.sklearnClass}(${hpArgs})
pipeline = Pipeline([
    ("preprocessor", preprocessor),
    ("clusterer", model),
])

X_processed = preprocessor.fit_transform(X)
labels = model.fit_predict(X_processed)
df["cluster"] = labels

# 5. Clustering Evaluation
unique_labels = set(labels) - {-1}
if len(unique_labels) >= 2:
    mask = labels != -1
    print(f"Clusters Found: {len(unique_labels)}")
    print(f"Silhouette Score: {silhouette_score(X_processed[mask], labels[mask]):.4f}")
    print(f"Davies-Bouldin Index: {davies_bouldin_score(X_processed[mask], labels[mask]):.4f}")
    print(f"Calinski-Harabasz Score: {calinski_harabasz_score(X_processed[mask], labels[mask]):.2f}")
else:
    print("Fewer than 2 valid clusters found; adjust hyperparameters.")
`;
  }

  const targetCol = config.targetColumn || "target";
  const isReg = config.problemType === "regression";

  const metricsImport = isReg
    ? `from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score`
    : `from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score, classification_report, confusion_matrix`;

  const evalBlock = isReg
    ? `y_pred = pipeline.predict(X_test)
mae = mean_absolute_error(y_test, y_pred)
mse = mean_squared_error(y_test, y_pred)
rmse = np.sqrt(mse)
r2 = r2_score(y_test, y_pred)

print(f"MAE:  {mae:.4f}")
print(f"MSE:  {mse:.4f}")
print(f"RMSE: {rmse:.4f}")
print(f"R2:   {r2:.4f}")`
    : `y_pred = pipeline.predict(X_test)
print(f"Accuracy:  {accuracy_score(y_test, y_pred):.4f}")
print(f"Precision: {precision_score(y_test, y_pred, average='macro', zero_division=0):.4f}")
print(f"Recall:    {recall_score(y_test, y_pred, average='macro', zero_division=0):.4f}")
print(f"F1 Score:  {f1_score(y_test, y_pred, average='macro', zero_division=0):.4f}")
print("\\nConfusion Matrix:\\n", confusion_matrix(y_test, y_pred))
print("\\nClassification Report:\\n", classification_report(y_test, y_pred, zero_division=0))`;

  const cvBlock =
    config.validationStrategy === "k_fold_cv"
      ? `
# ${config.cvFolds}-Fold Cross-Validation
cv_scores = cross_val_score(pipeline, X, y, cv=${config.cvFolds}, scoring="${isReg ? "r2" : "accuracy"}")
print(f"CV Mean: {cv_scores.mean():.4f} (+/- {cv_scores.std():.4f})")`
      : "";

  const randomStateArg =
    spec.id.includes("forest") || spec.id.includes("tree") || spec.id === "logistic_regression"
      ? `${hpArgs ? hpArgs + ", " : ""}random_state=${config.randomState}`
      : hpArgs;

  return `"""
ML Studio AI — Reproducible Scikit-Learn ${isReg ? "Regression" : "Classification"} Pipeline
Dataset: ${filename}
Algorithm: ${spec.name} (${spec.sklearnClass})
"""

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.model_selection import train_test_split${config.validationStrategy === "k_fold_cv" ? ", cross_val_score" : ""}
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
${spec.sklearnImport}
${metricsImport}

# 1. Load Dataset
${loadSnippet}

# Recorded Dataset Transformations
${historyComments}

# 2. Feature & Target Selection
feature_columns = [${featuresPy}]
target_column = "${targetCol}"

df_clean = df.dropna(subset=[target_column]).copy()
X = df_clean[feature_columns]
y = df_clean[target_column]

numeric_features = X.select_dtypes(include=[np.number]).columns.tolist()
categorical_features = X.select_dtypes(exclude=[np.number]).columns.tolist()

# 3. Leakage-Safe Preprocessing Pipeline (fitted only on training folds)
preprocessor = ColumnTransformer(
    transformers=[
        ("num", Pipeline([
            ("imputer", SimpleImputer(strategy="median")),
            ${config.scaleFeatures ? `("scaler", StandardScaler()),` : `# Scaling disabled`}
        ]), numeric_features),
        ("cat", Pipeline([
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore")),
        ]), categorical_features),
    ]
)

# 4. Train / Test Split
X_train, X_test, y_train, y_test = train_test_split(
    X, y,
    test_size=${config.testSize},
    random_state=${config.randomState},
    ${!isReg ? "stratify=y" : ""}
)

# 5. Build & Train Model
model = ${spec.sklearnClass}(${randomStateArg})
pipeline = Pipeline([
    ("preprocessor", preprocessor),
    ("model", model),
])

pipeline.fit(X_train, y_train)

# 6. Evaluate on Held-Out Test Set
${evalBlock}
${cvBlock}

# 7. Save Trained Pipeline
joblib.dump(pipeline, "${spec.id}_pipeline.joblib")
print("Saved trained pipeline to ${spec.id}_pipeline.joblib")
`;
}
