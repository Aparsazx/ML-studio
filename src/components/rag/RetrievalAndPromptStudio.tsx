import React, { useEffect, useState } from "react";
import { CheckCircle2, History, Play, Plus, Save, Search, Sparkles, Trash2 } from "lucide-react";
import type {
  KnowledgeBase,
  Language,
  PromptTemplate,
  RAGSearchMode,
  RetrievalConfig,
  RetrievedChunk,
} from "../../types.ts";

interface RetrievalAndPromptStudioProps {
  mode: "retrieval" | "prompts";
  knowledgeBases: KnowledgeBase[];
  activeKbId: string | null;
  projectId: string;
  language: Language;
  advancedMode: boolean;
  onSelectKb: (id: string) => void;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

export const RetrievalAndPromptStudio: React.FC<RetrievalAndPromptStudioProps> = ({
  mode,
  knowledgeBases,
  activeKbId,
  projectId,
  language,
  advancedMode,
  onSelectKb,
  onNotify,
}) => {
  const isFa = language === "fa";

  // Retrieval Playground State
  const [query, setQuery] = useState("");
  const [searchMode, setSearchMode] = useState<RAGSearchMode>("hybrid");
  const [topK, setTopK] = useState(5);
  const [threshold, setThreshold] = useState(0.1);
  const [rerankEnabled, setRerankEnabled] = useState(true);
  const [fileTypeFilter, setFileTypeFilter] = useState("");
  const [sectionFilter, setSectionFilter] = useState("");
  const [retrievalLatency, setRetrievalLatency] = useState<number | null>(null);
  const [retrieved, setRetrieved] = useState<RetrievedChunk[]>([]);
  const [compareResults, setCompareResults] = useState<{ label: string; retrievalTimeMs: number; results: RetrievedChunk[] }[]>([]);

  // Prompt Engineering State
  const [templates, setTemplates] = useState<PromptTemplate[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [pName, setPName] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [userTemplate, setUserTemplate] = useState("");
  const [contextTemplate, setContextTemplate] = useState("");
  const [citationInstructions, setCitationInstructions] = useState("");
  const [fallbackBehavior, setFallbackBehavior] = useState("");
  const [validationInfo, setValidationInfo] = useState<{ valid: boolean; detectedVariables: string[]; warnings: string[]; errors: string[] } | null>(null);
  const [testQuestion, setTestQuestion] = useState("Summarize the key rules in these documents.");
  const [testOutput, setTestOutput] = useState<{ renderedUserPrompt: string; answer: string; retrievedCount: number } | null>(null);

  const loadPrompts = async () => {
    const res = await fetch(`/api/rag/prompts?project_id=${encodeURIComponent(projectId)}`);
    if (res.ok) {
      const list = (await res.json()) as PromptTemplate[];
      setTemplates(list);
      if (list.length > 0 && (!selectedId || !list.some((x) => x.id === selectedId))) {
        selectTemplate(list[0]);
      }
    }
  };

  const selectTemplate = (t: PromptTemplate) => {
    setSelectedId(t.id);
    setPName(t.name);
    setSystemPrompt(t.system_prompt);
    setUserTemplate(t.user_prompt_template);
    setContextTemplate(t.context_template);
    setCitationInstructions(t.citation_instructions);
    setFallbackBehavior(t.fallback_behavior);
  };

  useEffect(() => {
    if (mode === "prompts") loadPrompts();
  }, [mode, projectId]);

  const runSearch = async () => {
    if (!activeKbId || !query.trim()) return;
    const cfg: RetrievalConfig = {
      searchMode,
      topK,
      similarityThreshold: threshold,
      rrfK: 60,
      denseWeight: 0.65,
      keywordWeight: 0.35,
      rerankEnabled,
      rerankTopN: topK,
      metadataFilter: {
        file_type: fileTypeFilter.trim() || undefined,
        section: sectionFilter.trim() || undefined,
      },
    };
    const res = await fetch("/api/rag/retrieve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ knowledgeBaseId: activeKbId, query: query.trim(), config: cfg }),
    });
    const d = await res.json();
    if (!res.ok) {
      onNotify("Retrieval Error", d.error || "Failed", "error");
    } else {
      setRetrieved(d.results || []);
      setRetrievalLatency(d.retrievalTimeMs);
      setCompareResults([]);
    }
  };

  const runCompareSearch = async () => {
    if (!activeKbId || !query.trim()) return;
    const configs = [
      { label: "Dense Only", config: { searchMode: "dense", topK, similarityThreshold: threshold, rrfK: 60, denseWeight: 1, keywordWeight: 0, rerankEnabled: false, rerankTopN: topK } },
      { label: "Keyword BM25", config: { searchMode: "keyword", topK, similarityThreshold: threshold, rrfK: 60, denseWeight: 0, keywordWeight: 1, rerankEnabled: false, rerankTopN: topK } },
      { label: "Hybrid RRF + Rerank", config: { searchMode: "hybrid", topK, similarityThreshold: threshold, rrfK: 60, denseWeight: 0.65, keywordWeight: 0.35, rerankEnabled: true, rerankTopN: topK } },
    ];
    const res = await fetch("/api/rag/retrieve/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ knowledgeBaseId: activeKbId, query: query.trim(), configs }),
    });
    const d = await res.json();
    if (!res.ok) {
      onNotify("Comparison Failed", d.error || "Error", "error");
    } else {
      setCompareResults(d.comparisons || []);
    }
  };

