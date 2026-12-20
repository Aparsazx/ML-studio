import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Link2,
  Play,
  Plus,
  Save,
  Trash2,
  Workflow,
  XCircle,
} from "lucide-react";
import type {
  KnowledgeBase,
  Language,
  RAGPipeline,
  RAGPipelineEdge,
  RAGPipelineNode,
  RAGPipelineNodeType,
} from "../../types.ts";

interface RAGPipelineBuilderProps {
  knowledgeBases: KnowledgeBase[];
  activeKbId: string | null;
  projectId: string;
  language: Language;
  onSelectKb: (id: string) => void;
  onNotify: (title: string, detail: string, type?: "info" | "success" | "warning" | "error") => void;
}

const NODE_PALETTE: { type: RAGPipelineNodeType; label: string; color: string; defaultConfig: Record<string, unknown> }[] = [
  { type: "document_input", label: "Document Input", color: "border-sky-500/50", defaultConfig: { source: "upload" } },
  { type: "document_loader", label: "Document Loader", color: "border-sky-500/50", defaultConfig: { enableOcr: false } },
  { type: "text_cleaner", label: "Text Cleaner", color: "border-sky-500/50", defaultConfig: { normalizeWhitespace: true } },
  { type: "metadata_extractor", label: "Metadata Extractor", color: "border-sky-500/50", defaultConfig: { extractHeadings: true } },
  { type: "text_splitter", label: "Text Splitter", color: "border-amber-500/50", defaultConfig: { strategy: "recursive", chunkSize: 512, chunkOverlap: 64 } },
  { type: "embedding_generator", label: "Embedding Generator", color: "border-amber-500/50", defaultConfig: { provider: "local_multilingual", model: "local-multilingual-v1" } },
  { type: "vector_database", label: "Vector Database", color: "border-amber-500/50", defaultConfig: { backend: "faiss_local" } },
  { type: "query_input", label: "Query Input", color: "border-[#14728F]/50", defaultConfig: { query: "" } },
  { type: "query_embedding", label: "Query Embedding", color: "border-[#14728F]/50", defaultConfig: { useKbModel: true } },
  { type: "retriever", label: "Retriever", color: "border-[#14728F]/50", defaultConfig: { topK: 5 } },
  { type: "hybrid_search", label: "Hybrid Search", color: "border-[#14728F]/50", defaultConfig: { topK: 5, denseWeight: 0.65, keywordWeight: 0.35 } },
  { type: "reranker", label: "Reranker", color: "border-[#14728F]/50", defaultConfig: { topN: 4 } },
  { type: "context_builder", label: "Context Builder", color: "border-emerald-500/50", defaultConfig: { maxTokens: 3000 } },
  { type: "prompt_template", label: "Prompt Template", color: "border-emerald-500/50", defaultConfig: { templateId: "prm_default_grounded" } },
  { type: "llm", label: "LLM", color: "border-emerald-500/50", defaultConfig: { provider: "gemini", model: "gemini-4-hydrogen" } },
  { type: "output_parser", label: "Output Parser", color: "border-emerald-500/50", defaultConfig: { format: "markdown" } },
  { type: "citation_generator", label: "Citation Generator", color: "border-emerald-500/50", defaultConfig: { includeSnippets: true } },
  { type: "response_output", label: "Response Output", color: "border-emerald-500/50", defaultConfig: { returnTiming: true } },
];

