import React, { useState } from "react";
import { Eye, CheckCircle2, RotateCcw, Download, History } from "lucide-react";
import type { DatasetProfile, DatasetRecord, Language, NavSection } from "../types.ts";
import {
  applyEncodeCategorical,
  applyImputeMissing,
  applyRemoveDuplicates,
  applyRemoveOutliers,
  applyScaleNumeric,
  type CleaningPreviewResult,
  type EncodingStrategy,
  type MissingStrategy,
  type OutlierStrategy,
  type ScalingStrategy,
} from "../ml/cleaner.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface DataCleaningStudioProps {
  activeDataset: DatasetRecord | null;
  profile: DatasetProfile | null;
  language: Language;
  onApplyTransformation: (datasetId: string, preview: CleaningPreviewResult) => Promise<void>;
  onUndoLastStep: (datasetId: string) => Promise<void>;
  onRestoreOriginal: (datasetId: string) => Promise<void>;
  canUndo: boolean;
  onNavigate: (section: NavSection) => void;
}

type OpCategory = "missing" | "duplicates" | "outliers" | "encode" | "scale";

export const DataCleaningStudio: React.FC<DataCleaningStudioProps> = ({
  activeDataset,
  profile,
  language,
  onApplyTransformation,
  onUndoLastStep,
  onRestoreOriginal,
  canUndo,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];
  const [opCategory, setOpCategory] = useState<OpCategory>("missing");
  const [selectedCols, setSelectedCols] = useState<string[]>([]);
  const [missingStrategy, setMissingStrategy] = useState<MissingStrategy>("median");
  const [constantVal, setConstantVal] = useState("0");
  const [outlierStrategy, setOutlierStrategy] = useState<OutlierStrategy>("iqr");
  const [encodingStrategy, setEncodingStrategy] = useState<EncodingStrategy>("onehot");
  const [scalingStrategy, setScalingStrategy] = useState<ScalingStrategy>("standard");
  const [preview, setPreview] = useState<CleaningPreviewResult | null>(null);
  const [applying, setApplying] = useState(false);

  if (!activeDataset || !profile) {
    return (
      <div className="max-w-3xl mx-auto p-10 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-center space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">{t.nav.cleaning}</h2>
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

  const toggleColumn = (col: string) => {
    setSelectedCols((prev) => (prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]));
    setPreview(null);
  };

  const handleGeneratePreview = () => {
    let result: CleaningPreviewResult;
    if (opCategory === "missing") {
      result = applyImputeMissing(activeDataset.columns, activeDataset.rows, selectedCols, missingStrategy, constantVal);
    } else if (opCategory === "duplicates") {
      result = applyRemoveDuplicates(activeDataset.columns, activeDataset.rows);
    } else if (opCategory === "outliers") {
      result = applyRemoveOutliers(activeDataset.columns, activeDataset.rows, selectedCols, outlierStrategy);
    } else if (opCategory === "encode") {
      result = applyEncodeCategorical(activeDataset.columns, activeDataset.rows, selectedCols, encodingStrategy);
    } else {
      result = applyScaleNumeric(activeDataset.columns, activeDataset.rows, selectedCols, scalingStrategy);
    }
    setPreview(result);
  };

  const handleApply = async () => {
    if (!preview) return;
    setApplying(true);
    try {
      await onApplyTransformation(activeDataset.id, preview);
      setPreview(null);
      setSelectedCols([]);
    } finally {
      setApplying(false);
    }
  };

  const handleExportPipeline = () => {
    const payload = {
      dataset: activeDataset.filename,
      exportedAt: new Date().toISOString(),
      steps: activeDataset.history,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeDataset.name}_preprocessing_pipeline.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.cleaning}
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            Preview transformations side-by-side before committing. Note: supervised training also auto-fits scalers inside training splits to prevent data leakage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canUndo}
            onClick={() => onUndoLastStep(activeDataset.id)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5] disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {t.common.undo}
          </button>
          <button
            type="button"
            onClick={() => onRestoreOriginal(activeDataset.id)}
            className="px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5]"
          >
            {t.common.restoreOriginal}
          </button>
          <button
            type="button"
            onClick={handleExportPipeline}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5]"
          >
            <Download className="w-3.5 h-3.5" />
            Save Pipeline
          </button>
        </div>
      </div>

      {/* Segmented Operation Selector */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl w-fit">
        {(
          [
            { id: "missing", label: "Missing Values" },
            { id: "duplicates", label: "Duplicates" },
            { id: "outliers", label: "Outliers" },
            { id: "encode", label: "Categorical Encoding" },
            { id: "scale", label: "Feature Scaling" },
          ] as { id: OpCategory; label: string }[]
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setOpCategory(tab.id);
              setPreview(null);
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              opCategory === tab.id
                ? "bg-white dark:bg-[#0E5A72] text-slate-900 dark:text-white shadow-sm"
                : "text-slate-600 dark:text-[#98A4B0] hover:text-slate-900 dark:hover:text-[#EDF1F5]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Configuration Panel */}
        <div className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] space-y-5">
          {opCategory === "missing" && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">Imputation Strategy</label>
              <select
                value={missingStrategy}
                onChange={(e) => {
                  setMissingStrategy(e.target.value as MissingStrategy);
                  setPreview(null);
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                <option value="mean">Mean (numeric columns)</option>
                <option value="median">Median (outlier-resistant)</option>
                <option value="mode">Mode (most frequent)</option>
                <option value="constant">Constant value</option>
                <option value="drop_rows">Remove rows with missing</option>
                <option value="drop_columns">Remove columns with missing</option>
              </select>
              {missingStrategy === "constant" && (
                <input
                  value={constantVal}
                  onChange={(e) => setConstantVal(e.target.value)}
                  placeholder="Fill value..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
                />
              )}
            </div>
          )}

          {opCategory === "duplicates" && (
            <div className="text-xs text-slate-500 dark:text-[#98A4B0] space-y-2">
              <p>
                Detected <strong className="text-slate-900 dark:text-[#EDF1F5]">{profile.duplicateRows}</strong> exact duplicate rows in{" "}
                {activeDataset.name}.
              </p>
              <p>Previewing will preserve the first occurrence and remove identical subsequent rows.</p>
            </div>
          )}

          {opCategory === "outliers" && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">Outlier Detection Rule</label>
              <select
                value={outlierStrategy}
                onChange={(e) => {
                  setOutlierStrategy(e.target.value as OutlierStrategy);
                  setPreview(null);
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                <option value="iqr">IQR Fence (1.5 × IQR outside Q1–Q3)</option>
                <option value="zscore">Z-Score (|z| &gt; 3.0)</option>
              </select>
            </div>
          )}

          {opCategory === "encode" && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">Encoding Method</label>
              <select
                value={encodingStrategy}
                onChange={(e) => {
                  setEncodingStrategy(e.target.value as EncodingStrategy);
                  setPreview(null);
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                <option value="onehot">One-Hot Encoding (binary indicator columns)</option>
                <option value="label">Label Encoding (integer mapping)</option>
                <option value="ordinal">Ordinal Encoding (sorted integer mapping)</option>
              </select>
            </div>
          )}

          {opCategory === "scale" && (
            <div className="space-y-3">
              <label className="block text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">Scaler</label>
              <select
                value={scalingStrategy}
                onChange={(e) => {
                  setScalingStrategy(e.target.value as ScalingStrategy);
                  setPreview(null);
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs text-slate-900 dark:text-[#EDF1F5]"
              >
                <option value="standard">StandardScaler (mean 0, std 1)</option>
                <option value="minmax">MinMaxScaler (range [0, 1])</option>
                <option value="robust">RobustScaler (median & IQR)</option>
              </select>
            </div>
          )}

          {opCategory !== "duplicates" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 dark:text-[#EDF1F5]">Target Columns</span>
                <button
                  type="button"
                  onClick={() => setSelectedCols([])}
                  className="text-[#0B4D63] dark:text-[#4BB2CC] hover:underline"
                >
                  Auto / All applicable
                </button>
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1.5 pe-1">
                {profile.columns.map((cp) => (
                  <label
                    key={cp.name}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] text-xs cursor-pointer"
                  >
                    <span className="flex items-center gap-2 text-slate-800 dark:text-[#EDF1F5] truncate">
                      <input
                        type="checkbox"
                        checked={selectedCols.includes(cp.name)}
                        onChange={() => toggleColumn(cp.name)}
                        className="accent-[#0E5A72]"
                      />
                      <span className="truncate">{cp.name}</span>
                    </span>
                    <span className="text-[11px] text-slate-400 font-mono">
                      {cp.inferredType === "numeric" ? "num" : "cat"}
                      {cp.missingCount > 0 ? ` · ${cp.missingCount} null` : ""}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleGeneratePreview}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white transition-colors"
          >
            <Eye className="w-4 h-4" />
            {t.common.preview}
          </button>
        </div>

        {/* Before & After Comparison + History */}
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2E3640] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">Before & After Comparison</h2>
              {preview && (
                <button
                  type="button"
                  disabled={applying}
                  onClick={handleApply}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#22C55E] hover:bg-emerald-500 text-xs font-medium text-slate-950"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {applying ? "Applying..." : t.common.apply}
                </button>
              )}
            </div>

            {!preview ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-[#98A4B0]">
                Configure an operation on the left and click <strong>{t.common.preview}</strong> to inspect affected rows and columns before committing changes.
              </div>
            ) : (
              <div className="p-5 space-y-4">
                <div className="grid grid-cols-3 gap-4 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-slate-500 dark:text-[#98A4B0]">Rows Delta</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-[#EDF1F5] mt-1 tabular-nums">
                      {preview.rowsBefore} → {preview.rowsAfter}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-slate-500 dark:text-[#98A4B0]">Columns Delta</div>
                    <div className="font-mono font-semibold text-slate-900 dark:text-[#EDF1F5] mt-1 tabular-nums">
                      {preview.colsBefore} → {preview.colsAfter}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-slate-500 dark:text-[#98A4B0]">Cells / Rows Affected</div>
                    <div className="font-mono font-semibold text-[#06B6D4] mt-1 tabular-nums">
                      {preview.affectedCells}
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-700 dark:text-slate-300 font-medium">{preview.summary}</div>

                <div className="overflow-x-auto border border-slate-200 dark:border-[#2E3640] rounded-lg">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-[#1B2026] border-b border-slate-200 dark:border-[#2E3640] text-slate-500 dark:text-[#98A4B0]">
                        {preview.columns.slice(0, 8).map((c) => (
                          <th key={c} className="py-2 px-3 text-start font-medium whitespace-nowrap">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]/70">
                      {preview.rows.slice(0, 6).map((r, i) => (
                        <tr key={i}>
                          {preview.columns.slice(0, 8).map((c) => (
                            <td key={c} className="py-2 px-3 whitespace-nowrap font-mono tabular-nums text-slate-800 dark:text-slate-200">
                              {r[c] === null || r[c] === undefined ? "null" : String(r[c])}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Transformation History */}
          <div className="rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#2E3640] flex items-center gap-2">
              <History className="w-4 h-4 text-slate-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">Transformation History</h2>
            </div>
            {activeDataset.history.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 dark:text-[#98A4B0]">
                No transformations applied yet. Dataset matches the original imported snapshot.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#2E3640]/70">
                {activeDataset.history.map((step, idx) => (
                  <div key={step.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <div className="font-medium text-slate-900 dark:text-[#EDF1F5]">
                        {idx + 1}. {step.description}
                      </div>
                      <div className="text-slate-500 dark:text-[#98A4B0] mt-0.5 tabular-nums">
                        Rows: {step.rowsBefore} → {step.rowsAfter} · Cols: {step.colsBefore} → {step.colsAfter}
                      </div>
                    </div>
                    <span className="text-slate-400 font-mono">{new Date(step.timestamp).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
