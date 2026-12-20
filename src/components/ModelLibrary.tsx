import React, { useState } from "react";
import {
  BrainCircuit,
  Check,
  Download,
  Edit3,
  MessageSquareCode,
  Play,
  Rocket,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import type { Language, ModelRecord, NNModelRecord, NavSection } from "../types.ts";
import { TRANSLATIONS } from "../data/i18n.ts";

interface ModelLibraryProps {
  models: ModelRecord[];
  nnModels?: NNModelRecord[];
  language: Language;
  onUseModel: (model: ModelRecord) => void;
  onLoadModel: (model: ModelRecord) => void;
  onRenameModel: (id: string, name: string) => Promise<void>;
  onDeleteModel: (id: string) => Promise<void>;
  onImportModel: (payload: Record<string, unknown>) => Promise<void>;
  onLoadNNModel?: (model: NNModelRecord) => void;
  onChatNNModel?: (modelId: string) => void;
  onRenameNNModel?: (id: string, name: string) => Promise<void>;
  onDeleteNNModel?: (id: string) => Promise<void>;
  onImportNNModel?: (payload: Record<string, unknown>) => Promise<void>;
  onNavigate: (section: NavSection) => void;
}

export const ModelLibrary: React.FC<ModelLibraryProps> = ({
  models,
  nnModels = [],
  language,
  onUseModel,
  onLoadModel,
  onRenameModel,
  onDeleteModel,
  onImportModel,
  onLoadNNModel,
  onChatNNModel,
  onRenameNNModel,
  onDeleteNNModel,
  onImportNNModel,
  onNavigate,
}) => {
  const t = TRANSLATIONS[language];
  const [libraryTab, setLibraryTab] = useState<"all" | "nn" | "classical">("all");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [pendingImport, setPendingImport] = useState<{
    filename: string;
    isNN: boolean;
    data: Record<string, unknown>;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [expandedNNId, setExpandedNNId] = useState<string | null>(null);

  const handleExport = (m: ModelRecord) => {
    const exportPayload = {
      format: "ml_studio_ai_model_v1",
      name: m.name,
      algorithm: m.algorithm,
      problem_type: m.problem_type,
      target_column: m.target_column,
      feature_columns: m.feature_columns,
      params: m.params,
      metrics: m.metrics,
      artifact: m.artifact,
      version: m.version,
      exported_at: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(exportPayload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${m.name.replace(/[^a-zA-Z0-9_-]/g, "_")}.mlstudio.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportNN = async (m: NNModelRecord) => {
    const res = await fetch(`/api/nn/models/${encodeURIComponent(m.id)}/export`);
    if (!res.ok) return;
    const payload = await res.json();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${m.name.replace(/[^a-zA-Z0-9_-]/g, "_")}.nn.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (ext === "pkl" || ext === "joblib" || ext === "pickle") {
      setImportError(
        "Binary pickle/joblib files can execute arbitrary Python code when unpickled. For security, ML Studio AI refuses automatic loading of raw binary pickle/joblib files—use verified .mlstudio.json or .nn.json model packages."
      );
      e.target.value = "";
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (parsed.format === "ml_studio_nn_package_v1") {
        setPendingImport({ filename: file.name, isNN: true, data: parsed });
      } else if (parsed.algorithm && parsed.problem_type) {
        setPendingImport({ filename: file.name, isNN: false, data: parsed });
      } else {
        throw new Error("Invalid model file: unrecognized model metadata schema.");
      }
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Failed to parse model file");
    } finally {
      e.target.value = "";
    }
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    if (pendingImport.isNN) {
      if (onImportNNModel) await onImportNNModel(pendingImport.data);
    } else {
      await onImportModel(pendingImport.data);
    }
    setPendingImport(null);
  };

  const showNN = libraryTab === "all" || libraryTab === "nn";
  const showClassical = libraryTab === "all" || libraryTab === "classical";
  const isEmpty = (showNN ? nnModels.length : 0) + (showClassical ? models.length : 0) === 0;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-[#EDF1F5]">
            {t.nav.library}
          </h1>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0] mt-1">
            Manage saved Classical ML and Neural Network models, parameters, training histories, and portable JSON packages.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#1B2026] p-1 border border-slate-200 dark:border-[#2E3640] text-xs">
            <button
              type="button"
              onClick={() => setLibraryTab("all")}
              className={`px-3 py-1 rounded-md font-medium ${libraryTab === "all" ? "bg-[#0E5A72] text-white" : "text-slate-500"}`}
            >
              All ({models.length + nnModels.length})
            </button>
            <button
              type="button"
              onClick={() => setLibraryTab("nn")}
              className={`px-3 py-1 rounded-md font-medium ${libraryTab === "nn" ? "bg-[#0E5A72] text-white" : "text-slate-500"}`}
            >
              Neural Nets ({nnModels.length})
            </button>
            <button
              type="button"
              onClick={() => setLibraryTab("classical")}
              className={`px-3 py-1 rounded-md font-medium ${libraryTab === "classical" ? "bg-[#0E5A72] text-white" : "text-slate-500"}`}
            >
              Classical ({models.length})
            </button>
          </div>

          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white whitespace-nowrap">
            <Upload className="w-3.5 h-3.5" />
            Import Model (.json)
            <input type="file" accept=".json,.mlstudio.json,.nn.json,.pkl,.joblib" onChange={handleFileSelect} className="hidden" />
          </label>
        </div>
      </div>

      {importError && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-500">
          {importError}
        </div>
      )}

      {isEmpty ? (
        <div className="p-10 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] text-center space-y-3">
          <div className="text-base font-medium text-slate-900 dark:text-[#EDF1F5]">No saved models yet</div>
          <p className="text-sm text-slate-500 dark:text-[#98A4B0]">
            Train a classical model in Training Center or a deep model in Neural Network Studio and click Save.
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate("training")}
              className="px-4 py-2 rounded-lg bg-[#0E5A72] text-xs font-medium text-white"
            >
              Go to Training Center
            </button>
            <button
              type="button"
              onClick={() => onNavigate("nn_studio")}
              className="px-4 py-2 rounded-lg bg-[#06B6D4] text-xs font-semibold text-slate-950"
            >
              Open Neural Network Studio
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Neural Network Models Section */}
          {showNN && nnModels.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#06B6D4]">
                <BrainCircuit className="w-4 h-4" />
                Neural Network Models ({nnModels.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {nnModels.map((m) => (
                  <div
                    key={m.id}
                    className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        {renamingId === m.id ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              autoFocus
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              className="flex-1 px-2.5 py-1 rounded bg-slate-50 dark:bg-[#14171A] border border-[#14728F] text-sm"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                if (renameText.trim() && onRenameNNModel) {
                                  await onRenameNNModel(m.id, renameText.trim());
                                }
                                setRenamingId(null);
                              }}
                              className="p-1 text-[#22C55E]"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <h3 className="text-base font-semibold text-slate-900 dark:text-[#EDF1F5]">{m.name}</h3>
                        )}
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#06B6D4]/15 text-[#06B6D4]">
                          {m.backend_engine}
                        </span>
                      </div>

                      <div className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1">
                        {m.task_type} · target: <span className="font-mono">{m.target_column}</span> ·{" "}
                        {m.architecture.length} layers · {m.history.length} epochs ·{" "}
                        {new Date(m.created_at).toLocaleDateString()}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                        {Object.entries(m.metrics)
                          .slice(0, 4)
                          .map(([k, v]) =>
                            typeof v === "number" ? (
                              <div key={k} className="px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] flex justify-between">
                                <span className="text-slate-500 uppercase">{k}</span>
                                <span className="font-mono tabular-nums text-slate-900 dark:text-[#EDF1F5]">
                                  {v.toFixed(4)}
                                </span>
                              </div>
                            ) : null
                          )}
                      </div>

                      {expandedNNId === m.id && (
                        <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] text-[11px] space-y-1.5">
                          <div className="font-semibold text-slate-400">Architecture Layers:</div>
                          <div className="font-mono text-slate-300">
                            {m.architecture
                              .map((l) =>
                                l.type === "dropout"
                                  ? `Dropout(${l.dropoutRate})`
                                  : l.type === "batch_norm"
                                  ? "BatchNorm1d"
                                  : `${l.type}(${l.units}, ${l.activation})`
                              )
                              .join(" → ")}
                          </div>
                          {m.history.length > 0 && (
                            <div className="text-slate-400">
                              Loss progression: {m.history[0].trainLoss.toFixed(4)} →{" "}
                              {m.history[m.history.length - 1].trainLoss.toFixed(4)} (val:{" "}
                              {m.history[m.history.length - 1].valLoss.toFixed(4)})
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-[#2E3640] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {onChatNNModel && (
                          <button
                            type="button"
                            onClick={() => onChatNNModel(m.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-emerald-500 text-xs font-semibold text-slate-950"
                          >
                            <MessageSquareCode className="w-3.5 h-3.5" />
                            Chat / Predict
                          </button>
                        )}
                        {onLoadNNModel && (
                          <button
                            type="button"
                            onClick={() => onLoadNNModel(m)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Load in NN Studio
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedNNId((id) => (id === m.id ? null : m.id))}
                          className="text-[11px] text-slate-400 hover:text-slate-200 underline"
                        >
                          {expandedNNId === m.id ? "Hide Details" : "Details"}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(m.id);
                            setRenameText(m.name);
                          }}
                          title="Rename NN model"
                          className="p-1.5 text-slate-400 hover:text-[#4BB2CC]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportNN(m)}
                          title="Export NN package"
                          className="p-1.5 text-slate-400 hover:text-[#06B6D4]"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        {onDeleteNNModel && (
                          <button
                            type="button"
                            onClick={() => onDeleteNNModel(m.id)}
                            title="Delete NN model"
                            className="p-1.5 text-slate-400 hover:text-red-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Classical ML Models Section */}
          {showClassical && models.length > 0 && (
            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Classical ML Models ({models.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {models.map((m) => (
                  <div
                    key={m.id}
                    className="p-5 rounded-xl bg-white dark:bg-[#222830] border border-slate-200 dark:border-[#2E3640] flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        {renamingId === m.id ? (
                          <div className="flex items-center gap-1.5 flex-1">
                            <input
                              autoFocus
                              value={renameText}
                              onChange={(e) => setRenameText(e.target.value)}
                              className="flex-1 px-2.5 py-1 rounded bg-slate-50 dark:bg-[#14171A] border border-[#14728F] text-sm"
                            />
                            <button
                              type="button"
                              onClick={async () => {
                                if (renameText.trim()) await onRenameModel(m.id, renameText.trim());
                                setRenamingId(null);
                              }}
                              className="p-1 text-[#22C55E]"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <h3 className="text-base font-semibold text-slate-900 dark:text-[#EDF1F5]">{m.name}</h3>
                        )}
                        <span className="text-xs font-mono text-slate-400">v{m.version}</span>
                      </div>

                      <div className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1">
                        {m.algorithm.replace(/_/g, " ")} · {m.problem_type} · {m.dataset_name || "Dataset"} ·{" "}
                        {new Date(m.created_at).toLocaleDateString()}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                        {Object.entries(m.metrics).slice(0, 4).map(([k, v]) =>
                          typeof v === "number" ? (
                            <div key={k} className="px-2.5 py-1.5 rounded bg-slate-50 dark:bg-[#14171A] flex justify-between">
                              <span className="text-slate-500 uppercase">{k}</span>
                              <span className="font-mono tabular-nums text-slate-900 dark:text-[#EDF1F5]">{v.toFixed(4)}</span>
                            </div>
                          ) : null
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-[#2E3640] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onUseModel(m)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E] hover:bg-emerald-500 text-xs font-semibold text-slate-950"
                        >
                          <Rocket className="w-3.5 h-3.5" />
                          {language === "fa" ? "استفاده" : "Predict"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onLoadModel(m);
                            onNavigate("training");
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Load into Studio
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRenamingId(m.id);
                            setRenameText(m.name);
                          }}
                          title="Rename model"
                          className="p-1.5 text-slate-400 hover:text-[#4BB2CC]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExport(m)}
                          title="Export model package"
                          className="p-1.5 text-slate-400 hover:text-[#06B6D4]"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteModel(m.id)}
                          title="Delete model"
                          className="p-1.5 text-slate-400 hover:text-red-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Security Warning Modal before loading external serialized model file */}
      {pendingImport && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-[#222830] border border-amber-500/40 rounded-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-[#EDF1F5]">Verify External Model File</h3>
                <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1.5 leading-relaxed">
                  You are about to import <strong>{pendingImport.filename}</strong> (
                  {pendingImport.isNN ? "Neural Network" : String(pendingImport.data.algorithm)}). Only load serialized model files from trusted sources. Confirm to register this model in your workspace library.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingImport(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={confirmImport}
                className="px-4 py-2 rounded-lg bg-[#0E5A72] text-xs font-medium text-white"
              >
                Trust & Import Model
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