function createDefaultTemplateNodes(): { nodes: RAGPipelineNode[]; edges: RAGPipelineEdge[] } {
  const nodes: RAGPipelineNode[] = [
    { id: "n_qin", nodeType: "query_input", label: "Query Input", x: 30, y: 60, config: {} },
    { id: "n_qemb", nodeType: "query_embedding", label: "Query Embedding", x: 240, y: 60, config: { useKbModel: true } },
    { id: "n_hyb", nodeType: "hybrid_search", label: "Hybrid Search", x: 450, y: 60, config: { topK: 5 } },
    { id: "n_rer", nodeType: "reranker", label: "Reranker", x: 450, y: 185, config: { topN: 4 } },
    { id: "n_ctx", nodeType: "context_builder", label: "Context Builder", x: 240, y: 185, config: { maxTokens: 3000 } },
    { id: "n_prm", nodeType: "prompt_template", label: "Prompt Template", x: 30, y: 185, config: { templateId: "prm_default_grounded" } },
    { id: "n_llm", nodeType: "llm", label: "LLM", x: 30, y: 310, config: { provider: "gemini", model: "gemini-4-hydrogen" } },
    { id: "n_cit", nodeType: "citation_generator", label: "Citation Generator", x: 240, y: 310, config: { includeSnippets: true } },
    { id: "n_out", nodeType: "response_output", label: "Response Output", x: 450, y: 310, config: {} },
  ];
  const edges: RAGPipelineEdge[] = [
    { id: "e1", source: "n_qin", target: "n_qemb" },
    { id: "e2", source: "n_qemb", target: "n_hyb" },
    { id: "e3", source: "n_hyb", target: "n_rer" },
    { id: "e4", source: "n_rer", target: "n_ctx" },
    { id: "e5", source: "n_ctx", target: "n_prm" },
    { id: "e6", source: "n_prm", target: "n_llm" },
    { id: "e7", source: "n_llm", target: "n_cit" },
    { id: "e8", source: "n_cit", target: "n_out" },
  ];
  return { nodes, edges };
}

