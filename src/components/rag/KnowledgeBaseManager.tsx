import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  Copy,
  Database,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  KnowledgeBase,
  Language,
  RAGChunkingStrategy,
  RAGEmbeddingProvider,
  RAGVectorDBType,
} from "../../types.ts";

interface KnowledgeBaseManagerProps {
  knowledgeBases: KnowledgeBase[];
  activeKbId: string | null;
  projectId: string;
  language: Language;
  advancedMode: boolean;
  onSelectKb: (id: string) => void;
  onRefresh: () => Promise<void>;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

export const KnowledgeBaseManager: React.FC<KnowledgeBaseManagerProps> = ({
  knowledgeBases,
  activeKbId,
  projectId,
  language,
  advancedMode,
  onSelectKb,
  onRefresh,
  onNotify,
}) => {
  const isFa = language === "fa";
  const importRef = useRef<HTMLInputElement | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingKb, setEditingKb] = useState<KnowledgeBase | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [chunkStrategy, setChunkStrategy] = useState<RAGChunkingStrategy>("recursive");
  const [chunkSize, setChunkSize] = useState(512);
  const [chunkOverlap, setChunkOverlap] = useState(64);
  const [embeddingProvider, setEmbeddingProvider] = useState<RAGEmbeddingProvider>("local_multilingual");
  const [embeddingModel, setEmbeddingModel] = useState("local-multilingual-v1");
  const [embeddingDimensions, setEmbeddingDimensions] = useState(384);
  const [vectorDbType, setVectorDbType] = useState<RAGVectorDBType>("faiss_local");
  const [busyId, setBusyId] = useState<string | null>(null);

  const openCreate = () => {
    setEditingKb(null);
    setName("");
    setDescription("");
    setChunkStrategy("recursive");
    setChunkSize(512);
    setChunkOverlap(64);
    setEmbeddingProvider("local_multilingual");
    setEmbeddingModel("local-multilingual-v1");
    setEmbeddingDimensions(384);
    setVectorDbType("faiss_local");
    setFormOpen(true);
  };

  const openEdit = (kb: KnowledgeBase) => {
    setEditingKb(kb);
    setName(kb.name);
    setDescription(kb.description);
    setChunkStrategy(kb.chunking_strategy);
    setChunkSize(kb.chunk_size);
    setChunkOverlap(kb.chunk_overlap);
    setEmbeddingProvider(kb.embedding_provider);
    setEmbeddingModel(kb.embedding_model);
    setEmbeddingDimensions(kb.embedding_dimensions);
    setVectorDbType(kb.vector_db_type);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const payload = {
      project_id: projectId,
      name: name.trim(),
      description: description.trim(),
      chunking_strategy: chunkStrategy,
      chunk_size: chunkSize,
      chunk_overlap: chunkOverlap,
      embedding_provider: embeddingProvider,
      embedding_model: embeddingModel,
      embedding_dimensions: embeddingDimensions,
      vector_db_type: vectorDbType,
    };

    if (editingKb) {
      const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(editingKb.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const updated = (await res.json()) as KnowledgeBase;
        onSelectKb(updated.id);
        onNotify(
          isFa ? "پایگاه دانش ویرایش شد" : "Knowledge Base Updated",
          !updated.index_compatible
            ? isFa
              ? "مدل Embedding تغییر کرد؛ لطفاً ایندکس را بازسازی کنید."
              : "Embedding model changed; rebuild index to restore vector compatibility."
            : updated.name,
          updated.index_compatible ? "success" : "warning"
        );
      }
    } else {
      const res = await fetch("/api/rag/knowledge-bases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const created = (await res.json()) as KnowledgeBase;
        onSelectKb(created.id);
        onNotify(isFa ? "پایگاه دانش ساخته شد" : "Knowledge Base Created", created.name, "success");
      }
    }
    setFormOpen(false);
    await onRefresh();
  };

