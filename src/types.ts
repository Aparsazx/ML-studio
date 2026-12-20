export type DataValue = string | number | boolean | null;
export type DataRow = Record<string, DataValue>;

export type ColumnType = "numeric" | "categorical" | "boolean";

export interface ColumnProfile {
  name: string;
  inferredType: ColumnType;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  sampleValues: DataValue[];
  // Numeric-only stats
  mean?: number;
  median?: number;
  std?: number;
  min?: number;
  max?: number;
  q1?: number;
  q3?: number;
  outlierCount?: number;
  // Categorical-only stats
  mode?: DataValue;
  topCategories?: { value: string; count: number }[];
}

export interface DatasetProfile {
  rowCount: number;
  colCount: number;
  memoryBytes: number;
  duplicateRows: number;
  totalMissing: number;
  numericColumns: string[];
  categoricalColumns: string[];
  columns: ColumnProfile[];
  correlationMatrix: {
    columns: string[];
    values: number[][];
  };
}

export interface TransformationStep {
  id: string;
  operation: string;
  description: string;
  params: Record<string, unknown>;
  timestamp: string;
  rowsBefore: number;
  rowsAfter: number;
  colsBefore: number;
  colsAfter: number;
}

export interface DatasetRecord {
  id: string;
  project_id: string;
  name: string;
  filename: string;
  format: string;
  row_count: number;
  col_count: number;
  memory_bytes: number;
  columns: string[];
  rows: DataRow[];
  history: TransformationStep[];
  created_at: string;
  updated_at: string;
}

export type ProblemType = "regression" | "classification" | "clustering";

export type AlgorithmId =
  | "linear_regression"
  | "ridge"
  | "lasso"
  | "decision_tree_regressor"
  | "random_forest_regressor"
  | "svr"
  | "logistic_regression"
  | "decision_tree_classifier"
  | "random_forest_classifier"
  | "knn"
  | "svm"
  | "naive_bayes"
  | "kmeans"
  | "dbscan"
  | "agglomerative";

export interface HyperparameterSpec {
  key: string;
  label: string;
  type: "number" | "integer" | "select" | "boolean";
  defaultValue: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  options?: { label: string; value: string }[];
  description: string;
}

export interface MathModelSpec {
  equation: string;
  objective: string;
  variables: string;
}

export interface AlgorithmSpec {
  id: AlgorithmId;
  name: string;
  problemType: ProblemType;
  sklearnClass: string;
  sklearnImport: string;
  description: string;
  mathModel: MathModelSpec;
  useCases: string[];
  advantages: string[];
  limitations: string[];
  hyperparameters: HyperparameterSpec[];
}

export type ValidationStrategy = "train_test_split" | "k_fold_cv";

export interface TrainingConfig {
  datasetId: string;
  problemType: ProblemType;
  algorithm: AlgorithmId;
  targetColumn: string | null;
  featureColumns: string[];
  testSize: number;
  randomState: number;
  validationStrategy: ValidationStrategy;
  cvFolds: number;
  scaleFeatures: boolean;
  hyperparameters: Record<string, number | string | boolean>;
}

export interface EvaluationMetrics {
  // Regression
  mae?: number;
  mse?: number;
  rmse?: number;
  r2?: number;
  // Classification
  accuracy?: number;
  precision?: number;
  recall?: number;
  f1?: number;
  rocAuc?: number;
  // Clustering
  silhouetteScore?: number;
  daviesBouldin?: number;
  calinskiHarabasz?: number;
  nClusters?: number;
  noiseCount?: number;
  // Cross-validation summary
  cvScores?: number[];
  cvMean?: number;
  cvStd?: number;
}

export interface EvaluationVisualData {
  actualVsPredicted?: { actual: number; predicted: number }[];
  residuals?: { predicted: number; residual: number }[];
  confusionMatrix?: { labels: string[]; matrix: number[][] };
  rocCurve?: { fpr: number; tpr: number }[];
  prCurve?: { recall: number; precision: number }[];
  clusterPoints?: { x: number; y: number; cluster: number; label: string }[];
  xAxisLabel?: string;
  yAxisLabel?: string;
  featureImportance?: { feature: string; importance: number }[];
  fittedEquation?: string;
}