  const handleValidatePrompt = async () => {
    const res = await fetch("/api/rag/prompts/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ system_prompt: systemPrompt, user_prompt_template: userTemplate, context_template: contextTemplate }),
    });
    if (res.ok) setValidationInfo(await res.json());
  };

  const handleSavePrompt = async (asNew = false) => {
    const url = !asNew && selectedId ? `/api/rag/prompts/${encodeURIComponent(selectedId)}` : "/api/rag/prompts";
    const method = !asNew && selectedId ? "PATCH" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: projectId,
        name: asNew ? `${pName} (Custom)` : pName,
        system_prompt: systemPrompt,
        user_prompt_template: userTemplate,
        context_template: contextTemplate,
        citation_instructions: citationInstructions,
        fallback_behavior: fallbackBehavior,
      }),
    });
    if (res.ok) {
      const saved = (await res.json()) as PromptTemplate;
      await loadPrompts();
      selectTemplate(saved);
      onNotify(isFa ? "پرامپت ذخیره شد" : "Prompt Saved", `v${saved.version} · ${saved.name}`, "success");
    }
  };

  const handleRestoreVersion = async (version: number) => {
    if (!selectedId) return;
    const res = await fetch(`/api/rag/prompts/${encodeURIComponent(selectedId)}/restore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version }),
    });
    if (res.ok) {
      const restored = (await res.json()) as PromptTemplate;
      await loadPrompts();
      selectTemplate(restored);
      onNotify(isFa ? "نسخه بازیابی شد" : "Version Restored", `Restored v${version}`, "info");
    }
  };

  const handleTestPrompt = async () => {
    const res = await fetch("/api/rag/prompts/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        knowledgeBaseId: activeKbId,
        question: testQuestion,
        template: {
          system_prompt: systemPrompt,
          user_prompt_template: userTemplate,
          context_template: contextTemplate,
          citation_instructions: citationInstructions,
          fallback_behavior: fallbackBehavior,
        },
      }),
    });
    if (res.ok) setTestOutput(await res.json());
  };

  if (mode === "retrieval") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
              {isFa ? "آزمایشگاه بازیابی (Retrieval Playground)" : "Retrieval Playground"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
              {isFa
                ? "آزمایش جستجوی برداری، کلیدواژه BM25، ترکیبی (RRF) و رتبه‌بندی مجدد با مشاهده امتیاز و دلیل انتخاب هر قطعه."
                : "Test Dense, BM25 Keyword, Hybrid RRF, and Reranking with live ranks, scores, and selection rationale."}
            </p>
          </div>
          <select
            value={activeKbId || ""}
            onChange={(e) => onSelectKb(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] text-xs font-medium"
          >
            {knowledgeBases.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
        </div>

        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && runSearch()}
              placeholder={isFa ? "عبارت یا پرسش آزمایشی را بنویسید..." : "Enter search query to test retrieval..."}
              className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
            />
            <button
              type="button"
              onClick={runSearch}
              className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              {isFa ? "بازیابی" : "Retrieve"}
            </button>
            <button
              type="button"
              onClick={runCompareSearch}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium"
            >
              {isFa ? "مقایسه روش‌ها" : "Compare Modes"}
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs pt-1">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Search Mode</label>
              <select
                value={searchMode}
                onChange={(e) => setSearchMode(e.target.value as RAGSearchMode)}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
              >
                <option value="hybrid">Hybrid (RRF)</option>
                <option value="dense">Dense Vector</option>
                <option value="keyword">Keyword (BM25)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Top-K</label>
              <input
                type="number"
                min={1}
                max={30}
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Threshold</label>
              <input
                type="number"
                step={0.05}
                min={0}
                max={1}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] tabular-nums"
              />
            </div>
            {advancedMode && (
              <>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Filter file_type</label>
                  <input
                    value={fileTypeFilter}
                    onChange={(e) => setFileTypeFilter(e.target.value)}
                    placeholder="pdf, md..."
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Filter section</label>
                  <input
                    value={sectionFilter}
                    onChange={(e) => setSectionFilter(e.target.value)}
                    placeholder="heading..."
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                  />
                </div>
              </>
            )}
          </div>
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
            <input type="checkbox" checked={rerankEnabled} onChange={(e) => setRerankEnabled(e.target.checked)} />
            <span>{isFa ? "فعال‌سازی Reranking مرحله دوم" : "Enable 2nd-Stage Reranking"}</span>
          </label>
        </div>

        {compareResults.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {compareResults.map((cmp) => (
              <div key={cmp.label} className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>{cmp.label}</span>
                  <span className="font-mono text-slate-500 tabular-nums">{cmp.retrievalTimeMs} ms</span>
                </div>
                {cmp.results.length === 0 ? (
                  <div className="text-xs text-slate-500 py-4 text-center">No matches</div>
                ) : (
                  cmp.results.map((r) => (
                    <div key={r.chunkId} className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] text-[11px] space-y-1">
                      <div className="flex justify-between font-mono">
                        <span className="text-[#0B4D63] dark:text-[#4BB2CC]">#{r.rank} · {r.documentName}</span>
                        <span className="tabular-nums">{r.finalScore}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 line-clamp-3">{r.content}</p>
                    </div>
                  ))
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-2.5">
            {retrievalLatency !== null && (
              <div className="text-xs text-slate-500 tabular-nums">
                Retrieved {retrieved.length} chunk(s) in {retrievalLatency} ms
              </div>
            )}
            {retrieved.map((r) => (
              <div key={r.chunkId} className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-[#EDF1F5]">
                    Rank #{r.rank} · {r.documentName} (Chunk #{r.chunkIndex}{r.pageNumber ? `, Page ${r.pageNumber}` : ""})
                  </div>
                  <div className="flex gap-3 font-mono text-[11px] tabular-nums">
                    <span>Final: <strong className="text-emerald-500">{r.finalScore}</strong></span>
                    <span>Dense: {r.denseScore}</span>
                    <span>BM25: {r.keywordScore}</span>
                    {r.rerankScore !== null && <span>Rerank: {r.rerankScore}</span>}
                  </div>
                </div>
                <div className="text-[11px] text-[#0B4D63] dark:text-[#4BB2CC] font-mono">{r.selectionReason}</div>
                <p className="text-xs whitespace-pre-wrap text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#14171A] p-3 rounded-lg">
                  {r.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // PROMPT ENGINEERING VIEW
  const activeTemplate = templates.find((t) => t.id === selectedId) || null;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "مهندسی پرامپت (Prompt Engineering)" : "RAG Prompt Engineering"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
            {isFa
              ? "ویرایش System Prompt، قالب کانتکست، دستور ارجاع به منبع، اعتبارسنجی متغیرها و تاریخچه نسخه‌ها."
              : "Design grounded prompts with variable detection ({question}, {context}, {chat_history}, {source_documents}) & version history."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedId}
            onChange={(e) => {
              const found = templates.find((t) => t.id === e.target.value);
              if (found) selectTemplate(found);
            }}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] text-xs font-medium"
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} (v{t.version})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => handleSavePrompt(true)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            {isFa ? "ذخیره نسخه جدید" : "Save as New"}
          </button>
          <button
            type="button"
            onClick={() => handleSavePrompt(false)}
            className="px-3.5 py-1.5 rounded-lg bg-[#0E5A72] text-white text-xs font-medium flex items-center gap-1"
          >
            <Save className="w-3.5 h-3.5" />
            {isFa ? "ذخیره تغییرات" : "Save"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Template Name</label>
            <input
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">System Prompt (Grounded Instructions)</label>
            <textarea
              rows={5}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              User Prompt Template (Variables: {"{question}"}, {"{context}"}, {"{chat_history}"}, {"{source_documents}"})
            </label>
            <textarea
              rows={5}
              value={userTemplate}
              onChange={(e) => setUserTemplate(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Context Chunk Template</label>
              <textarea
                rows={3}
                value={contextTemplate}
                onChange={(e) => setContextTemplate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Citation & Fallback Behavior</label>
              <textarea
                rows={3}
                value={fallbackBehavior}
                onChange={(e) => setFallbackBehavior(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleValidatePrompt}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium flex items-center gap-1"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              {isFa ? "بررسی نحو و متغیرها" : "Validate Syntax & Vars"}
            </button>
            {activeTemplate && !activeTemplate.is_default && (
              <button
                type="button"
                onClick={async () => {
                  await fetch(`/api/rag/prompts/${encodeURIComponent(activeTemplate.id)}`, { method: "DELETE" });
                  loadPrompts();
                }}
                className="px-3 py-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 text-xs font-medium flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            )}
          </div>

          {validationInfo && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] text-xs space-y-1">
              <div className="font-semibold">
                {validationInfo.valid ? "Valid Syntax" : "Validation Errors"} · Variables:{" "}
                <span className="font-mono text-[#0B4D63] dark:text-[#4BB2CC]">{validationInfo.detectedVariables.join(", ") || "none"}</span>
              </div>
              {validationInfo.warnings.map((w, i) => (
                <div key={i} className="text-amber-500">{w}</div>
              ))}
              {validationInfo.errors.map((e, i) => (
                <div key={i} className="text-rose-500">{e}</div>
              ))}
            </div>
          )}
        </div>

        {/* Live Test & Version History */}
        <div className="space-y-4">
          <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <Sparkles className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
              <span>{isFa ? "آزمایش زنده پرامپت" : "Test Prompt Execution"}</span>
            </div>
            <input
              value={testQuestion}
              onChange={(e) => setTestQuestion(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
            />
            <button
              type="button"
              onClick={handleTestPrompt}
              className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              {isFa ? "اجرای آزمایشی" : "Run Preview & Test"}
            </button>
            {testOutput && (
              <div className="space-y-2 text-xs">
                <div className="text-[11px] text-slate-500">Retrieved chunks: {testOutput.retrievedCount}</div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] max-h-44 overflow-y-auto whitespace-pre-wrap">
                  {testOutput.answer}
                </div>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <History className="w-4 h-4 text-slate-500" />
              <span>{isFa ? "تاریخچه نسخه‌ها" : "Version History"}</span>
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-[#2E3640] text-xs">
              {(activeTemplate?.versions || [])
                .slice()
                .reverse()
                .map((v) => (
                  <div key={v.version} className="py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-mono font-semibold">v{v.version}</div>
                      <div className="text-[10px] text-slate-500">{new Date(v.saved_at).toLocaleString()}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRestoreVersion(v.version)}
                      className="px-2 py-1 rounded border border-slate-200 dark:border-[#343E49] text-[11px] hover:bg-slate-100 dark:hover:bg-white/5"
                    >
                      {isFa ? "بازیابی" : "Restore"}
                    </button>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
