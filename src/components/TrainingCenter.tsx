import React, { useRef, useState } from "react";
import { Play, Square, Save, CheckCircle2, AlertCircle, Rocket } from "lucide-react";
import type {
  AlgorithmId,
  DatasetProfile,
  DatasetRecord,
  Language,
  NavSection,
  ProblemType,
  TrainingConfig,
  TrainingResult,
  ValidationStrategy,
} from "../types.ts";
import { ALGORITHMS, getAlgorithmSpec, getDefaultHyperparameters } from "../ml/algorithms.ts";
import { trainModel } from "../ml/trainer.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface TrainingCenterProps {
  datasets: DatasetRecord[];
  activeDataset: DatasetRecord | null;
  profile: DatasetProfile | null;
  language: Language;
  problemType: ProblemType;
  selectedAlgorithm: AlgorithmId;
  comparisonQueue: AlgorithmId[];
  hyperparameters: Record<string, number | string | boolean>;
  targetColumn: string | null;
  featureColumns: string[];
  defaultTestSize: number;
  defaultRandomState: number;
  defaultCvFolds: number;
  lastTrainingResult: TrainingResult | null;
  onSelectDataset: (id: string) => void;
  onChangeProblemType: (pt: ProblemType) => void;
  onSelectAlgorithm: (id: AlgorithmId) => void;
  onChangeTarget: (col: string | null) => void;
  onChangeFeatures: (cols: string[]) => void;
  onTrainingComplete: (result: TrainingResult) => Promise<void>;
  onSaveModel: (name: string, result: TrainingResult) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

