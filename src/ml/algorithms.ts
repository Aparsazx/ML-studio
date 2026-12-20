import type { AlgorithmId, AlgorithmSpec, DatasetProfile, ProblemType } from "../types.ts";

export const ALGORITHMS: AlgorithmSpec[] = [
  // REGRESSION
  {
    id: "linear_regression",
    name: "Linear Regression",
    problemType: "regression",
    sklearnClass: "LinearRegression",
    sklearnImport: "from sklearn.linear_model import LinearRegression",
    description: "Fits a linear hyperplane by minimizing residual sum of squares between observed targets and linear predictions.",
    mathModel: {
      equation: "ŷ = w₁x₁ + w₂x₂ + ... + wₙxₙ + b = wᵀx + b",
      objective: "min(w, b)  ∑ᵢ (yᵢ − (wᵀxᵢ + b))²",
      variables: "w: feature weights, b: intercept (bias), xᵢ: input features, ŷ: predicted value",
    },
    useCases: ["House price estimation", "Sales forecasting", "Continuous trend modeling"],
    advantages: ["Fast training and inference", "Highly interpretable feature weights", "No hyperparameter tuning needed"],
    limitations: ["Assumes linear relationship", "Sensitive to multicollinearity and outliers"],
    hyperparameters: [
      { key: "fit_intercept", label: "Fit Intercept", type: "boolean", defaultValue: true, description: "Whether to calculate the intercept for this model." },
    ],
  },
  {
    id: "ridge",
    name: "Ridge Regression (L2)",
    problemType: "regression",
    sklearnClass: "Ridge",
    sklearnImport: "from sklearn.linear_model import Ridge",
    description: "Linear regression with L2 regularization penalty that shrinks large weights to prevent overfitting.",
    mathModel: {
      equation: "ŷ = wᵀx + b",
      objective: "min(w, b)  ∑ᵢ (yᵢ − (wᵀxᵢ + b))² + α‖w‖₂²",
      variables: "α ≥ 0: L2 penalty strength, ‖w‖₂² = ∑ⱼ wⱼ²: squared Euclidean norm of weights",
    },
    useCases: ["Correlated numeric predictors", "High-dimensional regression", "Stabilizing noisy linear fits"],
    advantages: ["Handles multicollinearity well", "Reduces model variance"],
    limitations: ["Does not perform sparse feature selection", "Requires feature scaling"],
    hyperparameters: [
      { key: "alpha", label: "Regularization Alpha", type: "number", defaultValue: 1.0, min: 0.001, max: 100, step: 0.1, description: "L2 regularization strength; larger values specify stronger regularization." },
    ],
  },
  {
    id: "lasso",
    name: "Lasso Regression (L1)",
    problemType: "regression",
    sklearnClass: "Lasso",
    sklearnImport: "from sklearn.linear_model import Lasso",
    description: "Linear model trained with L1 prior as regularizer, encouraging sparse coefficients and automatic feature selection.",
    mathModel: {
      equation: "ŷ = wᵀx + b",
      objective: "min(w, b)  (1 / 2N) ∑ᵢ (yᵢ − (wᵀxᵢ + b))² + α‖w‖₁",
      variables: "α ≥ 0: L1 sparsity constant, ‖w‖₁ = ∑ⱼ |wⱼ|: Manhattan norm driving weak weights to 0",
    },
    useCases: ["Sparse feature selection", "Datasets with irrelevant features", "Interpretable parsimonious models"],
    advantages: ["Zeros out weak features automatically", "Produces compact interpretable models"],
    limitations: ["Can struggle with highly correlated features", "Sensitive to feature scale"],
    hyperparameters: [
      { key: "alpha", label: "Regularization Alpha", type: "number", defaultValue: 0.1, min: 0.001, max: 50, step: 0.05, description: "Constant that multiplies the L1 penalty term." },
      { key: "max_iter", label: "Max Iterations", type: "integer", defaultValue: 500, min: 50, max: 5000, step: 50, description: "Maximum number of coordinate descent iterations." },
    ],
  },
  {
    id: "decision_tree_regressor",
    name: "Decision Tree Regressor",
    problemType: "regression",
    sklearnClass: "DecisionTreeRegressor",
    sklearnImport: "from sklearn.tree import DecisionTreeRegressor",
    description: "Non-parametric tree model that recursively partitions feature space to minimize mean squared error.",
    mathModel: {
      equation: "ŷ(x) = ∑ₘ cₘ · 𝕀(x ∈ Rₘ),   cₘ = (1 / |Rₘ|) ∑_{xᵢ∈Rₘ} yᵢ",
      objective: "min(j, s)  [ MSE(R_left(j, s)) + MSE(R_right(j, s)) ]",
      variables: "Rₘ: terminal leaf region m, j: split feature, s: split threshold, cₘ: mean target in leaf",
    },
    useCases: ["Non-linear tabular relationships", "Rule-based numeric prediction", "Threshold-driven outcomes"],
    advantages: ["Captures non-linear interactions", "No feature scaling required", "Easy to visualize rules"],
    limitations: ["Prone to overfitting without depth limits", "High variance on small data shifts"],
    hyperparameters: [
      { key: "max_depth", label: "Max Depth", type: "integer", defaultValue: 6, min: 1, max: 25, step: 1, description: "Maximum depth of the tree." },
      { key: "min_samples_split", label: "Min Samples Split", type: "integer", defaultValue: 4, min: 2, max: 50, step: 1, description: "Minimum samples required to split an internal node." },
    ],
  },
  {
    id: "random_forest_regressor",
    name: "Random Forest Regressor",
    problemType: "regression",
    sklearnClass: "RandomForestRegressor",
    sklearnImport: "from sklearn.ensemble import RandomForestRegressor",
    description: "Ensemble of bootstrapped decision trees averaging predictions to improve accuracy and control overfitting.",
    mathModel: {
      equation: "ŷ(x) = (1 / B) ∑_{b=1}^{B} T_b(x)",
      objective: "Each tree T_b minimizes MSE on bootstrap sample D_b using √p random features per split",
      variables: "B: n_estimators (trees), T_b(x): prediction of b-th CART tree, p: total features",
    },
    useCases: ["Tabular regression benchmarks", "Complex non-linear interactions", "Robust baseline modeling"],
    advantages: ["Strong out-of-the-box accuracy", "Handles non-linearity and outliers well", "Provides feature importance"],
    limitations: ["Slower than single linear models", "Cannot extrapolate beyond training target range"],
    hyperparameters: [
      { key: "n_estimators", label: "Number of Trees", type: "integer", defaultValue: 25, min: 5, max: 150, step: 5, description: "Number of trees in the forest." },
      { key: "max_depth", label: "Max Depth", type: "integer", defaultValue: 8, min: 2, max: 25, step: 1, description: "Maximum depth per tree." },
      { key: "min_samples_split", label: "Min Samples Split", type: "integer", defaultValue: 3, min: 2, max: 30, step: 1, description: "Minimum samples required to split a node." },
    ],
  },
  {
    id: "svr",
    name: "Support Vector Regressor (SVR)",
    problemType: "regression",
    sklearnClass: "SVR",
    sklearnImport: "from sklearn.svm import SVR",
    description: "Finds a hyperplane within an epsilon-insensitive margin tube around target values using kernelized optimization.",
    mathModel: {
      equation: "ŷ(x) = ∑ᵢ (αᵢ − αᵢ*) K(xᵢ, x) + b",
      objective: "min(w, b)  ½‖w‖² + C ∑ᵢ max(0, |yᵢ − ŷᵢ| − ε)",
      variables: "K(xᵢ, x): kernel (RBF or linear), ε: insensitive tube width, C: slack penalty",
    },
    useCases: ["Small to medium continuous datasets", "Margin-tolerant regression", "Non-linear smooth curves"],
    advantages: ["Robust to outliers within epsilon margin", "Effective in high-dimensional spaces"],
    limitations: ["Requires feature scaling", "Slower on very large datasets"],
    hyperparameters: [
      { key: "C", label: "Regularization C", type: "number", defaultValue: 1.0, min: 0.05, max: 20, step: 0.1, description: "Penalty parameter of the error term." },
      { key: "epsilon", label: "Epsilon Margin", type: "number", defaultValue: 0.1, min: 0.01, max: 2.0, step: 0.05, description: "Width of the epsilon tube where no penalty is applied." },
      {
        key: "kernel",
        label: "Kernel",
        type: "select",
        defaultValue: "rbf",
        options: [
          { label: "RBF", value: "rbf" },
          { label: "Linear", value: "linear" },
        ],
        description: "Kernel function used to map features.",
      },
    ],
  },

  // CLASSIFICATION
  {
    id: "logistic_regression",
    name: "Logistic Regression",
    problemType: "classification",
    sklearnClass: "LogisticRegression",
    sklearnImport: "from sklearn.linear_model import LogisticRegression",
    description: "Probabilistic linear classifier optimizing cross-entropy loss with L2 regularization for binary or multiclass targets.",
    mathModel: {
      equation: "P(y = k | x) = exp(wₖᵀx + bₖ) / ∑_c exp(w_cᵀx + b_c)   [Binary: σ(wᵀx + b) = 1 / (1 + e^{-(wᵀx+b)})]",
      objective: "min(W, b)  −(1 / N) ∑ᵢ log P(yᵢ | xᵢ) + (1 / 2C)‖W‖₂²",
      variables: "σ(z): sigmoid function, C: inverse regularization strength, W: class weight matrix",
    },
    useCases: ["Customer churn prediction", "Credit risk scoring", "Interpretable classification baseline"],
    advantages: ["Outputs calibrated class probabilities", "Fast and interpretable", "Low overfitting risk"],
    limitations: ["Assumes linear decision boundary", "Requires feature scaling"],
    hyperparameters: [
      { key: "C", label: "Inverse Regularization C", type: "number", defaultValue: 1.0, min: 0.01, max: 20, step: 0.1, description: "Smaller values specify stronger regularization." },
      { key: "max_iter", label: "Max Iterations", type: "integer", defaultValue: 300, min: 50, max: 2000, step: 50, description: "Maximum gradient optimization steps." },
    ],
  },
  {
    id: "decision_tree_classifier",
    name: "Decision Tree Classifier",
    problemType: "classification",
    sklearnClass: "DecisionTreeClassifier",
    sklearnImport: "from sklearn.tree import DecisionTreeClassifier",
    description: "Tree classifier splitting features by Gini impurity or entropy to produce transparent if-then decision rules.",
    mathModel: {
      equation: "ŷ(x) = argmax_k P(y = k | x ∈ Rₘ)",
      objective: "max(j, s)  G(R) − [ (|R_L|/|R|) G(R_L) + (|R_R|/|R|) G(R_R) ],   G(R) = 1 − ∑_k p_k²",
      variables: "G(R): Gini impurity of node R, p_k: fraction of class k in node, (j, s): feature & threshold",
    },
    useCases: ["Medical triage rules", "Explainable decision logic", "Mixed feature thresholds"],
    advantages: ["Human-readable rules", "Handles non-linear boundaries", "No scaling required"],
    limitations: ["Can overfit deep branches", "Unstable to small training perturbations"],
    hyperparameters: [
      { key: "max_depth", label: "Max Depth", type: "integer", defaultValue: 6, min: 1, max: 25, step: 1, description: "Maximum depth of the tree." },
      { key: "min_samples_split", label: "Min Samples Split", type: "integer", defaultValue: 4, min: 2, max: 50, step: 1, description: "Minimum samples required to split an internal node." },
    ],
  },
  {
    id: "random_forest_classifier",
    name: "Random Forest Classifier",
    problemType: "classification",
    sklearnClass: "RandomForestClassifier",
    sklearnImport: "from sklearn.ensemble import RandomForestClassifier",
    description: "Ensemble of decision trees trained on bootstrapped subsets with random feature selection, aggregating majority class votes.",
    mathModel: {
      equation: "P(y = k | x) = (1 / B) ∑_{b=1}^{B} P_b(y = k | x),   ŷ(x) = argmax_k P(y = k | x)",
      objective: "Minimize Gini impurity across B decorrelated trees with random feature subset size √p",
      variables: "B: n_estimators, P_b: leaf class distribution of tree b",
    },
    useCases: ["Tabular classification competitions", "Fraud & churn detection", "Feature importance ranking"],
    advantages: ["High accuracy across diverse datasets", "Resistant to overfitting", "Captures feature interactions"],
    limitations: ["Less interpretable than single tree", "Larger memory footprint"],
    hyperparameters: [
      { key: "n_estimators", label: "Number of Trees", type: "integer", defaultValue: 30, min: 5, max: 150, step: 5, description: "Number of trees in the forest." },
      { key: "max_depth", label: "Max Depth", type: "integer", defaultValue: 8, min: 2, max: 25, step: 1, description: "Maximum depth per tree." },
      { key: "min_samples_split", label: "Min Samples Split", type: "integer", defaultValue: 3, min: 2, max: 30, step: 1, description: "Minimum samples required to split a node." },
    ],
  },
  {
    id: "knn",
    name: "K-Nearest Neighbors (KNN)",
    problemType: "classification",
    sklearnClass: "KNeighborsClassifier",
    sklearnImport: "from sklearn.neighbors import KNeighborsClassifier",
    description: "Instance-based classifier assigning labels based on the majority vote of the K closest points in feature space.",
    mathModel: {
      equation: "ŷ(x) = argmax_c ∑_{i ∈ N_K(x)} 𝕀(yᵢ = c)",
      objective: "d_p(x, xᵢ) = ( ∑ⱼ |xⱼ − xᵢⱼ|ᵖ )^(1/p)   [p=2 Euclidean, p=1 Manhattan]",
      variables: "N_K(x): set of K nearest training neighbors to x under distance metric d_p",
    },
    useCases: ["Low-dimensional pattern recognition", "Local similarity classification", "Non-parametric baselines"],
    advantages: ["Zero training phase assumptions", "Naturally handles multiclass boundaries"],
    limitations: ["Sensitive to feature scaling and irrelevant dimensions", "Prediction slows as dataset grows"],
    hyperparameters: [
      { key: "n_neighbors", label: "Neighbors (K)", type: "integer", defaultValue: 5, min: 1, max: 35, step: 1, description: "Number of neighbors used for voting." },
      {
        key: "metric",
        label: "Distance Metric",
        type: "select",
        defaultValue: "euclidean",
        options: [
          { label: "Euclidean", value: "euclidean" },
          { label: "Manhattan", value: "manhattan" },
        ],
        description: "Distance formula used to find nearest neighbors.",
      },
    ],
  },
  {
    id: "svm",
    name: "Support Vector Machine (SVM)",
    problemType: "classification",
    sklearnClass: "SVC",
    sklearnImport: "from sklearn.svm import SVC",
    description: "Maximum-margin classifier separating classes with optimal hyperplane and optional RBF kernel projection.",
    mathModel: {
      equation: "f(x) = ∑ᵢ αᵢ yᵢ K(xᵢ, x) + b,   ŷ(x) = sign(f(x))",
      objective: "min(w, b)  ½‖w‖² + C ∑ᵢ max(0, 1 − yᵢ(wᵀφ(xᵢ) + b))",
      variables: "K(xᵢ, x) = exp(−γ‖xᵢ − x‖²) for RBF, C: hinge-loss margin penalty",
    },
    useCases: ["High-dimensional classification", "Clear margin separation tasks", "Medium-sized datasets"],
    advantages: ["Effective with high feature-to-sample ratios", "Strong generalization via margin maximization"],
    limitations: ["Requires scaling", "Probability estimates need calibration"],
    hyperparameters: [
      { key: "C", label: "Regularization C", type: "number", defaultValue: 1.0, min: 0.05, max: 20, step: 0.1, description: "Trade-off between smooth boundary and training accuracy." },
      {
        key: "kernel",
        label: "Kernel",
        type: "select",
        defaultValue: "rbf",
        options: [
          { label: "RBF", value: "rbf" },
          { label: "Linear", value: "linear" },
        ],
        description: "Kernel transformation function.",
      },
    ],
  },
  {
    id: "naive_bayes",
    name: "Gaussian Naive Bayes",
    problemType: "classification",
    sklearnClass: "GaussianNB",
    sklearnImport: "from sklearn.naive_bayes import GaussianNB",
    description: "Probabilistic classifier applying Bayes' theorem assuming Gaussian feature likelihoods and conditional independence.",
    mathModel: {
      equation: "P(y | x₁...xₙ) ∝ P(y) ∏ⱼ (1 / √(2πσ²_{y,j})) exp(−(xⱼ − μ_{y,j})² / (2σ²_{y,j}))",
      objective: "ŷ(x) = argmax_y [ log P(y) + ∑ⱼ log P(xⱼ | y) ]",
      variables: "P(y): class prior, μ_{y,j}, σ²_{y,j}: per-class feature mean and smoothed variance",
    },
    useCases: ["Fast probabilistic baselines", "Small datasets", "Independent continuous predictors"],
    advantages: ["Extremely fast training", "Works well with small sample counts", "Provides class probabilities"],
    limitations: ["Independence assumption rarely holds strictly", "Sensitive to skewed distributions"],
    hyperparameters: [
      { key: "var_smoothing", label: "Variance Smoothing", type: "number", defaultValue: 1e-6, min: 1e-9, max: 1e-2, step: 1e-6, description: "Portion of largest variance added for numerical stability." },
    ],
  },

  // CLUSTERING
  {
    id: "kmeans",
    name: "K-Means Clustering",
    problemType: "clustering",
    sklearnClass: "KMeans",
    sklearnImport: "from sklearn.cluster import KMeans",
    description: "Partitions observations into K spherical clusters by minimizing within-cluster sum of squared distances to centroids.",
    mathModel: {
      equation: "c(xᵢ) = argmin_{k ∈ 1..K} ‖xᵢ − μₖ‖₂²,   μₖ = (1 / |Cₖ|) ∑_{xᵢ∈Cₖ} xᵢ",
      objective: "min(C, μ)  ∑_{k=1}^{K} ∑_{xᵢ ∈ Cₖ} ‖xᵢ − μₖ‖₂²  (Within-Cluster Sum of Squares)",
      variables: "K: number of clusters, μₖ: centroid of cluster Cₖ, c(xᵢ): assigned cluster index",
    },
    useCases: ["Customer segmentation", "Behavioral grouping", "Exploratory pattern discovery"],
    advantages: ["Fast and scalable", "Easy to interpret cluster centroids"],
    limitations: ["Requires specifying K upfront", "Assumes spherical equal-variance clusters"],
    hyperparameters: [
      { key: "n_clusters", label: "Clusters (K)", type: "integer", defaultValue: 3, min: 2, max: 15, step: 1, description: "Number of clusters to form." },
      { key: "max_iter", label: "Max Iterations", type: "integer", defaultValue: 200, min: 20, max: 1000, step: 20, description: "Maximum Lloyd iterations." },
    ],
  },
  {
    id: "dbscan",
    name: "DBSCAN",
    problemType: "clustering",
    sklearnClass: "DBSCAN",
    sklearnImport: "from sklearn.cluster import DBSCAN",
    description: "Density-based spatial clustering that groups tightly packed points and flags sparse anomalies as noise (-1).",
    mathModel: {
      equation: "N_ε(p) = { q ∈ D : ‖p − q‖₂ ≤ ε },   Core(p) ⇔ |N_ε(p)| ≥ min_samples",
      objective: "Form maximal density-connected components of core points; label unreachable points −1",
      variables: "ε (eps): neighborhood radius, min_samples: minimum density threshold",
    },
    useCases: ["Arbitrary-shaped clusters", "Anomaly/noise isolation", "Geospatial grouping"],
    advantages: ["Discovers K automatically", "Identifies outliers as noise", "Finds non-convex shapes"],
    limitations: ["Sensitive to eps and min_samples", "Struggles with varying cluster densities"],
    hyperparameters: [
      { key: "eps", label: "Neighborhood Radius (eps)", type: "number", defaultValue: 0.8, min: 0.1, max: 10, step: 0.1, description: "Maximum distance between two samples to be considered neighbors." },
      { key: "min_samples", label: "Min Samples", type: "integer", defaultValue: 5, min: 2, max: 30, step: 1, description: "Minimum points required to form a dense core region." },
    ],
  },
  {
    id: "agglomerative",
    name: "Agglomerative Clustering",
    problemType: "clustering",
    sklearnClass: "AgglomerativeClustering",
    sklearnImport: "from sklearn.cluster import AgglomerativeClustering",
    description: "Bottom-up hierarchical clustering that iteratively merges the closest cluster pairs using a linkage criterion.",
    mathModel: {
      equation: "Δ_ward(A, B) = √( (2|A||B| / (|A| + |B|)) · ‖μ_A − μ_B‖₂² )",
      objective: "Iteratively merge argmin_{(A, B)} D(A, B) until exactly K clusters remain",
      variables: "D(A, B): linkage distance (Ward variance, Complete max, or Average mean)",
    },
    useCases: ["Taxonomy discovery", "Hierarchical customer segments", "Small-to-medium datasets"],
    advantages: ["No centroid shape assumption", "Deterministic results"],
    limitations: ["Quadratic time/memory on large datasets", "Requires choosing target cluster count"],
    hyperparameters: [
      { key: "n_clusters", label: "Clusters", type: "integer", defaultValue: 3, min: 2, max: 15, step: 1, description: "Number of clusters to find." },
      {
        key: "linkage",
        label: "Linkage Criterion",
        type: "select",
        defaultValue: "ward",
        options: [
          { label: "Ward", value: "ward" },
          { label: "Complete", value: "complete" },
          { label: "Average", value: "average" },
        ],
        description: "Criterion used to measure distance between merged clusters.",
      },
    ],
  },
];

