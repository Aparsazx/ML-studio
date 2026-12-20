export type RegistryCategory =
  | "regression"
  | "classification"
  | "clustering"
  | "dimensionality_reduction"
  | "association_rules"
  | "anomaly_detection"
  | "time_series"
  | "recommendation"
  | "deep_learning"
  | "reinforcement_learning";

export type RegistryEngine = "native-ts" | "python-optional" | "hybrid";
export type RegistryTier = "free" | "pro";
export type RegistryDifficulty = "beginner" | "intermediate" | "advanced";
export type RegistryCost = "low" | "medium" | "high";

export interface ModelRegistryEntry {
  key: string;
  category: RegistryCategory;
  nameEn: string;
  nameFa: string;
  tier: RegistryTier;
  engine: RegistryEngine;
  optionalPackage?: string;
  difficulty: RegistryDifficulty;
  computeCost: RegistryCost;
  summaryEn: string;
  summaryFa: string;
  useCasesEn: string[];
  useCasesFa: string[];
  prosEn: string[];
  prosFa: string[];
  consEn: string[];
  consFa: string[];
  dataRequirements: string;
  launchTarget:
    | "builder"
    | "specialized"
    | "nn_studio"
    | "rl_studio";
  supportsDataset?: "tabular_reg" | "tabular_clf" | "tabular_unsup" | "transactions" | "timeseries" | "interactions" | "environment";
}

export const REGISTRY_CATEGORIES: { id: RegistryCategory; nameEn: string; nameFa: string; countLabel: string }[] = [
  { id: "regression", nameEn: "Regression", nameFa: "رگرسیون", countLabel: "13" },
  { id: "classification", nameEn: "Classification", nameFa: "طبقه‌بندی", countLabel: "14" },
  { id: "clustering", nameEn: "Clustering", nameFa: "خوشه‌بندی", countLabel: "10" },
  { id: "dimensionality_reduction", nameEn: "Dimensionality Reduction", nameFa: "کاهش ابعاد", countLabel: "7" },
  { id: "association_rules", nameEn: "Association Rules", nameFa: "قوانین انجمنی", countLabel: "3" },
  { id: "anomaly_detection", nameEn: "Anomaly Detection", nameFa: "تشخیص ناهنجاری", countLabel: "4" },
  { id: "time_series", nameEn: "Time Series", nameFa: "سری زمانی", countLabel: "6" },
  { id: "recommendation", nameEn: "Recommendations", nameFa: "سیستم‌های پیشنهاددهنده", countLabel: "7" },
  { id: "deep_learning", nameEn: "Deep Learning / NN", nameFa: "یادگیری عمیق / شبکه عصبی", countLabel: "15" },
  { id: "reinforcement_learning", nameEn: "Reinforcement Learning", nameFa: "یادگیری تقویتی", countLabel: "12" },
];

const mk = (
  key: string,
  category: RegistryCategory,
  nameEn: string,
  nameFa: string,
  tier: RegistryTier,
  engine: RegistryEngine,
  difficulty: RegistryDifficulty,
  computeCost: RegistryCost,
  summaryEn: string,
  summaryFa: string,
  launchTarget: ModelRegistryEntry["launchTarget"],
  opts: Partial<ModelRegistryEntry> = {}
): ModelRegistryEntry => ({
  key,
  category,
  nameEn,
  nameFa,
  tier,
  engine,
  difficulty,
  computeCost,
  summaryEn,
  summaryFa,
  useCasesEn: opts.useCasesEn ?? ["General predictive modeling"],
  useCasesFa: opts.useCasesFa ?? ["مدل‌سازی پیش‌بینی عمومی"],
  prosEn: opts.prosEn ?? ["Reliable performance", "Configurable parameters"],
  prosFa: opts.prosFa ?? ["عملکرد قابل‌اتکا", "پارامترهای قابل‌تنظیم"],
  consEn: opts.consEn ?? ["Requires tuning on noisy data"],
  consFa: opts.consFa ?? ["نیاز به تنظیم روی داده‌های پرنویز"],
  dataRequirements: opts.dataRequirements ?? "Clean tabular numeric/encoded features",
  launchTarget,
  optionalPackage: opts.optionalPackage,
  supportsDataset: opts.supportsDataset,
});