  const handleRebuild = async (kbId: string) => {
    setBusyId(kbId);
    try {
      const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(kbId)}/rebuild`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sync: true }),
      });
      if (res.ok) {
        const d = (await res.json()) as { documents: number; chunks: number };
        onNotify(isFa ? "ایندکس بازسازی شد" : "Index Rebuilt", `${d.documents} docs · ${d.chunks} chunks indexed`, "success");
        await onRefresh();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleClear = async (kbId: string) => {
    const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(kbId)}/clear`, { method: "POST" });
    if (res.ok) {
      onNotify(isFa ? "ایندکس پاک شد" : "Index Cleared", "Removed chunks and vector index.", "info");
      await onRefresh();
    }
  };

  const handleDuplicate = async (kbId: string) => {
    const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(kbId)}/duplicate`, { method: "POST" });
    if (res.ok) {
      onNotify(isFa ? "پایگاه دانش کپی شد" : "Knowledge Base Duplicated", "Created isolated configuration copy.", "success");
      await onRefresh();
    }
  };

  const handleDelete = async (kbId: string) => {
    const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(kbId)}`, { method: "DELETE" });
    if (res.ok) {
      onNotify(isFa ? "پایگاه دانش حذف شد" : "Knowledge Base Deleted", "Removed isolated KB and files.", "info");
      await onRefresh();
    }
  };

  const handleExport = async (kb: KnowledgeBase) => {
    const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(kb.id)}/export`);
    if (!res.ok) return;
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${kb.name.replace(/\s+/g, "_")}_kb_config.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text());
      const res = await fetch("/api/rag/knowledge-bases/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project_id: projectId, payload }),
      });
      if (res.ok) {
        onNotify(isFa ? "تنظیمات وارد شد" : "KB Config Imported", file.name, "success");
        await onRefresh();
      } else {
        const err = (await res.json()) as { error?: string };
        onNotify("Import Error", err.error || "Invalid KB config file", "error");
      }
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "مدیریت پایگاه‌های دانش (Knowledge Bases)" : "Knowledge Base Manager"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
            {isFa
              ? "هر پایگاه دانش دارای اسناد، قطعات، مدل Embedding و ایندکس برداری کاملاً ایزوله است."
              : "Isolated knowledge domains with independent chunking, embedding models, and vector indexes."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input ref={importRef} type="file" accept=".json" onChange={handleImportFile} className="hidden" />
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5] hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            {isFa ? "ورود تنظیمات" : "Import Config"}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="px-3.5 py-1.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            {isFa ? "ایجاد پایگاه دانش" : "Create Knowledge Base"}
          </button>
        </div>
      </div>

      {formOpen && (
        <form onSubmit={handleSubmit} className="bg-white dark:bg-[#1B2026] border border-[#14728F]/40 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {editingKb ? (isFa ? "ویرایش پایگاه دانش" : "Edit Knowledge Base") : isFa ? "پایگاه دانش جدید" : "New Knowledge Base"}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">{isFa ? "نام" : "Name"}</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Company Policy Docs"
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
                {isFa ? "روش قطعه‌بندی" : "Chunking Strategy"}
              </label>
              <select
                value={chunkStrategy}
                onChange={(e) => setChunkStrategy(e.target.value as RAGChunkingStrategy)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
              >
                <option value="recursive">Recursive Character</option>
                <option value="fixed">Fixed-Size</option>
                <option value="paragraph">Paragraph-Based</option>
                <option value="sentence">Sentence-Based</option>
                <option value="markdown_heading">Markdown Heading</option>
                <option value="structure_aware">Document Structure-Aware</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
                {isFa ? "موتور پایگاه برداری" : "Vector Database"}
              </label>
              <select
                value={vectorDbType}
                onChange={(e) => setVectorDbType(e.target.value as RAGVectorDBType)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
              >
                <option value="faiss_local">FAISS (Local Persistent)</option>
                <option value="chroma_local">ChromaDB (Local Persistent)</option>
                <option value="sqlite_meta_vectors">SQLite Metadata + External Vectors</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
                {isFa ? "ارائه‌دهنده Embedding" : "Embedding Provider"}
              </label>
              <select
                value={embeddingProvider}
                onChange={(e) => {
                  const p = e.target.value as RAGEmbeddingProvider;
                  setEmbeddingProvider(p);
                  if (p === "local_multilingual") {
                    setEmbeddingModel("local-multilingual-v1");
                    setEmbeddingDimensions(384);
                  } else if (p === "gemini") {
                    setEmbeddingModel("gemini-embedding-2");
                    setEmbeddingDimensions(768);
                  } else if (p === "ollama") {
                    setEmbeddingModel("nomic-embed-text");
                    setEmbeddingDimensions(768);
                  } else if (p === "sentence_transformers") {
                    setEmbeddingModel("BAAI/bge-small-en-v1.5");
                    setEmbeddingDimensions(384);
                  } else {
                    setEmbeddingModel("text-embedding-3-small");
                    setEmbeddingDimensions(1536);
                  }
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
              >
                <option value="local_multilingual">Local Multilingual (EN + FA, Offline)</option>
                <option value="gemini">Gemini Embeddings (gemini-embedding-2)</option>
                <option value="sentence_transformers">Sentence Transformers (Python FastAPI)</option>
                <option value="ollama">Ollama Embeddings</option>
                <option value="openai_compatible">OpenAI-Compatible Embeddings</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
                {isFa ? "مدل Embedding" : "Embedding Model"}
              </label>
              <input
                value={embeddingModel}
                onChange={(e) => setEmbeddingModel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm font-mono"
              />
            </div>

            {advancedMode && (
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Size</label>
                  <input
                    type="number"
                    min={80}
                    max={4000}
                    value={chunkSize}
                    onChange={(e) => setChunkSize(Number(e.target.value))}
                    className="w-full px-2 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Overlap</label>
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={chunkOverlap}
                    onChange={(e) => setChunkOverlap(Number(e.target.value))}
                    className="w-full px-2 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 mb-1">Dims</label>
                  <input
                    type="number"
                    min={64}
                    max={2048}
                    value={embeddingDimensions}
                    onChange={(e) => setEmbeddingDimensions(Number(e.target.value))}
                    className="w-full px-2 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
              {isFa ? "توضیحات" : "Description"}
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium"
            >
              {isFa ? "انصراف" : "Cancel"}
            </button>
            <button type="submit" className="px-4 py-1.5 rounded-lg bg-[#0E5A72] text-white text-xs font-medium">
              {isFa ? "ذخیره" : "Save Knowledge Base"}
            </button>
          </div>
        </form>
      )}

      {knowledgeBases.length === 0 ? (
        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-10 text-center space-y-3">
          <Database className="w-8 h-8 text-[#0B4D63] dark:text-[#4BB2CC] mx-auto" />
          <div className="text-sm font-semibold">{isFa ? "هیچ پایگاه دانشی وجود ندارد" : "No Knowledge Bases Created"}</div>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0]">
            {isFa
              ? "برای شروع مدیریت اسناد و جستجوی معنایی، اولین پایگاه دانش خود را بسازید."
              : "Create your first isolated Knowledge Base to ingest documents and build a vector index."}
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="px-4 py-2 rounded-lg bg-[#0E5A72] text-white text-xs font-medium"
          >
            {isFa ? "ساخت اولین پایگاه دانش" : "Create First Knowledge Base"}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {knowledgeBases.map((kb) => {
            const isActive = kb.id === activeKbId;
            return (
              <div
                key={kb.id}
                onClick={() => onSelectKb(kb.id)}
                className={`cursor-pointer bg-white dark:bg-[#1B2026] border rounded-xl p-4 space-y-3 transition-colors ${
                  isActive ? "border-[#14728F] ring-1 ring-[#14728F]/30" : "border-slate-200 dark:border-[#2E3640] hover:border-slate-300 dark:hover:border-slate-700"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">{kb.name}</span>
                      {isActive && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#0E5A72]/15 text-[#0B4D63] dark:text-[#4BB2CC]">
                          {isFa ? "فعال" : "ACTIVE"}
                        </span>
                      )}
                    </div>
                    {kb.description && <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">{kb.description}</p>}
                  </div>
                  <span
                    className={`text-[11px] font-medium px-2 py-0.5 rounded ${
                      !kb.index_compatible || kb.index_status === "incompatible"
                        ? "bg-amber-500/15 text-amber-500"
                        : kb.index_status === "ready"
                        ? "bg-emerald-500/15 text-emerald-500"
                        : kb.index_status === "error"
                        ? "bg-rose-500/15 text-rose-500"
                        : "bg-slate-500/15 text-slate-500"
                    }`}
                  >
                    {kb.index_status}
                  </span>
                </div>

                {!kb.index_compatible && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-600 dark:text-amber-400">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {isFa
                        ? "تغییر مدل Embedding باعث ناسازگاری ایندکس شده است. دکمه بازسازی ایندکس را بزنید."
                        : "Vector index is incompatible with updated embedding config. Rebuild index to query safely."}
                    </span>
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 dark:bg-[#14171A] rounded-lg p-2.5 tabular-nums">
                  <div>
                    <div className="text-[10px] text-slate-500">{isFa ? "اسناد" : "Documents"}</div>
                    <div className="font-semibold">{kb.document_count ?? 0}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">{isFa ? "قطعات" : "Chunks"}</div>
                    <div className="font-semibold">{kb.chunk_count ?? 0}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">{isFa ? "بردارها" : "Vectors"}</div>
                    <div className="font-semibold">{kb.vector_count ?? 0}</div>
                  </div>
                </div>

                <div className="text-[11px] text-slate-500 dark:text-[#98A4B0] font-mono flex flex-wrap gap-x-3 gap-y-1">
                  <span>{kb.chunking_strategy} ({kb.chunk_size}/{kb.chunk_overlap})</span>
                  <span>{kb.embedding_provider}: {kb.embedding_model} ({kb.embedding_dimensions}d)</span>
                  <span>{kb.vector_db_type}</span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-[#2E3640]/70" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === kb.id}
                      onClick={() => handleRebuild(kb.id)}
                      className="px-2.5 py-1 rounded-md bg-[#0E5A72]/10 hover:bg-[#0E5A72]/20 text-[#0B4D63] dark:text-[#4BB2CC] text-xs font-medium flex items-center gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${busyId === kb.id ? "animate-spin" : ""}`} />
                      {isFa ? "بازسازی ایندکس" : "Rebuild Index"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleClear(kb.id)}
                      className="px-2 py-1 rounded-md border border-slate-200 dark:border-[#343E49] text-xs text-slate-600 dark:text-[#98A4B0] hover:bg-slate-100 dark:hover:bg-white/5"
                    >
                      {isFa ? "پاک کردن ایندکس" : "Clear Index"}
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => openEdit(kb)} title={isFa ? "ویرایش" : "Edit"} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => handleDuplicate(kb.id)} title={isFa ? "کپی" : "Duplicate"} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => handleExport(kb)} title={isFa ? "خروجی" : "Export"} className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5">
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => handleDelete(kb.id)} title={isFa ? "حذف" : "Delete"} className="p-1.5 rounded-md text-rose-500 hover:bg-rose-500/10">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
