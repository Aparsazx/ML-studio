export interface LessonQuizQuestion {
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface LessonModule {
  id: number;
  title: string;
  level: "Beginner" | "Intermediate" | "Advanced";
  durationMin: number;
  summary: string;
  explanation: string[];
  realWorldExamples: string[];
  visualType: "ml_pipeline" | "features_labels" | "supervised_boundary" | "unsupervised_clusters" | "regression_line" | "classification_roc" | "linear_fit" | "decision_tree" | "random_forest" | "knn_radius" | "kmeans_centroids" | "confusion_matrix" | "overfitting_curve" | "feature_scaling" | "neural_net";
  pythonExample: string;
  practicalExercise: string;
  quiz: LessonQuizQuestion[];
}

export const LEARNING_MODULES: LessonModule[] = [
  {
    id: 1,
    title: "Introduction to Machine Learning",
    level: "Beginner",
    durationMin: 10,
    summary: "Understand how algorithms learn patterns from historical data instead of explicit if-else rules.",
    explanation: [
      "Traditional software relies on human-written rules to turn inputs into outputs. Machine Learning flips this paradigm: we provide inputs and historical outcomes, and an optimization algorithm discovers the mapping function automatically.",
      "Every ML workflow follows a disciplined lifecycle: problem framing, data exploration, leakage-free preprocessing, model training, out-of-sample evaluation, and iterative refinement.",
    ],
    realWorldExamples: [
      "Email spam filters adapting to evolving phishing text patterns.",
      "Hospital readmission risk models alerting clinicians early.",
      "Demand forecasting predicting daily warehouse inventory.",
    ],
    visualType: "ml_pipeline",
    pythonExample: `from sklearn.datasets import load_iris
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier

X, y = load_iris(return_X_y=True)
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
model = RandomForestClassifier(random_state=42).fit(X_train, y_train)
print("Test Accuracy:", model.score(X_test, y_test))`,
    practicalExercise: "Load the Iris Botanical dataset in Dataset Explorer, inspect its 4 numeric features, and train a Random Forest Classifier in Training Center.",
    quiz: [
      {
        question: "What fundamentally distinguishes Machine Learning from rule-based programming?",
        options: [
          "ML programs learn decision parameters from data rather than hardcoded rules",
          "ML does not require any historical examples",
          "ML always runs faster than arithmetic rules",
        ],
        correctIndex: 0,
        explanation: "ML algorithms infer patterns and weights directly from training observations.",
      },
      {
        question: "Why do we hold out a separate test set?",
        options: [
          "To measure how well the model generalizes to unseen data",
          "To make the CSV file smaller",
          "To skip preprocessing steps",
        ],
        correctIndex: 0,
        explanation: "Testing on unseen rows detects memorization (overfitting) and measures true generalization.",
      },
    ],
  },
  {
    id: 2,
    title: "Dataset, Features and Labels",
    level: "Beginner",
    durationMin: 12,
    summary: "Master tabular data anatomy: observations (rows), features (X), target labels (y), and data types.",
    explanation: [
      "In tabular ML, each row represents an observation (sample), each input column is a feature (X), and the column we want to predict is the target label (y).",
      "Distinguishing numerical features (continuous measurements) from categorical features (discrete groups) determines which statistics, encodings, and scaling methods apply.",
    ],
    realWorldExamples: [
      "Housing dataset: square footage and bedrooms are features (X); sale price is the target (y).",
      "Churn dataset: monthly bill and contract type are features (X); churned Yes/No is the label (y).",
    ],
    visualType: "features_labels",
    pythonExample: `import pandas as pd

df = pd.read_csv("housing_valuation.csv")
X = df[["area_sqft", "bedrooms", "neighborhood_tier"]]
y = df["price_usd"]
print("Numeric cols:", X.select_dtypes("number").columns.tolist())`,
    practicalExercise: "Open Residential Housing Valuation in Dataset Explorer and examine why 'neighborhood_tier' shows mode/top categories instead of a mean.",
    quiz: [
      {
        question: "Which statistical summary is appropriate for a categorical column like 'contract_type'?",
        options: ["Unique count and mode (most frequent category)", "Mean and standard deviation", "Interquartile range (Q3 - Q1)"],
        correctIndex: 0,
        explanation: "Arithmetic means and standard deviations are meaningless on nominal text categories.",
      },
    ],
  },
  {
    id: 3,
    title: "Supervised Learning",
    level: "Beginner",
    durationMin: 12,
    summary: "Learn how labeled training pairs guide Regression and Classification models.",
    explanation: [
      "Supervised learning requires ground-truth labels during training. The algorithm compares its predictions against known answers using a loss function and updates parameters to minimize error.",
      "Choose Regression when the target is continuous (e.g., price, temperature) and Classification when the target is discrete categories (e.g., species, fraud/legitimate).",
    ],
    realWorldExamples: [
      "Credit card fraud detection (binary classification).",
      "Solar energy output forecasting in kWh (regression).",
    ],
    visualType: "supervised_boundary",
    pythonExample: `from sklearn.linear_model import LogisticRegression
clf = LogisticRegression().fit(X_train, y_train)
probs = clf.predict_proba(X_test)`,
    practicalExercise: "Run Telecom Customer Churn in Training Center with Logistic Regression and inspect predicted class probabilities via ROC-AUC.",
    quiz: [
      {
        question: "Predicting whether a customer will renew a subscription (Yes/No) is an example of:",
        options: ["Supervised Classification", "Unsupervised Clustering", "Regression"],
        correctIndex: 0,
        explanation: "Because historical renewal labels are discrete categories, this is supervised classification.",
      },
    ],
  },
  {
    id: 4,
    title: "Unsupervised Learning",
    level: "Beginner",
    durationMin: 12,
    summary: "Discover hidden structure, customer segments, and anomalies without target labels.",
    explanation: [
      "Unsupervised learning operates purely on input features X with no ground-truth target y. Algorithms group similar observations by geometric proximity or density.",
      "Evaluation uses intrinsic geometry metrics like Silhouette Score (cohesion vs separation) rather than accuracy against labels.",
    ],
    realWorldExamples: [
      "Segmenting retail shoppers into loyalty personas.",
      "Isolating unusual server telemetry spikes as density outliers.",
    ],
    visualType: "unsupervised_clusters",
    pythonExample: `from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score

kmeans = KMeans(n_clusters=4, random_state=42).fit(X_scaled)
print("Silhouette:", silhouette_score(X_scaled, kmeans.labels_))`,
    practicalExercise: "Load Retail Customer Segments, select K-Means in Model Builder, and compare Silhouette Scores for K=3 vs K=5.",
    quiz: [
      {
        question: "Why is Accuracy never shown for K-Means clustering?",
        options: [
          "Clustering has no ground-truth target labels to compare against",
          "K-Means always achieves 100% accuracy",
          "Accuracy only works on 2D datasets",
        ],
        correctIndex: 0,
        explanation: "Without ground-truth labels, internal geometry scores like Silhouette and Davies-Bouldin measure cluster quality.",
      },
    ],
  },
  {
    id: 5,
    title: "Regression",
    level: "Beginner",
    durationMin: 14,
    summary: "Predict continuous numeric quantities and interpret MAE, MSE, RMSE, and R².",
    explanation: [
      "Regression models estimate a continuous number. Mean Absolute Error (MAE) measures average error magnitude in target units, while RMSE penalizes large errors more heavily due to squaring.",
      "R² (Coefficient of Determination) measures how much target variance your model explains compared to simply predicting the dataset mean.",
    ],
    realWorldExamples: [
      "Estimating apartment rental prices from location and floor area.",
      "Predicting battery remaining useful cycles.",
    ],
    visualType: "regression_line",
    pythonExample: `from sklearn.metrics import mean_absolute_error, root_mean_squared_error, r2_score
print("MAE:", mean_absolute_error(y_test, y_pred))
print("R2:", r2_score(y_test, y_pred))`,
    practicalExercise: "Train Ridge Regression on Residential Housing Valuation and inspect the Actual vs Predicted and Residual plots in Model Evaluation.",
    quiz: [
      {
        question: "If RMSE is much larger than MAE, what does that indicate?",
        options: [
          "There are some large outlier prediction errors skewing squared error",
          "The model has zero errors",
          "The target column is categorical",
        ],
        correctIndex: 0,
        explanation: "Squaring residuals amplifies large errors in RMSE compared to linear MAE.",
      },
    ],
  },
  {
    id: 6,
    title: "Classification",
    level: "Beginner",
    durationMin: 14,
    summary: "Evaluate discrete class predictions using Confusion Matrices, Precision, Recall, F1, and ROC-AUC.",
    explanation: [
      "Accuracy alone can mislead on imbalanced datasets (e.g., 98% negative cases). Precision measures how reliable positive predictions are; Recall measures how many actual positives were caught.",
      "F1 Score is the harmonic mean of Precision and Recall, while ROC-AUC evaluates ranking quality across all classification thresholds.",
    ],
    realWorldExamples: [
      "High Recall priority in cancer screening (avoid missing true positives).",
      "High Precision priority in automated content takedowns (avoid false positives).",
    ],
    visualType: "classification_roc",
    pythonExample: `from sklearn.metrics import classification_report, roc_auc_score
print(classification_report(y_test, y_pred))`,
    practicalExercise: "Train both Logistic Regression and Random Forest on Telecom Customer Churn, then compare their ROC curves and Confusion Matrices.",
    quiz: [
      {
        question: "When false negatives are very costly (e.g., missed disease detection), which metric is most critical?",
        options: ["Recall (Sensitivity)", "Specificity only", "R² Score"],
        correctIndex: 0,
        explanation: "Recall measures the fraction of actual positive cases successfully detected.",
      },
    ],
  },
  {
    id: 7,
    title: "Linear Regression",
    level: "Intermediate",
    durationMin: 15,
    summary: "Dive into Ordinary Least Squares, weights, intercepts, and Ridge/Lasso regularization.",
    explanation: [
      "Linear Regression computes y = w₁x₁ + w₂x₂ + ... + b. Positive weights increase the prediction as the feature rises; negative weights decrease it.",
      "Ridge (L2) shrinks correlated weights smoothly, while Lasso (L1) can drive weak feature weights all the way to zero for automatic feature selection.",
    ],
    realWorldExamples: [
      "Quantifying how much each additional square foot contributes to home valuation.",
      "Econometric elasticity modeling.",
    ],
    visualType: "linear_fit",
    pythonExample: `from sklearn.linear_model import Ridge, Lasso
ridge = Ridge(alpha=1.0).fit(X_train_scaled, y_train)
lasso = Lasso(alpha=0.1).fit(X_train_scaled, y_train)`,
    practicalExercise: "Compare Linear Regression, Ridge (alpha=5), and Lasso on Housing Valuation and inspect feature importance weights.",
    quiz: [
      {
        question: "Which regularization penalty tends to produce sparse models with exact zero weights?",
        options: ["L1 (Lasso)", "L2 (Ridge)", "Unregularized OLS"],
        correctIndex: 0,
        explanation: "The L1 diamond constraint corners push irrelevant feature coefficients to exact zero.",
      },
    ],
  },
  {
    id: 8,
    title: "Decision Trees",
    level: "Intermediate",
    durationMin: 15,
    summary: "Explore recursive greedy splitting via Gini impurity, entropy, and MSE reduction.",
    explanation: [
      "Decision Trees partition feature space with axis-aligned threshold rules (e.g., petal_length <= 2.45). At each node, the tree picks the split that maximizes purity gain.",
      "Unconstrained trees can grow deep enough to memorize single noisy points. Controlling max_depth and min_samples_split prevents overfitting.",
    ],
    realWorldExamples: [
      "Transparent loan underwriting decision rules.",
      "Clinical diagnostic flowcharts.",
    ],
    visualType: "decision_tree",
    pythonExample: `from sklearn.tree import DecisionTreeClassifier
tree = DecisionTreeClassifier(max_depth=4, min_samples_split=5, random_state=42)
tree.fit(X_train, y_train)`,
    practicalExercise: "Train a Decision Tree Classifier with max_depth=2 vs max_depth=15 and observe how test accuracy changes.",
    quiz: [
      {
        question: "What happens if a Decision Tree has unlimited max_depth and min_samples_split=2 on noisy data?",
        options: ["It overfits the training data", "It becomes a linear model", "It cannot classify binary targets"],
        correctIndex: 0,
        explanation: "Unconstrained depth creates tiny pure leaves around noise, hurting test generalization.",
      },
    ],
  },
  {
    id: 9,
    title: "Random Forest",
    level: "Intermediate",
    durationMin: 16,
    summary: "Combine bootstrap aggregating (bagging) and random feature subsets to tame tree variance.",
    explanation: [
      "A single decision tree has high variance. Random Forest trains dozens of trees on bootstrap-resampled datasets, considering only a random subset of features at each split.",
      "Averaging (regression) or majority voting (classification) across decorrelated trees dramatically lowers variance while preserving non-linear expressiveness.",
    ],
    realWorldExamples: [
      "Tabular competition baselines across finance and retail.",
      "Feature importance ranking for sensor diagnostics.",
    ],
    visualType: "random_forest",
    pythonExample: `from sklearn.ensemble import RandomForestClassifier
rf = RandomForestClassifier(n_estimators=100, max_depth=8, random_state=42)
rf.fit(X_train, y_train)`,
    practicalExercise: "Train a Random Forest Regressor on Housing Valuation and inspect the top predictive features bar chart.",
    quiz: [
      {
        question: "Why does Random Forest restrict each split to a random subset of features?",
        options: [
          "To decorrelate trees so dominant features do not make every tree identical",
          "To force the forest to ignore numeric columns",
          "To avoid using train/test splits",
        ],
        correctIndex: 0,
        explanation: "Decorrelated trees make ensemble averaging far more effective at reducing variance.",
      },
    ],
  },
  {
    id: 10,
    title: "K-Nearest Neighbors (KNN)",
    level: "Intermediate",
    durationMin: 13,
    summary: "Classify points by distance-weighted local neighborhood voting and understand scaling sensitivity.",
    explanation: [
      "KNN is a lazy learner: it stores training coordinates and classifies new samples by polling the K closest training points using Euclidean or Manhattan distance.",
      "Because distances depend directly on coordinate magnitudes, failing to scale features causes large-range columns (like income in dollars) to dominate small-range columns (like age).",
    ],
    realWorldExamples: [
      "Recommendation similarity matching.",
      "Handwritten digit pattern matching on normalized pixels.",
    ],
    visualType: "knn_radius",
    pythonExample: `from sklearn.neighbors import KNeighborsClassifier
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline

pipe = make_pipeline(StandardScaler(), KNeighborsClassifier(n_neighbors=5))
pipe.fit(X_train, y_train)`,
    practicalExercise: "Train KNN on Iris or Churn with Feature Scaling ON vs OFF to see the impact on accuracy.",
    quiz: [
      {
        question: "Why is StandardScaler essential before running KNN?",
        options: [
          "Distance calculations are distorted if features have vastly different numeric scales",
          "KNN cannot process negative numbers",
          "Scaling reduces the number of rows",
        ],
        correctIndex: 0,
        explanation: "Unscaled features with large units dominate Euclidean distance.",
      },
    ],
  },
  {
    id: 11,
    title: "Clustering",
    level: "Intermediate",
    durationMin: 15,
    summary: "Compare centroid-based K-Means, density-based DBSCAN, and hierarchical Agglomerative clustering.",
    explanation: [
      "K-Means iteratively assigns points to the nearest centroid and updates centroids until convergence. DBSCAN expands dense neighborhoods (eps, min_samples) and labels isolated points as noise (-1).",
      "Agglomerative clustering builds a bottom-up merge hierarchy without random initialization.",
    ],
    realWorldExamples: [
      "Customer behavioral segmentation.",
      "Geospatial hotspot detection with DBSCAN noise filtering.",
    ],
    visualType: "kmeans_centroids",
    pythonExample: `from sklearn.cluster import DBSCAN
db = DBSCAN(eps=0.6, min_samples=5).fit(X_scaled)
print("Unique labels:", set(db.labels_))`,
    practicalExercise: "Run K-Means and DBSCAN on Retail Customer Segments and inspect the interactive cluster scatter plot.",
    quiz: [
      {
        question: "Which clustering algorithm automatically detects outliers as label -1 without requiring K upfront?",
        options: ["DBSCAN", "K-Means", "Agglomerative Clustering"],
        correctIndex: 0,
        explanation: "DBSCAN groups dense core neighborhoods and leaves low-density points labeled -1.",
      },
    ],
  },
  {
    id: 12,
    title: "Model Evaluation & Cross-Validation",
    level: "Intermediate",
    durationMin: 16,
    summary: "Eliminate lucky splits using K-Fold Cross-Validation and leakage-free pipelines.",
    explanation: [
      "A single 80/20 split can yield optimistic or pessimistic results by chance. K-Fold Cross-Validation partitions data into K folds, training K times and reporting mean ± std score.",
      "Crucially, scalers and imputers must be fitted ONLY inside each training fold—fitting on the full dataset leaks test distribution statistics.",
    ],
    realWorldExamples: [
      "Comparing 5 candidate models reliably on small medical cohorts.",
      "Hyperparameter grid validation without touching the final test holdout.",
    ],
    visualType: "confusion_matrix",
    pythonExample: `from sklearn.model_selection import cross_val_score
scores = cross_val_score(pipeline, X, y, cv=5, scoring="accuracy")
print(f"5-Fold Accuracy: {scores.mean():.3f} +/- {scores.std():.3f}")`,
    practicalExercise: "Switch Validation Strategy to 5-Fold Cross-Validation in Training Center and inspect fold-by-fold stability.",
    quiz: [
      {
        question: "When should StandardScaler.fit() be called during K-Fold Cross-Validation?",
        options: [
          "Separately inside each training fold only",
          "Once on the entire dataset before splitting",
          "Only on the test fold",
        ],
        correctIndex: 0,
        explanation: "Fitting on full data leaks validation mean/variance into training, inflating scores artificially.",
      },
    ],
  },
  {
    id: 13,
    title: "Overfitting and Underfitting",
    level: "Intermediate",
    durationMin: 15,
    summary: "Balance the bias-variance trade-off using regularization, depth limits, and learning curves.",
    explanation: [
      "Underfitting (high bias) happens when a model is too simple to capture the underlying signal, yielding poor scores on both train and test sets.",
      "Overfitting (high variance) happens when a complex model memorizes training noise—train score is near 100%, but test score drops sharply.",
    ],
    realWorldExamples: [
      "A depth-20 decision tree memorizing 100 training examples but failing on next month's orders.",
      "Using Ridge regularization to calm extreme coefficients.",
    ],
    visualType: "overfitting_curve",
    pythonExample: `# Regularize complexity to avoid memorization
model = DecisionTreeRegressor(max_depth=5, min_samples_split=10)`,
    practicalExercise: "Experiment with Decision Tree max_depth=1 (underfit) vs 5 (balanced) vs 20 (overfit) in Training Center.",
    quiz: [
      {
        question: "Which symptom strongly indicates overfitting?",
        options: [
          "Very high training accuracy combined with noticeably lower test accuracy",
          "Low accuracy on both training and test sets",
          "Fast training time",
        ],
        correctIndex: 0,
        explanation: "A large generalization gap between training and unseen test performance is the hallmark of overfitting.",
      },
    ],
  },
  {
    id: 14,
    title: "Feature Engineering & Preprocessing",
    level: "Advanced",
    durationMin: 18,
    summary: "Transform raw messy tables into clean model-ready signals with imputation, encoding, and scaling.",
    explanation: [
      "Real-world datasets contain missing cells, skewed outliers, and text categories. Imputation fills missing gaps (median resists outliers better than mean), while One-Hot Encoding prevents false numeric ordering on nominal categories.",
      "RobustScaler scales using median and IQR, making it resilient to extreme outliers compared to MinMaxScaler.",
    ],
    realWorldExamples: [
      "One-hot encoding neighborhood_tier so 'prime' is not treated as numerically 2x 'suburban'.",
      "Handling missing building ages before training Ridge Regression.",
    ],
    visualType: "feature_scaling",
    pythonExample: `from sklearn.preprocessing import RobustScaler, OneHotEncoder
from sklearn.compose import ColumnTransformer`,
    practicalExercise: "Open Data Cleaning Studio, preview Median Imputation and One-Hot Encoding on Housing Valuation, and inspect the before/after diff.",
    quiz: [
      {
        question: "Why use One-Hot Encoding instead of Label Encoding for nominal input features like city names?",
        options: [
          "Label Encoding implies an artificial numeric ordering (e.g., Berlin > Paris > Tokyo)",
          "One-Hot Encoding removes all columns",
          "Label Encoding only works on images",
        ],
        correctIndex: 0,
        explanation: "Linear and distance-based models misinterpret integer label codes as ordered magnitudes.",
      },
    ],
  },
  {
    id: 15,
    title: "Neural Networks",
    level: "Advanced",
    durationMin: 20,
    summary: "Learn how multi-layer perceptrons compose linear weights, non-linear activations, and backpropagation.",
    explanation: [
      "A Neural Network stacks layers of artificial neurons: each neuron computes a weighted sum z = W·x + b and applies a non-linear activation like ReLU(z) = max(0, z) or Sigmoid.",
      "Backpropagation computes gradients of the loss function layer-by-layer using the chain rule, updating weights via gradient descent (SGD or Adam) across training epochs.",
    ],
    realWorldExamples: [
      "Multi-layer perceptrons learning complex tabular pricing interactions.",
      "Deep architectures powering image recognition and language models.",
    ],
    visualType: "neural_net",
    pythonExample: `from sklearn.neural_network import MLPClassifier
mlp = MLPClassifier(hidden_layer_sizes=(64, 32), activation="relu", max_iter=300, random_state=42)
mlp.fit(X_train_scaled, y_train)`,
    practicalExercise: "Use the interactive Neural Network forward-pass diagram below to adjust layer activation and inspect how hidden representations separate non-linear patterns.",
    quiz: [
      {
        question: "Why do hidden layers in a neural network require non-linear activation functions like ReLU?",
        options: [
          "Without non-linearity, stacked linear layers collapse into a single linear transformation",
          "To prevent weights from being floating-point numbers",
          "To convert text files into CSV",
        ],
        correctIndex: 0,
        explanation: "Compositions of purely linear functions are always linear; non-linear activations unlock universal approximation.",
      },
    ],
  },
];