export const MODEL_REGISTRY: ModelRegistryEntry[] = [
  // --- 1. REGRESSION (13) ---
  mk("linear_regression", "regression", "Linear Regression", "رگرسیون خطی ساده", "free", "native-ts", "beginner", "low",
    "Fits an ordinary least-squares hyperplane with closed-form equation.", "مدل خطی حداقل مربعات با معادله ریاضی صریح و تفسیرپذیری بالا.", "builder", { supportsDataset: "tabular_reg", dataRequirements: "Numeric target, 1+ features" }),
  mk("multiple_linear_regression", "regression", "Multiple Linear Regression", "رگرسیون خطی چندگانه", "free", "native-ts", "beginner", "low",
    "Models linear relationships across multiple numeric and one-hot features.", "مدل‌سازی رابطه خطی همزمان با چند ویژگی عددی و دسته‌ای.", "builder", { supportsDataset: "tabular_reg" }),
  mk("polynomial_regression", "regression", "Polynomial Regression", "رگرسیون چندجمله‌ای", "pro", "native-ts", "beginner", "low",
    "Expands numeric features with polynomial basis terms for curved trends.", "توسعه ویژگی‌ها با جملات توانی برای برازش روابط منحنی و غیرخطی.", "builder", { supportsDataset: "tabular_reg" }),
  mk("ridge", "regression", "Ridge Regression (L2)", "رگرسیون ریج (L2)", "pro", "native-ts", "intermediate", "low",
    "L2-regularized regression that stabilizes correlated features.", "رگرسیون با جریمه L2 برای پایداری در حضور هم‌خطی ویژگی‌ها.", "builder", { supportsDataset: "tabular_reg" }),
  mk("lasso", "regression", "Lasso Regression (L1)", "رگرسیون لاسو (L1)", "pro", "native-ts", "intermediate", "low",
    "L1-regularized coordinate descent driving weak weights to exact zero.", "رگرسیون با جریمه L1 برای انتخاب خودکار ویژگی‌های مهم.", "builder", { supportsDataset: "tabular_reg" }),
  mk("elastic_net", "regression", "Elastic Net Regression", "رگرسیون الاستیک نت", "pro", "native-ts", "intermediate", "low",
    "Combines L1 and L2 penalties for balanced sparsity and stability.", "ترکیب جریمه‌های L1 و L2 برای تعادل بین تنک‌سازی و پایداری.", "builder", { supportsDataset: "tabular_reg" }),
  mk("decision_tree_regressor", "regression", "Decision Tree Regressor", "درخت تصمیم رگرسیون", "free", "native-ts", "beginner", "low",
    "Non-linear CART regressor with interpretable split thresholds.", "درخت تصمیم غیرخطی با آستانه‌های انشعاب قابل‌تفسیر.", "builder", { supportsDataset: "tabular_reg" }),
  mk("random_forest_regressor", "regression", "Random Forest Regressor", "جنگل تصادفی رگرسیون", "pro", "native-ts", "intermediate", "medium",
    "Bagged ensemble of CART trees reducing variance significantly.", "مجموعه‌ای از درخت‌های تصادفی برای کاهش واریانس و دقت بالاتر.", "builder", { supportsDataset: "tabular_reg" }),
  mk("svr", "regression", "Support Vector Regressor (SVR)", "رگرسیون بردار پشتیبان (SVR)", "pro", "native-ts", "advanced", "medium",
    "Margin-tolerant regression using linear or RBF kernels.", "رگرسیون با حاشیه خطای کنترل‌شده و هسته RBF یا خطی.", "builder", { supportsDataset: "tabular_reg" }),
  mk("gradient_boosting_regressor", "regression", "Gradient Boosting Regressor", "تقویت گرادیان رگرسیون", "pro", "native-ts", "intermediate", "medium",
    "Sequential residual-fitting boosted trees for strong tabular accuracy.", "تقویت ترتیبی درخت‌ها روی باقیمانده‌ها برای دقت بسیار بالا روی داده جدولی.", "builder", { supportsDataset: "tabular_reg" }),
  mk("xgboost_regressor", "regression", "XGBoost Regressor", "رگرسیون XGBoost", "pro", "python-optional", "advanced", "high",
    "Regularized extreme gradient boosting via optional Python XGBoost package.", "الگوریتم تقویت گرادیان پیشرفته نیازمند بسته اختیاری xgboost در سرویس پایتون.", "builder", { optionalPackage: "xgboost", supportsDataset: "tabular_reg" }),
  mk("lightgbm_regressor", "regression", "LightGBM Regressor", "رگرسیون LightGBM", "pro", "python-optional", "advanced", "medium",
    "Histogram leaf-wise gradient boosting via optional Python LightGBM package.", "تقویت گرادیان سریع برمبنای هیستوگرام نیازمند بسته اختیاری lightgbm.", "builder", { optionalPackage: "lightgbm", supportsDataset: "tabular_reg" }),
  mk("catboost_regressor", "regression", "CatBoost Regressor", "رگرسیون CatBoost", "pro", "python-optional", "advanced", "high",
    "Symmetric tree boosting with native categorical handling via Python CatBoost.", "تقویت درختی با مدیریت عالی ویژگی‌های دسته‌ای نیازمند بسته اختیاری catboost.", "builder", { optionalPackage: "catboost", supportsDataset: "tabular_reg" }),

  // --- 2. CLASSIFICATION (14) ---
  mk("logistic_regression", "classification", "Logistic Regression", "رگرسیون لجستیک", "free", "native-ts", "beginner", "low",
    "Multiclass softmax linear classifier with calibrated probabilities.", "طبقه‌بند خطی احتمالی با خروجی سافت‌مکس و تفسیرپذیری بالا.", "builder", { supportsDataset: "tabular_clf" }),
  mk("knn", "classification", "K-Nearest Neighbors (KNN)", "نزدیک‌ترین همسایه (KNN)", "free", "native-ts", "beginner", "low",
    "Instance-based Euclidean/Manhattan majority vote classifier.", "طبقه‌بندی مبتنی بر فاصله و رأی‌گیری اکثریت K همسایه نزدیک.", "builder", { supportsDataset: "tabular_clf" }),
  mk("decision_tree_classifier", "classification", "Decision Tree Classifier", "درخت تصمیم طبقه‌بندی", "free", "native-ts", "beginner", "low",
    "Gini-based CART decision tree with clear split rules.", "درخت تصمیم بر پایه شاخص جینی با قوانین قابل‌خواندن.", "builder", { supportsDataset: "tabular_clf" }),
  mk("random_forest_classifier", "classification", "Random Forest Classifier", "جنگل تصادفی طبقه‌بندی", "pro", "native-ts", "intermediate", "medium",
    "Robust ensemble voting over bootstrapped decision trees.", "گروه درخت‌های تصادفی مقاوم در برابر بیش‌برازش.", "builder", { supportsDataset: "tabular_clf" }),
  mk("svm", "classification", "Support Vector Machine (SVM)", "ماشین بردار پشتیبان (SVM)", "pro", "native-ts", "intermediate", "medium",
    "Maximum-margin classifier supporting Linear and RBF kernels.", "طبقه‌بند بیشینه حاشیه با پشتیبانی از کرنل خطی و RBF.", "builder", { supportsDataset: "tabular_clf" }),
  mk("naive_bayes", "classification", "Gaussian Naive Bayes", "بیز ساده‌لوح گوسی", "free", "native-ts", "beginner", "low",
    "Fast probabilistic classifier assuming Gaussian class-conditional features.", "مدل احتمالی بسیار سریع برای داده‌های عددی پیوسته.", "builder", { supportsDataset: "tabular_clf" }),
  mk("multinomial_nb", "classification", "Multinomial Naive Bayes", "بیز ساده‌لوح چندجمله‌ای", "pro", "native-ts", "beginner", "low",
    "Count/frequency-based Naive Bayes ideal for text and non-negative counts.", "مناسب داده‌های فراوانی و متن با ویژگی‌های غیرمنفی.", "builder", { supportsDataset: "tabular_clf" }),
  mk("bernoulli_nb", "classification", "Bernoulli Naive Bayes", "بیز ساده‌لوح برنولی", "pro", "native-ts", "beginner", "low",
    "Binary presence/absence probabilistic classifier.", "مدل احتمالی مناسب ویژگی‌های دودویی (بودن یا نبودن ویژگی).", "builder", { supportsDataset: "tabular_clf" }),
  mk("lda_classifier", "classification", "Linear Discriminant Analysis (LDA)", "تحلیل تفکیک خطی (LDA)", "pro", "native-ts", "intermediate", "low",
    "Gaussian class projection with shared covariance discriminant boundaries.", "طبقه‌بندی تفکیک خطی با فرض کوواریانس مشترک بین کلاس‌ها.", "builder", { supportsDataset: "tabular_clf" }),
  mk("qda_classifier", "classification", "Quadratic Discriminant Analysis (QDA)", "تحلیل تفکیک درجه دوم (QDA)", "pro", "native-ts", "intermediate", "low",
    "Per-class covariance enabling smooth quadratic decision surfaces.", "طبقه‌بندی با مرزهای تصمیم منحنی و کوواریانس مجزای هر کلاس.", "builder", { supportsDataset: "tabular_clf" }),
  mk("gradient_boosting_classifier", "classification", "Gradient Boosting Classifier", "تقویت گرادیان طبقه‌بندی", "pro", "native-ts", "intermediate", "medium",
    "Boosted multiclass log-loss trees delivering strong tabular accuracy.", "تقویت ترتیبی درخت‌ها روی گرادیان لاگ‌لاس برای طبقه‌بندی دقیق.", "builder", { supportsDataset: "tabular_clf" }),
  mk("xgboost_classifier", "classification", "XGBoost Classifier", "طبقه‌بند XGBoost", "pro", "python-optional", "advanced", "high",
    "Requires optional Python xgboost package for native C++ gradient boosting.", "نیازمند بسته اختیاری xgboost در سرویس پایتون.", "builder", { optionalPackage: "xgboost", supportsDataset: "tabular_clf" }),
  mk("lightgbm_classifier", "classification", "LightGBM Classifier", "طبقه‌بند LightGBM", "pro", "python-optional", "advanced", "medium",
    "Requires optional Python lightgbm package.", "نیازمند بسته اختیاری lightgbm در سرویس پایتون.", "builder", { optionalPackage: "lightgbm", supportsDataset: "tabular_clf" }),
  mk("catboost_classifier", "classification", "CatBoost Classifier", "طبقه‌بند CatBoost", "pro", "python-optional", "advanced", "high",
    "Requires optional Python catboost package.", "نیازمند بسته اختیاری catboost در سرویس پایتون.", "builder", { optionalPackage: "catboost", supportsDataset: "tabular_clf" }),

  // --- 3. CLUSTERING (10) ---
  mk("kmeans", "clustering", "K-Means Clustering", "خوشه‌بندی K-Means", "free", "native-ts", "beginner", "low",
    "Fast centroid-based clustering with K-Means++ initialization.", "خوشه‌بندی سریع برمبنای مرکز خوشه‌ها با مقداردهی K-Means++.", "builder", { supportsDataset: "tabular_unsup" }),
  mk("kmedoids", "clustering", "K-Medoids (PAM)", "خوشه‌بندی K-Medoids", "pro", "native-ts", "intermediate", "medium",
    "Robust clustering using real data points as cluster medoids.", "خوشه‌بندی مقاوم در برابر داده پرت با انتخاب نقاط واقعی به‌عنوان مرکز.", "builder", { supportsDataset: "tabular_unsup" }),
  mk("dbscan", "clustering", "DBSCAN", "خوشه‌بندی DBSCAN", "pro", "native-ts", "intermediate", "low",
    "Density-based clustering detecting arbitrary shapes and outlier noise.", "خوشه‌بندی مبتنی بر چگالی با قابلیت شناسایی نویز و اشکال دلخواه.", "builder", { supportsDataset: "tabular_unsup" }),
  mk("hdbscan", "clustering", "HDBSCAN", "خوشه‌بندی HDBSCAN", "pro", "python-optional", "advanced", "medium",
    "Hierarchical density clustering requiring optional Python hdbscan package.", "خوشه‌بندی سلسله‌مراتبی چگالی‌محور نیازمند بسته اختیاری hdbscan.", "builder", { optionalPackage: "hdbscan", supportsDataset: "tabular_unsup" }),
  mk("hierarchical", "clustering", "Hierarchical Clustering", "خوشه‌بندی سلسله‌مراتبی", "pro", "native-ts", "intermediate", "medium",
    "Bottom-up linkage tree producing nested cluster hierarchies.", "خوشه‌بندی درختی پایین‌به‌بالا با معیارهای پیوند مختلف.", "builder", { supportsDataset: "tabular_unsup" }),
  mk("agglomerative", "clustering", "Agglomerative Clustering", "خوشه‌بندی تجمعی", "pro", "native-ts", "intermediate", "medium",
    "Ward/complete/average linkage agglomerative clustering.", "خوشه‌بندی تجمعی با پیوند وارد، کامل و میانگین.", "builder", { supportsDataset: "tabular_unsup" }),
  mk("mean_shift", "clustering", "Mean Shift", "خوشه‌بندی Mean Shift", "pro", "native-ts", "intermediate", "medium",
    "Mode-seeking kernel clustering that discovers cluster counts automatically.", "یافتن خودکار تعداد خوشه‌ها با جابه‌جایی به سمت قله چگالی.", "builder", { supportsDataset: "tabular_unsup" }),
  mk("gmm", "clustering", "Gaussian Mixture Model (GMM)", "مدل مخلوط گوسی (GMM)", "pro", "native-ts", "advanced", "medium",
    "Expectation-Maximization soft probabilistic clustering.", "خوشه‌بندی احتمالی نرم با الگوریتم EM.", "builder", { supportsDataset: "tabular_unsup" }),
  mk("spectral", "clustering", "Spectral Clustering", "خوشه‌بندی طیفی (Spectral)", "pro", "native-ts", "advanced", "high",
    "Graph-Laplacian affinity embedding followed by K-Means.", "خوشه‌بندی بر پایه گراف شباهت و مقادیر ویژه ماتریس لاپلاسین.", "builder", { supportsDataset: "tabular_unsup" }),
  mk("optics", "clustering", "OPTICS", "خوشه‌بندی OPTICS", "pro", "native-ts", "advanced", "medium",
    "Reachability-ordering density clustering robust to varying densities.", "خوشه‌بندی چگالی‌محور مقاوم در برابر خوشه‌های با تراکم متفاوت.", "builder", { supportsDataset: "tabular_unsup" }),

  // --- 4. DIMENSIONALITY REDUCTION (7) ---
  mk("pca", "dimensionality_reduction", "PCA", "تحلیل مؤلفه‌های اصلی (PCA)", "pro", "native-ts", "beginner", "low",
    "Orthogonal linear projection maximizing explained variance.", "کاهش ابعاد خطی با بیشینه‌سازی واریانس توضیح‌داده‌شده.", "specialized", { supportsDataset: "tabular_unsup" }),
  mk("kernel_pca", "dimensionality_reduction", "Kernel PCA", "کرنل PCA", "pro", "native-ts", "intermediate", "medium",
    "Non-linear RBF kernel eigendecomposition for curved manifolds.", "کاهش ابعاد غیرخطی با هسته RBF.", "specialized", { supportsDataset: "tabular_unsup" }),
  mk("lda_reduction", "dimensionality_reduction", "LDA Projection", "کاهش ابعاد LDA", "pro", "native-ts", "intermediate", "low",
    "Supervised linear projection maximizing between-class separation.", "کاهش ابعاد نظارت‌شده برای حداکثر جداسازی کلاس‌ها.", "specialized", { supportsDataset: "tabular_clf" }),
  mk("tsne", "dimensionality_reduction", "t-SNE", "کاهش ابعاد t-SNE", "pro", "native-ts", "intermediate", "high",
    "Neighborhood-preserving 2D/3D embedding for cluster visualization.", "نگاشت غیرخطی دوبعدی جهت مصورسازی خوشه‌ها و الگوها.", "specialized", { supportsDataset: "tabular_unsup" }),
  mk("umap", "dimensionality_reduction", "UMAP", "کاهش ابعاد UMAP", "pro", "python-optional", "advanced", "medium",
    "Fast manifold learning requiring optional Python umap-learn package.", "نیازمند بسته اختیاری umap-learn در سرویس پایتون.", "specialized", { optionalPackage: "umap", supportsDataset: "tabular_unsup" }),
  mk("nmf", "dimensionality_reduction", "NMF", "تجزیه ماتریس غیرمنفی (NMF)", "pro", "native-ts", "intermediate", "medium",
    "Additive parts-based non-negative matrix factorization.", "تجزیه غیرمنفی ماتریس برای کشف موضوعات و ویژگی‌های ترکیبی.", "specialized", { supportsDataset: "tabular_unsup" }),
  mk("autoencoder_dr", "dimensionality_reduction", "Autoencoder Reduction", "کاهش ابعاد خودرمزگذار", "pro", "native-ts", "advanced", "high",
    "Bottleneck neural encoder trained to reconstruct input vectors.", "آموزش شبکه عصبی خودرمزگذار برای فشرده‌سازی غیرخطی داده.", "nn_studio", { supportsDataset: "tabular_unsup" }),

  // --- 5. ASSOCIATION RULES (3) ---
  mk("apriori", "association_rules", "Apriori", "الگوریتم Apriori", "pro", "native-ts", "beginner", "medium",
    "Discovers frequent itemsets and association rules with Support, Confidence & Lift.", "کشف مجموعه‌آیتم‌های پرتکرار و قوانین انجمنی با Support، Confidence و Lift.", "specialized", { supportsDataset: "transactions" }),
  mk("fp_growth", "association_rules", "FP-Growth", "الگوریتم FP-Growth", "pro", "native-ts", "intermediate", "low",
    "Frequent-pattern tree mining without costly candidate generation.", "استخراج سریع الگوهای پرتکرار با ساختار درختی FP.", "specialized", { supportsDataset: "transactions" }),
  mk("eclat", "association_rules", "Eclat", "الگوریتم Eclat", "pro", "native-ts", "intermediate", "low",
    "Vertical TID-set intersection mining for fast association discovery.", "استخراج قوانین انجمنی با تقاطع عمودی مجموعه‌های تراکنش.", "specialized", { supportsDataset: "transactions" }),

  // --- 6. ANOMALY DETECTION (4) ---
  mk("isolation_forest", "anomaly_detection", "Isolation Forest", "جنگل ایزوله (Isolation Forest)", "pro", "native-ts", "intermediate", "low",
    "Tree-based anomaly scoring isolating rare points in shallow splits.", "تشخیص ناهنجاری با جداسازی سریع نقاط پرت در عمق کم درخت‌ها.", "specialized", { supportsDataset: "tabular_unsup" }),
  mk("one_class_svm", "anomaly_detection", "One-Class SVM", "SVM تک‌کلاسه", "pro", "native-ts", "advanced", "medium",
    "RBF density-boundary novelty detector.", "تشخیص ناهنجاری با تعیین مرز چگالی پیرامون داده‌های نرمال.", "specialized", { supportsDataset: "tabular_unsup" }),
  mk("lof", "anomaly_detection", "Local Outlier Factor (LOF)", "عامل پرت محلی (LOF)", "pro", "native-ts", "intermediate", "medium",
    "Compares local reachability density against K nearest neighbors.", "مقایسه چگالی محلی هر نقطه با همسایگان نزدیک آن.", "specialized", { supportsDataset: "tabular_unsup" }),
  mk("elliptic_envelope", "anomaly_detection", "Elliptic Envelope", "پوش بیضوی (Elliptic Envelope)", "pro", "native-ts", "intermediate", "low",
    "Gaussian Mahalanobis distance detector for elliptical normal regions.", "تشخیص داده پرت برمبنای فاصله ماهالانوبیس و فرض توزیع گوسی.", "specialized", { supportsDataset: "tabular_unsup" }),

  // --- 7. TIME SERIES (6) ---
  mk("arima", "time_series", "ARIMA", "سری زمانی ARIMA", "pro", "native-ts", "intermediate", "low",
    "Autoregressive integrated model with time-ordered split & MAE/RMSE/MAPE.", "مدل خودرگرسیو تفاضلی با تقسیم زمانی صحیح و ارزیابی MAE/RMSE/MAPE.", "specialized", { supportsDataset: "timeseries" }),
  mk("sarima", "time_series", "SARIMA", "سری زمانی فصلی SARIMA", "pro", "native-ts", "advanced", "medium",
    "Seasonal differencing autoregressive model for repeating cycles.", "مدل سری زمانی با تفاضل‌گیری فصلی برای داده‌های دوره‌ای.", "specialized", { supportsDataset: "timeseries" }),
  mk("exponential_smoothing", "time_series", "Exponential Smoothing (Holt-Winters)", "هموارسازی نمایی (Holt-Winters)", "pro", "native-ts", "beginner", "low",
    "Level, trend, and additive seasonal smoothing forecaster.", "پیش‌بینی سطح، روند و فصلی با وزن‌دهی نمایی به مشاهدات جدید.", "specialized", { supportsDataset: "timeseries" }),
  mk("prophet", "time_series", "Prophet", "مدل Prophet", "pro", "python-optional", "beginner", "medium",
    "Requires optional Python prophet package for holiday/changepoint decomposition.", "نیازمند بسته اختیاری prophet در سرویس پایتون.", "specialized", { optionalPackage: "prophet", supportsDataset: "timeseries" }),
  mk("ts_lstm", "time_series", "LSTM Forecasting", "پیش‌بینی با LSTM", "pro", "python-optional", "advanced", "high",
    "Sequence neural network forecasting via PyTorch FastAPI service.", "پیش‌بینی سری زمانی با شبکه عصبی LSTM نیازمند PyTorch.", "nn_studio", { optionalPackage: "torch", supportsDataset: "timeseries" }),
  mk("ts_transformer", "time_series", "Transformer Forecasting", "پیش‌بینی با Transformer", "pro", "python-optional", "advanced", "high",
    "Self-attention sequence forecaster via PyTorch FastAPI service.", "پیش‌بینی مبتنی بر مکانیزم توجه نیازمند PyTorch.", "nn_studio", { optionalPackage: "torch", supportsDataset: "timeseries" }),

  // --- 8. RECOMMENDATION SYSTEMS (7) ---
  mk("content_based_rec", "recommendation", "Content-Based Filtering", "پیشنهاددهنده مبتنی بر محتوا", "pro", "native-ts", "beginner", "low",
    "Cosine similarity between item feature profiles and user history.", "پیشنهاد بر اساس شباهت کسینوسی ویژگی‌های آیتم با سوابق کاربر.", "specialized", { supportsDataset: "interactions" }),
  mk("user_cf", "recommendation", "User-Based Collaborative Filtering", "پالایش مشارکتی کاربرمحور", "pro", "native-ts", "intermediate", "low",
    "Finds similar users via cosine/Pearson overlap to predict ratings.", "یافتن کاربران مشابه برای پیش‌بینی امتیاز و پیشنهاد آیتم.", "specialized", { supportsDataset: "interactions" }),
  mk("item_cf", "recommendation", "Item-Based Collaborative Filtering", "پالایش مشارکتی آیتم‌محور", "pro", "native-ts", "intermediate", "low",
    "Uses item co-rating similarity matrices for stable top-N recs.", "استفاده از شباهت بین آیتم‌ها برای تولید پیشنهادهای پایدار.", "specialized", { supportsDataset: "interactions" }),
  mk("matrix_factorization", "recommendation", "Matrix Factorization (SGD)", "تجزیه ماتریس (SGD)", "pro", "native-ts", "intermediate", "medium",
    "Latent factor embedding learned via regularized stochastic gradient descent.", "یادگیری بردارهای نهفته کاربر و آیتم با گرادیان کاهشی تصادفی.", "specialized", { supportsDataset: "interactions" }),
  mk("svd_rec", "recommendation", "SVD Recommendation", "پیشنهاددهنده SVD", "pro", "native-ts", "intermediate", "medium",
    "Truncated latent-factor decomposition of centered rating matrix.", "تجزیه مقدار تکین ماتریس امتیازها برای کاهش نویز و پیشنهاد.", "specialized", { supportsDataset: "interactions" }),
  mk("als_rec", "recommendation", "ALS Recommendation", "پیشنهاددهنده ALS", "pro", "native-ts", "advanced", "medium",
    "Alternating Least Squares optimization for implicit/explicit feedback.", "بهینه‌سازی متناوب حداقل مربعات برای ماتریس‌های امتیازدهی تنک.", "specialized", { supportsDataset: "interactions" }),
  mk("hybrid_rec", "recommendation", "Hybrid Recommender", "پیشنهاددهنده ترکیبی (Hybrid)", "pro", "native-ts", "advanced", "medium",
    "Weighted blend of collaborative factors and content similarity.", "ترکیب وزن‌دار روش مشارکتی و مبتنی بر محتوا برای دقت بالاتر.", "specialized", { supportsDataset: "interactions" }),

  // --- 9. DEEP LEARNING / NN (15) ---
  mk("ann", "deep_learning", "ANN (Artificial Neural Network)", "شبکه عصبی مصنوعی (ANN)", "pro", "native-ts", "beginner", "medium", "Configurable feedforward dense neural network.", "شبکه عصبی پیشخور تمام‌متصل قابل‌تنظیم.", "nn_studio"),
  mk("mlp", "deep_learning", "MLP (Multi-Layer Perceptron)", "پرسپترون چندلایه (MLP)", "pro", "native-ts", "beginner", "medium", "Deep tabular MLP with Dropout and BatchNorm.", "پرسپترون چندلایه برای داده‌های جدولی با Dropout و BatchNorm.", "nn_studio"),
  mk("cnn", "deep_learning", "CNN (Convolutional Neural Network)", "شبکه عصبی کانولوشنی (CNN)", "pro", "hybrid", "intermediate", "high", "Spatial feature extraction; full 2D conv requires PyTorch service.", "استخراج ویژگی مکانی؛ آموزش کامل دوبعدی نیازمند سرویس PyTorch.", "nn_studio", { optionalPackage: "torch" }),
  mk("rnn", "deep_learning", "RNN (Recurrent Neural Network)", "شبکه عصبی بازگشتی (RNN)", "pro", "python-optional", "intermediate", "high", "Sequential hidden-state network via PyTorch.", "مناسب داده‌های دنباله‌ای؛ نیازمند PyTorch.", "nn_studio", { optionalPackage: "torch" }),
  mk("lstm", "deep_learning", "LSTM", "شبکه LSTM", "pro", "python-optional", "advanced", "high", "Gated memory network for long sequences via PyTorch.", "حافظه بلندمدت دروازه‌ای برای سری‌های طولانی.", "nn_studio", { optionalPackage: "torch" }),
  mk("gru", "deep_learning", "GRU", "شبکه GRU", "pro", "python-optional", "advanced", "high", "Compact gated recurrent unit via PyTorch.", "واحد بازگشتی دروازه‌ای سبک‌تر از LSTM.", "nn_studio", { optionalPackage: "torch" }),
  mk("autoencoder", "deep_learning", "Autoencoder", "خودرمزگذار (Autoencoder)", "pro", "hybrid", "intermediate", "medium", "Reconstruction-based compression & anomaly network.", "شبکه فشرده‌سازی و بازسازی داده.", "nn_studio"),
  mk("vae", "deep_learning", "VAE (Variational Autoencoder)", "خودرمزگذار متغیر (VAE)", "pro", "python-optional", "advanced", "high", "Probabilistic latent generative autoencoder via PyTorch.", "خودرمزگذار مولد احتمالی نیازمند PyTorch.", "nn_studio", { optionalPackage: "torch" }),
  mk("gan", "deep_learning", "GAN (Generative Adversarial Net)", "شبکه مولد رقابتی (GAN)", "pro", "python-optional", "advanced", "high", "Generator vs discriminator training via PyTorch.", "مدل مولد رقابتی نیازمند PyTorch.", "nn_studio", { optionalPackage: "torch" }),
  mk("transformer", "deep_learning", "Transformer", "معماری ترنسفورمر (Transformer)", "pro", "python-optional", "advanced", "high", "Multi-head self-attention architecture via PyTorch.", "معماری مبتنی بر توجه چندسر نیازمند PyTorch.", "nn_studio", { optionalPackage: "torch" }),
  mk("vit", "deep_learning", "Vision Transformer (ViT)", "ترنسفورمر بینایی (ViT)", "pro", "python-optional", "advanced", "high", "Patch-based image attention model via PyTorch.", "مدل بینایی کامپیوتری مبتنی بر ترنسفورمر.", "nn_studio", { optionalPackage: "torch" }),
  mk("gnn", "deep_learning", "GNN (Graph Neural Network)", "شبکه عصبی گراف (GNN)", "pro", "python-optional", "advanced", "high", "Message-passing network on graph-structured data.", "یادگیری عمیق روی داده‌های گرافی.", "nn_studio", { optionalPackage: "torch" }),
  mk("diffusion", "deep_learning", "Diffusion Model", "مدل انتشار (Diffusion)", "pro", "python-optional", "advanced", "high", "Iterative denoising generative model via PyTorch.", "مدل مولد مبتنی بر حذف تدریجی نویز.", "nn_studio", { optionalPackage: "torch" }),
  mk("hopfield", "deep_learning", "Hopfield Network", "شبکه هاپفیلد", "pro", "hybrid", "advanced", "medium", "Energy-based associative memory architecture.", "شبکه حافظه تداعی‌گر بر پایه انرژی.", "nn_studio"),
  mk("snn", "deep_learning", "Spiking Neural Network (SNN)", "شبکه عصبی اسپایکی (SNN)", "pro", "python-optional", "advanced", "high", "Event-driven neuromorphic spiking neurons via PyTorch.", "شبکه نورومورفیک رویدادمحور نیازمند PyTorch.", "nn_studio", { optionalPackage: "torch" }),

  // --- 10. REINFORCEMENT LEARNING (12) ---
  mk("q_learning", "reinforcement_learning", "Q-Learning", "یادگیری Q (Q-Learning)", "pro", "native-ts", "beginner", "low", "Off-policy tabular TD control in interactive GridWorld/Resource environments.", "الگوریتم کنترل بدون سیاست جدولی در محیط تعاملی GridWorld.", "rl_studio", { supportsDataset: "environment" }),
  mk("sarsa", "reinforcement_learning", "SARSA", "الگوریتم SARSA", "pro", "native-ts", "beginner", "low", "On-policy TD control learning safe exploration trajectories.", "الگوریتم مبتنی بر سیاست برای یادگیری مسیرهای امن.", "rl_studio", { supportsDataset: "environment" }),
  mk("dqn", "reinforcement_learning", "DQN (Deep Q-Network)", "شبکه Q عمیق (DQN)", "pro", "hybrid", "intermediate", "medium", "Experience-replay neural value approximation in RL Studio (GPU scaling via PyTorch).", "تقریب‌گر ارزش با حافظه بازپخش تجربه.", "rl_studio", { supportsDataset: "environment" }),
  mk("policy_gradient", "reinforcement_learning", "Policy Gradient", "گرادیان سیاست (Policy Gradient)", "pro", "native-ts", "intermediate", "low", "Direct stochastic softmax policy optimization.", "بهینه‌سازی مستقیم سیاست احتمالی عامل.", "rl_studio", { supportsDataset: "environment" }),
  mk("reinforce", "reinforcement_learning", "REINFORCE", "الگوریتم REINFORCE", "pro", "native-ts", "intermediate", "low", "Monte-Carlo episodic return policy gradient with baseline.", "گرادیان سیاست مونت‌کارلو با خط پایه کاهش واریانس.", "rl_studio", { supportsDataset: "environment" }),
  mk("actor_critic", "reinforcement_learning", "Actor-Critic", "بازیگر-منتقد (Actor-Critic)", "pro", "native-ts", "intermediate", "low", "TD-error critic reducing variance of the policy actor.", "ترکیب یادگیری سیاست و تخمین‌گر ارزش برای همگرایی سریع‌تر.", "rl_studio", { supportsDataset: "environment" }),
  mk("a2c", "reinforcement_learning", "A2C", "الگوریتم A2C", "pro", "hybrid", "advanced", "medium", "Synchronous Advantage Actor-Critic.", "بازیگر-منتقد مزیت‌محور همگام.", "rl_studio", { supportsDataset: "environment" }),
  mk("a3c", "reinforcement_learning", "A3C", "الگوریتم A3C", "pro", "python-optional", "advanced", "high", "Asynchronous multi-worker Advantage Actor-Critic via PyTorch.", "نیازمند سرویس PyTorch چندرشته‌ای.", "rl_studio", { optionalPackage: "torch", supportsDataset: "environment" }),
  mk("ppo", "reinforcement_learning", "PPO (Proximal Policy Optimization)", "بهینه‌سازی سیاست نزدیک (PPO)", "pro", "hybrid", "advanced", "medium", "Clipped surrogate objective preventing destructive policy updates.", "الگوریتم استاندارد صنعتی با قید برش گرادیان سیاست.", "rl_studio", { supportsDataset: "environment" }),
  mk("ddpg", "reinforcement_learning", "DDPG", "الگوریتم DDPG", "pro", "python-optional", "advanced", "high", "Continuous-action deterministic policy gradient via PyTorch.", "مناسب فضاهای عمل پیوسته نیازمند PyTorch.", "rl_studio", { optionalPackage: "torch", supportsDataset: "environment" }),
  mk("td3", "reinforcement_learning", "TD3", "الگوریتم TD3", "pro", "python-optional", "advanced", "high", "Twin-delayed continuous DDPG via PyTorch.", "نسخه پایدارتر DDPG نیازمند PyTorch.", "rl_studio", { optionalPackage: "torch", supportsDataset: "environment" }),
  mk("sac", "reinforcement_learning", "SAC (Soft Actor-Critic)", "بازیگر-منتقد نرم (SAC)", "pro", "python-optional", "advanced", "high", "Maximum-entropy off-policy actor-critic via PyTorch.", "بهینه‌سازی بیشینه آنتروپی برای کاوش هوشمندانه.", "rl_studio", { optionalPackage: "torch", supportsDataset: "environment" }),
];

