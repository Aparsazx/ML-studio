import React, { useState } from "react";
import {
  BookOpen,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileText,
  Layers,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { KnowledgeBase, Language, RAGProject, RAGSubSection } from "../../types.ts";

interface RAGDashboardProps {
  stats: {
    totalProjects: number;
    totalKnowledgeBases: number;
    totalDocuments: number;
    totalChunks: number;
    totalEmbeddings: number;
    totalQueries: number;
    avgResponseTimeMs: number;
    retrievalSuccessRate: number;
    lastIndexingOp: { id: string; status: string; completed_at?: string; created_at: string } | null;
    currentEmbeddingModel: string;
    currentLlmProvider: string;
  };
  ragProjects: RAGProject[];
  knowledgeBases: KnowledgeBase[];
  language: Language;
  onNavigateSub: (sub: RAGSubSection) => void;
  onOpenProject: (proj: RAGProject) => void;
  onRefresh: () => Promise<void>;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
  workspaceProjectId: string;
}

export const RAGDashboard: React.FC<RAGDashboardProps> = ({
  stats,
  ragProjects,
  knowledgeBases,
  language,
  onNavigateSub,
  onOpenProject,
  onRefresh,
  onNotify,
  workspaceProjectId,
}) => {
  const isFa = language === "fa";
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [kbId, setKbId] = useState<string>(knowledgeBases[0]?.id || "");
  const [llmProvider, setLlmProvider] = useState<"gemini" | "ollama" | "openai_compatible">("gemini");
  const [llmModel, setLlmModel] = useState("gemini-4-hydrogen");

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (editingId) {
      const res = await fetch(`/api/rag/projects/${encodeURIComponent(editingId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          knowledge_base_id: kbId || null,
          llm_provider: llmProvider,
          llm_model: llmModel,
        }),
      });
      if (res.ok) {
        onNotify(isFa ? "پروژه بروزرسانی شد" : "RAG Project Updated", name.trim(), "success");
      }
    } else {
      const kb = knowledgeBases.find((k) => k.id === kbId);
      const res = await fetch("/api/rag/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace_project_id: workspaceProjectId,
          name: name.trim(),
          description: description.trim(),
          knowledge_base_id: kbId || null,
          embedding_provider: kb?.embedding_provider || "local_multilingual",
          embedding_model: kb?.embedding_model || "local-multilingual-v1",
          llm_provider: llmProvider,
          llm_model: llmModel,
        }),
      });
      if (res.ok) {
        onNotify(isFa ? "پروژه RAG ایجاد شد" : "RAG Project Created", name.trim(), "success");
      }
    }
    setCreating(false);
    setEditingId(null);
    setName("");
    setDescription("");
    await onRefresh();
  };

  const handleDuplicate = async (id: string) => {
    const res = await fetch(`/api/rag/projects/${encodeURIComponent(id)}/duplicate`, { method: "POST" });
    if (res.ok) {
      await onRefresh();
      onNotify(isFa ? "کپی ایجاد شد" : "Project Duplicated", "Created a duplicate RAG project.", "info");
    }
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/rag/projects/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      await onRefresh();
      onNotify(isFa ? "حذف شد" : "Project Deleted", "Removed RAG project.", "info");
    }
  };

  const handleExport = async (proj: RAGProject) => {
    const res = await fetch(`/api/rag/projects/${encodeURIComponent(proj.id)}/export`);
    if (!res.ok) return;
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${proj.name.replace(/\s+/g, "_")}_rag_project.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statItems = [
    { label: isFa ? "پروژه‌های RAG" : "RAG Projects", value: stats.totalProjects },
    { label: isFa ? "پایگاه‌های دانش" : "Knowledge Bases", value: stats.totalKnowledgeBases },
    { label: isFa ? "اسناد نمایه‌شده" : "Indexed Documents", value: stats.totalDocuments },
    { label: isFa ? "قطعات متن (Chunks)" : "Document Chunks", value: stats.totalChunks },
    { label: isFa ? "بردارهای Embedding" : "Stored Embeddings", value: stats.totalEmbeddings },
    { label: isFa ? "کل پرسش‌ها" : "Total Queries", value: stats.totalQueries },
    { label: isFa ? "میانگین زمان پاسخ" : "Avg Response Time", value: `${stats.avgResponseTimeMs} ms` },
    { label: isFa ? "نرخ موفقیت بازیابی" : "Retrieval Success Rate", value: `${stats.retrievalSuccessRate}%` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "داشبورد استودیو RAG" : "RAG Studio Dashboard"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
            {isFa
              ? "آمار زنده پایگاه‌های دانش، اسناد، بردارها و پرسش‌های سیستم تولید تقویت‌شده با بازیابی."
              : "Live SQLite & vector storage telemetry across your Retrieval-Augmented Generation workflows."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateSub("knowledge_bases")}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5] hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            {isFa ? "پایگاه دانش جدید" : "Knowledge Bases"}
          </button>
          <button
            type="button"
            onClick={() => onNavigateSub("chat")}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium text-slate-700 dark:text-[#EDF1F5] hover:bg-slate-100 dark:hover:bg-white/5 flex items-center gap-1.5 whitespace-nowrap"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {isFa ? "چت با اسناد" : "Open RAG Chat"}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditingId(null);
              setName("");
              setDescription("");
              setKbId(knowledgeBases[0]?.id || "");
              setCreating(true);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {isFa ? "پروژه RAG جدید" : "New RAG Project"}
          </button>
        </div>
      </div>

      {/* Live Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {statItems.map((item) => (
          <div
            key={item.label}
            className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-[#98A4B0]">{item.label}</div>
            <div className="text-xl font-semibold text-slate-900 dark:text-[#EDF1F5] mt-1 tabular-nums">{item.value}</div>
          </div>
        ))}
      </div>

      {/* Runtime Summary Strip */}
      <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl px-4 py-3 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="flex items-center justify-between md:justify-start md:gap-2">
          <span className="text-slate-500 dark:text-[#98A4B0]">{isFa ? "مدل Embedding فعلی:" : "Embedding Model:"}</span>
          <span className="font-mono font-medium text-slate-900 dark:text-[#EDF1F5]">{stats.currentEmbeddingModel}</span>
        </div>
        <div className="flex items-center justify-between md:justify-start md:gap-2">
          <span className="text-slate-500 dark:text-[#98A4B0]">{isFa ? "ارائه‌دهنده LLM:" : "Active LLM Provider:"}</span>
          <span className="font-mono font-medium text-slate-900 dark:text-[#EDF1F5]">{stats.currentLlmProvider}</span>
        </div>
        <div className="flex items-center justify-between md:justify-start md:gap-2">
          <span className="text-slate-500 dark:text-[#98A4B0]">{isFa ? "آخرین نمایه‌سازی:" : "Last Indexing:"}</span>
          <span className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">
            {stats.lastIndexingOp
              ? `${stats.lastIndexingOp.status} · ${new Date(stats.lastIndexingOp.completed_at || stats.lastIndexingOp.created_at).toLocaleTimeString()}`
              : isFa
              ? "عملیاتی ثبت نشده"
              : "None yet"}
          </span>
        </div>
      </div>

      {/* Create / Edit Modal Form */}
      {creating && (
        <form
          onSubmit={handleSaveProject}
          className="bg-white dark:bg-[#1B2026] border border-[#14728F]/40 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
              {editingId ? (isFa ? "ویرایش پروژه RAG" : "Edit RAG Project") : isFa ? "ایجاد پروژه RAG جدید" : "Create RAG Project"}
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
                {isFa ? "نام پروژه" : "Project Name"}
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isFa ? "مثلاً: دستیار اسناد فنی" : "e.g. Technical Docs Q&A"}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
                {isFa ? "پایگاه دانش متصل" : "Knowledge Base"}
              </label>
              <select
                value={kbId}
                onChange={(e) => setKbId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
              >
                <option value="">{isFa ? "-- بدون پایگاه دانش --" : "-- Select Knowledge Base --"}</option>
                {knowledgeBases.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name} ({k.document_count || 0} docs)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
                {isFa ? "ارائه‌دهنده LLM" : "LLM Provider"}
              </label>
              <select
                value={llmProvider}
                onChange={(e) => {
                  const p = e.target.value as "gemini" | "ollama" | "openai_compatible";
                  setLlmProvider(p);
                  if (p === "gemini") setLlmModel("gemini-4-hydrogen");
                  else if (p === "ollama") setLlmModel("llama3.1");
                  else setLlmModel("local-model");
                }}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
              >
                <option value="gemini">Google Gemini</option>
                <option value="ollama">Ollama Local</option>
                <option value="openai_compatible">OpenAI-Compatible API</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
                {isFa ? "مدل زبانی" : "LLM Model"}
              </label>
              <input
                value={llmModel}
                onChange={(e) => setLlmModel(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
              {isFa ? "توضیحات" : "Description"}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setCreating(false);
                setEditingId(null);
              }}
              className="px-3.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium"
            >
              {isFa ? "انصراف" : "Cancel"}
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-xs font-medium text-white"
            >
              {isFa ? "ذخیره پروژه" : "Save Project"}
            </button>
          </div>
        </form>
      )}

      {/* Recent RAG Projects Table */}
      <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-[#2E3640] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "پروژه‌های اخیر RAG" : "Recent RAG Projects"}
          </h3>
          <span className="text-xs text-slate-500 dark:text-[#98A4B0] tabular-nums">{ragProjects.length} total</span>
        </div>

        {ragProjects.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <Sparkles className="w-7 h-7 text-[#0B4D63] dark:text-[#4BB2CC] mx-auto" />
            <div className="text-sm font-medium text-slate-900 dark:text-[#EDF1F5]">
              {isFa ? "هنوز پروژه RAG ایجاد نشده است" : "No RAG Projects Yet"}
            </div>
            <p className="text-xs text-slate-500 dark:text-[#98A4B0] max-w-md mx-auto">
              {isFa
                ? "ابتدا یک پایگاه دانش بسازید، اسناد خود را آپلود کنید و سپس یک پروژه RAG برای پرسش‌وپاسخ و ارزیابی ایجاد کنید."
                : "Create a Knowledge Base, upload documents, and launch a RAG Project to query and evaluate grounded answers."}
            </p>
            <div className="flex justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onNavigateSub("knowledge_bases")}
                className="px-3.5 py-1.5 rounded-lg bg-[#0E5A72] text-white text-xs font-medium"
              >
                {isFa ? "ساخت پایگاه دانش" : "Create Knowledge Base"}
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-start">
              <thead className="bg-slate-50 dark:bg-[#222830] text-slate-500 dark:text-[#98A4B0] border-b border-slate-200 dark:border-[#2E3640]">
                <tr>
                  <th className="px-4 py-2.5 text-start font-medium">{isFa ? "نام پروژه" : "Project"}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{isFa ? "پایگاه دانش" : "Knowledge Base"}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{isFa ? "Embedding / LLM" : "Embedding / LLM"}</th>
                  <th className="px-4 py-2.5 text-end font-medium">{isFa ? "اسناد" : "Docs"}</th>
                  <th className="px-4 py-2.5 text-end font-medium">{isFa ? "قطعات" : "Chunks"}</th>
                  <th className="px-4 py-2.5 text-start font-medium">{isFa ? "بروزرسانی" : "Updated"}</th>
                  <th className="px-4 py-2.5 text-end font-medium">{isFa ? "عملیات" : "Actions"}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]/80">
                {ragProjects.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-[#EDF1F5]">{p.name}</div>
                      {p.description && <div className="text-[11px] text-slate-500 dark:text-[#98A4B0] truncate max-w-[220px]">{p.description}</div>}
                    </td>
                    <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                      {p.knowledge_base_name || (isFa ? "متصل نشده" : "Unlinked")}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-[#98A4B0]">
                      <div>{p.embedding_model}</div>
                      <div className="text-[#0B4D63] dark:text-[#4BB2CC]">{p.llm_provider}:{p.llm_model}</div>
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums font-medium">{p.document_count ?? 0}</td>
                    <td className="px-4 py-3 text-end tabular-nums font-medium">{p.chunk_count ?? 0}</td>
                    <td className="px-4 py-3 text-slate-500 dark:text-[#98A4B0] tabular-nums">
                      {new Date(p.updated_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenProject(p)}
                          title={isFa ? "باز کردن در چت" : "Open in RAG Chat"}
                          className="p-1.5 rounded-md text-[#0B4D63] dark:text-[#4BB2CC] hover:bg-[#0E5A72]/10"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(p.id);
                            setName(p.name);
                            setDescription(p.description);
                            setKbId(p.knowledge_base_id || "");
                            setLlmProvider(p.llm_provider);
                            setLlmModel(p.llm_model);
                            setCreating(true);
                          }}
                          title={isFa ? "ویرایش" : "Edit"}
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(p.id)}
                          title={isFa ? "کپی" : "Duplicate"}
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExport(p)}
                          title={isFa ? "خروجی JSON" : "Export"}
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p.id)}
                          title={isFa ? "حذف" : "Delete"}
                          className="p-1.5 rounded-md text-rose-500 hover:bg-rose-500/10"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Quick Workflow Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigateSub("documents")}
          className="text-start bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] hover:border-[#14728F]/50 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
            <FileText className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
            {isFa ? "۱. بارگذاری اسناد و URL" : "1. Ingest Documents & URLs"}
          </div>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1.5">
            {isFa
              ? "فایل‌های PDF، DOCX، Markdown، CSV، XLSX، HTML یا لینک‌های وب را وارد کنید."
              : "Upload PDF, DOCX, Markdown, CSV, XLSX, HTML, folders, or public URLs."}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateSub("pipeline")}
          className="text-start bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] hover:border-[#14728F]/50 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
            <Layers className="w-4 h-4 text-emerald-500" />
            {isFa ? "۲. طراحی پایپ‌لاین تصویری" : "2. Build Visual RAG Pipeline"}
          </div>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1.5">
            {isFa
              ? "گره‌های ۱۸گانه RAG را متصل، اعتبارسنجی و مرحله‌به‌مرحله اجرا کنید."
              : "Connect loaders, splitters, embedders, hybrid retrievers, rerankers, and LLMs."}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateSub("evaluation")}
          className="text-start bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] hover:border-[#14728F]/50 rounded-xl p-4 transition-colors"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-[#EDF1F5]">
            <BookOpen className="w-4 h-4 text-amber-500" />
            {isFa ? "۳. ارزیابی کیفیت RAG" : "3. Evaluate Retrieval & Grounding"}
          </div>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1.5">
            {isFa
              ? "Precision@K، Recall@K، MRR، nDCG@K و وفاداری پاسخ را اندازه بگیرید."
              : "Benchmark Precision@K, Recall@K, MRR, nDCG@K, and grounded faithfulness."}
          </p>
        </button>
      </div>
    </div>
  );
};
