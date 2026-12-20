import React, { useEffect, useMemo, useState } from "react";
import {
  Play,
  Upload,
  Download,
  Copy,
  Check,
  Sparkles,
  RotateCcw,
  Save,
  Server,
  AlertTriangle,
  FileSpreadsheet,
  Send,
} from "lucide-react";
import type {
  DataRow,
  DataValue,
  DatasetProfile,
  DatasetRecord,
  Language,
  ModelRecord,
  NavSection,
  PredictionOutput,
  TrainingResult,
} from "../types.ts";
import { getAlgorithmSpec } from "../ml/algorithms.ts";
import { hasExecutableArtifact, predictWithArtifact } from "../ml/predictor.ts";
import { exportRowsToCsv, parseDatasetFile } from "../ml/importer.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface InferenceStudioProps {
  activeDataset: DatasetRecord | null;
  profile: DatasetProfile | null;
  lastTrainingResult: TrainingResult | null;
  models: ModelRecord[];
  selectedModelId: string;
  language: Language;
  onSelectModelId: (id: string) => void;
  onSaveLatestModel: (name: string, result: TrainingResult) => Promise<ModelRecord | null>;
  onNavigate: (section: NavSection) => void;
}

type InferenceTab = "single" | "batch" | "api";
type SnippetLang = "curl" | "python" | "javascript";

interface SingleHistoryItem {
  id: string;
  inputs: DataRow;
  output: PredictionOutput;
  actual?: DataValue;
  timestamp: string;
}

interface BatchResultRow {
  rowIndex: number;
  raw: DataRow;
  output: PredictionOutput;
  actual?: DataValue;
}

