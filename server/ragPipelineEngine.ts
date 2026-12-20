import type { RAGPipelineEdge, RAGPipelineNode, RAGPipelineNodeType } from "../src/types.ts";

export const RAG_PIPELINE_NODE_TYPES: {
  type: RAGPipelineNodeType;
  label: string;
  category: "ingestion" | "indexing" | "retrieval" | "generation";
  defaultConfig: Record<string, unknown>;
}[] = [
  { type: "document_input", label: "Document Input", category: "ingestion", defaultConfig: { source: "upload" } },
  { type: "document_loader", label: "Document Loader", category: "ingestion", defaultConfig: { enableOcr: false } },
  { type: "text_cleaner", label: "Text Cleaner", category: "ingestion", defaultConfig: { normalizeWhitespace: true } },
  { type: "metadata_extractor", label: "Metadata Extractor", category: "ingestion", defaultConfig: { extractHeadings: true } },
  { type: "text_splitter", label: "Text Splitter", category: "indexing", defaultConfig: { strategy: "recursive", chunkSize: 512, chunkOverlap: 64 } },
  { type: "embedding_generator", label: "Embedding Generator", category: "indexing", defaultConfig: { provider: "local_multilingual", model: "local-multilingual-v1" } },
  { type: "vector_database", label: "Vector Database", category: "indexing", defaultConfig: { backend: "faiss_local", metric: "cosine" } },
  { type: "query_input", label: "Query Input", category: "retrieval", defaultConfig: { query: "" } },
  { type: "query_embedding", label: "Query Embedding", category: "retrieval", defaultConfig: { useKbModel: true } },
  { type: "retriever", label: "Retriever", category: "retrieval", defaultConfig: { topK: 5, threshold: 0.15 } },
  { type: "hybrid_search", label: "Hybrid Search (RRF)", category: "retrieval", defaultConfig: { denseWeight: 0.65, keywordWeight: 0.35 } },
  { type: "reranker", label: "Reranker", category: "retrieval", defaultConfig: { topN: 4 } },
  { type: "context_builder", label: "Context Builder", category: "generation", defaultConfig: { maxTokens: 3000 } },
  { type: "prompt_template", label: "Prompt Template", category: "generation", defaultConfig: { templateId: "prm_default_grounded" } },
  { type: "llm", label: "LLM Generator", category: "generation", defaultConfig: { provider: "gemini", model: "gemini-4-hydrogen" } },
  { type: "output_parser", label: "Output Parser", category: "generation", defaultConfig: { format: "markdown" } },
  { type: "citation_generator", label: "Citation Generator", category: "generation", defaultConfig: { includeSnippets: true } },
  { type: "response_output", label: "Response Output", category: "generation", defaultConfig: { returnTiming: true } },
];

const VALID_TYPE_SET = new Set<string>(RAG_PIPELINE_NODE_TYPES.map((n) => n.type));

const INCOMPATIBLE_PAIRS: [RAGPipelineNodeType, RAGPipelineNodeType][] = [
  ["document_input", "llm"],
  ["document_input", "response_output"],
  ["query_input", "text_splitter"],
  ["response_output", "document_input"],
];

export interface PipelineValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  topologicalOrder: string[];
}

export function validateRagPipeline(nodes: RAGPipelineNode[], edges: RAGPipelineEdge[]): PipelineValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!Array.isArray(nodes) || nodes.length === 0) {
    return { valid: false, errors: ["Pipeline must contain at least one node."], warnings: [], topologicalOrder: [] };
  }

  const nodeMap = new Map<string, RAGPipelineNode>();
  for (const n of nodes) {
    if (!n.id || typeof n.id !== "string") {
      errors.push("Every pipeline node must have a valid ID.");
      continue;
    }
    if (!VALID_TYPE_SET.has(n.nodeType)) {
      errors.push(`Unsupported node type: ${String(n.nodeType)}`);
    }
    nodeMap.set(n.id, n);
  }

  const adj = new Map<string, string[]>();
  const indeg = new Map<string, number>();
  const outdeg = new Map<string, number>();
  for (const id of nodeMap.keys()) {
    adj.set(id, []);
    indeg.set(id, 0);
    outdeg.set(id, 0);
  }

  for (const e of edges) {
    if (!nodeMap.has(e.source) || !nodeMap.has(e.target)) {
      errors.push(`Connection references missing node (${e.source} -> ${e.target}).`);
      continue;
    }
    if (e.source === e.target) {
      errors.push(`Self-loop detected on node '${nodeMap.get(e.source)?.label || e.source}'.`);
      continue;
    }
    const srcNode = nodeMap.get(e.source)!;
    const dstNode = nodeMap.get(e.target)!;
    for (const [badSrc, badDst] of INCOMPATIBLE_PAIRS) {
      if (srcNode.nodeType === badSrc && dstNode.nodeType === badDst) {
        errors.push(`Incompatible node connection: '${srcNode.label}' cannot connect directly to '${dstNode.label}'.`);
      }
    }
    adj.get(e.source)!.push(e.target);
    indeg.set(e.target, (indeg.get(e.target) || 0) + 1);
    outdeg.set(e.source, (outdeg.get(e.source) || 0) + 1);
  }

  // Topological sort (Kahn's algorithm)
  const queue: string[] = [];
  for (const [id, deg] of indeg.entries()) {
    if (deg === 0) queue.push(id);
  }
  const order: string[] = [];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    order.push(cur);
    for (const nxt of adj.get(cur) || []) {
      const nextDeg = (indeg.get(nxt) || 0) - 1;
      indeg.set(nxt, nextDeg);
      if (nextDeg === 0) queue.push(nxt);
    }
  }

  if (order.length !== nodeMap.size) {
    errors.push("Cycle detected in pipeline graph. RAG pipelines must be Directed Acyclic Graphs (DAG).");
  }

  if (nodeMap.size > 1) {
    for (const [id, n] of nodeMap.entries()) {
      const iDeg = edges.filter((e) => e.target === id).length;
      const oDeg = outdeg.get(id) || 0;
      if (iDeg === 0 && oDeg === 0) {
        warnings.push(`Node '${n.label}' is disconnected from the pipeline flow.`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    topologicalOrder: order,
  };
}
