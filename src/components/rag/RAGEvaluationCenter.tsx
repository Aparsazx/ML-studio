import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  CheckCircle2,
  GitCompare,
  Play,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  AppSettings,
  KnowledgeBase,
  Language,
  RAGDocument,
  RAGEvaluationRun,
  RAGSearchMode,
  RAGTestCase,
  RAGTestDataset,
} from "../../types.ts";

interface RAGEvaluationCenterProps {
  knowledgeBases: KnowledgeBase[];
  activeKbId: string | null;
  projectId: string;
  settings: AppSettings;
  language: Language;
  advancedMode: boolean;
  onSelectKb: (id: string) => void;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

export const RAGEvaluationCenter: React.FC<RAGEvaluationCenterProps> = ({
  knowledgeBases,
  activeKbId,
  projectId,
  settings,
  language,
  advancedMode,
  onSelectKb,
  onNotify,
}) => {
  const isFa = language === "fa";

  const [datasets, setDatasets] = useState<RAGTestDataset[]>([]);
  const [runs, setRuns] = useState<RAGEvaluationRun[]>([]);
  const [kbDocs, setKbDocs] = useState<RAGDocument[]>([]);

  const [selectedDatasetId, setSelectedDatasetId] = useState<string>("");
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [compareRunId, setCompareRunId] = useState<string>("");

  // New dataset builder state
  const [builderOpen, setBuilderOpen] = useState(false);
  const [newDatasetName, setNewDatasetName] = useState("Core Q&A Benchmark");
  const [cases, setCases] = useState<RAGTestCase[]>([
    {
      id: "tc_1",
      question: "",
      expectedAnswer: "",
      relevantDocIds: [],
    },
  ]);

  // Run configuration state
  const [runName, setRunName] = useState("Hybrid Retrieval Eval");
  const [searchMode, setSearchMode] = useState<RAGSearchMode>("hybrid");
  const [topK, setTopK] = useState(5);
  const [threshold, setThreshold] = useState(0.1);
  const [rerankEnabled, setRerankEnabled] = useState(true);
  const [llmProvider, setLlmProvider] = useState<"gemini" | "ollama" | "openai_compatible">(
    settings.ai_provider || "gemini"
  );
  const [llmModel, setLlmModel] = useState(settings.ai_model || "gemini-4-hydrogen");
  const [running, setRunning] = useState(false);

  const loadData = useCallback(async () => {
    const [dsRes, rRes] = await Promise.all([
      fetch(`/api/rag/eval/datasets?project_id=${encodeURIComponent(projectId)}`),
      fetch(`/api/rag/eval/runs?project_id=${encodeURIComponent(projectId)}`),
    ]);
    if (dsRes.ok) {
      const dsList = (await dsRes.json()) as RAGTestDataset[];
      setDatasets(dsList);
      if (dsList.length > 0 && !dsList.some((d) => d.id === selectedDatasetId)) {
        setSelectedDatasetId(dsList[0].id);
      }
    }
    if (rRes.ok) {
      const rList = (await rRes.json()) as RAGEvaluationRun[];
      setRuns(rList);
      if (rList.length > 0 && !rList.some((r) => r.id === selectedRunId)) {
        setSelectedRunId(rList[0].id);
      }
      if (rList.length > 1 && !rList.some((r) => r.id === compareRunId)) {
        setCompareRunId(rList[1].id);
      }
    }
  }, [projectId, selectedDatasetId, selectedRunId, compareRunId]);

  useEffect(() => {
    loadData();
  }, [projectId]);

  useEffect(() => {
    if (!activeKbId) {
      setKbDocs([]);
      return;
    }
    fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKbId)}/documents`)
      .then((r) => (r.ok ? r.json() : []))
      .then(setKbDocs);
  }, [activeKbId]);

  const handleSaveDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    const validCases = cases.filter((c) => c.question.trim().length > 0);
    if (!newDatasetName.trim() || validCases.length === 0) {
      onNotify(
        isFa ? "خطای ورودی" : "Validation Error",
        isFa ? "نام مجموعه تست و حداقل یک پرسش الزامی است." : "Dataset name and at least one question are required.",
        "warning"
      );
      return;
    }

    const res = await fetch("/api/rag/eval/datasets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: projectId,
        knowledge_base_id: activeKbId,
        name: newDatasetName.trim(),
        cases: validCases,
      }),
    });
    if (res.ok) {
      const created = (await res.json()) as RAGTestDataset;
      setSelectedDatasetId(created.id);
      setBuilderOpen(false);
      await loadData();
      onNotify(isFa ? "مجموعه تست ذخیره شد" : "Test Dataset Saved", created.name, "success");
    }
  };

  const handleDeleteDataset = async (id: string) => {
    const res = await fetch(`/api/rag/eval/datasets/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      await loadData();
      onNotify(isFa ? "مجموعه تست حذف شد" : "Test Dataset Deleted", "Removed evaluation dataset.", "info");
    }
  };

  const handleRunEvaluation = async () => {
    if (!activeKbId) {
      onNotify(
        isFa ? "پایگاه دانش انتخاب نشده" : "No Knowledge Base",
        isFa ? "ابتدا یک پایگاه دانش انتخاب کنید." : "Select a Knowledge Base first.",
        "warning"
      );
      return;
    }
    if (!selectedDatasetId) {
      onNotify(
        isFa ? "مجموعه تست انتخاب نشده" : "No Test Dataset",
        isFa ? "ابتدا یک مجموعه تست بسازید یا انتخاب کنید." : "Create or select a test dataset first.",
        "warning"
      );
      return;
    }

    setRunning(true);
    try {
      const res = await fetch("/api/rag/eval/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          projectId,
          knowledgeBaseId: activeKbId,
          testDatasetId: selectedDatasetId,
          runName: runName.trim() || "RAG Evaluation Run",
          retrievalConfig: {
            searchMode,
            topK,
            similarityThreshold: threshold,
            rerankEnabled,
          },
          llmProvider,
          llmModel,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        onNotify(isFa ? "خطا در ارزیابی" : "Evaluation Failed", data.error || "Unable to execute run.", "error");
        return;
      }
      const created = data as RAGEvaluationRun;
      await loadData();
      setSelectedRunId(created.id);
      onNotify(
        isFa ? "ارزیابی تکمیل شد" : "Evaluation Complete",
        `${created.total_cases} cases · Hit Rate ${(created.retrieval_metrics.hitRate * 100).toFixed(1)}%`,
        "success"
      );
    } finally {
      setRunning(false);
    }
  };

  const handleDeleteRun = async (id: string) => {
    const res = await fetch(`/api/rag/eval/runs/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      await loadData();
    }
  };

  const selectedRun = runs.find((r) => r.id === selectedRunId) || null;
  const compareRun = runs.find((r) => r.id === compareRunId) || null;
  const activeDataset = datasets.find((d) => d.id === selectedDatasetId) || null;

  const pct = (v: number | undefined) => `${((v ?? 0) * 100).toFixed(1)}%`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "مرکز ارزیابی سیستم RAG" : "RAG Evaluation Center"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
            {isFa
              ? "ساخت مجموعه تست پرسش‌وپاسخ، اجرای دسته‌ای، سنجش Precision@K / Recall@K / MRR / nDCG@K و مقایسه اجراها."
              : "Build test Q&A sets, run batch evaluations, measure retrieval ranking metrics, and compare runs."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeKbId || ""}
            onChange={(e) => onSelectKb(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] text-xs"
          >
            <option value="">{isFa ? "-- انتخاب پایگاه دانش --" : "-- Select Knowledge Base --"}</option>
            {knowledgeBases.map((kb) => (
              <option key={kb.id} value={kb.id}>
                {kb.name} ({kb.document_count ?? 0} docs)
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setBuilderOpen((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5] hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            {isFa ? "مجموعه تست جدید" : "New Test Dataset"}
          </button>
        </div>
      </div>

      {/* Test Dataset Builder */}
      {builderOpen && (
        <form
          onSubmit={handleSaveDataset}
          className="bg-white dark:bg-[#1B2026] border border-[#14728F]/40 rounded-xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
              {isFa ? "ساخت مجموعه تست ارزیابی" : "Create Evaluation Test Dataset"}
            </h3>
            <input
              required
              value={newDatasetName}
              onChange={(e) => setNewDatasetName(e.target.value)}
              placeholder="Dataset Name"
              className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs w-64"
            />
          </div>

          <div className="space-y-3 max-h-[340px] overflow-y-auto pe-1">
            {cases.map((tc, idx) => (
              <div
                key={tc.id}
                className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#0B4D63] dark:text-[#4BB2CC] tabular-nums">Case #{idx + 1}</span>
                  {cases.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setCases((prev) => prev.filter((x) => x.id !== tc.id))}
                      className="text-rose-500 hover:bg-rose-500/10 p-1 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      {isFa ? "پرسش تست" : "Test Question"}
                    </label>
                    <input
                      value={tc.question}
                      onChange={(e) =>
                        setCases((prev) =>
                          prev.map((x) => (x.id === tc.id ? { ...x, question: e.target.value } : x))
                        )
                      }
                      placeholder={isFa ? "پرسش نمونه..." : "What is the warranty period?"}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      {isFa ? "پاسخ مرجع مورد انتظار" : "Expected Reference Answer"}
                    </label>
                    <input
                      value={tc.expectedAnswer}
                      onChange={(e) =>
                        setCases((prev) =>
                          prev.map((x) => (x.id === tc.id ? { ...x, expectedAnswer: e.target.value } : x))
                        )
                      }
                      placeholder={isFa ? "پاسخ صحیح برای سنجش شباهت..." : "30 days full refund from purchase date."}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] text-xs"
                    />
                  </div>
                </div>
                {kbDocs.length > 0 && (
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">
                      {isFa ? "اسناد مرتبط مرجع (Ground Truth Docs)" : "Expected Relevant Documents (Ground Truth)"}
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {kbDocs.map((doc) => {
                        const checked = tc.relevantDocIds.includes(doc.id);
                        return (
                          <label
                            key={doc.id}
                            className={`flex items-center gap-1.5 px-2 py-1 rounded border text-[11px] cursor-pointer ${
                              checked
                                ? "border-[#14728F] bg-[#0E5A72]/10 text-[#0B4D63] dark:text-[#4BB2CC]"
                                : "border-slate-200 dark:border-[#343E49] text-slate-600 dark:text-[#98A4B0]"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                const nextIds = e.target.checked
                                  ? [...tc.relevantDocIds, doc.id]
                                  : tc.relevantDocIds.filter((id) => id !== doc.id);
                                setCases((prev) =>
                                  prev.map((x) => (x.id === tc.id ? { ...x, relevantDocIds: nextIds } : x))
                                );
                              }}
                              className="rounded"
                            />
                            <span className="truncate max-w-[160px]">{doc.filename}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={() =>
                setCases((prev) => [
                  ...prev,
                  { id: `tc_${Date.now()}`, question: "", expectedAnswer: "", relevantDocIds: [] },
                ])
              }
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> {isFa ? "افزودن مورد تست" : "Add Test Case"}
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs"
              >
                {isFa ? "بستن" : "Cancel"}
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#0E5A72] text-white text-xs font-medium"
              >
                {isFa ? "ذخیره مجموعه تست" : "Save Test Dataset"}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Batch Run Configurator */}
      <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              {isFa ? "مجموعه تست" : "Test Dataset"}
            </label>
            <div className="flex gap-1.5">
              <select
                value={selectedDatasetId}
                onChange={(e) => setSelectedDatasetId(e.target.value)}
                className="flex-1 px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
              >
                <option value="">{isFa ? "-- انتخاب مجموعه تست --" : "-- Select Test Dataset --"}</option>
                {datasets.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.name} ({ds.cases.length} cases)
                  </option>
                ))}
              </select>
              {activeDataset && (
                <button
                  type="button"
                  onClick={() => handleDeleteDataset(activeDataset.id)}
                  title={isFa ? "حذف مجموعه تست" : "Delete dataset"}
                  className="p-2 rounded-lg border border-slate-200 dark:border-[#343E49] text-rose-500 hover:bg-rose-500/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              {isFa ? "نام اجرا" : "Run Name"}
            </label>
            <input
              value={runName}
              onChange={(e) => setRunName(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              {isFa ? "حالت بازیابی" : "Search Mode"}
            </label>
            <select
              value={searchMode}
              onChange={(e) => setSearchMode(e.target.value as RAGSearchMode)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
            >
              <option value="hybrid">Hybrid (Dense + BM25)</option>
              <option value="dense">Dense Vector</option>
              <option value="keyword">BM25 Keyword</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Top-K</label>
            <input
              type="number"
              min={1}
              max={20}
              value={topK}
              onChange={(e) => setTopK(Number(e.target.value))}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs tabular-nums"
            />
          </div>

          <div>
            <button
              type="button"
              disabled={running}
              onClick={handleRunEvaluation}
              className="w-full py-2 px-3 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] disabled:opacity-60 text-white text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              {running ? (isFa ? "در حال اجرا..." : "Running...") : isFa ? "اجرای ارزیابی" : "Run Evaluation"}
            </button>
          </div>
        </div>

        {advancedMode && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-[#2E3640]/80 text-xs">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Similarity Threshold</label>
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">LLM Provider</label>
              <select
                value={llmProvider}
                onChange={(e) => setLlmProvider(e.target.value as "gemini" | "ollama" | "openai_compatible")}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
              >
                <option value="gemini">Google Gemini</option>
                <option value="ollama">Ollama Local</option>
                <option value="openai_compatible">OpenAI-Compatible</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">LLM Model</label>
              <input
                value={llmModel}
                onChange={(e) => setLlmModel(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rerankEnabled}
                  onChange={(e) => setRerankEnabled(e.target.checked)}
                />
                <span>{isFa ? "فعال‌سازی Reranker" : "Enable Reranker"}</span>
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Runs Selector + Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-2.5 max-h-[460px] overflow-y-auto">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-[#0B4D63] dark:text-[#4BB2CC]" />
              {isFa ? "تاریخچه اجراهای ارزیابی" : "Evaluation Runs"}
            </h3>
            <span className="text-[11px] text-slate-500 tabular-nums">{runs.length}</span>
          </div>

          {runs.length === 0 ? (
            <div className="text-xs text-slate-500 py-8 text-center">
              {isFa ? "هنوز ارزیابی اجرا نشده است." : "No evaluation runs recorded yet."}
            </div>
          ) : (
            runs.map((r) => (
              <div
                key={r.id}
                onClick={() => setSelectedRunId(r.id)}
                className={`cursor-pointer p-3 rounded-lg border text-xs space-y-1.5 transition-colors ${
                  selectedRunId === r.id
                    ? "border-[#14728F] bg-[#0E5A72]/5"
                    : "border-slate-200 dark:border-[#2E3640] hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">{r.run_name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteRun(r.id);
                    }}
                    className="text-rose-500 hover:bg-rose-500/10 p-1 rounded"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                  <span>{r.total_cases} cases · {r.avg_latency_ms} ms</span>
                  <span>Hit {pct(r.retrieval_metrics.hitRate)}</span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Selected Run Metrics & Case Breakdown */}
        <div className="lg:col-span-2 space-y-4">
          {selectedRun ? (
            <>
              {/* Retrieval Metrics */}
              <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">
                    {isFa ? "معیارهای بازیابی (Retrieval Metrics)" : "Retrieval Ranking Metrics"}
                  </h3>
                  <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                    Avg Latency: {selectedRun.avg_latency_ms} ms
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 tabular-nums">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-[10px] text-slate-500">Precision@K</div>
                    <div className="text-base font-semibold">{pct(selectedRun.retrieval_metrics.precisionAtK)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-[10px] text-slate-500">Recall@K</div>
                    <div className="text-base font-semibold">{pct(selectedRun.retrieval_metrics.recallAtK)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-[10px] text-slate-500">MRR</div>
                    <div className="text-base font-semibold">{selectedRun.retrieval_metrics.mrr.toFixed(3)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-[10px] text-slate-500">nDCG@K</div>
                    <div className="text-base font-semibold">{selectedRun.retrieval_metrics.ndcgAtK.toFixed(3)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-[10px] text-slate-500">Hit Rate</div>
                    <div className="text-base font-semibold text-emerald-500">{pct(selectedRun.retrieval_metrics.hitRate)}</div>
                  </div>
                </div>
              </div>

              {/* Generation Metrics (Explicit Automated Estimate Notice) */}
              <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">
                    {isFa ? "معیارهای کیفیت تولید پاسخ" : "Generation Quality Metrics"}
                  </h3>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[10px] font-medium">
                    <AlertCircle className="w-3 h-3" />
                    {isFa ? "برآورد خودکار (Automated Estimate)" : "Automated Estimate (Lexical & Citation Heuristic)"}
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-[10px] text-slate-500">Answer Relevance</div>
                    <div className="text-base font-semibold">{pct(selectedRun.generation_metrics.answerRelevance)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-[10px] text-slate-500">Faithfulness</div>
                    <div className="text-base font-semibold">{pct(selectedRun.generation_metrics.faithfulness)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-[10px] text-slate-500">Context Relevance</div>
                    <div className="text-base font-semibold">{pct(selectedRun.generation_metrics.contextRelevance)}</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A]">
                    <div className="text-[10px] text-slate-500">Citation Accuracy</div>
                    <div className="text-base font-semibold">{pct(selectedRun.generation_metrics.citationAccuracy)}</div>
                  </div>
                </div>
              </div>

              {/* Side-by-Side Run Comparison */}
              {runs.length >= 2 && (
                <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold flex items-center gap-1.5">
                      <GitCompare className="w-3.5 h-3.5 text-[#0B4D63] dark:text-[#4BB2CC]" />
                      {isFa ? "مقایسه دو اجرا" : "Compare Runs Side-by-Side"}
                    </div>
                    <select
                      value={compareRunId}
                      onChange={(e) => setCompareRunId(e.target.value)}
                      className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
                    >
                      {runs.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.run_name} ({new Date(r.created_at).toLocaleTimeString()})
                        </option>
                      ))}
                    </select>
                  </div>

                  {compareRun && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs tabular-nums">
                        <thead className="text-slate-500 border-b border-slate-200 dark:border-[#2E3640]">
                          <tr>
                            <th className="py-2 text-start">Metric</th>
                            <th className="py-2 text-end">{selectedRun.run_name}</th>
                            <th className="py-2 text-end">{compareRun.run_name}</th>
                            <th className="py-2 text-end">Delta</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]/70">
                          {[
                            ["Precision@K", selectedRun.retrieval_metrics.precisionAtK, compareRun.retrieval_metrics.precisionAtK],
                            ["Recall@K", selectedRun.retrieval_metrics.recallAtK, compareRun.retrieval_metrics.recallAtK],
                            ["MRR", selectedRun.retrieval_metrics.mrr, compareRun.retrieval_metrics.mrr],
                            ["nDCG@K", selectedRun.retrieval_metrics.ndcgAtK, compareRun.retrieval_metrics.ndcgAtK],
                            ["Faithfulness (Est.)", selectedRun.generation_metrics.faithfulness, compareRun.generation_metrics.faithfulness],
                          ].map(([label, a, b]) => {
                            const delta = Number(a) - Number(b);
                            return (
                              <tr key={String(label)}>
                                <td className="py-1.5 font-medium">{label}</td>
                                <td className="py-1.5 text-end">{Number(a).toFixed(3)}</td>
                                <td className="py-1.5 text-end">{Number(b).toFixed(3)}</td>
                                <td
                                  className={`py-1.5 text-end font-semibold ${
                                    delta > 0 ? "text-emerald-500" : delta < 0 ? "text-rose-500" : "text-slate-400"
                                  }`}
                                >
                                  {delta > 0 ? "+" : ""}
                                  {delta.toFixed(3)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Per-Case Breakdown Table */}
              <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#2E3640] text-xs font-semibold">
                  {isFa ? "نتایج جزئی به تفکیک هر پرسش" : "Per-Case Evaluation Results"}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 dark:bg-[#222830] text-slate-500 border-b border-slate-200 dark:border-[#2E3640]">
                      <tr>
                        <th className="px-3 py-2 text-start">Question & Answer</th>
                        <th className="px-3 py-2 text-center">Hit</th>
                        <th className="px-3 py-2 text-end">P@K</th>
                        <th className="px-3 py-2 text-end">R@K</th>
                        <th className="px-3 py-2 text-end">MRR</th>
                        <th className="px-3 py-2 text-end">Faithfulness</th>
                        <th className="px-3 py-2 text-end">Latency</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]/80">
                      {selectedRun.case_results.map((cr) => (
                        <tr key={cr.caseId}>
                          <td className="px-3 py-2.5 max-w-[340px]">
                            <div className="font-medium text-slate-900 dark:text-[#EDF1F5]">{cr.question}</div>
                            <div className="text-[11px] text-slate-500 dark:text-[#98A4B0] line-clamp-2 mt-0.5">
                              {cr.answer}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {cr.hit ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-500 mx-auto" />
                            ) : (
                              <XCircle className="w-4 h-4 text-rose-500 mx-auto" />
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-end tabular-nums">{cr.precisionAtK.toFixed(2)}</td>
                          <td className="px-3 py-2.5 text-end tabular-nums">{cr.recallAtK.toFixed(2)}</td>
                          <td className="px-3 py-2.5 text-end tabular-nums">{cr.mrr.toFixed(2)}</td>
                          <td className="px-3 py-2.5 text-end tabular-nums">{pct(cr.faithfulness)}</td>
                          <td className="px-3 py-2.5 text-end tabular-nums font-mono">{cr.latencyMs}ms</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-10 text-center text-xs text-slate-500">
              {isFa
                ? "یک مجموعه تست انتخاب کرده و دکمه «اجرای ارزیابی» را بزنید تا معیارهای بازیابی و تولید محاسبه شوند."
                : "Select a test dataset and click Run Evaluation to compute real retrieval and grounded generation metrics."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