export interface SerializedPreprocessing {
  featureColumns: string[];
  isNumericCol: Record<string, boolean>;
  categoricalMaps: Record<string, string[]>;
  expandedFeatureNames: string[];
  medians: number[];
  means: number[];
  stds: number[];
  scaleFeatures: boolean;
}

export type SerializedModelPayload =
  | { type: "linear"; weights: number[]; intercept: number }
  | { type: "svr_rbf"; gamma: number; alpha: number[]; anchors: number[][] }
  | { type: "tree"; tree: Record<string, unknown> }
  | { type: "forest"; trees: Record<string, unknown>[] }
  | { type: "logistic"; W: number[][]; b: number[] }
  | { type: "knn"; k: number; metric: string; XTrain: number[][]; yTrain: number[] }
  | { type: "svm_linear"; W: number[][]; b: number[] }
  | { type: "svm_rbf"; gamma: number; alphas: number[][]; anchors: number[][] }
  | { type: "naive_bayes"; priors: number[]; means: number[][]; vars: number[][]; counts: number[] }
  | { type: "kmeans"; centroids: number[][] }
  | { type: "dbscan"; eps: number; minSamples: number; corePoints: number[][]; coreLabels: number[] }
  | { type: "agglomerative"; centroids: number[][]; clusterIds: number[] };

export interface PredictionOutput {
  rowIndex: number;
  problemType: ProblemType;
  prediction: string | number;
  confidence?: number;
  probabilities?: { label: string; probability: number }[];
  clusterId?: number;
  distance?: number;
}

export interface TrainedArtifact {
  algorithm: AlgorithmId;
  problemType: ProblemType;
  featureColumns: string[];
  targetColumn: string | null;
  hyperparameters: Record<string, number | string | boolean>;
  modelState: {
    classLabels?: string[];
    expandedFeatures?: string[];
    fitStats?: { medians?: number[]; means?: number[]; stds?: number[] };
    preprocessing?: SerializedPreprocessing;
    modelPayload?: SerializedModelPayload;
    nClusters?: number;
    [key: string]: unknown;
  };
}

export interface TrainingResult {
  config: TrainingConfig;
  metrics: EvaluationMetrics;
  visuals: EvaluationVisualData;
  artifact: TrainedArtifact;
  durationMs: number;
  trainSamples: number;
  testSamples: number;
  warnings: string[];
}

export interface ModelRecord {
  id: string;
  project_id: string;
  dataset_id: string | null;
  dataset_name?: string;
  name: string;
  algorithm: AlgorithmId;
  problem_type: ProblemType;
  target_column: string | null;
  feature_columns: string[];
  params: Record<string, unknown>;
  metrics: EvaluationMetrics;
  artifact: TrainedArtifact;
  version: string;
  created_at: string;
}

export interface ExperimentRecord {
  id: string;
  project_id: string;
  dataset_id: string | null;
  dataset_name?: string;
  model_id: string | null;
  algorithm: AlgorithmId;
  problem_type: ProblemType;
  status: string;
  duration_ms: number;
  config: TrainingConfig;
  metrics: EvaluationMetrics;
  created_at: string;
}

export interface ProjectRecord {
  id: string;
  name: string;
  description: string;
  notes: string;
  active_dataset_id: string | null;
  dataset_count?: number;
  model_count?: number;
  experiment_count?: number;
  created_at: string;
  updated_at: string;
}

export type Language = "en" | "fa";
export type ThemeMode = "dark" | "light";

export type NavSection =
  | "dashboard"
  | "explorer"
  | "cleaning"
  | "visualization"
  | "builder"
  | "training"
  | "evaluation"
  | "inference"
  | "nn_studio"
  | "nn_chat"
  | "rag_studio"
  | "assistant"
  | "code"
  | "library"
  | "learning"
  | "settings"
  | "catalog"
  | "specialized"
  | "rl_studio"
  | "account"
  | "pricing"
  | "admin";

