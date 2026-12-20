import React, { useEffect, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Cpu,
  Plus,
  RefreshCw,
  Save,
  Server,
  Trash2,
  XCircle,
} from "lucide-react";
import type {
  AppSettings,
  LLMProviderConfig,
  Language,
  RAGChunkingStrategy,
  RAGEmbeddingProvider,
  RAGVectorDBType,
} from "../../types.ts";
import { RAG_EDUCATION_TOPICS, getTopicText } from "./ragEducationData.ts";

interface RAGSettingsAndLearnProps {
  settings: AppSettings & Record<string, string>;
  language: Language;
  advancedMode: boolean;
  onToggleAdvanced: (next: boolean) => void;
  onSaveSettings: (updates: Record<string, string>) => Promise<void>;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

export const RAGSettingsAndLearn: React.FC<RAGSettingsAndLearnProps> = ({
  settings,
  language,
  advancedMode,
  onToggleAdvanced,
  onSaveSettings,
  onNotify,
}) => {
  const isFa = language === "fa";
  const [subTab, setSubTab] = useState<"config" | "learn">("config");

  // Default RAG preferences persisted in settings table
  const [chunkStrategy, setChunkStrategy] = useState<RAGChunkingStrategy>(
    (settings.rag_default_chunk_strategy as RAGChunkingStrategy) || "recursive"
  );
  const [chunkSize, setChunkSize] = useState(settings.rag_default_chunk_size || "512");
  const [chunkOverlap, setChunkOverlap] = useState(settings.rag_default_chunk_overlap || "64");
  const [embeddingProvider, setEmbeddingProvider] = useState<RAGEmbeddingProvider>(
    (settings.rag_default_embedding_provider as RAGEmbeddingProvider) || "local_multilingual"
  );
  const [embeddingModel, setEmbeddingModel] = useState(settings.rag_default_embedding_model || "local-multilingual-v1");
  const [vectorDb, setVectorDb] = useState<RAGVectorDBType>(
    (settings.rag_default_vector_db as RAGVectorDBType) || "faiss_local"
  );
  const [topK, setTopK] = useState(settings.rag_default_top_k || "5");
  const [threshold, setThreshold] = useState(settings.rag_default_threshold || "0.15");

  // Capabilities & Providers
  const [capabilities, setCapabilities] = useState<{
    pythonAvailable: boolean;
    pythonDevice: string;
    pythonCapabilities?: Record<string, boolean>;
    geminiConfigured: boolean;
    storageRoot: string;
  } | null>(null);
  const [providers, setProviders] = useState<LLMProviderConfig[]>([]);
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [providerTestResult, setProviderTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Add provider form (strictly URL & model name, no API keys)
  const [newProvName, setNewProvName] = useState("");
  const [newProvType, setNewProvType] = useState<"ollama" | "openai_compatible">("ollama");
  const [newProvUrl, setNewProvUrl] = useState("http://localhost:11434");
  const [newProvModel, setNewProvModel] = useState("llama3.1");

  const [selectedTopicId, setSelectedTopicId] = useState(RAG_EDUCATION_TOPICS[0].id);

  const loadRuntimeInfo = async () => {
    const [capRes, provRes, olRes] = await Promise.all([
      fetch("/api/rag/capabilities"),
      fetch("/api/rag/providers"),
      fetch(`/api/rag/ollama/models?base_url=${encodeURIComponent(settings.ollama_url || "http://localhost:11434")}`),
    ]);
    if (capRes.ok) setCapabilities(await capRes.json());
    if (provRes.ok) setProviders(await provRes.json());
    if (olRes.ok) {
      const d = (await olRes.json()) as { models?: string[] };
      setOllamaModels(d.models || []);
    }
  };

  useEffect(() => {
    loadRuntimeInfo();
  }, []);

  const handleSaveDefaults = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveSettings({
      rag_default_chunk_strategy: chunkStrategy,
      rag_default_chunk_size: chunkSize,
      rag_default_chunk_overlap: chunkOverlap,
      rag_default_embedding_provider: embeddingProvider,
      rag_default_embedding_model: embeddingModel,
      rag_default_vector_db: vectorDb,
      rag_default_top_k: topK,
      rag_default_threshold: threshold,
    });
    onNotify(isFa ? "تنظیمات RAG ذخیره شد" : "RAG Settings Saved", "Updated default RAG configuration.", "success");
  };

  const handleTestProvider = async (providerType: string, baseUrl: string) => {
    const res = await fetch("/api/rag/providers/test", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider_type: providerType, base_url: baseUrl }),
    });
    const d = (await res.json()) as { ok: boolean; message: string };
    setProviderTestResult(d);
  };

  const handleAddProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProvName.trim() || !newProvUrl.trim() || !newProvModel.trim()) return;
    const res = await fetch("/api/rag/providers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newProvName.trim(),
        provider_type: newProvType,
        base_url: newProvUrl.trim(),
        default_model: newProvModel.trim(),
      }),
    });
    if (res.ok) {
      setNewProvName("");
      await loadRuntimeInfo();
      onNotify(isFa ? "ارائه‌دهنده اضافه شد" : "Provider Added", newProvName.trim(), "success");
    }
  };

  const selectedTopic = RAG_EDUCATION_TOPICS.find((t) => t.id === selectedTopicId) || RAG_EDUCATION_TOPICS[0];
  const topicText = getTopicText(selectedTopic, language);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "تنظیمات RAG و بخش آموزشی" : "RAG Settings & Educational Mode"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
            {isFa
              ? "پیکربندی پیش‌فرض‌های RAG، ارائه‌دهندگان مدل زبانی، وضعیت سرویس پایتون و آموزش مفاهیم کلیدی RAG."
              : "Configure RAG defaults, local/cloud providers, Python backend capabilities, and interactive RAG concepts."}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab("config")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
              subTab === "config"
                ? "bg-[#0E5A72] text-white"
                : "border border-slate-200 dark:border-[#343E49] text-slate-600 dark:text-[#98A4B0]"
            }`}
          >
            {isFa ? "تنظیمات و سرویس‌ها" : "Configuration & Providers"}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("learn")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
              subTab === "learn"
                ? "bg-[#0E5A72] text-white"
                : "border border-slate-200 dark:border-[#343E49] text-slate-600 dark:text-[#98A4B0]"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            {isFa ? "حالت آموزشی RAG" : "Educational Mode"}
          </button>
        </div>
      </div>

      {subTab === "config" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Default RAG Config */}
          <form
            onSubmit={handleSaveDefaults}
            className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{isFa ? "تنظیمات پیش‌فرض RAG" : "Default RAG Pipeline Parameters"}</h3>
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={advancedMode}
                  onChange={(e) => onToggleAdvanced(e.target.checked)}
                />
                <span>{isFa ? "حالت پیشرفته (Advanced)" : "Advanced Mode"}</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">{isFa ? "روش قطعه‌بندی" : "Default Chunking"}</label>
                <select
                  value={chunkStrategy}
                  onChange={(e) => setChunkStrategy(e.target.value as RAGChunkingStrategy)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                >
                  <option value="recursive">Recursive Character</option>
                  <option value="fixed">Fixed-Size</option>
                  <option value="paragraph">Paragraph</option>
                  <option value="sentence">Sentence</option>
                  <option value="markdown_heading">Markdown Heading</option>
                  <option value="structure_aware">Structure-Aware</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">{isFa ? "پایگاه برداری پیش‌فرض" : "Default Vector DB"}</label>
                <select
                  value={vectorDb}
                  onChange={(e) => setVectorDb(e.target.value as RAGVectorDBType)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                >
                  <option value="faiss_local">FAISS (Local)</option>
                  <option value="chroma_local">ChromaDB (Local)</option>
                  <option value="sqlite_meta_vectors">SQLite + External Vectors</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Chunk Size</label>
                <input
                  type="number"
                  value={chunkSize}
                  onChange={(e) => setChunkSize(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Chunk Overlap</label>
                <input
                  type="number"
                  value={chunkOverlap}
                  onChange={(e) => setChunkOverlap(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Embedding Provider</label>
                <select
                  value={embeddingProvider}
                  onChange={(e) => setEmbeddingProvider(e.target.value as RAGEmbeddingProvider)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                >
                  <option value="local_multilingual">Local Multilingual (EN+FA)</option>
                  <option value="gemini">Google Gemini</option>
                  <option value="sentence_transformers">SentenceTransformers</option>
                  <option value="ollama">Ollama</option>
                  <option value="openai_compatible">OpenAI-Compatible</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Embedding Model</label>
                <input
                  value={embeddingModel}
                  onChange={(e) => setEmbeddingModel(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Default Top-K</label>
                <input
                  type="number"
                  value={topK}
                  onChange={(e) => setTopK(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Similarity Threshold</label>
                <input
                  type="number"
                  step="0.05"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] tabular-nums"
                />
              </div>
            </div>

            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              {isFa ? "ذخیره تنظیمات RAG" : "Save RAG Defaults"}
            </button>
          </form>

          {/* Runtime Capabilities & LLM Providers */}
          <div className="space-y-4">
            <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold flex items-center gap-1.5">
                  <Cpu className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
                  {isFa ? "قابلیت‌های موتور اجرا" : "Backend Capabilities & Storage"}
                </h3>
                <button
                  type="button"
                  onClick={loadRuntimeInfo}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] hover:bg-slate-100 dark:hover:bg-white/5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
              {capabilities && (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-[#2E3640]">
                    <span className="text-slate-500">Python FastAPI RAG Service</span>
                    <span className="font-mono flex items-center gap-1">
                      {capabilities.pythonAvailable ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-amber-500" />
                      )}
                      {capabilities.pythonAvailable ? `Active (${capabilities.pythonDevice})` : "Standby (Node Engine Active)"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-[#2E3640]">
                    <span className="text-slate-500">Gemini Server Env</span>
                    <span className="font-mono">
                      {capabilities.geminiConfigured ? "Server Key Configured" : "Using Local Extractive Fallback"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-[#2E3640]">
                    <span className="text-slate-500">Local Ollama Models</span>
                    <span className="font-mono tabular-nums">{ollamaModels.length} detected</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate">
                    Storage: {capabilities.storageRoot}
                  </div>
                </div>
              )}
            </div>

            <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold flex items-center gap-1.5">
                <Server className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
                {isFa ? "ارائه‌دهندگان LLM و تست اتصال" : "Configured LLM Providers"}
              </h3>

              <div className="space-y-2">
                {providers.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium truncate">{p.name}</div>
                      <div className="text-[11px] font-mono text-slate-500 truncate">
                        {p.provider_type} · {p.default_model}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleTestProvider(p.provider_type, p.base_url)}
                        className="px-2 py-1 rounded border border-slate-200 dark:border-[#343E49] text-[11px] hover:bg-white dark:hover:bg-white/5"
                      >
                        Test
                      </button>
                      {!p.id.startsWith("prov_") && (
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/rag/providers/${encodeURIComponent(p.id)}`, { method: "DELETE" });
                            await loadRuntimeInfo();
                          }}
                          className="p-1 text-rose-500 hover:bg-rose-500/10 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {providerTestResult && (
                <div
                  className={`p-2.5 rounded-lg text-xs ${
                    providerTestResult.ok
                      ? "bg-emerald-500/10 text-emerald-500"
                      : "bg-amber-500/10 text-amber-500"
                  }`}
                >
                  {providerTestResult.message}
                </div>
              )}

              <form onSubmit={handleAddProvider} className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-[#2E3640] text-xs">
                <input
                  value={newProvName}
                  onChange={(e) => setNewProvName(e.target.value)}
                  placeholder="Provider Name"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                />
                <select
                  value={newProvType}
                  onChange={(e) => setNewProvType(e.target.value as "ollama" | "openai_compatible")}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49]"
                >
                  <option value="ollama">Ollama Local</option>
                  <option value="openai_compatible">OpenAI-Compatible</option>
                </select>
                <input
                  value={newProvUrl}
                  onChange={(e) => setNewProvUrl(e.target.value)}
                  placeholder="Endpoint URL"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
                />
                <div className="flex gap-1.5">
                  <input
                    value={newProvModel}
                    onChange={(e) => setNewProvModel(e.target.value)}
                    placeholder="Default Model"
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] font-mono"
                  />
                  <button type="submit" className="px-2.5 py-1.5 rounded-lg bg-[#0E5A72] text-white">
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : (
        /* Interactive Bilingual Educational Mode */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3 space-y-1.5">
            {RAG_EDUCATION_TOPICS.map((topic) => {
              const title = isFa ? topic.titleFa : topic.titleEn;
              const active = topic.id === selectedTopic.id;
              return (
                <button
                  key={topic.id}
                  type="button"
                  onClick={() => setSelectedTopicId(topic.id)}
                  className={`w-full text-start px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? "bg-[#0E5A72]/15 text-[#0B4D63] dark:text-[#4BB2CC]"
                      : "text-slate-600 dark:text-[#98A4B0] hover:bg-slate-100 dark:hover:bg-white/5"
                  }`}
                >
                  {title}
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-2 bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-[#EDF1F5]">{topicText.title}</h3>
            <div className="p-3.5 rounded-lg bg-[#0E5A72]/10 border border-[#14728F]/20 text-xs text-slate-800 dark:text-slate-200">
              {topicText.summary}
            </div>
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">{topicText.details}</p>
            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] space-y-1">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                {isFa ? "مثال عملی" : "Practical Example"}
              </div>
              <div className="text-xs font-mono text-[#0B4D63] dark:text-[#4BB2CC]">{topicText.example}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