export const InferenceStudio: React.FC<InferenceStudioProps> = ({
  activeDataset,
  profile,
  lastTrainingResult,
  models,
  selectedModelId,
  language,
  onSelectModelId,
  onSaveLatestModel,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];
  const isFa = language === "fa";

  const [activeTab, setActiveTab] = useState<InferenceTab>("single");
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [sampledActual, setSampledActual] = useState<DataValue | undefined>(undefined);
  const [singleResult, setSingleResult] = useState<PredictionOutput | null>(null);
  const [singleHistory, setSingleHistory] = useState<SingleHistoryItem[]>([]);
  const [singleError, setSingleError] = useState<string | null>(null);

  // Save inline state
  const [saveName, setSaveName] = useState("");
  const [savingModel, setSavingModel] = useState(false);

  // Batch inference state
  const [batchRows, setBatchRows] = useState<BatchResultRow[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchJsonText, setBatchJsonText] = useState("");

  // API Playground state
  const [apiBodyText, setApiBodyText] = useState("");
  const [apiResponseText, setApiResponseText] = useState<string | null>(null);
  const [apiStatus, setApiStatus] = useState<{ code: number; ok: boolean; latencyMs: number } | null>(null);
  const [apiLoading, setApiLoading] = useState(false);
  const [snippetLang, setSnippetLang] = useState<SnippetLang>("curl");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const modelOptions = useMemo(() => {
    const opts: {
      id: string;
      label: string;
      artifact: TrainingResult["artifact"];
      metrics: TrainingResult["metrics"];
      savedModel: ModelRecord | null;
    }[] = [];

    if (lastTrainingResult) {
      opts.push({
        id: "latest",
        label: `${isFa ? "آخرین مدل آموزش‌دیده (ذخیره‌نشده)" : "Latest Trained Session (Unsaved)"} · ${
          getAlgorithmSpec(lastTrainingResult.config.algorithm).name
        }`,
        artifact: lastTrainingResult.artifact,
        metrics: lastTrainingResult.metrics,
        savedModel: null,
      });
    }

    for (const m of models) {
      opts.push({
        id: m.id,
        label: `${m.name} (v${m.version}) · ${getAlgorithmSpec(m.algorithm).name}`,
        artifact: m.artifact,
        metrics: m.metrics,
        savedModel: m,
      });
    }
    return opts;
  }, [lastTrainingResult, models, isFa]);

  const activeOption = useMemo(() => {
    if (modelOptions.length === 0) return null;
    return modelOptions.find((o) => o.id === selectedModelId) ?? modelOptions[0];
  }, [modelOptions, selectedModelId]);

  const executable = Boolean(activeOption && hasExecutableArtifact(activeOption.artifact));
  const prep = activeOption?.artifact.modelState?.preprocessing;

  const buildDefaultInputs = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (!activeOption) return next;
    const cols = activeOption.artifact.featureColumns;
    let expandedIdx = 0;

    for (const col of cols) {
      const isNum = prep?.isNumericCol?.[col] ?? true;
      if (isNum) {
        const profCol = profile?.columns.find((c) => c.name === col);
        const datasetVal = activeDataset?.rows.find((r) => typeof r[col] === "number")?.[col];
        const fallbackMean = prep?.means?.[expandedIdx] ?? prep?.medians?.[expandedIdx] ?? 0;
        const val =
          profCol?.median !== undefined
            ? profCol.median
            : typeof datasetVal === "number"
            ? datasetVal
            : fallbackMean;
        next[col] = Number.isFinite(Number(val)) ? String(Number(Number(val).toFixed(4))) : "0";
        expandedIdx += 1;
      } else {
        const cats = prep?.categoricalMaps?.[col] ?? [];
        const profCol = profile?.columns.find((c) => c.name === col);
        const sampleCat = cats[0] ?? (profCol?.mode !== undefined ? String(profCol.mode) : "");
        next[col] = sampleCat;
        expandedIdx += Math.max(1, cats.length);
      }
    }
    return next;
  };

  useEffect(() => {
    const defaults = buildDefaultInputs();
    setFormValues(defaults);
    setSampledActual(undefined);
    setSingleResult(null);
    setSingleError(null);
    setBatchRows([]);
    setBatchError(null);
    setApiResponseText(null);
    setApiStatus(null);
    setApiBodyText(JSON.stringify({ input: coerceFormToRow(defaults, prep) }, null, 2));
  }, [activeOption?.id]);

  function coerceFormToRow(
    vals: Record<string, string>,
    prepSpec?: TrainingResult["artifact"]["modelState"]["preprocessing"]
  ): DataRow {
    const row: DataRow = {};
    const cols = activeOption?.artifact.featureColumns ?? Object.keys(vals);
    for (const col of cols) {
      const raw = vals[col] ?? "";
      const isNum = prepSpec?.isNumericCol?.[col] ?? true;
      if (isNum) {
        const trimmed = raw.trim();
        if (trimmed === "") {
          row[col] = null;
        } else {
          const num = Number(trimmed);
          row[col] = Number.isFinite(num) ? num : null;
        }
      } else {
        row[col] = raw;
      }
    }
    return row;
  }

  const handleRunSinglePrediction = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeOption) return;
    setSingleError(null);

    try {
      const row = coerceFormToRow(formValues, prep);
      const [pred] = predictWithArtifact([row], activeOption.artifact);
      setSingleResult(pred);
      setSingleHistory((prev) => [
        {
          id: `pred_${Date.now()}`,
          inputs: row,
          output: pred,
          actual: sampledActual,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev.slice(0, 7),
      ]);
      setApiBodyText(JSON.stringify({ input: row }, null, 2));
    } catch (err) {
      setSingleError(err instanceof Error ? err.message : "Prediction failed");
    }
  };

  const handleFillSampleRow = () => {
    if (!activeDataset || activeDataset.rows.length === 0 || !activeOption) return;
    const randRow = activeDataset.rows[Math.floor(Math.random() * activeDataset.rows.length)];
    const next: Record<string, string> = {};
    for (const col of activeOption.artifact.featureColumns) {
      const v = randRow[col];
      next[col] = v !== null && v !== undefined ? String(v) : "";
    }
    setFormValues(next);
    const targetCol = activeOption.artifact.targetColumn;
    setSampledActual(targetCol ? randRow[targetCol] : undefined);
    setSingleError(null);

    if (executable) {
      try {
        const row = coerceFormToRow(next, prep);
        const [pred] = predictWithArtifact([row], activeOption.artifact);
        setSingleResult(pred);
        setApiBodyText(JSON.stringify({ input: row }, null, 2));
      } catch {
        // Ignore auto-predict error
      }
    }
  };

  const handleBatchDatasetSample = () => {
    if (!activeDataset || activeDataset.rows.length === 0 || !activeOption) return;
    setBatchError(null);
    try {
      const sample = activeDataset.rows.slice(0, 25);
      const outputs = predictWithArtifact(sample, activeOption.artifact);
      const targetCol = activeOption.artifact.targetColumn;
      setBatchRows(
        sample.map((raw, idx) => ({
          rowIndex: idx,
          raw,
          output: outputs[idx],
          actual: targetCol ? raw[targetCol] : undefined,
        }))
      );
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : "Batch prediction failed");
    }
  };

  const handleBatchFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeOption) return;
    setBatchError(null);
    try {
      const parsed = await parseDatasetFile(file);
      const outputs = predictWithArtifact(parsed.rows, activeOption.artifact);
      const targetCol = activeOption.artifact.targetColumn;
      setBatchRows(
        parsed.rows.map((raw, idx) => ({
          rowIndex: idx,
          raw,
          output: outputs[idx],
          actual: targetCol ? raw[targetCol] : undefined,
        }))
      );
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : "Failed to run batch prediction");
    } finally {
      e.target.value = "";
    }
  };

  const handleBatchJsonRun = () => {
    if (!activeOption || !batchJsonText.trim()) return;
    setBatchError(null);
    try {
      const parsed = JSON.parse(batchJsonText) as unknown;
      const rows = Array.isArray(parsed) ? (parsed as DataRow[]) : [parsed as DataRow];
      if (rows.length === 0) throw new Error("Provide at least 1 JSON object.");
      const outputs = predictWithArtifact(rows, activeOption.artifact);
      const targetCol = activeOption.artifact.targetColumn;
      setBatchRows(
        rows.map((raw, idx) => ({
          rowIndex: idx,
          raw,
          output: outputs[idx],
          actual: targetCol ? raw[targetCol] : undefined,
        }))
      );
    } catch (err) {
      setBatchError(err instanceof Error ? err.message : "Invalid JSON batch input");
    }
  };

  const handleExportBatchCsv = () => {
    if (batchRows.length === 0 || !activeOption) return;
    const featCols = activeOption.artifact.featureColumns;
    const predColName = activeOption.artifact.targetColumn
      ? `predicted_${activeOption.artifact.targetColumn}`
      : "predicted_cluster";
    const cols = [...featCols, predColName];
    if (activeOption.artifact.problemType === "classification") cols.push("confidence");
    if (batchRows.some((r) => r.actual !== undefined)) cols.push(`actual_${activeOption.artifact.targetColumn}`);

    const exportData: DataRow[] = batchRows.map((r) => {
      const outRow: DataRow = {};
      for (const f of featCols) outRow[f] = r.raw[f] ?? null;
      outRow[predColName] = r.output.prediction;
      if (activeOption.artifact.problemType === "classification") {
        outRow.confidence = r.output.confidence ?? null;
      }
      if (r.actual !== undefined && activeOption.artifact.targetColumn) {
        outRow[`actual_${activeOption.artifact.targetColumn}`] = r.actual;
      }
      return outRow;
    });

    const csv = exportRowsToCsv(cols, exportData);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `predictions_${activeOption.artifact.algorithm}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveInline = async () => {
    if (!lastTrainingResult) return;
    setSavingModel(true);
    try {
      const defaultName = `${getAlgorithmSpec(lastTrainingResult.config.algorithm).name} · ${
        activeDataset?.name || "Production"
      }`;
      const saved = await onSaveLatestModel(saveName.trim() || defaultName, lastTrainingResult);
      setSaveName("");
      if (saved) onSelectModelId(saved.id);
    } finally {
      setSavingModel(false);
    }
  };

  const handleSendLiveApiRequest = async () => {
    if (!activeOption?.savedModel) return;
    setApiLoading(true);
    setApiResponseText(null);
    setApiStatus(null);
    const t0 = performance.now();
    try {
      const res = await fetch(`/api/models/${encodeURIComponent(activeOption.savedModel.id)}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: apiBodyText,
      });
      const text = await res.text();
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // leave plain text
      }
      setApiStatus({ code: res.status, ok: res.ok, latencyMs: Math.round(performance.now() - t0) });
      setApiResponseText(pretty);
    } catch (err) {
      setApiStatus({ code: 0, ok: false, latencyMs: Math.round(performance.now() - t0) });
      setApiResponseText(err instanceof Error ? err.message : "Network error");
    } finally {
      setApiLoading(false);
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  if (modelOptions.length === 0) {
    return (
      <div className="max-w-3xl mx-auto p-10 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">{t.nav.inference}</h2>
        <p className="text-sm text-slate-500 dark:text-[#98A4B0]">
          {isFa
            ? "هنوز هیچ مدل آموزش‌دیده‌ای وجود ندارد. ابتدا در مرکز آموزش یک مدل بسازید یا از کتابخانه مدل‌ها بارگذاری کنید."
            : "No trained or saved models are available yet. Train a model in Training Center first, then return here to run live single, batch, or API predictions."}
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate("training")}
            className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
          >
            {isFa ? "رفتن به مرکز آموزش" : "Go to Training Center"}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("library")}
            className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5]"
          >
            {t.nav.library}
          </button>
        </div>
      </div>
    );
  }

  const endpointUrl =
    activeOption?.savedModel && typeof window !== "undefined"
      ? `${window.location.origin}/api/models/${activeOption.savedModel.id}/predict`
      : "";

  const apiSnippet = (() => {
    if (!endpointUrl) return "";
    const compactPayload = apiBodyText.replace(/\s+/g, " ").trim();
    if (snippetLang === "curl") {
      return `curl -X POST "${endpointUrl}" \\\n  -H "Content-Type: application/json" \\\n  -d '${compactPayload}'`;
    }
    if (snippetLang === "python") {
      return `import requests\n\nurl = "${endpointUrl}"\npayload = ${apiBodyText}\n\nresponse = requests.post(url, json=payload, timeout=10)\nresponse.raise_for_status()\nprint(response.json())`;
    }
    return `const response = await fetch("${endpointUrl}", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify(${apiBodyText})\n});\nconst result = await response.json();\nconsole.log(result.predictions);`;
  })();

  const primaryMetricSummary = (() => {
    if (!activeOption) return "";
    const m = activeOption.metrics;
    if (activeOption.artifact.problemType === "regression") return `R² ${(m.r2 ?? 0).toFixed(4)} · RMSE ${(m.rmse ?? 0).toFixed(3)}`;
    if (activeOption.artifact.problemType === "classification")
      return `Acc ${((m.accuracy ?? 0) * 100).toFixed(1)}% · F1 ${((m.f1 ?? 0) * 100).toFixed(1)}%`;
    return `Silhouette ${(m.silhouetteScore ?? 0).toFixed(3)} · K=${m.nClusters ?? 0}`;
  })();

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Header & Model Selector */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.inference}
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            {isFa
              ? "ورودی جدید به مدل‌های آموزش‌دیده بدهید، پیش‌بینی تکی یا دسته‌ای بگیرید و از API زنده در تولید استفاده کنید."
              : "Feed new inputs into trained models for real-time predictions, batch CSV scoring, and live REST API deployment."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={activeOption?.id ?? ""}
            onChange={(e) => onSelectModelId(e.target.value)}
            className="px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-900 dark:text-[#EDF1F5] min-w-[260px]"
          >
            {modelOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          {activeOption?.id === "latest" && lastTrainingResult && executable && (
            <div className="flex items-center gap-1.5">
              <input
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder={isFa ? "نام مدل برای ذخیره..." : "Model name to deploy..."}
                className="px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5] w-44"
              />
              <button
                type="button"
                disabled={savingModel}
                onClick={handleSaveInline}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#22C55E] hover:bg-emerald-500 text-xs font-medium text-slate-950 whitespace-nowrap disabled:opacity-60"
              >
                <Save className="w-3.5 h-3.5" />
                {isFa ? "ذخیره و انتشار" : "Save & Deploy"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Model Metadata Strip */}
      {activeOption && (
        <div className="p-4 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div>
              <span className="text-slate-400">{isFa ? "الگوریتم: " : "Algorithm: "}</span>
              <span className="font-semibold text-slate-900 dark:text-[#EDF1F5]">
                {getAlgorithmSpec(activeOption.artifact.algorithm).name}
              </span>
            </div>
            <div>
              <span className="text-slate-400">{isFa ? "نوع مسئله: " : "Task: "}</span>
              <span className="capitalize font-medium text-slate-800 dark:text-slate-200">
                {activeOption.artifact.problemType}
              </span>
            </div>
            <div>
              <span className="text-slate-400">{isFa ? "متغیر هدف: " : "Target: "}</span>
              <span className="font-mono text-[#06B6D4]">
                {activeOption.artifact.targetColumn || (isFa ? "خوشه‌بندی (بدون هدف)" : "Clustering (Unsupervised)")}
              </span>
            </div>
            <div>
              <span className="text-slate-400">{isFa ? "ویژگی‌ها: " : "Features: "}</span>
              <span className="font-mono tabular-nums">{activeOption.artifact.featureColumns.length}</span>
            </div>
            <div>
              <span className="text-slate-400">{isFa ? "عملکرد: " : "Metrics: "}</span>
              <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">{primaryMetricSummary}</span>
            </div>
          </div>

          <div className="font-medium">
            {executable ? (
              <span className="text-[#22C55E]">
                ● {isFa ? "آماده استنتاج واقعی" : "Ready for Live Inference"}
              </span>
            ) : (
              <span className="text-amber-500">
                ● {isFa ? "نیاز به آموزش مجدد برای استنتاج" : "Metadata Only (Retrain Required)"}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Warning for legacy metadata-only saved models */}
      {activeOption && !executable && (
        <div className="p-5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-sm text-amber-400">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">
                {isFa ? "این مدل وزن‌های آموزش‌دیده را در خود ندارد" : "Trained Weights Missing in Legacy Model"}
              </div>
              <p className="text-xs text-amber-300/80 mt-1">
                {isFa
                  ? "این مدل قبل از فعال شدن موتور استنتاج ذخیره شده است. یک بار در مرکز آموزش آن را دوباره آموزش دهید و ذخیره کنید."
                  : "This saved model only contains parameter metadata. Run training again in Training Center and save it to enable real inference and API serving."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("training")}
            className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold whitespace-nowrap"
          >
            {isFa ? "آموزش مجدد در مرکز آموزش" : "Retrain in Training Center"}
          </button>
        </div>
      )}

      {/* Segmented Mode Switcher */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("single")}
          className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors ${
            activeTab === "single"
              ? "bg-white dark:bg-[#0E5A72] text-slate-900 dark:text-white shadow-sm"
              : "text-slate-600 dark:text-[#98A4B0] hover:text-slate-900 dark:hover:text-[#EDF1F5]"
          }`}
        >
          {isFa ? "پیش‌بینی تکی (فرم)" : "Single Prediction"}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("batch")}
          className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors ${
            activeTab === "batch"
              ? "bg-white dark:bg-[#0E5A72] text-slate-900 dark:text-white shadow-sm"
              : "text-slate-600 dark:text-[#98A4B0] hover:text-slate-900 dark:hover:text-[#EDF1F5]"
          }`}
        >
          {isFa ? "پیش‌بینی دسته‌ای (CSV / JSON)" : "Batch Inference"}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("api")}
          className={`px-4 py-2 rounded-lg text-xs font-medium transition-colors ${
            activeTab === "api"
              ? "bg-white dark:bg-[#0E5A72] text-slate-900 dark:text-white shadow-sm"
              : "text-slate-600 dark:text-[#98A4B0] hover:text-slate-900 dark:hover:text-[#EDF1F5]"
          }`}
        >
          {isFa ? "API تولید و استقرار" : "Production API"}
        </button>
      </div>

      {/* TAB 1: SINGLE PREDICTION */}
      {activeTab === "single" && activeOption && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Input Form */}
          <form
            onSubmit={handleRunSinglePrediction}
            className="lg:col-span-7 p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-5 h-fit"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-[#2E3640]">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                  {isFa ? "مقادیر ورودی ویژگی‌ها (Features)" : "Feature Inputs"}
                </h2>
                <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
                  {isFa
                    ? "پیش‌پردازش، نرمال‌سازی و کدگذاری دسته‌ای دقیقاً مطابق پایپ‌لاین آموزش اعمال می‌شود."
                    : "Imputation, one-hot encoding, and scaling are applied identically to the fitted training pipeline."}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {activeDataset && activeDataset.rows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleFillSampleRow}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#06B6D4]"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#06B6D4]" />
                    {isFa ? "پر کردن با نمونه واقعی" : "Sample Row"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setFormValues(buildDefaultInputs());
                    setSampledActual(undefined);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {isFa ? "بازنشانی" : "Reset"}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {activeOption.artifact.featureColumns.map((col) => {
                const isNum = prep?.isNumericCol?.[col] ?? true;
                const cats = prep?.categoricalMaps?.[col] ?? [];
                const profCol = profile?.columns.find((c) => c.name === col);
                return (
                  <div key={col} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-medium text-slate-800 dark:text-slate-200 truncate" title={col}>
                        {col}
                      </label>
                      <span className="text-[10px] font-mono text-slate-400">
                        {isNum ? "numeric" : "categorical"}
                      </span>
                    </div>
                    {!isNum && cats.length > 0 ? (
                      <select
                        value={formValues[col] ?? ""}
                        onChange={(e) => {
                          setSampledActual(undefined);
                          setFormValues((prev) => ({ ...prev, [col]: e.target.value }));
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
                      >
                        {cats.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={isNum ? "number" : "text"}
                        step="any"
                        value={formValues[col] ?? ""}
                        onChange={(e) => {
                          setSampledActual(undefined);
                          setFormValues((prev) => ({ ...prev, [col]: e.target.value }));
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono text-slate-900 dark:text-[#EDF1F5]"
                      />
                    )}
                    {isNum && profCol && profCol.min !== undefined && profCol.max !== undefined && (
                      <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                        Range: {profCol.min.toFixed(2)} .. {profCol.max.toFixed(2)} (mean {profCol.mean?.toFixed(2)})
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {singleError && (
              <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-500">
                {singleError}
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={!executable}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] disabled:opacity-50 text-xs font-semibold text-white"
              >
                <Play className="w-3.5 h-3.5" />
                {isFa ? "اجرای پیش‌بینی" : "Run Prediction"}
              </button>
            </div>
          </form>

          {/* Prediction Result + Recent Log */}
          <div className="lg:col-span-5 space-y-6">
            <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                {isFa ? "خروجی پیش‌بینی مدل" : "Model Output"}
              </h2>

              {!singleResult ? (
                <div className="p-6 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-dashed border-slate-200 dark:border-[#2E3640] text-center text-xs text-slate-500 dark:text-[#98A4B0]">
                  {isFa
                    ? "مقادیر ورودی را وارد کرده و روی «اجرای پیش‌بینی» کلیک کنید تا خروجی مدل را ببینید."
                    : "Enter feature values or click 'Sample Row' and run prediction to inspect the live model output."}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640]">
                    <div className="text-xs text-slate-500 dark:text-[#98A4B0]">
                      {activeOption.artifact.targetColumn
                        ? `${isFa ? "پیش‌بینی برای" : "Predicted"} ${activeOption.artifact.targetColumn}`
                        : isFa
                        ? "خوشه اختصاص‌یافته"
                        : "Assigned Cluster"}
                    </div>
                    <div className="mt-1 flex items-baseline justify-between gap-3">
                      <div className="text-3xl font-bold font-mono tabular-nums text-[#06B6D4]">
                        {typeof singleResult.prediction === "number"
                          ? singleResult.prediction.toLocaleString(undefined, { maximumFractionDigits: 4 })
                          : singleResult.prediction}
                      </div>
                      {singleResult.confidence !== undefined && (
                        <div className="text-sm font-mono font-semibold text-[#22C55E] tabular-nums">
                          {(singleResult.confidence * 100).toFixed(1)}% {isFa ? "اطمینان" : "conf."}
                        </div>
                      )}
                      {singleResult.distance !== undefined && (
                        <div className="text-xs font-mono text-slate-400 tabular-nums">
                          dist = {singleResult.distance.toFixed(4)}
                        </div>
                      )}
                    </div>

                    {sampledActual !== undefined && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-[#2E3640] flex items-center justify-between text-xs">
                        <span className="text-slate-500 dark:text-[#98A4B0]">
                          {isFa ? "مقدار واقعی در سطر نمونه:" : "Actual Value in Sample Row:"}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-[#EDF1F5]">
                          {String(sampledActual)}
                          {typeof sampledActual === "number" && typeof singleResult.prediction === "number" && (
                            <span className="text-slate-400 ms-2">
                              (err: {Math.abs(sampledActual - singleResult.prediction).toFixed(3)})
                            </span>
                          )}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Classification Class Probability Bars */}
                  {singleResult.probabilities && singleResult.probabilities.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {isFa ? "توزیع احتمال کلاس‌ها" : "Class Probability Distribution"}
                      </div>
                      <div className="space-y-2">
                        {singleResult.probabilities.map((p, idx) => (
                          <div key={p.label} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="font-medium text-slate-800 dark:text-slate-200">{p.label}</span>
                              <span className="font-mono tabular-nums text-slate-500">
                                {(p.probability * 100).toFixed(2)}%
                              </span>
                            </div>
                            <div className="h-2 rounded bg-slate-100 dark:bg-[#14171A] overflow-hidden">
                              <div
                                className={`h-full ${idx === 0 ? "bg-[#22C55E]" : "bg-[#0E5A72]/70"}`}
                                style={{ width: `${Math.min(100, p.probability * 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Session Inference History */}
            {singleHistory.length > 0 && (
              <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
                <h3 className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">
                  {isFa ? "تاریخچه پیش‌بینی‌های اخیر" : "Recent Prediction Log"}
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-[#2E3640] text-xs">
                  {singleHistory.map((item) => (
                    <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="truncate text-slate-500 dark:text-[#98A4B0] font-mono text-[11px]">
                        {Object.entries(item.inputs)
                          .slice(0, 3)
                          .map(([k, v]) => `${k}=${v}`)
                          .join(", ")}
                      </div>
                      <div className="shrink-0 font-mono font-semibold text-[#06B6D4] tabular-nums">
                        → {String(item.output.prediction)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: BATCH INFERENCE */}
      {activeTab === "batch" && activeOption && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                  {isFa ? "آپلود فایل یا تست روی دیتاست" : "Upload Scoring File or Sample Dataset"}
                </h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-[#98A4B0]">
                {isFa
                  ? "یک فایل CSV، اکسل یا JSON حاوی ستون‌های ویژگی وارد کنید تا مدل خروجی تمام سطرها را تولید کند."
                  : "Upload a CSV, XLSX, JSON, or TXT file containing the model's feature columns to score all rows at once."}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white">
                  <Upload className="w-3.5 h-3.5" />
                  {isFa ? "آپلود فایل ورودی" : "Upload File (.csv, .xlsx, .json)"}
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls,.json,.txt,.tsv"
                    disabled={!executable}
                    onChange={handleBatchFileUpload}
                    className="hidden"
                  />
                </label>

                {activeDataset && activeDataset.rows.length > 0 && (
                  <button
                    type="button"
                    disabled={!executable}
                    onClick={handleBatchDatasetSample}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-800 dark:text-[#EDF1F5] disabled:opacity-50"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#06B6D4]" />
                    {isFa ? "تست روی ۲۵ سطر دیتاست فعلی" : "Score 25 Active Dataset Rows"}
                  </button>
                )}
              </div>
            </div>

            <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                  {isFa ? "ورودی دسته‌ای با JSON" : "Paste JSON Array"}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    const row = coerceFormToRow(formValues, prep);
                    setBatchJsonText(JSON.stringify([row, row], null, 2));
                  }}
                  className="text-xs text-[#0B4D63] dark:text-[#4BB2CC] hover:underline"
                >
                  {isFa ? "درج نمونه" : "Insert sample array"}
                </button>
              </div>
              <textarea
                dir="ltr"
                rows={4}
                value={batchJsonText}
                onChange={(e) => setBatchJsonText(e.target.value)}
                placeholder='[{"feature1": 1.5, "feature2": 2.0}]'
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono text-slate-900 dark:text-[#EDF1F5]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!executable || !batchJsonText.trim()}
                  onClick={handleBatchJsonRun}
                  className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] disabled:opacity-50 text-xs font-medium text-white"
                >
                  {isFa ? "اجرای پیش‌بینی JSON" : "Score JSON Rows"}
                </button>
              </div>
            </div>
          </div>

          {batchError && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-500">
              {batchError}
            </div>
          )}

          {batchRows.length > 0 && (
            <div className="rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2E3640] flex items-center justify-between">
                <div className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                  {isFa ? `نتایج پیش‌بینی (${batchRows.length} سطر)` : `Scored Output (${batchRows.length} rows)`}
                </div>
                <button
                  type="button"
                  onClick={handleExportBatchCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-emerald-500 text-xs font-medium text-slate-950"
                >
                  <Download className="w-3.5 h-3.5" />
                  {isFa ? "دانلود خروجی CSV" : "Export Predictions CSV"}
                </button>
              </div>

              <div className="overflow-x-auto max-h-96">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-[#14171A] sticky top-0">
                    <tr className="border-b border-slate-200 dark:border-[#2E3640] text-slate-500 dark:text-[#98A4B0]">
                      <th className="py-2.5 px-3 text-start font-medium">#</th>
                      {activeOption.artifact.featureColumns.slice(0, 4).map((f) => (
                        <th key={f} className="py-2.5 px-3 text-start font-medium">
                          {f}
                        </th>
                      ))}
                      <th className="py-2.5 px-3 text-start font-semibold text-[#06B6D4]">
                        {isFa ? "خروجی پیش‌بینی" : "Prediction"}
                      </th>
                      <th className="py-2.5 px-3 text-end font-medium">
                        {activeOption.artifact.problemType === "classification"
                          ? isFa
                            ? "اطمینان"
                            : "Confidence"
                          : activeOption.artifact.problemType === "clustering"
                          ? isFa
                            ? "فاصله"
                            : "Distance"
                          : ""}
                      </th>
                      {batchRows.some((r) => r.actual !== undefined) && (
                        <th className="py-2.5 px-3 text-end font-medium">{isFa ? "مقدار واقعی" : "Actual"}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]/70">
                    {batchRows.slice(0, 100).map((r) => (
                      <tr key={r.rowIndex}>
                        <td className="py-2 px-3 font-mono text-slate-400">{r.rowIndex + 1}</td>
                        {activeOption.artifact.featureColumns.slice(0, 4).map((f) => (
                          <td key={f} className="py-2 px-3 font-mono text-slate-700 dark:text-slate-300">
                            {String(r.raw[f] ?? "—")}
                          </td>
                        ))}
                        <td className="py-2 px-3 font-mono font-semibold text-[#06B6D4]">
                          {String(r.output.prediction)}
                        </td>
                        <td className="py-2 px-3 text-end font-mono tabular-nums text-slate-500">
                          {r.output.confidence !== undefined
                            ? `${(r.output.confidence * 100).toFixed(1)}%`
                            : r.output.distance !== undefined
                            ? r.output.distance.toFixed(3)
                            : ""}
                        </td>
                        {batchRows.some((item) => item.actual !== undefined) && (
                          <td className="py-2 px-3 text-end font-mono text-slate-500">
                            {r.actual !== undefined ? String(r.actual) : "—"}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PRODUCTION API & DEPLOYMENT */}
      {activeTab === "api" && activeOption && (
        <div className="space-y-6">
          {!activeOption.savedModel ? (
            <div className="p-6 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-4">
              <div className="flex items-start gap-3">
                <Server className="w-5 h-5 text-[#0B4D63] dark:text-[#4BB2CC] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-[#EDF1F5]">
                    {isFa ? "مدل را برای فعال‌سازی API تولید ذخیره کنید" : "Save Model to Activate Live REST Endpoint"}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1">
                    {isFa
                      ? "مدل انتخاب‌شده هنوز در کتابخانه SQLite ذخیره نشده است. با ذخیره مدل، یک آدرس HTTP POST واقعی و اختصاصی روی سرور برای دریافت ورودی و برگرداندن خروجی فعال می‌شود."
                      : "The current session model is only in browser memory. Saving it to SQLite provisions a live POST /api/models/:id/predict endpoint on the backend server."}
                  </p>
                </div>
              </div>

              {executable && lastTrainingResult && (
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <input
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                    placeholder={isFa ? "نام مدل (مثلاً Price Predictor v1)" : "Production model name..."}
                    className="px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5] w-64"
                  />
                  <button
                    type="button"
                    disabled={savingModel}
                    onClick={handleSaveInline}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#22C55E] hover:bg-emerald-500 text-xs font-semibold text-slate-950"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {isFa ? "ذخیره و فعال‌سازی سرویس" : "Save & Activate Endpoint"}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Live Endpoint Banner */}
              <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                    <Server className="w-4 h-4 text-[#22C55E]" />
                    <span>{isFa ? "نقطه پایانی زنده سرور (Production Endpoint)" : "Live Production Endpoint"}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText("endpoint", endpointUrl)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-[#343E49] text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    {copiedKey === "endpoint" ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === "endpoint" ? "Copied" : "Copy URL"}
                  </button>
                </div>

                <div
                  dir="ltr"
                  className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] font-mono text-xs flex items-center gap-3 overflow-x-auto"
                >
                  <span className="font-bold text-[#22C55E] shrink-0">POST</span>
                  <span className="text-slate-800 dark:text-slate-200">{endpointUrl}</span>
                </div>
              </div>

              {/* Interactive API Playground */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                      {isFa ? "بدنه درخواست JSON" : "Request Payload (JSON)"}
                    </h3>
                    <button
                      type="button"
                      disabled={!executable || apiLoading}
                      onClick={handleSendLiveApiRequest}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] disabled:opacity-50 text-xs font-medium text-white"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {apiLoading ? "..." : isFa ? "ارسال درخواست به سرور" : "Send HTTP Request"}
                    </button>
                  </div>
                  <textarea
                    dir="ltr"
                    rows={11}
                    value={apiBodyText}
                    onChange={(e) => setApiBodyText(e.target.value)}
                    className="w-full p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono text-xs text-slate-900 dark:text-[#EDF1F5]"
                  />
                </div>

                <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
                      {isFa ? "پاسخ واقعی سرور" : "Live Server Response"}
                    </h3>
                    {apiStatus && (
                      <div className="font-mono text-xs tabular-nums flex items-center gap-3">
                        <span className={apiStatus.ok ? "text-[#22C55E]" : "text-red-500"}>
                          HTTP {apiStatus.code}
                        </span>
                        <span className="text-slate-400">{apiStatus.latencyMs} ms</span>
                      </div>
                    )}
                  </div>
                  <pre
                    dir="ltr"
                    className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] font-mono text-xs text-slate-800 dark:text-slate-200 min-h-[228px] max-h-80 overflow-auto"
                  >
                    {apiResponseText || "// Click 'Send HTTP Request' to execute live inference on the Express backend."}
                  </pre>
                </div>
              </div>

              {/* Integration Snippets */}
              <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {(["curl", "python", "javascript"] as SnippetLang[]).map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => setSnippetLang(lang)}
                        className={`px-3 py-1 rounded-md text-xs font-medium uppercase ${
                          snippetLang === lang
                            ? "bg-[#0E5A72] text-white"
                            : "bg-slate-100 dark:bg-[#14171A] text-slate-500 dark:text-[#98A4B0]"
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText("snippet", apiSnippet)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-200 dark:border-[#343E49] text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    {copiedKey === "snippet" ? <Check className="w-3.5 h-3.5 text-[#22C55E]" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedKey === "snippet" ? "Copied" : "Copy Code"}
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="p-4 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] font-mono text-xs text-slate-800 dark:text-slate-200 overflow-x-auto"
                >
                  {apiSnippet}
                </pre>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