export const TrainingCenter: React.FC<TrainingCenterProps> = ({
  datasets,
  activeDataset,
  profile,
  language,
  problemType,
  selectedAlgorithm,
  comparisonQueue,
  hyperparameters,
  targetColumn,
  featureColumns,
  defaultTestSize,
  defaultRandomState,
  defaultCvFolds,
  lastTrainingResult,
  onSelectDataset,
  onChangeProblemType,
  onSelectAlgorithm,
  onChangeTarget,
  onChangeFeatures,
  onTrainingComplete,
  onSaveModel,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];
  const [testSize, setTestSize] = useState(defaultTestSize);
  const [randomState, setRandomState] = useState(defaultRandomState);
  const [validationStrategy, setValidationStrategy] = useState<ValidationStrategy>("train_test_split");
  const [cvFolds, setCvFolds] = useState(defaultCvFolds);
  const [scaleFeatures, setScaleFeatures] = useState(true);

  const [isTraining, setIsTraining] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [statusText, setStatusText] = useState("Idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saveName, setSaveName] = useState("");
  const [savedNotice, setSavedNotice] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  if (!activeDataset || !profile) {
    return (
      <div className="max-w-3xl mx-auto p-10 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">{t.nav.training}</h2>
        <p className="text-sm text-slate-500 dark:text-[#98A4B0]">{t.common.noDatasetSelected}</p>
        <button
          type="button"
          onClick={() => onNavigate("explorer")}
          className="px-4 py-2 rounded-lg bg-[#0E5A72] text-xs font-medium text-white"
        >
          {t.common.goToExplorer}
        </button>
      </div>
    );
  }

  const algosForTask = ALGORITHMS.filter((a) => a.problemType === problemType);

  const toggleFeature = (col: string) => {
    if (col === targetColumn && problemType !== "clustering") return;
    onChangeFeatures(
      featureColumns.includes(col) ? featureColumns.filter((c) => c !== col) : [...featureColumns, col]
    );
  };

  const handleStartTraining = async (runComparisonQueue = false) => {
    setErrorMsg(null);
    setSavedNotice(false);
    setIsTraining(true);
    setProgressPct(5);
    setStatusText("Initializing training pipeline...");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const algosToRun =
        runComparisonQueue && comparisonQueue.length > 0
          ? comparisonQueue.filter((id) => getAlgorithmSpec(id).problemType === problemType)
          : [selectedAlgorithm];

      if (algosToRun.length === 0) algosToRun.push(selectedAlgorithm);

      for (let idx = 0; idx < algosToRun.length; idx++) {
        const algoId = algosToRun[idx];
        const cfg: TrainingConfig = {
          datasetId: activeDataset.id,
          problemType,
          algorithm: algoId,
          targetColumn: problemType === "clustering" ? null : targetColumn,
          featureColumns: featureColumns.filter((f) => problemType === "clustering" || f !== targetColumn),
          testSize,
          randomState,
          validationStrategy: problemType === "clustering" ? "train_test_split" : validationStrategy,
          cvFolds,
          scaleFeatures,
          hyperparameters:
            algoId === selectedAlgorithm ? hyperparameters : getDefaultHyperparameters(algoId),
        };

        const result = await trainModel(
          activeDataset.rows,
          cfg,
          (pct, text) => {
            const overall = Math.round(((idx + pct / 100) / algosToRun.length) * 100);
            setProgressPct(overall);
            setStatusText(`[${idx + 1}/${algosToRun.length}] ${getAlgorithmSpec(algoId).name}: ${text}`);
          },
          controller.signal
        );

        await onTrainingComplete(result);
      }

      setProgressPct(100);
      setStatusText(algosToRun.length > 1 ? `Completed ${algosToRun.length} comparison runs` : "Training completed");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Training failed");
      setStatusText("Stopped / Failed");
    } finally {
      setIsTraining(false);
      abortRef.current = null;
    }
  };

  const handleStopTraining = () => {
    abortRef.current?.abort();
  };

  const handleSave = async () => {
    if (!lastTrainingResult) return;
    const defaultName = `${getAlgorithmSpec(lastTrainingResult.config.algorithm).name} · ${activeDataset.name}`;
    await onSaveModel(saveName.trim() || defaultName, lastTrainingResult);
    setSaveName("");
    setSavedNotice(true);
  };

  const compareReadyCount = comparisonQueue.filter((id) => getAlgorithmSpec(id).problemType === problemType).length;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.training}
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            Configure features, split strategy, and run non-blocking training with automatic leakage-safe preprocessing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isTraining ? (
            <button
              type="button"
              onClick={handleStopTraining}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#EF4444] hover:bg-red-500 text-xs font-medium text-white"
            >
              <Square className="w-3.5 h-3.5" />
              Stop Training
            </button>
          ) : (
            <>
              {compareReadyCount > 1 && (
                <button
                  type="button"
                  onClick={() => handleStartTraining(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white dark:bg-[#222830] border border-[#06B6D4] text-xs font-medium text-[#06B6D4] hover:bg-cyan-500/10"
                >
                  <Play className="w-3.5 h-3.5" />
                  Benchmark {compareReadyCount} Models
                </button>
              )}
              <button
                type="button"
                onClick={() => handleStartTraining(false)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
              >
                <Play className="w-3.5 h-3.5" />
                Start Training
              </button>
            </>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center gap-2.5 text-sm text-red-500">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Training Setup */}
        <div className="lg:col-span-2 p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">Dataset</label>
              <select
                value={activeDataset.id}
                onChange={(e) => onSelectDataset(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                {datasets.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">Problem Type</label>
              <select
                value={problemType}
                onChange={(e) => onChangeProblemType(e.target.value as ProblemType)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                <option value="regression">Regression</option>
                <option value="classification">Classification</option>
                <option value="clustering">Clustering</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">Algorithm</label>
              <select
                value={selectedAlgorithm}
                onChange={(e) => onSelectAlgorithm(e.target.value as AlgorithmId)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                {algosForTask.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {problemType !== "clustering" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">Target Column (y)</label>
                <select
                  value={targetColumn || ""}
                  onChange={(e) => onChangeTarget(e.target.value || null)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
                >
                  <option value="">Select target column...</option>
                  {activeDataset.columns.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-[#98A4B0] mb-1.5">Validation Strategy</label>
                <select
                  value={validationStrategy}
                  onChange={(e) => setValidationStrategy(e.target.value as ValidationStrategy)}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
                >
                  <option value="train_test_split">Train / Test Split</option>
                  <option value="k_fold_cv">K-Fold Cross-Validation</option>
                </select>
              </div>
            </div>
          )}

          {/* Split & Seed Settings */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-[#2E3640]">
            {problemType !== "clustering" && validationStrategy === "train_test_split" && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-slate-500 dark:text-[#98A4B0]">Test Split Ratio</span>
                  <span className="font-mono tabular-nums">{Math.round(testSize * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.4}
                  step={0.05}
                  value={testSize}
                  onChange={(e) => setTestSize(Number(e.target.value))}
                  className="w-full accent-[#0E5A72]"
                />
              </div>
            )}

            {problemType !== "clustering" && validationStrategy === "k_fold_cv" && (
              <div>
                <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1">CV Folds (K)</label>
                <input
                  type="number"
                  min={2}
                  max={10}
                  value={cvFolds}
                  onChange={(e) => setCvFolds(Number(e.target.value))}
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
                />
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-500 dark:text-[#98A4B0] mb-1">Random State</label>
              <input
                type="number"
                value={randomState}
                onChange={(e) => setRandomState(Number(e.target.value))}
                className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={scaleFeatures}
                  onChange={(e) => setScaleFeatures(e.target.checked)}
                  className="accent-[#0E5A72]"
                />
                Standardize numeric features inside pipeline
              </label>
            </div>
          </div>

          {/* Feature Selection */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#2E3640]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-[#EDF1F5]">
                Feature Columns (X) · {featureColumns.length} selected
              </span>
              <button
                type="button"
                onClick={() =>
                  onChangeFeatures(
                    activeDataset.columns.filter((c) => problemType === "clustering" || c !== targetColumn)
                  )
                }
                className="text-[#0B4D63] dark:text-[#4BB2CC] hover:underline"
              >
                Select all valid
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {profile.columns.map((cp) => {
                const isTarget = problemType !== "clustering" && cp.name === targetColumn;
                return (
                  <label
                    key={cp.name}
                    className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs ${
                      isTarget
                        ? "opacity-40 bg-slate-100 dark:bg-[#14171A] border-slate-200 dark:border-[#2E3640] cursor-not-allowed"
                        : "bg-slate-50 dark:bg-[#14171A] border-slate-200 dark:border-[#2E3640] cursor-pointer"
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <input
                        type="checkbox"
                        disabled={isTarget}
                        checked={!isTarget && featureColumns.includes(cp.name)}
                        onChange={() => toggleFeature(cp.name)}
                        className="accent-[#0E5A72]"
                      />
                      <span className="truncate">{cp.name}</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-400">
                      {cp.inferredType === "numeric" ? "num" : "cat"}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        {/* Live Status & Results Card */}
        <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-5 h-fit">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">Training Execution</h2>
            <div className="mt-3 w-full h-2 rounded-full bg-slate-100 dark:bg-[#14171A] overflow-hidden">
              <div
                className="h-full bg-[#0E5A72] transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-[#98A4B0] mt-2">
              <span className="truncate">{statusText}</span>
              <span className="font-mono tabular-nums">{progressPct}%</span>
            </div>
          </div>

          {lastTrainingResult && (
            <div className="pt-4 border-t border-slate-200 dark:border-[#2E3640] space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">Latest Session Result</span>
                <span className="text-xs font-mono text-[#06B6D4] tabular-nums">{lastTrainingResult.durationMs} ms</span>
              </div>

              <div className="text-xs text-slate-500 dark:text-[#98A4B0]">
                {getAlgorithmSpec(lastTrainingResult.config.algorithm).name} · Train {lastTrainingResult.trainSamples} / Test{" "}
                {lastTrainingResult.testSamples}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {Object.entries(lastTrainingResult.metrics).map(([k, v]) => {
                  if (Array.isArray(v) || v === undefined) return null;
                  return (
                    <div key={k} className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                      <div className="text-[11px] text-slate-500 dark:text-[#98A4B0] uppercase">{k}</div>
                      <div className="text-sm font-mono font-semibold tabular-nums text-slate-900 dark:text-[#EDF1F5] mt-0.5">
                        {typeof v === "number" ? v.toFixed(4) : String(v)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {lastTrainingResult.warnings.length > 0 && (
                <div className="text-xs text-amber-500 space-y-1">
                  {lastTrainingResult.warnings.map((w, i) => (
                    <div key={i}>• {w}</div>
                  ))}
                </div>
              )}

              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#2E3640]">
                <input
                  value={saveName}
                  onChange={(e) => setSaveName(e.target.value)}
                  placeholder="Model name for library..."
                  className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleSave}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#22C55E] hover:bg-emerald-500 text-xs font-medium text-slate-950"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save to Library
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate("evaluation")}
                    className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-800 dark:text-[#EDF1F5]"
                  >
                    Evaluate
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate("inference")}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
                  >
                    <Rocket className="w-3.5 h-3.5" />
                    {language === "fa" ? "استفاده" : "Predict"}
                  </button>
                </div>
                {savedNotice && (
                  <div className="flex items-center gap-1.5 text-xs text-[#22C55E]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Model saved to Model Library.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
