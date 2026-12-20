import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AlgorithmId,
  AppNotification,
  AppSettings,
  DataRow,
  DatasetRecord,
  ExperimentRecord,
  LearningProgressItem,
  ModelRecord,
  NNModelRecord,
  NavSection,
  ProblemType,
  ProjectRecord,
  SaaSUser,
  SubscriptionSummary,
  TrainingConfig,
  TrainingResult,
  TransformationStep,
  UsageSnapshot,
} from "./types.ts";
import { profileDataset } from "./ml/profiler.ts";
import { getDefaultHyperparameters, getAlgorithmSpec } from "./ml/algorithms.ts";
import type { ParsedDatasetResult } from "./ml/importer.ts";
import type { CleaningPreviewResult } from "./ml/cleaner.ts";
import { Sidebar } from "./components/Sidebar.tsx";
import { TopBar } from "./components/TopBar.tsx";
import { Dashboard } from "./components/Dashboard.tsx";
import { DatasetExplorer } from "./components/DatasetExplorer.tsx";
import { DataCleaningStudio } from "./components/DataCleaningStudio.tsx";
import { VisualizationStudio } from "./components/VisualizationStudio.tsx";
import { ModelBuilder } from "./components/ModelBuilder.tsx";
import { TrainingCenter } from "./components/TrainingCenter.tsx";
import { ModelEvaluation } from "./components/ModelEvaluation.tsx";
import { InferenceStudio } from "./components/InferenceStudio.tsx";
import { NeuralNetworkStudio } from "./components/NeuralNetworkStudio.tsx";
import { AIModelChat } from "./components/AIModelChat.tsx";
import { RAGStudio } from "./components/RAGStudio.tsx";
import { AIAssistant } from "./components/AIAssistant.tsx";
import { CodeWorkspace } from "./components/CodeWorkspace.tsx";
import { ModelLibrary } from "./components/ModelLibrary.tsx";
import { LearningCenter } from "./components/LearningCenter.tsx";
import { SettingsView } from "./components/SettingsView.tsx";
import { LandingPage } from "./components/marketing/LandingPage.tsx";
import { PricingSection } from "./components/marketing/PricingSection.tsx";
import { AuthModal, type AuthMode } from "./components/auth/AuthModal.tsx";
import { ModelCatalog } from "./components/catalog/ModelCatalog.tsx";
import { SpecializedMLStudio } from "./components/studios/SpecializedMLStudio.tsx";
import { RLStudio } from "./components/studios/RLStudio.tsx";
import { AccountBillingPage } from "./components/account/AccountBillingPage.tsx";
import { AdminDashboard } from "./components/admin/AdminDashboard.tsx";
import { ProLockCard } from "./components/ProLockCard.tsx";

const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  language: "fa",
  ai_provider: "gemini",
  ai_model: "gemini-4-hydrogen",
  ollama_url: "http://localhost:11434",
  ollama_model: "llama3.1",
  openai_base_url: "http://localhost:1234/v1",
  openai_model: "local-model",
  default_test_size: "0.2",
  default_random_state: "42",
  default_cv_folds: "5",
  max_preview_rows: "500",
  log_level: "info",
};

