import React, { useEffect, useState } from "react";
import { GitCompare, Play, Save, Scissors } from "lucide-react";
import type { ChunkingConfig, KnowledgeBase, Language, RAGChunkingStrategy, RAGDocument } from "../../types.ts";

interface ChunkingStudioProps {
  knowledgeBases: KnowledgeBase[];
  activeKbId: string | null;
  language: Language;
  advancedMode: boolean;
  onSelectKb: (id: string) => void;
  onRefreshGlobal: () => Promise<void>;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

const SAMPLE_TEXT = `# Retrieval-Augmented Generation Architecture

RAG improves factual reliability by grounding LLM responses in indexed documents rather than relying exclusively on parametric weights.

## Document Processing
Files are parsed cleanly, normalized to UTF-8, and split into overlapping chunks. Overlap prevents semantic boundaries from fracturing important facts.

## Hybrid Retrieval
Combining dense cosine similarity with BM25 lexical matching captures both conceptual synonyms and exact technical identifiers such as E-402 or ISBN numbers.`;

export const ChunkingStudio: React.FC<ChunkingStudioProps> = ({
  knowledgeBases,
  activeKbId,
  language,
  advancedMode,
  onSelectKb,
  onRefreshGlobal,
  onNotify,
}) => {
  const isFa = language === "fa";
  const activeKb = knowledgeBases.find((k) => k.id === activeKbId) || null;

  const [docs, setDocs] = useState<RAGDocument[]>([]);
  const [selectedDocId, setSelectedDocId] = useState<string>("");
  const [customText, setCustomText] = useState(SAMPLE_TEXT);

  const [strategy, setStrategy] = useState<RAGChunkingStrategy>("recursive");
  const [chunkSize, setChunkSize] = useState(320);
  const [chunkOverlap, setChunkOverlap] = useState(48);
  const [minLen, setMinLen] = useState(30);
  const [maxLen, setMaxLen] = useState(1600);
  const [preserveHeadings, setPreserveHeadings] = useState(true);
  const [preserveMetadata, setPreserveMetadata] = useState(true);
  const [removeEmpty, setRemoveEmpty] = useState(true);

  const [previewResult, setPreviewResult] = useState<{
    totalChunks: number;
    avgChunkChars: number;
    totalTokenEstimate: number;
    chunks: { chunkIndex: number; content: string; charCount: number; tokenEstimate: number; section: string; pageNumber: number | null }[];
  } | null>(null);

  const [comparisons, setComparisons] = useState<
    { strategy: string; totalChunks: number; avgChars: number; avgTokens: number; sampleFirstChunk: string }[]
  >([]);

  useEffect(() => {
    if (!activeKb) return;
    setStrategy(activeKb.chunking_strategy);
    setChunkSize(activeKb.chunk_size);
    setChunkOverlap(activeKb.chunk_overlap);
    setMinLen(activeKb.min_chunk_length);
    setMaxLen(activeKb.max_chunk_length);
    setPreserveHeadings(activeKb.preserve_headings);
    setPreserveMetadata(activeKb.preserve_metadata);
    setRemoveEmpty(activeKb.remove_empty_chunks);

    fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKb.id)}/documents`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list: RAGDocument[]) => {
        setDocs(list);
        setSelectedDocId(list[0]?.id || "");
      });
  }, [activeKb?.id]);

  const currentConfig: ChunkingConfig = {
    strategy,
    chunkSize,
    chunkOverlap,
    minChunkLength: minLen,
    maxChunkLength: maxLen,
    separators: ["\n\n", "\n", ". ", " "],
    preserveHeadings,
    preserveMetadata,
    removeEmptyChunks: removeEmpty,
  };

  const runPreview = async () => {
    const res = await fetch("/api/rag/chunking/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        documentId: selectedDocId || undefined,
        text: selectedDocId ? undefined : customText,
        documentName: "sample.md",
        config: currentConfig,
      }),
    });
    if (res.ok) {
      setPreviewResult(await res.json());
    }
  };

  const runCompare = async () => {
    const res = await fetch("/api/rag/chunking/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        documentId: selectedDocId || undefined,
        text: selectedDocId ? undefined : customText,
        chunkSize,
        chunkOverlap,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      setComparisons(d.comparisons || []);
    }
  };

  const handleApplyToKb = async () => {
    if (!activeKb) return;
    const res = await fetch(`/api/rag/knowledge-bases/${encodeURIComponent(activeKb.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chunking_strategy: strategy,
        chunk_size: chunkSize,
        chunk_overlap: chunkOverlap,
        min_chunk_length: minLen,
        max_chunk_length: maxLen,
        preserve_headings: preserveHeadings,
        preserve_metadata: preserveMetadata,
        remove_empty_chunks: removeEmpty,
      }),
    });
    if (res.ok) {
      await onRefreshGlobal();
      onNotify(
        isFa ? "تنظیمات قطعه‌بندی ذخیره شد" : "Chunking Config Saved",
        isFa ? "برای اعمال روی اسناد فعلی، ایندکس را بازسازی کنید." : "Saved to KB. Rebuild index to re-chunk existing documents.",
        "success"
      );
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "استودیو قطعه‌بندی (Chunking Studio)" : "Chunking Studio"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
            {isFa
              ? "آزمایش و مقایسه ۶ استراتژی قطعه‌بندی همراه با پیش‌نمایش زنده و تخمین توکن."
              : "Configure, preview, and compare 6 chunking strategies with live token estimates."}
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Controls */}
        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
              {isFa ? "منبع متن تست" : "Source Document / Sample Text"}
            </label>
            <select
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
            >
              <option value="">{isFa ? "متن نمونه قابل ویرایش" : "Custom Editable Sample Text"}</option>
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename} ({d.char_count} chars)
                </option>
              ))}
            </select>
          </div>

          {!selectedDocId && (
            <textarea
              rows={5}
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs font-mono"
            />
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-[#98A4B0] mb-1">
              {isFa ? "استراتژی قطعه‌بندی" : "Splitting Strategy"}
            </label>
            <select
              value={strategy}
              onChange={(e) => setStrategy(e.target.value as RAGChunkingStrategy)}
              className="w-full px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
            >
              <option value="fixed">Fixed-size Chunking</option>
              <option value="recursive">Recursive Character Chunking</option>
              <option value="paragraph">Paragraph-based Chunking</option>
              <option value="sentence">Sentence-based Chunking</option>
              <option value="markdown_heading">Markdown Heading Chunking</option>
              <option value="structure_aware">Document Structure-aware</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                {isFa ? "اندازه قطعه (کاراکتر)" : "Chunk Size (chars)"}
              </label>
              <input
                type="number"
                min={60}
                max={8000}
                value={chunkSize}
                onChange={(e) => setChunkSize(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                {isFa ? "هم‌پوشانی (Overlap)" : "Chunk Overlap"}
              </label>
              <input
                type="number"
                min={0}
                max={2000}
                value={chunkOverlap}
                onChange={(e) => setChunkOverlap(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs tabular-nums"
              />
            </div>
          </div>

          {advancedMode && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Min Length</label>
                <input
                  type="number"
                  min={1}
                  max={1000}
                  value={minLen}
                  onChange={(e) => setMinLen(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Max Length</label>
                <input
                  type="number"
                  min={100}
                  max={10000}
                  value={maxLen}
                  onChange={(e) => setMaxLen(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs tabular-nums"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={preserveHeadings} onChange={(e) => setPreserveHeadings(e.target.checked)} />
              <span>{isFa ? "حفظ تیترها" : "Preserve headings"}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={preserveMetadata} onChange={(e) => setPreserveMetadata(e.target.checked)} />
              <span>{isFa ? "حفظ متادیتا (صفحه/بخش)" : "Preserve page & section metadata"}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={removeEmpty} onChange={(e) => setRemoveEmpty(e.target.checked)} />
              <span>{isFa ? "حذف قطعات خالی" : "Remove empty chunks"}</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={runPreview}
              className="flex-1 py-2 px-3 rounded-lg bg-[#0E5A72] hover:bg-[#14728F] text-white text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              {isFa ? "پیش‌نمایش قطعات" : "Preview Chunks"}
            </button>
            <button
              type="button"
              onClick={runCompare}
              className="py-2 px-3 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium flex items-center gap-1.5"
            >
              <GitCompare className="w-3.5 h-3.5" />
              {isFa ? "مقایسه روش‌ها" : "Compare"}
            </button>
          </div>
          {activeKb && (
            <button
              type="button"
              onClick={handleApplyToKb}
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              {isFa ? `ذخیره در پایگاه دانش (${activeKb.name})` : `Save Config to ${activeKb.name}`}
            </button>
          )}
        </div>

        {/* Preview & Comparison */}
        <div className="lg:col-span-2 space-y-4">
          {previewResult ? (
            <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-[#2E3640]">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Scissors className="w-4 h-4 text-[#0B4D63] dark:text-[#4BB2CC]" />
                  <span>{isFa ? "خروجی پیش‌نمایش قطعه‌بندی" : "Chunking Preview"}</span>
                </div>
                <div className="flex gap-4 text-xs tabular-nums text-slate-500">
                  <span>Chunks: <strong className="text-slate-900 dark:text-[#EDF1F5]">{previewResult.totalChunks}</strong></span>
                  <span>Avg chars: <strong className="text-slate-900 dark:text-[#EDF1F5]">{previewResult.avgChunkChars}</strong></span>
                  <span>Tokens (~): <strong className="text-slate-900 dark:text-[#EDF1F5]">{previewResult.totalTokenEstimate}</strong></span>
                </div>
              </div>
              <div className="max-h-[420px] overflow-y-auto space-y-2.5 pe-1">
                {previewResult.chunks.map((c) => (
                  <div key={c.chunkIndex} className="bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#2E3640] rounded-lg p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                      <span>Chunk #{c.chunkIndex} {c.section ? `· ${c.section}` : ""} {c.pageNumber ? `· Page ${c.pageNumber}` : ""}</span>
                      <span className="tabular-nums">{c.charCount} chars · ~{c.tokenEstimate} tok</span>
                    </div>
                    <p className="text-xs whitespace-pre-wrap text-slate-800 dark:text-slate-200">{c.content}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-8 text-center text-xs text-slate-500">
              {isFa
                ? "روی «پیش‌نمایش قطعات» کلیک کنید تا خروجی واقعی قطعه‌بندی و آمار توکن‌ها نمایش داده شود."
                : "Click 'Preview Chunks' to inspect live chunks, boundaries, metadata, and token estimates."}
            </div>
          )}

          {comparisons.length > 0 && (
            <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-[#2E3640] text-xs font-semibold">
                {isFa ? "مقایسه کنار هم استراتژی‌ها" : "Side-by-Side Strategy Comparison"}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 dark:bg-[#222830] text-slate-500 border-b border-slate-200 dark:border-[#2E3640]">
                    <tr>
                      <th className="px-3 py-2 text-start font-medium">Strategy</th>
                      <th className="px-3 py-2 text-end font-medium">Chunks</th>
                      <th className="px-3 py-2 text-end font-medium">Avg Chars</th>
                      <th className="px-3 py-2 text-end font-medium">Avg Tokens</th>
                      <th className="px-3 py-2 text-start font-medium">First Chunk Sample</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#2E3640]">
                    {comparisons.map((row) => (
                      <tr key={row.strategy}>
                        <td className="px-3 py-2 font-mono font-medium">{row.strategy}</td>
                        <td className="px-3 py-2 text-end tabular-nums">{row.totalChunks}</td>
                        <td className="px-3 py-2 text-end tabular-nums">{row.avgChars}</td>
                        <td className="px-3 py-2 text-end tabular-nums">{row.avgTokens}</td>
                        <td className="px-3 py-2 text-slate-500 truncate max-w-[260px]">{row.sampleFirstChunk}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
