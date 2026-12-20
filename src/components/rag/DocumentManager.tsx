import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Eye,
  FileText,
  FolderUp,
  Globe,
  RefreshCw,
  RotateCcw,
  Trash2,
  UploadCloud,
  X,
  XCircle,
} from "lucide-react";
import type { IndexingJob, KnowledgeBase, Language, RAGDocument } from "../../types.ts";

interface DocumentManagerProps {
  knowledgeBases: KnowledgeBase[];
  activeKbId: string | null;
  language: Language;
  onSelectKb: (id: string) => void;
  onRefreshGlobal: () => Promise<void>;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error("Failed reading file"));
    reader.readAsDataURL(file);
  });
}

export const DocumentManager: React.FC<DocumentManagerProps> = ({
  knowledgeBases,
  activeKbId,
  language,
  onSelectKb,
  onRefreshGlobal,
  onNotify,
}) => {
  const isFa = language === "fa";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [documents, setDocuments] = useState<RAGDocument[]>([]);
  const [jobs, setJobs] = useState<IndexingJob[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [duplicatePolicy, setDuplicatePolicy] = useState<"skip" | "update">("update");
  const [backgroundMode, setBackgroundMode] = useState(false);

  const [urlInput, setUrlInput] = useState("");
  const [pasteTitle, setPasteTitle] = useState("manual_note.md");
  const [pasteText, setPasteText] = useState("");
  const [previewDoc, setPreviewDoc] = useState<{ title: string; content: string; metadata: Record<string, unknown> } | null>(null);

  const loadDocsAndJobs = useCallback(async () => {
    if (!activeKbId) {
      setDocuments([]);
      setJobs([]);
      return;
    }
    const [dRes, jRes] = await Promise.all([
      fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKbId)}/documents`),
      fetch(`/api/rag/jobs?knowledge_base_id=${encodeURIComponent(activeKbId)}`),
    ]);
    if (dRes.ok) setDocuments(await dRes.json());
    if (jRes.ok) setJobs(await jRes.json());
  }, [activeKbId]);

  useEffect(() => {
    loadDocsAndJobs();
  }, [loadDocsAndJobs]);

  useEffect(() => {
    const hasActiveJob = jobs.some((j) => j.status === "queued" || j.status === "running");
    if (!hasActiveJob) return;
    const t = setInterval(() => {
      loadDocsAndJobs();
      onRefreshGlobal();
    }, 1500);
    return () => clearInterval(t);
  }, [jobs, loadDocsAndJobs, onRefreshGlobal]);

  const handleFilesUpload = async (fileList: FileList | File[]) => {
    if (!activeKbId || fileList.length === 0) return;
    setUploading(true);
    try {
      const files = await Promise.all(
        Array.from(fileList).map(async (file) => ({
          filename: file.name,
          contentBase64: await fileToBase64(file),
        }))
      );
      const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKbId)}/documents/upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files, duplicatePolicy, background: backgroundMode }),
      });
      const data = (await res.json()) as {
        results?: { filename: string; status: string; error?: string; chunkCount?: number }[];
        error?: string;
      };
      if (!res.ok) {
        onNotify("Upload Failed", data.error || "Document upload failed", "error");
      } else {
        const okCount = (data.results || []).filter((r) => r.status === "indexed" || r.status === "queued").length;
        const errCount = (data.results || []).filter((r) => r.status === "error").length;
        onNotify(
          isFa ? "ورود اسناد انجام شد" : "Documents Processed",
          `${okCount} succeeded${errCount > 0 ? `, ${errCount} failed` : ""}`,
          errCount > 0 ? "warning" : "success"
        );
      }
      await loadDocsAndJobs();
      await onRefreshGlobal();
    } finally {
      setUploading(false);
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeKbId || !urlInput.trim()) return;
    setUploading(true);
    try {
      const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKbId)}/documents/url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlInput.trim(), duplicatePolicy }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        onNotify("URL Ingestion Blocked/Failed", data.error || "Failed to fetch URL", "error");
      } else {
        onNotify(isFa ? "صفحه وب وارد شد" : "URL Ingested", urlInput.trim(), "success");
        setUrlInput("");
      }
      await loadDocsAndJobs();
      await onRefreshGlobal();
    } finally {
      setUploading(false);
    }
  };

  const handlePasteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeKbId || !pasteText.trim()) return;
    setUploading(true);
    try {
      const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKbId)}/documents/paste`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: pasteTitle.trim() || "note.txt", text: pasteText, duplicatePolicy }),
      });
      if (res.ok) {
        onNotify(isFa ? "متن نمایه‌سازی شد" : "Text Indexed", pasteTitle, "success");
        setPasteText("");
        await loadDocsAndJobs();
        await onRefreshGlobal();
      } else {
        const err = (await res.json()) as { error?: string };
        onNotify("Error", err.error || "Paste failed", "error");
      }
    } finally {
      setUploading(false);
    }
  };

  const handlePreview = async (docId: string) => {
    const res = await fetch(`/api/rag/documents/${encodeURIComponent(docId)}/content`);
    if (res.ok) {
      const d = await res.json();
      setPreviewDoc({ title: d.filename, content: d.content, metadata: d.metadata || {} });
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    const res = await fetch(`/api/rag/documents/${encodeURIComponent(docId)}`, { method: "DELETE" });
    if (res.ok) {
      onNotify(isFa ? "سند حذف شد" : "Document Removed", "Deleted document, chunks, and vectors.", "info");
      await loadDocsAndJobs();
      await onRefreshGlobal();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "مدیریت اسناد (Document Manager)" : "Document Manager & Ingestion"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
            {isFa
              ? "آپلود PDF، DOCX، TXT، Markdown، CSV، XLSX، JSON، HTML، پوشه‌ها یا آدرس اینترنتی."
              : "Ingest PDF, DOCX, TXT, Markdown, CSV, XLSX, JSON, HTML files, folders, URLs, or raw text."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={activeKbId || ""}
            onChange={(e) => onSelectKb(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] text-xs font-medium"
          >
            {knowledgeBases.length === 0 && <option value="">{isFa ? "پایگاه دانش بسازید" : "Create KB first"}</option>}
            {knowledgeBases.map((k) => (
              <option key={k.id} value={k.id}>
                {k.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadDocsAndJobs}
            className="p-2 rounded-lg border border-slate-200 dark:border-[#343E49] hover:bg-slate-100 dark:hover:bg-white/5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {!activeKbId ? (
        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-8 text-center text-xs text-slate-500">
          {isFa ? "ابتدا یک پایگاه دانش ایجاد یا انتخاب کنید." : "Select or create a Knowledge Base first."}
        </div>
      ) : (
        <>
          {/* Upload Dropzone & Options */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (e.dataTransfer.files?.length) handleFilesUpload(e.dataTransfer.files);
              }}
              className={`lg:col-span-2 bg-white dark:bg-[#1B2026] border-2 border-dashed rounded-xl p-6 flex flex-col items-center justify-center text-center transition-colors ${
                dragOver ? "border-[#14728F] bg-[#0E5A72]/5" : "border-slate-300 dark:border-[#343E49]"
              }`}
            >
              <UploadCloud className="w-8 h-8 text-[#0B4D63] dark:text-[#4BB2CC] mb-2" />
              <div className="text-sm font-medium text-slate-900 dark:text-[#EDF1F5]">
                {isFa ? "فایل‌ها را اینجا بکشید یا انتخاب کنید" : "Drag & drop files here, or browse"}
              </div>
              <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-1">
                PDF, DOCX, TXT, MD, CSV, XLSX, JSON, HTML · Max 20 MB/file
              </p>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,.markdown,.csv,.xlsx,.xls,.json,.html,.htm"
                onChange={(e) => {
                  if (e.target.files) handleFilesUpload(e.target.files);
                  e.target.value = "";
                }}
                className="hidden"
              />
              <input
                ref={folderInputRef}
                type="file"
                webkitdirectory=""
                multiple
                onChange={(e) => {
                  if (e.target.files) handleFilesUpload(e.target.files);
                  e.target.value = "";
                }}
                className="hidden"
              />

              <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-1.5 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium disabled:opacity-50"
                >
                  {uploading ? (isFa ? "در حال پردازش..." : "Processing...") : isFa ? "انتخاب فایل(ها)" : "Select File(s)"}
                </button>
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => folderInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium flex items-center gap-1.5"
                >
                  <FolderUp className="w-3.5 h-3.5" />
                  {isFa ? "انتخاب پوشه" : "Upload Folder"}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-4 mt-4 text-[11px] text-slate-500 dark:text-[#98A4B0]">
                <label className="flex items-center gap-1.5">
                  <span>{isFa ? "فایل تکراری:" : "Duplicates:"}</span>
                  <select
                    value={duplicatePolicy}
                    onChange={(e) => setDuplicatePolicy(e.target.value as "skip" | "update")}
                    className="bg-slate-100 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] rounded px-1.5 py-0.5"
                  >
                    <option value="update">{isFa ? "بروزرسانی افزایشی" : "Incremental Update"}</option>
                    <option value="skip">{isFa ? "رد کردن" : "Skip Duplicates"}</option>
                  </select>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={backgroundMode}
                    onChange={(e) => setBackgroundMode(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>{isFa ? "صف پردازش پس‌زمینه" : "Queue as Background Job"}</span>
                </label>
              </div>
            </div>

            {/* URL + Paste Text Ingestion */}
            <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-4">
              <form onSubmit={handleUrlSubmit} className="space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">
                  <Globe className="w-3.5 h-3.5 text-[#0B4D63] dark:text-[#4BB2CC]" />
                  {isFa ? "ورود از لینک وب (SSRF-Protected)" : "Ingest Public URL"}
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="url"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    placeholder="https://example.com/docs"
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
                  />
                  <button
                    type="submit"
                    disabled={uploading}
                    className="px-3 py-1.5 rounded-lg bg-[#0E5A72]/15 text-[#0B4D63] dark:text-[#4BB2CC] text-xs font-medium"
                  >
                    {isFa ? "دریافت" : "Fetch"}
                  </button>
                </div>
              </form>

              <form onSubmit={handlePasteSubmit} className="space-y-2 pt-2 border-t border-slate-100 dark:border-[#2E3640]">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">
                  <FileText className="w-3.5 h-3.5 text-emerald-500" />
                  {isFa ? "ورود مستقیم متن" : "Paste Raw Text"}
                </label>
                <input
                  value={pasteTitle}
                  onChange={(e) => setPasteTitle(e.target.value)}
                  placeholder="document_title.md"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
                />
                <textarea
                  rows={3}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={isFa ? "متن خود را اینجا جای‌گذاری کنید..." : "Paste knowledge text or markdown..."}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
                />
                <button
                  type="submit"
                  disabled={uploading || !pasteText.trim()}
                  className="w-full py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium disabled:opacity-50"
                >
                  {isFa ? "افزودن و نمایه‌سازی متن" : "Index Pasted Text"}
                </button>
              </form>
            </div>
          </div>

          {/* Background Jobs Queue */}
          {jobs.length > 0 && (
            <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-[#EDF1F5]">
                {isFa ? "صف کارهای نمایه‌سازی پس‌زمینه" : "Background Indexing Jobs"}
              </div>
              <div className="divide-y divide-slate-100 dark:divide-[#2E3640] text-xs">
                {jobs.slice(0, 5).map((j) => (
                  <div key={j.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px]">{j.id}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          j.status === "completed"
                            ? "bg-emerald-500/15 text-emerald-500"
                            : j.status === "failed"
                            ? "bg-rose-500/15 text-rose-500"
                            : "bg-amber-500/15 text-amber-500"
                        }`}
                      >
                        {j.status}
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        {j.processed_documents}/{j.total_documents} docs · {j.total_chunks} chunks
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(j.status === "queued" || j.status === "running") && (
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/rag/jobs/${encodeURIComponent(j.id)}/cancel`, { method: "POST" });
                            loadDocsAndJobs();
                          }}
                          className="text-rose-500 hover:underline flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Cancel
                        </button>
                      )}
                      {j.status === "failed" && (
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(`/api/rag/jobs/${encodeURIComponent(j.id)}/retry`, { method: "POST" });
                            loadDocsAndJobs();
                          }}
                          className="text-[#0B4D63] dark:text-[#4BB2CC] hover:underline flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Retry
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Documents Table */}
          <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#2E3640] flex items-center justify-between">
              <h3 className="text-sm font-semibold">{isFa ? "اسناد نمایه‌شده" : "Indexed Documents"}</h3>
              <span className="text-xs text-slate-500 tabular-nums">{documents.length} documents</span>
            </div>
            {documents.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                {isFa ? "هنوز سندی در این پایگاه دانش وارد نشده است." : "No documents ingested in this Knowledge Base yet."}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#222830] text-slate-500 border-b border-slate-200 dark:border-[#2E3640]">
                    <tr>
                      <th className="px-4 py-2.5 text-start font-medium">{isFa ? "نام فایل" : "Document"}</th>
                      <th className="px-4 py-2.5 text-start font-medium">{isFa ? "نوع" : "Type"}</th>
                      <th className="px-4 py-2.5 text-end font-medium">{isFa ? "صفحات" : "Pages"}</th>
                      <th className="px-4 py-2.5 text-end font-medium">{isFa ? "کاراکترها" : "Chars"}</th>
                      <th className="px-4 py-2.5 text-end font-medium">{isFa ? "قطعات" : "Chunks"}</th>
                      <th className="px-4 py-2.5 text-start font-medium">{isFa ? "وضعیت" : "Status"}</th>
                      <th className="px-4 py-2.5 text-end font-medium">{isFa ? "عملیات" : "Actions"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]">
                    {documents.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-[#EDF1F5]">{d.filename}</div>
                          {d.error_message && <div className="text-[11px] text-rose-500">{d.error_message}</div>}
                        </td>
                        <td className="px-4 py-2.5 font-mono uppercase text-[11px]">{d.file_type}</td>
                        <td className="px-4 py-2.5 text-end tabular-nums">{d.page_count}</td>
                        <td className="px-4 py-2.5 text-end tabular-nums">{d.char_count.toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-end tabular-nums font-semibold">{d.chunk_count}</td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                              d.status === "indexed"
                                ? "bg-emerald-500/15 text-emerald-500"
                                : d.status === "error"
                                ? "bg-rose-500/15 text-rose-500"
                                : "bg-amber-500/15 text-amber-500"
                            }`}
                          >
                            {d.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-end">
                          <div className="flex justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handlePreview(d.id)}
                              title={isFa ? "پیش‌نمایش متن استخراج‌شده" : "Preview extracted text"}
                              className="p-1.5 rounded-md text-[#0B4D63] dark:text-[#4BB2CC] hover:bg-[#0E5A72]/10"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDoc(d.id)}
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
        </>
      )}

      {/* Extraction Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl max-h-[85vh] bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] rounded-xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#2E3640] flex items-center justify-between">
              <div className="text-sm font-semibold">{previewDoc.title}</div>
              <button type="button" onClick={() => setPreviewDoc(null)} className="text-slate-400 hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              <div className="text-[11px] font-mono text-slate-500 bg-slate-50 dark:bg-[#14171A] p-2.5 rounded-lg">
                Metadata: {JSON.stringify(previewDoc.metadata)}
              </div>
              <pre className="whitespace-pre-wrap text-xs leading-relaxed font-mono text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-[#14171A] p-3 rounded-lg">
                {previewDoc.content}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