function parseDatasetRow(raw: Record<string, unknown>): DatasetRecord {
  return {
    id: String(raw.id),
    project_id: String(raw.project_id),
    name: String(raw.name),
    filename: String(raw.filename),
    format: String(raw.format),
    row_count: Number(raw.row_count || 0),
    col_count: Number(raw.col_count || 0),
    memory_bytes: Number(raw.memory_bytes || 0),
    columns: typeof raw.columns_json === "string" ? JSON.parse(raw.columns_json) : [],
    rows: typeof raw.rows_json === "string" ? JSON.parse(raw.rows_json) : [],
    history: typeof raw.history_json === "string" ? JSON.parse(raw.history_json) : [],
    created_at: String(raw.created_at),
    updated_at: String(raw.updated_at),
  };
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<SaaSUser | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(null);
  const [usage, setUsage] = useState<UsageSnapshot | null>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthMode>("login");

  const [activeSection, setActiveSection] = useState<NavSection>("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("");

  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const [activeDataset, setActiveDataset] = useState<DatasetRecord | null>(null);
  const [undoStacks, setUndoStacks] = useState<Record<string, { columns: string[]; rows: DataRow[]; history: TransformationStep[] }[]>>({});

  const [models, setModels] = useState<ModelRecord[]>([]);
  const [nnModels, setNnModels] = useState<NNModelRecord[]>([]);
  const [selectedNNChatModelId, setSelectedNNChatModelId] = useState<string | null>(null);
  const [loadedNNModelConfig, setLoadedNNModelConfig] = useState<NNModelRecord | null>(null);
  const [experiments, setExperiments] = useState<ExperimentRecord[]>([]);
  const [savedCharts, setSavedCharts] = useState<{ id: string; title: string; config_json: string; created_at: string }[]>([]);
  const [learningProgress, setLearningProgress] = useState<LearningProgressItem[]>([]);
  const [dashboardStats, setDashboardStats] = useState({
    totalDatasets: 0,
    totalModels: 0,
    totalProjects: 0,
    totalExperiments: 0,
    learningCompleted: 0,
  });

  // Modeling Workbench State
  const [problemType, setProblemType] = useState<ProblemType>("classification");
  const [selectedAlgorithm, setSelectedAlgorithm] = useState<AlgorithmId>("random_forest_classifier");
  const [comparisonQueue, setComparisonQueue] = useState<AlgorithmId[]>(["logistic_regression", "random_forest_classifier"]);
  const [hyperparameters, setHyperparameters] = useState<Record<string, number | string | boolean>>(
    getDefaultHyperparameters("random_forest_classifier")
  );
  const [targetColumn, setTargetColumn] = useState<string | null>(null);
  const [featureColumns, setFeatureColumns] = useState<string[]>([]);
  const [lastTrainingResult, setLastTrainingResult] = useState<TrainingResult | null>(null);
  const [selectedInferenceModelId, setSelectedInferenceModelId] = useState<string>("latest");

  // Cross-module bridges
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<string | null>(null);
  const [customCodeSnippet, setCustomCodeSnippet] = useState<string | null>(null);

  const notify = useCallback((title: string, detail: string, type: AppNotification["type"] = "info") => {
    setNotifications((prev) => [
      { id: `n_${Date.now()}`, title, detail, type, timestamp: new Date().toISOString(), read: false },
      ...prev.slice(0, 24),
    ]);
  }, []);

  // Sync HTML theme & RTL direction
  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.theme === "dark");
    document.documentElement.dir = settings.language === "fa" ? "rtl" : "ltr";
    document.documentElement.lang = settings.language;
  }, [settings.theme, settings.language]);

  const refreshDashboardAndProjects = useCallback(async () => {
    const [dashRes, projRes, learnRes] = await Promise.all([
      fetch("/api/dashboard"),
      fetch("/api/projects"),
      fetch("/api/learning"),
    ]);
    if (dashRes.ok) {
      const d = await dashRes.json();
      setDashboardStats(d.stats);
    }
    if (projRes.ok) {
      const pList = (await projRes.json()) as ProjectRecord[];
      setProjects(pList);
      if (pList.length > 0 && !pList.some((p) => p.id === activeProjectId)) {
        setActiveProjectId(pList[0].id);
      }
    }
    if (learnRes.ok) {
      setLearningProgress(await learnRes.json());
    }
  }, [activeProjectId]);

  const loadProjectWorkspace = useCallback(async (projId: string) => {
    const [dsRes, mdlRes, nnRes, expRes, chtRes] = await Promise.all([
      fetch(`/api/datasets?project_id=${encodeURIComponent(projId)}`),
      fetch(`/api/models?project_id=${encodeURIComponent(projId)}`),
      fetch(`/api/nn/models?project_id=${encodeURIComponent(projId)}`),
      fetch(`/api/experiments?project_id=${encodeURIComponent(projId)}`),
      fetch(`/api/charts?project_id=${encodeURIComponent(projId)}`),
    ]);

    if (dsRes.ok) {
      const dsMetaList = (await dsRes.json()) as Record<string, unknown>[];
      const mapped = dsMetaList.map(parseDatasetRow);
      setDatasets(mapped);
      if (mapped.length > 0) {
        const fullRes = await fetch(`/api/datasets/${mapped[0].id}`);
        if (fullRes.ok) {
          const full = parseDatasetRow(await fullRes.json());
          setActiveDataset(full);
        }
      } else {
        setActiveDataset(null);
      }
    }

    if (mdlRes.ok) {
      const rawModels = (await mdlRes.json()) as Record<string, unknown>[];
      setModels(
        rawModels.map((m) => ({
          id: String(m.id),
          project_id: String(m.project_id),
          dataset_id: m.dataset_id ? String(m.dataset_id) : null,
          dataset_name: m.dataset_name ? String(m.dataset_name) : undefined,
          name: String(m.name),
          algorithm: String(m.algorithm) as AlgorithmId,
          problem_type: String(m.problem_type) as ProblemType,
          target_column: m.target_column ? String(m.target_column) : null,
          feature_columns: JSON.parse(String(m.feature_columns_json || "[]")),
          params: JSON.parse(String(m.params_json || "{}")),
          metrics: JSON.parse(String(m.metrics_json || "{}")),
          artifact: JSON.parse(String(m.artifact_json || "{}")),
          version: String(m.version || "1.0.0"),
          created_at: String(m.created_at),
        }))
      );
    }

    if (nnRes.ok) {
      const nnList = (await nnRes.json()) as NNModelRecord[];
      setNnModels(nnList);
    }

    if (expRes.ok) {
      const rawExps = (await expRes.json()) as Record<string, unknown>[];
      setExperiments(
        rawExps.map((e) => ({
          id: String(e.id),
          project_id: String(e.project_id),
          dataset_id: e.dataset_id ? String(e.dataset_id) : null,
          dataset_name: e.dataset_name ? String(e.dataset_name) : undefined,
          model_id: e.model_id ? String(e.model_id) : null,
          algorithm: String(e.algorithm) as AlgorithmId,
          problem_type: String(e.problem_type) as ProblemType,
          status: String(e.status),
          duration_ms: Number(e.duration_ms || 0),
          config: JSON.parse(String(e.config_json || "{}")),
          metrics: JSON.parse(String(e.metrics_json || "{}")),
          created_at: String(e.created_at),
        }))
      );
    }

    if (chtRes.ok) {
      setSavedCharts(await chtRes.json());
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me");
      if (!res.ok) {
        setCurrentUser(null);
        setSubscription(null);
        setUsage(null);
        setAuthLoading(false);
        return false;
      }
      const data = (await res.json()) as {
        user: SaaSUser;
        subscription: SubscriptionSummary;
        usage: UsageSnapshot;
      };
      setCurrentUser(data.user);
      setSubscription(data.subscription);
      setUsage(data.usage);
      setSettings((prev) => ({
        ...prev,
        language: data.user.preferredLanguage || prev.language || "fa",
        theme: data.user.preferredTheme || prev.theme || "dark",
      }));
      const favRes = await fetch("/api/auth/favorites");
      if (favRes.ok) {
        const favData = (await favRes.json()) as { favorites?: string[] };
        setFavorites(favData.favorites ?? []);
      }
      setAuthLoading(false);
      return true;
    } catch {
      setCurrentUser(null);
      setAuthLoading(false);
      return false;
    }
  }, []);

  // Initial auth check
  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  // Load workspace data once authenticated
  useEffect(() => {
    if (!currentUser) return;
    (async () => {
      const sRes = await fetch("/api/settings");
      if (sRes.ok) {
        const sData = (await sRes.json()) as Partial<AppSettings>;
        setSettings((prev) => ({
          ...prev,
          ...sData,
          language: sData.language || currentUser.preferredLanguage || "fa",
          theme: sData.theme || currentUser.preferredTheme || "dark",
        }));
      }
      await refreshDashboardAndProjects();
    })();
  }, [currentUser?.id]);

  useEffect(() => {
    if (currentUser && activeProjectId) {
      loadProjectWorkspace(activeProjectId);
    }
  }, [currentUser?.id, activeProjectId, loadProjectWorkspace]);

  // Compute live profile whenever active dataset rows/cols update
  const activeProfile = useMemo(() => {
    if (!activeDataset) return null;
    return profileDataset(activeDataset.columns, activeDataset.rows, activeDataset.memory_bytes);
  }, [activeDataset]);

  // Smart default target & feature selection when switching datasets
  useEffect(() => {
    if (!activeDataset || !activeProfile) {
      setTargetColumn(null);
      setFeatureColumns([]);
      return;
    }
    const cols = activeDataset.columns;
    const lastCol = cols[cols.length - 1] ?? null;
    setTargetColumn((prev) => (prev && cols.includes(prev) ? prev : lastCol));
    setFeatureColumns(cols.filter((c) => c !== (lastCol ?? "")));

    // Auto-detect sensible task type based on last column
    const lastProf = activeProfile.columns.find((c) => c.name === lastCol);
    if (lastProf) {
      if (lastProf.inferredType === "numeric" && lastProf.uniqueCount > 15) {
        setProblemType("regression");
        setSelectedAlgorithm("random_forest_regressor");
        setHyperparameters(getDefaultHyperparameters("random_forest_regressor"));
      } else {
        setProblemType("classification");
        setSelectedAlgorithm("random_forest_classifier");
        setHyperparameters(getDefaultHyperparameters("random_forest_classifier"));
      }
    }
  }, [activeDataset?.id]);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null;

  const handleSaveSettings = async (updates: Record<string, string> | Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...(updates as Partial<AppSettings>) }));
    if (!currentUser) return;
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    if (res.ok) {
      const next = (await res.json()) as AppSettings;
      setSettings((prev) => ({ ...prev, ...next }));
    }
    if (updates.language || updates.theme) {
      fetch("/api/auth/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(updates.language ? { preferredLanguage: updates.language } : {}),
          ...(updates.theme ? { preferredTheme: updates.theme } : {}),
        }),
      }).catch(() => {});
    }
  };

  const handleToggleFavorite = async (modelKey: string) => {
    const res = await fetch("/api/auth/favorites/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelKey }),
    });
    if (res.ok) {
      const data = (await res.json()) as { favorites?: string[] };
      setFavorites(data.favorites ?? []);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setCurrentUser(null);
    setSubscription(null);
    setUsage(null);
    setFavorites([]);
    setProjects([]);
    setActiveProjectId("");
    setDatasets([]);
    setActiveDataset(null);
    setModels([]);
    setNnModels([]);
    setExperiments([]);
    setActiveSection("dashboard");
  };

  const handleCreateProject = async (name: string, description: string) => {
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    });
    if (res.ok) {
      const created = (await res.json()) as ProjectRecord;
      await refreshDashboardAndProjects();
      setActiveProjectId(created.id);
      notify("Project Created", `Switched to "${created.name}".`, "success");
    }
  };

  const handleDeleteProject = async (projectId: string) => {
    const res = await fetch(`/api/projects/${projectId}`, { method: "DELETE" });
    if (res.ok) {
      await refreshDashboardAndProjects();
      notify("Project Deleted", "Workspace project removed.", "info");
    }
  };

  const handleSaveProjectNotes = async (projectId: string, notes: string) => {
    await fetch(`/api/projects/${projectId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notes }),
    });
    await refreshDashboardAndProjects();
  };

  const handleSelectDataset = async (datasetId: string) => {
    const res = await fetch(`/api/datasets/${datasetId}`);
    if (res.ok) {
      setActiveDataset(parseDatasetRow(await res.json()));
    }
  };

  const handleImportDataset = async (parsed: ParsedDatasetResult) => {
    const res = await fetch("/api/datasets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: activeProjectId,
        name: parsed.name,
        filename: parsed.filename,
        format: parsed.format,
        columns: parsed.columns,
        rows: parsed.rows,
        memory_bytes: parsed.memoryBytes,
      }),
    });
    if (res.ok) {
      const created = parseDatasetRow(await res.json());
      setActiveDataset(created);
      await loadProjectWorkspace(activeProjectId);
      await refreshDashboardAndProjects();
      notify("Dataset Imported", `${created.name} (${created.row_count} rows × ${created.col_count} cols)`, "success");
    }
  };

  const handleApplyTransformation = async (datasetId: string, preview: CleaningPreviewResult) => {
    if (!activeDataset || activeDataset.id !== datasetId) return;
    // Push snapshot onto undo stack
    setUndoStacks((prev) => ({
      ...prev,
      [datasetId]: [
        ...(prev[datasetId] ?? []),
        { columns: activeDataset.columns, rows: activeDataset.rows, history: activeDataset.history },
      ],
    }));

    const nextHistory = [...activeDataset.history, preview.step];
    const res = await fetch(`/api/datasets/${datasetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        columns: preview.columns,
        rows: preview.rows,
        history: nextHistory,
      }),
    });
    if (res.ok) {
      const updated = parseDatasetRow(await res.json());
      setActiveDataset(updated);
      setDatasets((prev) => prev.map((d) => (d.id === datasetId ? updated : d)));
      notify("Dataset Updated", preview.summary, "success");
    }
  };

  const handleUndoDataset = async (datasetId: string) => {
    const stack = undoStacks[datasetId] ?? [];
    if (stack.length === 0) return;
    const prevSnapshot = stack[stack.length - 1];
    setUndoStacks((prev) => ({ ...prev, [datasetId]: stack.slice(0, -1) }));

    const res = await fetch(`/api/datasets/${datasetId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(prevSnapshot),
    });
    if (res.ok) {
      const updated = parseDatasetRow(await res.json());
      setActiveDataset(updated);
      notify("Undo Applied", "Reverted dataset to previous transformation state.", "info");
    }
  };

  const handleRestoreOriginal = async (datasetId: string) => {
    const res = await fetch(`/api/datasets/${datasetId}/restore`, { method: "POST" });
    if (res.ok) {
      const restored = parseDatasetRow(await res.json());
      setActiveDataset(restored);
      setUndoStacks((prev) => ({ ...prev, [datasetId]: [] }));
      notify("Original Restored", `${restored.name} reverted to original imported snapshot.`, "info");
    }
  };

  const handleDeleteDataset = async (datasetId: string) => {
    await fetch(`/api/datasets/${datasetId}`, { method: "DELETE" });
    await loadProjectWorkspace(activeProjectId);
    await refreshDashboardAndProjects();
    notify("Dataset Deleted", "Removed dataset from project.", "info");
  };

  const handleChangeProblemType = (pt: ProblemType) => {
    setProblemType(pt);
    const firstAlgo =
      pt === "regression"
        ? "random_forest_regressor"
        : pt === "classification"
        ? "random_forest_classifier"
        : "kmeans";
    setSelectedAlgorithm(firstAlgo);
    setHyperparameters(getDefaultHyperparameters(firstAlgo));
  };

  const handleSelectAlgorithm = (id: AlgorithmId) => {
    setSelectedAlgorithm(id);
    setHyperparameters(getDefaultHyperparameters(id));
  };

  const handleTrainingComplete = async (result: TrainingResult) => {
    setLastTrainingResult(result);
    setSelectedInferenceModelId("latest");
    await fetch("/api/experiments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: activeProjectId,
        dataset_id: result.config.datasetId,
        algorithm: result.config.algorithm,
        problem_type: result.config.problemType,
        status: "completed",
        duration_ms: result.durationMs,
        config: result.config,
        metrics: result.metrics,
      }),
    });
    await loadProjectWorkspace(activeProjectId);
    await refreshDashboardAndProjects();
    notify(
      "Training Finished",
      `${getAlgorithmSpec(result.config.algorithm).name} completed in ${result.durationMs} ms.`,
      "success"
    );
  };

  const handleSaveModel = async (name: string, result: TrainingResult): Promise<ModelRecord | null> => {
    const res = await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: activeProjectId,
        dataset_id: result.config.datasetId,
        name,
        algorithm: result.config.algorithm,
        problem_type: result.config.problemType,
        target_column: result.config.targetColumn,
        feature_columns: result.config.featureColumns,
        params: result.config.hyperparameters,
        metrics: result.metrics,
        artifact: result.artifact,
        version: "1.0.0",
      }),
    });
    let createdModel: ModelRecord | null = null;
    if (res.ok) {
      const m = (await res.json()) as Record<string, unknown>;
      createdModel = {
        id: String(m.id),
        project_id: String(m.project_id),
        dataset_id: m.dataset_id ? String(m.dataset_id) : null,
        name: String(m.name),
        algorithm: String(m.algorithm) as AlgorithmId,
        problem_type: String(m.problem_type) as ProblemType,
        target_column: m.target_column ? String(m.target_column) : null,
        feature_columns: JSON.parse(String(m.feature_columns_json || "[]")),
        params: JSON.parse(String(m.params_json || "{}")),
        metrics: JSON.parse(String(m.metrics_json || "{}")),
        artifact: JSON.parse(String(m.artifact_json || "{}")),
        version: String(m.version || "1.0.0"),
        created_at: String(m.created_at),
      };
    }
    await loadProjectWorkspace(activeProjectId);
    await refreshDashboardAndProjects();
    notify("Model Saved", `Saved "${name}" to Model Library.`, "success");
    return createdModel;
  };

  const currentCodeConfig: TrainingConfig = {
    datasetId: activeDataset?.id ?? "",
    problemType,
    algorithm: selectedAlgorithm,
    targetColumn: problemType === "clustering" ? null : targetColumn,
    featureColumns: featureColumns.filter((f) => problemType === "clustering" || f !== targetColumn),
    testSize: Number(settings.default_test_size || 0.2),
    randomState: Number(settings.default_random_state || 42),
    validationStrategy: "train_test_split",
    cvFolds: Number(settings.default_cv_folds || 5),
    scaleFeatures: true,
    hyperparameters,
  };

  const isPro = subscription?.tier === "pro" || currentUser?.role === "admin";
  const isAdmin = currentUser?.role === "admin";

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#ECEFF2] dark:bg-[#14171A] text-[#4F5D6B] dark:text-[#98A4B0] text-sm">
        {settings.language === "fa" ? "در حال بارگذاری محیط کار..." : "Loading ML Studio AI..."}
      </div>
    );
  }

  if (!currentUser || !subscription || !usage) {
    return (
      <>
        <LandingPage
          language={settings.language}
          theme={settings.theme}
          onToggleLanguage={() =>
            setSettings((prev) => ({ ...prev, language: prev.language === "fa" ? "en" : "fa" }))
          }
          onToggleTheme={() =>
            setSettings((prev) => ({ ...prev, theme: prev.theme === "dark" ? "light" : "dark" }))
          }
          onOpenAuth={(mode) => {
            setAuthModalMode(mode);
            setAuthModalOpen(true);
          }}
          onNotify={notify}
        />
        <AuthModal
          open={authModalOpen}
          initialMode={authModalMode}
          language={settings.language}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={(payload) => {
            setCurrentUser(payload.user);
            setSubscription(payload.subscription);
            setUsage(payload.usage);
            setAuthModalOpen(false);
            setActiveSection("dashboard");
            if (payload.devVerificationToken) {
              notify(
                settings.language === "fa" ? "حساب ایجاد شد" : "Account created",
                settings.language === "fa"
                  ? "توکن تایید ایمیل (محیط توسعه) ثبت شد."
                  : "Dev verification token issued.",
                "success"
              );
            }
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#ECEFF2] dark:bg-[#14171A] text-[#161C22] dark:text-[#EDF1F5]">
      <Sidebar
        activeSection={activeSection}
        onSelect={setActiveSection}
        language={settings.language}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        isPro={isPro}
        isAdmin={isAdmin}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          projects={projects}
          activeProject={activeProject}
          activeDataset={activeDataset}
          activeModelName={lastTrainingResult ? getAlgorithmSpec(lastTrainingResult.config.algorithm).name : null}
          models={models}
          nnModels={nnModels}
          theme={settings.theme}
          language={settings.language}
          notifications={notifications}
          user={currentUser}
          subscription={subscription}
          onSelectProject={setActiveProjectId}
          onCreateProject={handleCreateProject}
          onToggleTheme={() =>
            handleSaveSettings({ theme: settings.theme === "dark" ? "light" : "dark" })
          }
          onToggleLanguage={() =>
            handleSaveSettings({ language: settings.language === "en" ? "fa" : "en" })
          }
          onNavigate={setActiveSection}
          onClearNotifications={() => setNotifications([])}
          onLogout={handleLogout}
        />

        <main className="flex-1 p-6 overflow-y-auto">
          {activeSection === "dashboard" && (
            <Dashboard
              stats={dashboardStats}
              projects={projects}
              activeProject={activeProject}
              recentExperiments={experiments}
              recentModels={models}
              language={settings.language}
              user={currentUser}
              subscription={subscription}
              usage={usage}
              onNavigate={setActiveSection}
              onSelectProject={setActiveProjectId}
              onCreateProject={handleCreateProject}
              onDeleteProject={handleDeleteProject}
              onSaveProjectNotes={handleSaveProjectNotes}
            />
          )}

          {activeSection === "explorer" && (
            <DatasetExplorer
              datasets={datasets}
              activeDataset={activeDataset}
              profile={activeProfile}
              language={settings.language}
              onSelectDataset={handleSelectDataset}
              onImportParsedDataset={handleImportDataset}
              onUpdateDataset={handleApplyTransformation}
              onRestoreOriginal={handleRestoreOriginal}
              onDeleteDataset={handleDeleteDataset}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "cleaning" && (
            <DataCleaningStudio
              activeDataset={activeDataset}
              profile={activeProfile}
              language={settings.language}
              onApplyTransformation={handleApplyTransformation}
              onUndoLastStep={handleUndoDataset}
              onRestoreOriginal={handleRestoreOriginal}
              canUndo={Boolean(activeDataset && (undoStacks[activeDataset.id]?.length ?? 0) > 0)}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "visualization" && (
            <VisualizationStudio
              activeDataset={activeDataset}
              profile={activeProfile}
              language={settings.language}
              savedCharts={savedCharts}
              onSaveChart={async (title, config) => {
                if (!activeDataset) return;
                await fetch("/api/charts", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    project_id: activeProjectId,
                    dataset_id: activeDataset.id,
                    title,
                    config,
                  }),
                });
                await loadProjectWorkspace(activeProjectId);
                notify("Chart Saved", title, "success");
              }}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "builder" && (
            <ModelBuilder
              activeDataset={activeDataset}
              profile={activeProfile}
              language={settings.language}
              problemType={problemType}
              selectedAlgorithm={selectedAlgorithm}
              comparisonQueue={comparisonQueue}
              hyperparameters={hyperparameters}
              targetColumn={targetColumn}
              onChangeProblemType={handleChangeProblemType}
              onSelectAlgorithm={handleSelectAlgorithm}
              onToggleComparison={(id) =>
                setComparisonQueue((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
              }
              onChangeHyperparam={(key, val) => setHyperparameters((prev) => ({ ...prev, [key]: val }))}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "training" && (
            <TrainingCenter
              datasets={datasets}
              activeDataset={activeDataset}
              profile={activeProfile}
              language={settings.language}
              problemType={problemType}
              selectedAlgorithm={selectedAlgorithm}
              comparisonQueue={comparisonQueue}
              hyperparameters={hyperparameters}
              targetColumn={targetColumn}
              featureColumns={featureColumns}
              defaultTestSize={Number(settings.default_test_size || 0.2)}
              defaultRandomState={Number(settings.default_random_state || 42)}
              defaultCvFolds={Number(settings.default_cv_folds || 5)}
              lastTrainingResult={lastTrainingResult}
              onSelectDataset={handleSelectDataset}
              onChangeProblemType={handleChangeProblemType}
              onSelectAlgorithm={handleSelectAlgorithm}
              onChangeTarget={setTargetColumn}
              onChangeFeatures={setFeatureColumns}
              onTrainingComplete={handleTrainingComplete}
              onSaveModel={async (name, res) => {
                await handleSaveModel(name, res);
              }}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "evaluation" && (
            <ModelEvaluation
              lastTrainingResult={lastTrainingResult}
              experiments={experiments}
              language={settings.language}
              onDeleteExperiment={async (id) => {
                await fetch(`/api/experiments/${id}`, { method: "DELETE" });
                await loadProjectWorkspace(activeProjectId);
                await refreshDashboardAndProjects();
              }}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "inference" && (
            <InferenceStudio
              activeDataset={activeDataset}
              profile={activeProfile}
              lastTrainingResult={lastTrainingResult}
              models={models}
              selectedModelId={selectedInferenceModelId}
              language={settings.language}
              onSelectModelId={setSelectedInferenceModelId}
              onSaveLatestModel={handleSaveModel}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "nn_studio" && (
            <NeuralNetworkStudio
              projectId={activeProjectId}
              datasets={datasets}
              activeDataset={activeDataset}
              profile={activeProfile}
              nnModels={nnModels}
              loadedModelConfig={loadedNNModelConfig}
              language={settings.language}
              onSelectDataset={handleSelectDataset}
              onImportParsedDataset={handleImportDataset}
              onNNModelSaved={async (saved) => {
                setSelectedNNChatModelId(saved.id);
                await loadProjectWorkspace(activeProjectId);
                await refreshDashboardAndProjects();
              }}
              onOpenChatWithModel={(id) => {
                setSelectedNNChatModelId(id);
                setActiveSection("nn_chat");
              }}
              onNavigate={setActiveSection}
              onNotify={notify}
            />
          )}

          {activeSection === "nn_chat" && (
            <AIModelChat
              projectId={activeProjectId}
              nnModels={nnModels}
              selectedModelId={selectedNNChatModelId}
              onSelectModelId={setSelectedNNChatModelId}
              settings={settings}
              language={settings.language}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "rag_studio" && (
            isPro ? (
              <RAGStudio
                projectId={activeProjectId}
                settings={settings}
                language={settings.language}
                onSaveSettings={handleSaveSettings}
                onNotify={notify}
              />
            ) : (
              <ProLockCard
                language={settings.language}
                titleFa="استودیو جامع RAG (بازیابی و تولید تقویت‌شده)"
                titleEn="RAG Studio (Retrieval-Augmented Generation)"
                descriptionFa="پایگاه‌های دانش ایزوله بسازید، اسناد PDF/Word/CSV/TXT را قطعه‌بندی و برداری‌سازی کنید، جستجوی ترکیبی را بسنجید و پایپ‌لاین‌های پاسخ‌گویی مستند اجرا کنید."
                descriptionEn="Build isolated Knowledge Bases, chunk and embed documents, benchmark hybrid retrieval, and evaluate grounded Q&A pipelines."
                benefitsFa={[
                  "پایگاه‌های دانش مجزا و مدیریت اسناد",
                  "استودیو قطعه‌بندی و برداری‌سازی چندزبانه",
                  "جستجوی ترکیبی (Dense + Keyword + RRF)",
                  "ارزیابی Precision@K، Recall@K و وفاداری پاسخ",
                ]}
                benefitsEn={[
                  "Isolated Knowledge Bases & document manager",
                  "Chunking & multilingual embedding studio",
                  "Hybrid retrieval (Dense + Keyword + RRF)",
                  "Automated Precision@K, Recall@K & faithfulness eval",
                ]}
                onUpgrade={() => setActiveSection("pricing")}
              />
            )
          )}

          {activeSection === "catalog" && (
            <ModelCatalog
              language={settings.language}
              subscription={subscription}
              activeDataset={activeDataset}
              profile={activeProfile}
              favorites={favorites}
              onToggleFavorite={handleToggleFavorite}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "specialized" && (
            <SpecializedMLStudio
              projectId={activeProjectId}
              activeDataset={activeDataset}
              profile={activeProfile}
              language={settings.language}
              subscription={subscription}
              onNavigate={setActiveSection}
              onNotify={notify}
            />
          )}

          {activeSection === "rl_studio" && (
            <RLStudio
              projectId={activeProjectId}
              language={settings.language}
              subscription={subscription}
              onNavigate={setActiveSection}
              onNotify={notify}
            />
          )}

          {activeSection === "account" && (
            <AccountBillingPage
              user={currentUser}
              subscription={subscription}
              usage={usage}
              language={settings.language}
              onRefreshSession={async () => {
                await refreshSession();
                await refreshDashboardAndProjects();
              }}
              onLoggedOut={handleLogout}
              onNotify={notify}
            />
          )}

          {activeSection === "pricing" && (
            <div className="max-w-6xl mx-auto">
              <PricingSection
                language={settings.language}
                isAuthenticated={true}
                currentSubscription={subscription}
                onRequestAuth={() => {}}
                onSubscriptionUpdated={async () => {
                  await refreshSession();
                  await refreshDashboardAndProjects();
                }}
                onNotify={notify}
              />
            </div>
          )}

          {activeSection === "admin" && isAdmin && (
            <AdminDashboard language={settings.language} onNotify={notify} />
          )}

          {activeSection === "assistant" && (
            <AIAssistant
              projectId={activeProjectId}
              activeDataset={activeDataset}
              profile={activeProfile}
              problemType={problemType}
              selectedAlgorithm={selectedAlgorithm}
              targetColumn={targetColumn}
              featureColumns={featureColumns}
              lastTrainingResult={lastTrainingResult}
              settings={settings}
              language={settings.language}
              pendingPrompt={pendingAiPrompt}
              onConsumePendingPrompt={() => setPendingAiPrompt(null)}
              onSendToCodeWorkspace={(snippet) => setCustomCodeSnippet(snippet)}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "code" && (
            <CodeWorkspace
              activeDataset={activeDataset}
              currentConfig={currentCodeConfig}
              customCodeSnippet={customCodeSnippet}
              language={settings.language}
              onClearCustomSnippet={() => setCustomCodeSnippet(null)}
              onAskAIWithPrompt={(p) => setPendingAiPrompt(p)}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "library" && (
            <ModelLibrary
              models={models}
              nnModels={nnModels}
              language={settings.language}
              onUseModel={(m) => {
                setSelectedInferenceModelId(m.id);
                setActiveSection("inference");
              }}
              onLoadModel={(m) => {
                setProblemType(m.problem_type);
                setSelectedAlgorithm(m.algorithm);
                setHyperparameters(m.params as Record<string, number | string | boolean>);
                setTargetColumn(m.target_column);
                if (m.feature_columns.length > 0) setFeatureColumns(m.feature_columns);
                notify("Model Loaded", `Loaded ${m.name} configuration into Training Center.`, "info");
              }}
              onRenameModel={async (id, name) => {
                await fetch(`/api/models/${id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ name }),
                });
                await loadProjectWorkspace(activeProjectId);
              }}
              onDeleteModel={async (id) => {
                await fetch(`/api/models/${id}`, { method: "DELETE" });
                await loadProjectWorkspace(activeProjectId);
                await refreshDashboardAndProjects();
              }}
              onImportModel={async (data) => {
                await fetch("/api/models", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    project_id: activeProjectId,
                    dataset_id: activeDataset?.id ?? null,
                    name: String(data.name || "Imported Model"),
                    algorithm: String(data.algorithm),
                    problem_type: String(data.problem_type),
                    target_column: data.target_column ?? null,
                    feature_columns: Array.isArray(data.feature_columns) ? data.feature_columns : [],
                    params: data.params ?? {},
                    metrics: data.metrics ?? {},
                    artifact: data.artifact ?? {},
                    version: String(data.version || "1.0.0"),
                  }),
                });
                await loadProjectWorkspace(activeProjectId);
                await refreshDashboardAndProjects();
                notify("Model Imported", `Imported ${String(data.name || "Model")} safely.`, "success");
              }}
              onLoadNNModel={(nm) => {
                setLoadedNNModelConfig(nm);
                setActiveSection("nn_studio");
                notify("NN Model Loaded", `Loaded ${nm.name} configuration into Neural Network Studio.`, "info");
              }}
              onChatNNModel={(id) => {
                setSelectedNNChatModelId(id);
                setActiveSection("nn_chat");
              }}
              onRenameNNModel={async (id, name) => {
                await fetch(`/api/nn/models/${encodeURIComponent(id)}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ name }),
                });
                await loadProjectWorkspace(activeProjectId);
              }}
              onDeleteNNModel={async (id) => {
                await fetch(`/api/nn/models/${encodeURIComponent(id)}`, { method: "DELETE" });
                await loadProjectWorkspace(activeProjectId);
                await refreshDashboardAndProjects();
              }}
              onImportNNModel={async (payload) => {
                const res = await fetch("/api/nn/models/import", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ project_id: activeProjectId, payload }),
                });
                if (res.ok) {
                  await loadProjectWorkspace(activeProjectId);
                  await refreshDashboardAndProjects();
                  notify("NN Model Imported", `Imported ${String(payload.name || "Neural Network")} safely.`, "success");
                }
              }}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "learning" && (
            <LearningCenter
              progress={learningProgress}
              language={settings.language}
              onUpdateProgress={async (moduleId, completed, quizScore, notes = "") => {
                await fetch(`/api/learning/${moduleId}`, {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ completed, quiz_score: quizScore, notes }),
                });
                await refreshDashboardAndProjects();
              }}
              onAskAIWithPrompt={(p) => setPendingAiPrompt(p)}
              onNavigate={setActiveSection}
            />
          )}

          {activeSection === "settings" && (
            <SettingsView
              settings={settings}
              language={settings.language}
              onSaveSettings={handleSaveSettings}
            />
          )}
        </main>
      </div>
    </div>
  );
}
