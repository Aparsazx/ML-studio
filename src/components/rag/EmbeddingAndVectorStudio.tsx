import React, { useEffect, useState } from "react";
import { AlertTriangle, Cpu, Database, Download, Play, RefreshCw, Save } from "lucide-react";
import type {
  KnowledgeBase,
  Language,
  RAGEmbeddingProvider,
  RAGVectorDBType,
  VectorIndexInfo,
} from "../../types.ts";

interface EmbeddingAndVectorStudioProps {
  mode: "embeddings" | "vector_db";
  knowledgeBases: KnowledgeBase[];
  activeKbId: string | null;
  language: Language;
  onSelectKb: (id: string) => void;
  onRefreshGlobal: () => Promise<void>;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

export const EmbeddingAndVectorStudio: React.FC<EmbeddingAndVectorStudioProps> = ({
  mode,
  knowledgeBases,
  activeKbId,
  language,
  onSelectKb,
  onRefreshGlobal,
  onNotify,
}) => {
  const isFa = language === "fa";
  const activeKb = knowledgeBases.find((k) => k.id === activeKbId) || null;

  // Embedding Studio state
  const [provider, setProvider] = useState<RAGEmbeddingProvider>("local_multilingual");
  const [modelName, setModelName] = useState("local-multilingual-v1");
  const [dimensions, setDimensions] = useState(384);
  const [device, setDevice] = useState<"auto" | "cpu" | "cuda">("auto");
  const [textA, setTextA] = useState("How does hybrid search combine dense vectors and BM25?");
  const [textB, setTextB] = useState("جستجوی ترکیبی بردارهای معنایی را با تطابق کلیدواژه ترکیب می‌کند.");
  const [testResults, setTestResults] = useState<
    {
      provider: string;
      modelName: string;
      dimensions: number;
      device: string;
      elapsedMs: number;
      cosineSimilarity: number;
      sampleVectorPreview: number[];
    }[]
  >([]);
  const [testing, setTesting] = useState(false);

  // Vector Database state
  const [vectorDbType, setVectorDbType] = useState<RAGVectorDBType>("faiss_local");
  const [indexInfo, setIndexInfo] = useState<VectorIndexInfo | null>(null);
  const [vectors, setVectors] = useState<
    { chunkId: string; documentId: string; documentName: string; fileType: string; chunkIndex: number; pageNumber: number | null; section: string; dimensions: number; preview: number[] }[]
  >([]);
  const [filterFileType, setFilterFileType] = useState("");
  const [rebuilding, setRebuilding] = useState(false);

  useEffect(() => {
    if (!activeKb) return;
    setProvider(activeKb.embedding_provider);
    setModelName(activeKb.embedding_model);
    setDimensions(activeKb.embedding_dimensions);
    setVectorDbType(activeKb.vector_db_type);
  }, [activeKb?.id]);

  const loadVectors = async () => {
    if (!activeKbId) return;
    const qs = new URLSearchParams();
    if (filterFileType.trim()) qs.set("file_type", filterFileType.trim());
    const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKbId)}/vectors?${qs.toString()}`);
    if (res.ok) {
      const d = await res.json();
      setIndexInfo(d.index);
      setVectors(d.vectors || []);
    }
  };

  useEffect(() => {
    if (mode === "vector_db") loadVectors();
  }, [mode, activeKbId, filterFileType]);

  const handleTestEmbedding = async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/rag/embeddings/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ textA, textB, provider, modelName, dimensions, device }),
      });
      const d = await res.json();
      if (!res.ok) {
        onNotify("Embedding Test Failed", d.error || "Failed", "error");
      } else {
        setTestResults((prev) => [d, ...prev].slice(0, 6));
      }
    } finally {
      setTesting(false);
    }
  };

  const handleApplyEmbeddingToKb = async () => {
    if (!activeKb) return;
    const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKb.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        embedding_provider: provider,
        embedding_model: modelName,
        embedding_dimensions: dimensions,
        vector_db_type: vectorDbType,
      }),
    });
    if (res.ok) {
      const updated = (await res.json()) as KnowledgeBase;
      await onRefreshGlobal();
      onNotify(
        isFa ? "تنظیمات Embedding ذخیره شد" : "Embedding Config Updated",
        !updated.index_compatible
          ? isFa
            ? "ایندکس قبلی ناسازگار است — حتماً ایندکس را بازسازی کنید."
            : "Index marked incompatible with new embedding space. Rebuild index now."
          : "Applied to Knowledge Base.",
        updated.index_compatible ? "success" : "warning"
      );
    }
  };

  const handleRebuildIndex = async () => {
    if (!activeKbId) return;
    setRebuilding(true);
    try {
      const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKbId)}/rebuild`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sync: true }),
      });
      if (res.ok) {
        await onRefreshGlobal();
        await loadVectors();
        onNotify(isFa ? "ایندکس برداری ساخته شد" : "Vector Index Rebuilt", "All vectors synchronized cleanly.", "success");
      }
    } finally {
      setRebuilding(false);
    }
  };

  const handleExportVectors = async () => {
    if (!activeKbId) return;
    const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKbId)}/vectors/export`);
    if (!res.ok) {
      onNotify("Export Failed", "No vector index found on disk.", "warning");
      return;
    }
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeKbId}_vector_index.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (mode === "embeddings") {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
              {isFa ? "استودیو Embedding" : "Embedding Studio"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
              {isFa
                ? "انتخاب مدل بردارساز (چندزبانه فارسی/انگلیسی، Gemini، Ollama، SentenceTransformers) و مقایسه سرعت و شباهت."
                : "Configure embedding providers, test bilingual English/Persian vectors, and enforce index compatibility."}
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

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Provider</label>
                <select
                  value={provider}
                  onChange={(e) => {
                    const p = e.target.value as RAGEmbeddingProvider;
                    setProvider(p);
                    if (p === "local_multilingual") {
                      setModelName("local-multilingual-v1");
                      setDimensions(384);
                    } else if (p === "gemini") {
                      setModelName("gemini-embedding-2");
                      setDimensions(768);
                    } else if (p === "sentence_transformers") {
                      setModelName("BAAI/bge-small-en-v1.5");
                      setDimensions(384);
                    } else if (p === "ollama") {
                      setModelName("nomic-embed-text");
                      setDimensions(768);
                    } else {
                      setModelName("text-embedding-3-small");
                      setDimensions(1536);
                    }
                  }}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
                >
                  <option value="local_multilingual">Local Multilingual (EN + FA Offline)</option>
                  <option value="gemini">Google Gemini (gemini-embedding-2)</option>
                  <option value="sentence_transformers">Sentence Transformers (Python)</option>
                  <option value="ollama">Ollama Local Embeddings</option>
                  <option value="openai_compatible">OpenAI-Compatible Embeddings</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Model Name</label>
                <input
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Vector Dimensions</label>
                <input
                  type="number"
                  min={64}
                  max={2048}
                  value={dimensions}
                  onChange={(e) => setDimensions(Number(e.target.value))}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Compute Device</label>
                <select
                  value={device}
                  onChange={(e) => setDevice(e.target.value as "auto" | "cpu" | "cuda")}
                  className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
                >
                  <option value="auto">Auto (CUDA if available, else CPU)</option>
                  <option value="cpu">CPU</option>
                  <option value="cuda">CUDA GPU</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#2E3640]">
              <label className="block text-xs font-medium text-slate-500">{isFa ? "متن اول (تست شباهت)" : "Sample Text A"}</label>
              <input
                value={textA}
                onChange={(e) => setTextA(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
              />
              <label className="block text-xs font-medium text-slate-500">{isFa ? "متن دوم (تست شباهت)" : "Sample Text B"}</label>
              <input
                value={textB}
                onChange={(e) => setTextB(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={testing}
                onClick={handleTestEmbedding}
                className="flex-1 py-2 px-3 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                {testing ? "Embedding..." : isFa ? "اجرای تست و مقایسه" : "Run Embedding Benchmark"}
              </button>
              {activeKb && (
                <button
                  type="button"
                  onClick={handleApplyEmbeddingToKb}
                  className="py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  {isFa ? "اعمال به پایگاه دانش" : "Save to KB"}
                </button>
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Cpu className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
              <span>{isFa ? "نتایج مقایسه مدل‌های Embedding" : "Embedding Benchmark & Comparison"}</span>
            </div>
            {testResults.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                {isFa ? "یک مدل را اجرا کنید تا ابعاد، زمان تولید و شباهت کسینوسی مقایسه شوند." : "Run a test to inspect actual vector dimensions, latency, and cosine similarity."}
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[360px] overflow-y-auto">
                {testResults.map((r, i) => (
                  <div key={i} className="bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] rounded-lg p-3 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-[#0B4D63] dark:text-[#4BB2CC]">{r.provider}:{r.modelName}</span>
                      <span className="font-mono tabular-nums text-emerald-500">cos={r.cosineSimilarity}</span>
                    </div>
                    <div className="flex gap-4 text-[11px] text-slate-500 tabular-nums">
                      <span>Dims: {r.dimensions}</span>
                      <span>Device: {r.device}</span>
                      <span>Time: {r.elapsedMs} ms</span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-400 truncate">
                      [{r.sampleVectorPreview.join(", ")}, ...]
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // VECTOR DATABASE VIEW
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "پایگاه داده برداری (Vector Database)" : "Vector Database Inspector"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
            {isFa
              ? "بازرسی بردارهای ذخیره‌شده خارج از SQLite، فیلتر متادیتا، بازسازی و خروجی ایندکس."
              : "Inspect isolated per-KB vector indexes stored on disk, filter metadata, rebuild, or export."}
          </p>
        </div>
        <div className="flex items-center gap-2">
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
          <button
            type="button"
            disabled={rebuilding || !activeKbId}
            onClick={handleRebuildIndex}
            className="px-3 py-1.5 rounded-lg bg-[#0E5A72] text-white text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${rebuilding ? "animate-spin" : ""}`} />
            {isFa ? "بازسازی ایندکس" : "Rebuild Index"}
          </button>
          <button
            type="button"
            onClick={handleExportVectors}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {isFa ? "خروجی" : "Export"}
          </button>
        </div>
      </div>

      {activeKb && !activeKb.index_compatible && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-500">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {isFa
              ? "ایندکس فعلی با مدل Embedding پایگاه دانش ناسازگار است. روی «بازسازی ایندکس» کلیک کنید."
              : "Stored vectors do not match the current embedding configuration. Click 'Rebuild Index' before running dense queries."}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500">Backend</div>
          <div className="text-sm font-mono font-semibold mt-1">{indexInfo?.backend_type || activeKb?.vector_db_type || "-"}</div>
        </div>
        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500">Embedding Model</div>
          <div className="text-sm font-mono font-semibold mt-1 truncate">{indexInfo?.embedding_model || activeKb?.embedding_model || "-"}</div>
        </div>
        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500">Dimensions</div>
          <div className="text-sm font-mono font-semibold mt-1 tabular-nums">{indexInfo?.dimensions || activeKb?.embedding_dimensions || 0}</div>
        </div>
        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3.5">
          <div className="text-[11px] text-slate-500">Stored Vectors</div>
          <div className="text-sm font-mono font-semibold mt-1 tabular-nums">{indexInfo?.vector_count ?? 0}</div>
        </div>
      </div>

      <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#2E3640] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Database className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
            <span>{isFa ? "بردارهای ذخیره‌شده" : "Indexed Vector Records"}</span>
          </div>
          <input
            value={filterFileType}
            onChange={(e) => setFilterFileType(e.target.value)}
            placeholder={isFa ? "فیلتر نوع فایل (مثلاً md, pdf)..." : "Filter by file_type (e.g. md, pdf)..."}
            className="px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
          />
        </div>
        {vectors.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            {isFa ? "برداری یافت نشد." : "No vectors stored for this Knowledge Base filter."}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[420px]">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#222830] text-slate-500 border-b border-slate-200 dark:border-[#2E3640] sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">Chunk ID</th>
                  <th className="px-3 py-2 text-start font-medium">Document</th>
                  <th className="px-3 py-2 text-start font-medium">Type</th>
                  <th className="px-3 py-2 text-end font-medium">Chunk #</th>
                  <th className="px-3 py-2 text-end font-medium">Dims</th>
                  <th className="px-3 py-2 text-start font-medium">Vector Slice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]">
                {vectors.map((v) => (
                  <tr key={v.chunkId}>
                    <td className="px-3 py-2 font-mono text-[11px]">{v.chunkId}</td>
                    <td className="px-3 py-2">{v.documentName}</td>
                    <td className="px-3 py-2 font-mono uppercase text-[11px]">{v.fileType}</td>
                    <td className="px-3 py-2 text-end tabular-nums">{v.chunkIndex}</td>
                    <td className="px-3 py-2 text-end tabular-nums">{v.dimensions}</td>
                    <td className="px-3 py-2 font-mono text-[10px] text-slate-500">[{v.preview.join(", ")}, ...]</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