export interface SaaSUser {
  id: string;
  email: string;
  fullName: string;
  role: "user" | "admin";
  status: "active" | "suspended";
  emailVerified: boolean;
  preferredLanguage: Language;
  preferredTheme: ThemeMode;
  avatarUrl?: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface PlanEntitlements {
  all_ml_algorithms: boolean;
  advanced_ml_studios: boolean;
  nn_studio: boolean;
  nn_chat: boolean;
  rl_studio: boolean;
  rag_studio: boolean;
  ai_assistant: boolean;
  code_export: boolean;
  max_projects: number;
  max_datasets: number;
  max_trained_models_per_month: number;
  max_nn_runs_per_month: number;
  max_rag_documents: number;
  max_ai_messages_per_month: number;
}

export interface SubscriptionSummary {
  tier: "free" | "pro";
  status: "free" | "active" | "expired" | "canceled";
  planId: string | null;
  planSlug: string | null;
  planNameEn: string;
  planNameFa: string;
  startsAt: string | null;
  expiresAt: string | null;
  daysRemaining: number;
  entitlements: PlanEntitlements;
}

export interface UsageSnapshot {
  monthKey: string;
  projects: number;
  datasets: number;
  modelsTotal: number;
  ragDocuments: number;
  trainedModelsThisMonth: number;
  nnRunsThisMonth: number;
  aiMessagesThisMonth: number;
}

export interface PricingPlan {
  id: string;
  slug: string;
  nameEn: string;
  nameFa: string;
  descriptionEn: string;
  descriptionFa: string;
  priceToman: number;
  durationDays: number;
  tier: string;
  badgeEn: string;
  badgeFa: string;
  entitlements: PlanEntitlements;
}

export interface AppSettings {
  theme: ThemeMode;
  language: Language;
  ai_provider: "gemini" | "ollama" | "openai_compatible";
  ai_model: string;
  ollama_url: string;
  ollama_model: string;
  openai_base_url: string;
  openai_model: string;
  default_test_size: string;
  default_random_state: string;
  default_cv_folds: string;
  max_preview_rows: string;
  log_level: string;
}

export interface LearningProgressItem {
  module_id: number;
  completed: number;
  quiz_score: number;
  notes: string;
  updated_at: string;
}

export interface AppNotification {
  id: string;
  title: string;
  detail: string;
  type: "info" | "success" | "warning" | "error";
  timestamp: string;
  read: boolean;
}

// --- NEURAL NETWORK STUDIO TYPES ---
export type NNTaskType = "classification" | "regression";
export type NNLayerType = "input" | "dense" | "hidden" | "dropout" | "batch_norm" | "output";
export type NNActivation = "relu" | "sigmoid" | "tanh" | "softmax" | "linear" | "gelu";
export type NNOptimizer = "adam" | "sgd" | "rmsprop" | "adamw";
export type NNLossFunction =
  | "mse"
  | "mae"
  | "binary_crossentropy"
  | "categorical_crossentropy"
  | "crossentropy";

export type NNMissingStrategy = "median" | "mean" | "mode" | "drop";
export type NNScalingStrategy = "standard" | "minmax" | "none";

export interface NNLayerSpec {
  id: string;
  type: NNLayerType;
  units: number;
  activation: NNActivation;
  dropoutRate: number;
  batchNormEnabled: boolean;
}

export interface NNPreprocessingConfig {
  missingStrategy: NNMissingStrategy;
  scalingStrategy: NNScalingStrategy;
  testSplit: number;
}

export interface NNTrainingConfig {
  datasetId: string;
  datasetName?: string;
  taskType: NNTaskType;
  featureColumns: string[];
  targetColumn: string;
  layers: NNLayerSpec[];
  epochs: number;
  batchSize: number;
  learningRate: number;
  optimizer: NNOptimizer;
  lossFunction: NNLossFunction;
  validationSplit: number;
  earlyStopping: boolean;
  earlyStoppingPatience: number;
  randomSeed: number;
  preprocessing: NNPreprocessingConfig;
}

export type NNTrainingStatus =
  | "waiting"
  | "preparing"
  | "training"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

export interface NNEpochMetric {
  epoch: number;
  trainLoss: number;
  valLoss: number;
  trainAcc?: number;
  valAcc?: number;
  learningRate: number;
  elapsedMs: number;
}

export interface NNFeatureImportanceItem {
  feature: string;
  importance: number;
  method: "shap" | "gradient_input" | "permutation";
}

export interface NNTrainingResult {
  jobId: string;
  taskType: NNTaskType;
  backendEngine: "pytorch-fastapi" | "node-cpu-engine";
  device: string;
  metrics: EvaluationMetrics;
  visuals: EvaluationVisualData;
  history: NNEpochMetric[];
  featureImportance: NNFeatureImportanceItem[];
  resolvedInputDim: number;
  resolvedOutputDim: number;
  totalParameters: number;
  durationMs: number;
  tempArtifactId: string;
  classLabels: string[];
  preprocessingSummary: {
    featureColumns: string[];
    isNumericCol: Record<string, boolean>;
    categoricalMaps: Record<string, string[]>;
    expandedFeatureNames: string[];
    means: number[];
    stds: number[];
    mins: number[];
    maxs: number[];
    medians: number[];
    scalingStrategy: NNScalingStrategy;
  };
}

export interface NNModelRecord {
  id: string;
  project_id: string;
  dataset_id: string | null;
  dataset_name: string;
  name: string;
  task_type: NNTaskType;
  architecture: NNLayerSpec[];
  feature_columns: string[];
  target_column: string;
  training_params: NNTrainingConfig;
  metrics: EvaluationMetrics;
  history: NNEpochMetric[];
  feature_importance: NNFeatureImportanceItem[];
  backend_engine: string;
  device: string;
  version: string;
  created_at: string;
  preprocessing_summary?: NNTrainingResult["preprocessingSummary"];
  class_labels?: string[];
  total_parameters?: number;
}

export interface NNPredictionResult {
  modelId: string;
  modelName: string;
  taskType: NNTaskType;
  targetColumn: string;
  prediction: string | number;
  confidence: number | null; // STRICTLY null for regression
  probabilities?: { label: string; probability: number }[];
  validInput: boolean;
  validationNotes: string[];
  processedFeatures: Record<string, string | number | boolean | null>;
  featureImportance: NNFeatureImportanceItem[];
  metrics: EvaluationMetrics;
  backendEngine: string;
  device: string;
  latencyMs: number;
}

export interface NNChatMessage {
  id: string;
  project_id: string;
  model_id: string | null;
  mode: "auto" | "prediction" | "assistant";
  role: "user" | "assistant";
  content: string;
  meta?: {
    responseKind?: "prediction" | "explanation" | "hybrid";
    predictionResult?: NNPredictionResult;
    explanationSource?: "measured_metrics" | "statistical_importance" | "ai_interpretation";
    error?: string;
  };
  created_at: string;
}

// --- RAG STUDIO TYPES ---
export type RAGSubSection =
  | "dashboard"
  | "knowledge_bases"
  | "documents"
  | "chunking"
  | "embeddings"
  | "vector_db"
  | "retrieval"
  | "prompts"
  | "chat"
  | "pipeline"
  | "evaluation"
  | "settings";

export type RAGChunkingStrategy =
  | "fixed"
  | "recursive"
  | "paragraph"
  | "sentence"
  | "markdown_heading"
  | "structure_aware";

export type RAGEmbeddingProvider =
  | "local_multilingual"
  | "sentence_transformers"
  | "ollama"
  | "openai_compatible"
  | "gemini";

export type RAGVectorDBType = "faiss_local" | "chroma_local" | "sqlite_meta_vectors";

export type RAGSearchMode = "dense" | "keyword" | "hybrid";

export interface ChunkingConfig {
  strategy: RAGChunkingStrategy;
  chunkSize: number;
  chunkOverlap: number;
  minChunkLength: number;
  maxChunkLength: number;
  separators: string[];
  preserveHeadings: boolean;
  preserveMetadata: boolean;
  removeEmptyChunks: boolean;
}

export interface RetrievalConfig {
  searchMode: RAGSearchMode;
  topK: number;
  similarityThreshold: number;
  rrfK: number;
  denseWeight: number;
  keywordWeight: number;
  rerankEnabled: boolean;
  rerankTopN: number;
  metadataFilter?: {
    document_id?: string;
    file_type?: string;
    page_number?: number;
    section?: string;
    date_from?: string;
    date_to?: string;
  };
}

export interface KnowledgeBase {
  id: string;
  project_id: string;
  name: string;
  description: string;
  chunking_strategy: RAGChunkingStrategy;
  chunk_size: number;
  chunk_overlap: number;
  min_chunk_length: number;
  max_chunk_length: number;
  separators: string[];
  preserve_headings: boolean;
  preserve_metadata: boolean;
  remove_empty_chunks: boolean;
  embedding_provider: RAGEmbeddingProvider;
  embedding_model: string;
  embedding_dimensions: number;
  vector_db_type: RAGVectorDBType;
  index_status: "empty" | "indexing" | "ready" | "error" | "incompatible";
  index_compatible: boolean;
  last_indexed_at: string | null;
  document_count?: number;
  chunk_count?: number;
  vector_count?: number;
  created_at: string;
  updated_at: string;
}

export interface RAGProject {
  id: string;
  workspace_project_id: string;
  name: string;
  description: string;
  knowledge_base_id: string | null;
  knowledge_base_name?: string;
  embedding_provider: RAGEmbeddingProvider;
  embedding_model: string;
  llm_provider: "gemini" | "ollama" | "openai_compatible";
  llm_model: string;
  retrieval_config: RetrievalConfig;
  prompt_template_id: string | null;
  pipeline_id: string | null;
  document_count?: number;
  chunk_count?: number;
  created_at: string;
  updated_at: string;
}

export interface RAGDocument {
  id: string;
  knowledge_base_id: string;
  filename: string;
  title: string;
  file_type: string;
  source_type: "upload" | "url" | "paste";
  source_url: string;
  file_size: number;
  page_count: number;
  char_count: number;
  chunk_count: number;
  content_hash: string;
  metadata: Record<string, unknown>;
  status: "pending" | "queued" | "indexing" | "indexed" | "error" | "duplicate";
  error_message: string;
  created_at: string;
  updated_at: string;
}

export interface RAGChunk {
  id: string;
  document_id: string;
  knowledge_base_id: string;
  chunk_index: number;
  content: string;
  token_estimate: number;
  char_count: number;
  page_number: number | null;
  section: string;
  metadata: Record<string, unknown>;
  embedding_status: "pending" | "embedded" | "incompatible" | "error";
  embedding_model: string;
  created_at: string;
}

export interface VectorIndexInfo {
  id: string;
  knowledge_base_id: string;
  backend_type: RAGVectorDBType;
  embedding_provider: RAGEmbeddingProvider;
  embedding_model: string;
  dimensions: number;
  vector_count: number;
  metric: "cosine" | "l2" | "dot";
  compatible: boolean;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentName: string;
  fileType: string;
  chunkIndex: number;
  pageNumber: number | null;
  section: string;
  content: string;
  denseScore: number;
  keywordScore: number;
  rrfScore: number;
  rerankScore: number | null;
  finalScore: number;
  rank: number;
  matchedTerms: string[];
  selectionReason: string;
}

export interface PromptTemplateVersion {
  version: number;
  saved_at: string;
  system_prompt: string;
  user_prompt_template: string;
  context_template: string;
  citation_instructions: string;
  fallback_behavior: string;
}

export interface PromptTemplate {
  id: string;
  project_id: string;
  name: string;
  description: string;
  system_prompt: string;
  user_prompt_template: string;
  context_template: string;
  citation_instructions: string;
  fallback_behavior: string;
  version: number;
  versions: PromptTemplateVersion[];
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export type RAGPipelineNodeType =
  | "document_input"
  | "document_loader"
  | "text_cleaner"
  | "metadata_extractor"
  | "text_splitter"
  | "embedding_generator"
  | "vector_database"
  | "query_input"
  | "query_embedding"
  | "retriever"
  | "hybrid_search"
  | "reranker"
  | "context_builder"
  | "prompt_template"
  | "llm"
  | "output_parser"
  | "citation_generator"
  | "response_output";

export interface RAGPipelineNode {
  id: string;
  nodeType: RAGPipelineNodeType;
  label: string;
  x: number;
  y: number;
  config: Record<string, unknown>;
}

export interface RAGPipelineEdge {
  id: string;
  source: string;
  target: string;
}

export interface RAGPipeline {
  id: string;
  project_id: string;
  name: string;
  description: string;
  nodes: RAGPipelineNode[];
  edges: RAGPipelineEdge[];
  is_valid: boolean;
  validation_errors: string[];
  last_executed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface RAGCitation {
  index: number;
  chunkId: string;
  documentId: string;
  documentName: string;
  chunkIndex: number;
  pageNumber: number | null;
  section: string;
  score: number;
  snippet: string;
}

export interface RAGConversation {
  id: string;
  project_id: string;
  rag_project_id: string | null;
  knowledge_base_id: string | null;
  title: string;
  llm_provider: "gemini" | "ollama" | "openai_compatible";
  llm_model: string;
  retrieval_config: RetrievalConfig;
  prompt_template_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface RAGMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  content: string;
  citations: RAGCitation[];
  retrieved_chunks: RetrievedChunk[];
  retrieved_count: number;
  retrieval_time_ms: number;
  generation_time_ms: number;
  total_time_ms: number;
  grounded_match: boolean;
  provider_used: string;
  model_used: string;
  created_at: string;
}

export interface RAGTestCase {
  id: string;
  question: string;
  expectedAnswer: string;
  relevantDocIds: string[];
  relevantKeywords?: string[];
}

export interface RAGTestDataset {
  id: string;
  project_id: string;
  knowledge_base_id: string | null;
  name: string;
  cases: RAGTestCase[];
  created_at: string;
  updated_at: string;
}

export interface RAGEvaluationRun {
  id: string;
  project_id: string;
  knowledge_base_id: string;
  test_dataset_id: string | null;
  run_name: string;
  config: Record<string, unknown>;
  retrieval_metrics: {
    precisionAtK: number;
    recallAtK: number;
    mrr: number;
    ndcgAtK: number;
    hitRate: number;
  };
  generation_metrics: {
    answerRelevance: number;
    faithfulness: number;
    contextRelevance: number;
    citationAccuracy: number;
    isAutomatedEstimate: boolean;
  };
  case_results: {
    caseId: string;
    question: string;
    answer: string;
    retrievedDocIds: string[];
    precisionAtK: number;
    recallAtK: number;
    mrr: number;
    ndcgAtK: number;
    hit: boolean;
    faithfulness: number;
    answerRelevance: number;
    contextRelevance: number;
    citationAccuracy: number;
    latencyMs: number;
  }[];
  avg_latency_ms: number;
  total_cases: number;
  created_at: string;
}

export interface IndexingJob {
  id: string;
  knowledge_base_id: string;
  job_type: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  total_documents: number;
  processed_documents: number;
  total_chunks: number;
  processed_chunks: number;
  total_embeddings: number;
  error_message: string;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
}

export interface LLMProviderConfig {
  id: string;
  name: string;
  provider_type: "gemini" | "ollama" | "openai_compatible";
  base_url: string;
  default_model: string;
  is_enabled: boolean;
  created_at: string;
  updated_at: string;
}