export const RAGPipelineBuilder: React.FC<RAGPipelineBuilderProps> = ({
  knowledgeBases,
  activeKbId,
  projectId,
  language,
  onSelectKb,
  onNotify,
}) => {
  const isFa = language === "fa";
  const [pipelines, setPipelines] = useState<RAGPipeline[]>([]);
  const [activePipelineId, setActivePipelineId] = useState<string>("");
  const [pipelineName, setPipelineName] = useState("Standard Hybrid RAG Pipeline");

  const initial = createDefaultTemplateNodes();
  const [nodes, setNodes] = useState<RAGPipelineNode[]>(initial.nodes);
  const [edges, setEdges] = useState<RAGPipelineEdge[]>(initial.edges);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(initial.nodes[0].id);
  const [connectSourceId, setConnectSourceId] = useState<string | null>(null);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState({ dx: 0, dy: 0 });

  const [testQuery, setTestQuery] = useState("What are the key capabilities described in the documents?");
  const [validationState, setValidationState] = useState<{ valid: boolean; errors: string[]; warnings: string[] } | null>(null);
  const [executionLogs, setExecutionLogs] = useState<{ nodeId: string; label: string; status: string; detail: string; elapsedMs: number }[]>([]);
  const [executionAnswer, setExecutionAnswer] = useState("");

  const loadPipelines = async () => {
    const res = await fetch(`/api/rag/pipelines?project_id=${encodeURIComponent(projectId)}`);
    if (res.ok) {
      const list = (await res.json()) as RAGPipeline[];
      setPipelines(list);
      if (list.length > 0 && !activePipelineId) {
        selectPipeline(list[0]);
      }
    }
  };

  const selectPipeline = (p: RAGPipeline) => {
    setActivePipelineId(p.id);
    setPipelineName(p.name);
    setNodes(p.nodes);
    setEdges(p.edges);
    setSelectedNodeId(p.nodes[0]?.id || null);
  };

  useEffect(() => {
    loadPipelines();
  }, [projectId]);

  const addNode = (item: (typeof NODE_PALETTE)[number]) => {
    const id = `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const next: RAGPipelineNode = {
      id,
      nodeType: item.type,
      label: item.label,
      x: 60 + ((nodes.length * 45) % 440),
      y: 60 + ((nodes.length * 35) % 260),
      config: { ...item.defaultConfig },
    };
    setNodes((prev) => [...prev, next]);
    setSelectedNodeId(id);
  };

  const handleValidate = async () => {
    const res = await fetch("/api/rag/pipelines/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodes, edges }),
    });
    if (res.ok) setValidationState(await res.json());
  };

  const handleSave = async (asNew = false) => {
    const url = !asNew && activePipelineId ? `/api/rag/pipelines/${encodeURIComponent(activePipelineId)}` : "/api/rag/pipelines";
    const method = !asNew && activePipelineId ? "PATCH" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_id: projectId,
        name: asNew ? `${pipelineName} (New)` : pipelineName,
        nodes,
        edges,
      }),
    });
    if (res.ok) {
      const d = await res.json();
      await loadPipelines();
      if (d.id) setActivePipelineId(d.id);
      onNotify(isFa ? "پایپ‌لاین ذخیره شد" : "Pipeline Saved", pipelineName, "success");
    }
  };

  const handleExecute = async () => {
    const res = await fetch("/api/rag/pipelines/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pipelineId: activePipelineId || undefined,
        nodes,
        edges,
        knowledgeBaseId: activeKbId,
        query: testQuery,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setValidationState(d.validation || { valid: false, errors: [d.error || "Invalid pipeline"], warnings: [] });
      onNotify("Execution Blocked", d.error || "Pipeline failed validation", "error");
    } else {
      setValidationState({ valid: true, errors: [], warnings: [] });
      setExecutionLogs(d.logs || []);
      setExecutionAnswer(d.answer || "");
      onNotify(isFa ? "پایپ‌لاین اجرا شد" : "Pipeline Executed", `${(d.logs || []).length} nodes completed`, "success");
    }
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-[#EDF1F5]">
            {isFa ? "سازنده تصویری پایپ‌لاین RAG" : "Visual RAG Pipeline Builder"}
          </h2>
          <p className="text-xs text-slate-500 dark:text-[#98A4B0] mt-0.5">
            {isFa
              ? "طراحی گراف جریان داده با تمام ۱۸ نوع گره RAG، اتصال، اعتبارسنجی DAG و اجرای واقعی."
              : "Add, drag, connect, configure, validate DAG topology, and execute all 18 RAG node types."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activePipelineId}
            onChange={(e) => {
              const found = pipelines.find((p) => p.id === e.target.value);
              if (found) selectPipeline(found);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] text-xs"
          >
            <option value="">{isFa ? "-- پایپ‌لاین پیش‌فرض --" : "-- Default Template --"}</option>
            {pipelines.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <input
            value={pipelineName}
            onChange={(e) => setPipelineName(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#343E49] text-xs w-48"
          />
          <button type="button" onClick={handleValidate} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs font-medium">
            {isFa ? "اعتبارسنجی" : "Validate"}
          </button>
          <button type="button" onClick={() => handleSave(false)} className="px-3 py-1.5 rounded-lg bg-[#0E5A72] text-white text-xs font-medium flex items-center gap-1">
            <Save className="w-3.5 h-3.5" /> {isFa ? "ذخیره" : "Save"}
          </button>
          <button type="button" onClick={() => handleSave(true)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#343E49] text-xs flex items-center gap-1">
            <Copy className="w-3.5 h-3.5" /> {isFa ? "کپی" : "Save New"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        {/* 18-Node Palette */}
        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3 space-y-2 max-h-[500px] overflow-y-auto">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <Workflow className="w-3.5 h-3.5 text-[#0B4D63] dark:text-[#4BB2CC]" />
            <span>{isFa ? "پالت گره‌ها (۱۸ نوع)" : "RAG Node Palette (18 Types)"}</span>
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {NODE_PALETTE.map((item) => (
              <button
                key={item.type}
                type="button"
                onClick={() => addNode(item)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] hover:bg-[#0E5A72]/10 border border-slate-200 dark:border-[#2E3640] text-start text-[11px] font-medium flex items-center justify-between"
              >
                <span>{item.label}</span>
                <Plus className="w-3 h-3 text-[#0B4D63] dark:text-[#4BB2CC]" />
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Graph Canvas */}
        <div className="lg:col-span-2 bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>
              {connectSourceId
                ? isFa
                  ? "روی گره مقصد کلیک کنید تا اتصال برقرار شود"
                  : "Click target node to finish connection..."
                : isFa
                ? "گره‌ها را بکشید؛ برای اتصال آیکون لینک را بزنید."
                : "Drag nodes to arrange · Use link icon to connect nodes"}
            </span>
            <span className="font-mono tabular-nums">{nodes.length} nodes · {edges.length} edges</span>
          </div>

          <div
            className="relative w-full h-[420px] bg-slate-50 dark:bg-[#111417] border border-slate-200 dark:border-[#2E3640] rounded-lg overflow-auto"
            onMouseMove={(e) => {
              if (!draggingNodeId) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const x = Math.max(8, Math.round(e.clientX - rect.left - dragOffset.dx));
              const y = Math.max(8, Math.round(e.clientY - rect.top - dragOffset.dy));
              setNodes((prev) => prev.map((n) => (n.id === draggingNodeId ? { ...n, x, y } : n)));
            }}
            onMouseUp={() => setDraggingNodeId(null)}
          >
            <svg className="absolute inset-0 w-full h-full pointer-events-none" width="760" height="420">
              <defs>
                <marker id="ragArrow" markerWidth="8" markerHeight="8" refX="7" refY="3" orient="auto">
                  <path d="M0,0 L0,6 L7,3 z" fill="#2D8FA8" />
                </marker>
              </defs>
              {edges.map((edge) => {
                const s = nodes.find((n) => n.id === edge.source);
                const t = nodes.find((n) => n.id === edge.target);
                if (!s || !t) return null;
                return (
                  <line
                    key={edge.id}
                    x1={s.x + 82}
                    y1={s.y + 24}
                    x2={t.x + 82}
                    y2={t.y + 24}
                    stroke="#2D8FA8"
                    strokeWidth={1.8}
                    markerEnd="url(#ragArrow)"
                  />
                );
              })}
            </svg>

            {nodes.map((node) => {
              const paletteItem = NODE_PALETTE.find((p) => p.type === node.nodeType);
              const isSelected = selectedNodeId === node.id;
              const isSource = connectSourceId === node.id;
              return (
                <div
                  key={node.id}
                  style={{ left: `${node.x}px`, top: `${node.y}px` }}
                  onMouseDown={(e) => {
                    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                    setDragOffset({ dx: e.clientX - rect.left, dy: e.clientY - rect.top });
                    setDraggingNodeId(node.id);
                    if (connectSourceId && connectSourceId !== node.id) {
                      const exists = edges.some((ed) => ed.source === connectSourceId && ed.target === node.id);
                      if (!exists) {
                        setEdges((prev) => [...prev, { id: `e_${Date.now()}`, source: connectSourceId, target: node.id }]);
                      }
                      setConnectSourceId(null);
                    } else {
                      setSelectedNodeId(node.id);
                    }
                  }}
                  className={`absolute w-[164px] px-2.5 py-2 rounded-lg bg-white dark:bg-[#1B2026] border shadow-sm cursor-grab select-none ${
                    isSource
                      ? "border-emerald-500 ring-2 ring-emerald-500/30"
                      : isSelected
                      ? "border-[#14728F] ring-1 ring-[#14728F]/30"
                      : paletteItem?.color || "border-slate-300 dark:border-[#343E49]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold truncate">{node.label}</span>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConnectSourceId(connectSourceId === node.id ? null : node.id);
                        }}
                        title="Connect node"
                        className="p-0.5 text-[#0B4D63] dark:text-[#4BB2CC] hover:bg-[#0E5A72]/10 rounded"
                      >
                        <Link2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setNodes((prev) => prev.filter((x) => x.id !== node.id));
                          setEdges((prev) => prev.filter((ed) => ed.source !== node.id && ed.target !== node.id));
                        }}
                        title="Remove node"
                        className="p-0.5 text-rose-500 hover:bg-rose-500/10 rounded"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 truncate">{node.nodeType}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Inspector & Execution */}
        <div className="bg-white dark:bg-[#1B2026] border border-slate-200 dark:border-[#2E3640] rounded-xl p-3.5 space-y-3">
          {selectedNode ? (
            <div className="space-y-2 pb-3 border-b border-slate-100 dark:border-[#2E3640]">
              <div className="text-xs font-semibold">{selectedNode.label}</div>
              <div className="text-[11px] font-mono text-slate-500">{selectedNode.nodeType}</div>
              <label className="block text-[11px] text-slate-500">Node Config (JSON)</label>
              <textarea
                rows={4}
                value={JSON.stringify(selectedNode.config, null, 2)}
                onChange={(e) => {
                  try {
                    const parsed = JSON.parse(e.target.value);
                    setNodes((prev) => prev.map((n) => (n.id === selectedNode.id ? { ...n, config: parsed } : n)));
                  } catch {
                    // ignore invalid intermediate json while typing
                  }
                }}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-[11px] font-mono"
              />
              <div className="text-[11px] text-slate-500">
                Outgoing edges:{" "}
                {edges
                  .filter((e) => e.source === selectedNode.id)
                  .map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => setEdges((prev) => prev.filter((x) => x.id !== e.id))}
                      className="me-1 text-rose-500 underline"
                    >
                      remove→{nodes.find((n) => n.id === e.target)?.label}
                    </button>
                  ))}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500">Select a node to inspect parameters.</div>
          )}

          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-slate-500">Execution Knowledge Base</label>
            <select
              value={activeKbId || ""}
              onChange={(e) => onSelectKb(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
            >
              {knowledgeBases.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
            <label className="block text-[11px] font-medium text-slate-500">Test Query</label>
            <input
              value={testQuery}
              onChange={(e) => setTestQuery(e.target.value)}
              className="w-full px-2 py-1.5 rounded-lg bg-slate-50 dark:bg-[#14171A] border border-slate-200 dark:border-[#343E49] text-xs"
            />
            <button
              type="button"
              onClick={handleExecute}
              className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              {isFa ? "اجرای پایپ‌لاین" : "Execute Pipeline"}
            </button>
          </div>

          {validationState && (
            <div className="text-[11px] p-2.5 rounded-lg bg-slate-50 dark:bg-[#14171A] space-y-1">
              <div className="flex items-center gap-1 font-semibold">
                {validationState.valid ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" /> Valid DAG
                  </>
                ) : (
                  <>
                    <XCircle className="w-3.5 h-3.5 text-rose-500" /> Invalid Pipeline
                  </>
                )}
              </div>
              {validationState.errors.map((e, i) => (
                <div key={i} className="text-rose-500">{e}</div>
              ))}
              {validationState.warnings.map((w, i) => (
                <div key={i} className="text-amber-500">{w}</div>
              ))}
            </div>
          )}

          {executionLogs.length > 0 && (
            <div className="max-h-40 overflow-y-auto space-y-1 text-[11px] font-mono bg-slate-50 dark:bg-[#14171A] p-2 rounded-lg">
              {executionLogs.map((l) => (
                <div key={l.nodeId} className="border-b border-slate-200/60 dark:border-[#2E3640] pb-1">
                  <span className="text-emerald-500">[{l.elapsedMs}ms]</span> {l.label}: {l.detail}
                </div>
              ))}
              {executionAnswer && (
                <div className="pt-1 text-[#4BB2CC] font-sans whitespace-pre-wrap">{executionAnswer.slice(0, 260)}</div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