export function getAlgorithmSpec(id: AlgorithmId): AlgorithmSpec {
  return ALGORITHMS.find((a) => a.id === id) ?? ALGORITHMS[0];
}

export function getDefaultHyperparameters(id: AlgorithmId): Record<string, number | string | boolean> {
  const spec = getAlgorithmSpec(id);
  const out: Record<string, number | string | boolean> = {};
  for (const hp of spec.hyperparameters) {
    out[hp.key] = hp.defaultValue;
  }
  return out;
}

export interface AlgorithmRecommendation {
  algorithmId: AlgorithmId;
  reason: string;
  priority: "primary" | "secondary";
}

export function recommendAlgorithms(
  profile: DatasetProfile | null,
  problemType: ProblemType,
  targetColumn: string | null
): AlgorithmRecommendation[] {
  if (!profile) return [];

  const nRows = profile.rowCount;
  const nCols = profile.colCount;
  const targetCol = profile.columns.find((c) => c.name === targetColumn);

  if (problemType === "regression") {
    if (nRows < 120) {
      return [
        { algorithmId: "ridge", reason: "Small sample size benefits from L2 regularization to prevent overfitting.", priority: "primary" },
        { algorithmId: "linear_regression", reason: "Fast interpretable baseline for compact numeric datasets.", priority: "secondary" },
        { algorithmId: "decision_tree_regressor", reason: "Captures non-linear thresholds without scaling.", priority: "secondary" },
      ];
    }
    if (nCols > 10) {
      return [
        { algorithmId: "random_forest_regressor", reason: "Handles multi-feature non-linear interactions robustly.", priority: "primary" },
        { algorithmId: "lasso", reason: "L1 regularization performs automatic feature selection across many predictors.", priority: "secondary" },
        { algorithmId: "ridge", reason: "Stabilizes weights when predictors are correlated.", priority: "secondary" },
      ];
    }
    return [
      { algorithmId: "random_forest_regressor", reason: "Strong general-purpose non-linear regressor.", priority: "primary" },
      { algorithmId: "linear_regression", reason: "Clean baseline to test linear correlation.", priority: "secondary" },
      { algorithmId: "svr", reason: "Effective smooth margin regression on scaled features.", priority: "secondary" },
    ];
  }

  if (problemType === "classification") {
    const isBinary = (targetCol?.uniqueCount ?? 2) <= 2;
    if (nRows < 120) {
      return [
        { algorithmId: "logistic_regression", reason: "Low-variance probabilistic baseline ideal for smaller datasets.", priority: "primary" },
        { algorithmId: "naive_bayes", reason: "Performs reliably with limited sample counts.", priority: "secondary" },
        { algorithmId: "knn", reason: "Non-parametric local decision boundaries for compact data.", priority: "secondary" },
      ];
    }
    return [
      {
        algorithmId: "random_forest_classifier",
        reason: `High-accuracy ensemble suitable for ${isBinary ? "binary" : "multiclass"} tabular classification.`,
        priority: "primary",
      },
      { algorithmId: "logistic_regression", reason: "Fast interpretable baseline with probability outputs.", priority: "secondary" },
      { algorithmId: "svm", reason: "Strong margin separation when features are scaled.", priority: "secondary" },
    ];
  }

  // Clustering
  if (nRows > 600) {
    return [
      { algorithmId: "kmeans", reason: "Scales efficiently on larger datasets with configurable K.", priority: "primary" },
      { algorithmId: "dbscan", reason: "Identifies irregular density clusters and noise outliers.", priority: "secondary" },
    ];
  }
  return [
    { algorithmId: "kmeans", reason: "Fast centroid clustering with clear cluster profiles.", priority: "primary" },
    { algorithmId: "agglomerative", reason: "Deterministic hierarchical linkage suited to compact datasets.", priority: "secondary" },
    { algorithmId: "dbscan", reason: "Detects non-spherical clusters and flags outliers automatically.", priority: "secondary" },
  ];
}