export function getRegistryEntry(key: string): ModelRegistryEntry | undefined {
  return MODEL_REGISTRY.find((m) => m.key === key);
}

export function recommendModelsForDataset(opts: {
  rowCount: number;
  numericCols: number;
  categoricalCols: number;
  hasTarget: boolean;
  targetIsNumeric: boolean;
  targetUniqueCount: number;
}): ModelRegistryEntry[] {
  if (!opts.hasTarget) {
    return MODEL_REGISTRY.filter((m) =>
      ["kmeans", "dbscan", "pca", "isolation_forest", "gmm", "apriori"].includes(m.key)
    );
  }
  if (opts.targetIsNumeric && opts.targetUniqueCount > 12) {
    const keys =
      opts.rowCount < 150
        ? ["linear_regression", "ridge", "elastic_net", "decision_tree_regressor"]
        : ["gradient_boosting_regressor", "random_forest_regressor", "ridge", "polynomial_regression"];
    return keys.map((k) => getRegistryEntry(k)!).filter(Boolean);
  }
  const keys =
    opts.rowCount < 150
      ? ["logistic_regression", "knn", "naive_bayes", "decision_tree_classifier"]
      : ["gradient_boosting_classifier", "random_forest_classifier", "svm", "logistic_regression"];
  return keys.map((k) => getRegistryEntry(k)!).filter(Boolean);
}
