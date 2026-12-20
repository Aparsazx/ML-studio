import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Router } from "express";
import type { Request, Response } from "express";
import { db, getRagStorageDir } from "./db.ts";
import {
  buildGroundedPrompt,
  chunkText,
  computeGenerationEstimates,
  computeRetrievalMetrics,
  cosineSimilarity,
  deleteVectorIndexFromDisk,
  estimateTokens,
  extractDocument,
  generateEmbeddings,
  generateRagAnswer,
  ingestFromUrl,
  probePythonRagService,
  PYTHON_SERVICE_URL,
  readVectorIndexFromDisk,
  resolveSafeRagPath,
  retrieveChunks,
  sanitizeProviderEndpointUrl,
  sanitizeRagId,
  validatePromptTemplateSpec,
  writeVectorIndexToDisk,
  type SearchableChunkRecord,
  type StoredVectorItem,
} from "./ragEngine.ts";
import { RAG_PIPELINE_NODE_TYPES, validateRagPipeline } from "./ragPipelineEngine.ts";
import type {
  ChunkingConfig,
  PromptTemplate,
  RAGChunkingStrategy,
  RAGEmbeddingProvider,
  RAGPipelineEdge,
  RAGPipelineNode,
  RAGTestCase,
  RAGVectorDBType,
  RetrievalConfig,
} from "../src/types.ts";

export const ragRouter = Router();

// Strict multi-user tenant isolation guard (active whenever authenticated through server.ts).
// Standalone unit tests mounting ragRouter directly without auth middleware have req.user === undefined.
ragRouter.use((req: Request, res: Response, next) => {
  const user = req.user;
  if (!user || user.role === "admin") {
    next();
    return;
  }
  const ownsWorkspaceProject = (projId: string | null | undefined): boolean => {
    if (!projId) return true;
    const row = db.prepare("SELECT user_id FROM projects WHERE id = ?").get(projId) as
      | { user_id?: string | null }
      | undefined;
    if (!row) return false;
    return row.user_id === user.id;
  };

  // Validate explicit project_id / workspace_project_id in query or body
  const qProj = req.query.project_id ? String(req.query.project_id) : null;
  const bProj = req.body?.project_id ? String(req.body.project_id) : null;
  const bWsProj = req.body?.workspace_project_id ? String(req.body.workspace_project_id) : null;
  if (qProj && !ownsWorkspaceProject(qProj)) {
    res.status(403).json({ error: "Access denied to workspace project." });
    return;
  }
  if (bProj && !ownsWorkspaceProject(bProj)) {
    res.status(403).json({ error: "Access denied to workspace project." });
    return;
  }
  if (bWsProj && !ownsWorkspaceProject(bWsProj)) {
    res.status(403).json({ error: "Access denied to workspace project." });
    return;
  }

  // Validate explicit knowledge_base_id in query or body
  const kbIds = [
    req.query.knowledge_base_id ? String(req.query.knowledge_base_id) : null,
    req.body?.knowledge_base_id ? String(req.body.knowledge_base_id) : null,
  ].filter(Boolean) as string[];
  for (const kbId of kbIds) {
    const kbRow = db.prepare("SELECT project_id FROM knowledge_bases WHERE id = ?").get(kbId) as
      | { project_id?: string }
      | undefined;
    if (kbRow && !ownsWorkspaceProject(kbRow.project_id)) {
      res.status(403).json({ error: "Access denied to knowledge base." });
      return;
    }
  }

  // Validate route-scoped resource IDs
  const pathParts = req.path.split("/").filter(Boolean);
  const checkTableOwner = (table: string, id: string, projectCol = "project_id"): boolean => {
    const row = db.prepare(`SELECT ${projectCol} as pid FROM ${table} WHERE id = ?`).get(id) as
      | { pid?: string }
      | undefined;
    if (!row) return true; // Let handler return 404
    return ownsWorkspaceProject(row.pid);
  };

  if (pathParts[0] === "projects" && pathParts[1]) {
    if (!checkTableOwner("rag_projects", pathParts[1], "workspace_project_id")) {
      res.status(403).json({ error: "Access denied to RAG project." });
      return;
    }
  } else if (pathParts[0] === "knowledge-bases" && pathParts[1] && pathParts[1] !== "import") {
    if (!checkTableOwner("knowledge_bases", pathParts[1])) {
      res.status(403).json({ error: "Access denied to knowledge base." });
      return;
    }
  } else if (pathParts[0] === "documents" && pathParts[1]) {
    const docRow = db
      .prepare("SELECT kb.project_id as pid FROM documents d JOIN knowledge_bases kb ON d.knowledge_base_id = kb.id WHERE d.id = ?")
      .get(pathParts[1]) as { pid?: string } | undefined;
    if (docRow && !ownsWorkspaceProject(docRow.pid)) {
      res.status(403).json({ error: "Access denied to document." });
      return;
    }
  } else if (pathParts[0] === "prompts" && pathParts[1] && !["validate", "test"].includes(pathParts[1])) {
    if (!checkTableOwner("prompt_templates", pathParts[1])) {
      res.status(403).json({ error: "Access denied to prompt template." });
      return;
    }
  } else if (pathParts[0] === "pipelines" && pathParts[1] && !["validate", "execute"].includes(pathParts[1])) {
    if (!checkTableOwner("rag_pipelines", pathParts[1])) {
      res.status(403).json({ error: "Access denied to pipeline." });
      return;
    }
  } else if (pathParts[0] === "conversations" && pathParts[1]) {
    const convRow = db
      .prepare("SELECT rp.workspace_project_id as pid FROM rag_conversations c JOIN rag_projects rp ON c.rag_project_id = rp.id WHERE c.id = ?")
      .get(pathParts[1]) as { pid?: string } | undefined;
    if (convRow && !ownsWorkspaceProject(convRow.pid)) {
      res.status(403).json({ error: "Access denied to conversation." });
      return;
    }
  } else if (pathParts[0] === "eval" && pathParts[1] === "datasets" && pathParts[2]) {
    if (!checkTableOwner("rag_test_datasets", pathParts[2])) {
      res.status(403).json({ error: "Access denied to evaluation dataset." });
      return;
    }
  }

  // Prevent unscoped global listing of dashboard/projects/knowledge-bases by non-admin authenticated users
  if (req.method === "GET" && ["dashboard", "projects", "knowledge-bases"].includes(pathParts[0]) && !qProj) {
    const ownedProj = db
      .prepare("SELECT id FROM projects WHERE user_id = ? ORDER BY created_at ASC LIMIT 1")
      .get(user.id) as { id?: string } | undefined;
    if (ownedProj?.id) {
      req.query.project_id = ownedProj.id;
    }
  }

  next();
});

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getAppSetting(key: string, fallback: string): string {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as { value: string } | undefined;
  return row?.value ?? fallback;
}

function parseKbRow(r: Record<string, unknown>) {
  const kbId = String(r.id);
  const docCount = (db.prepare("SELECT COUNT(*) as c FROM documents WHERE knowledge_base_id = ?").get(kbId) as { c: number }).c;
  const chunkCount = (db.prepare("SELECT COUNT(*) as c FROM document_chunks WHERE knowledge_base_id = ?").get(kbId) as { c: number }).c;
  const vecRow = db.prepare("SELECT vector_count FROM vector_indexes WHERE knowledge_base_id = ?").get(kbId) as { vector_count: number } | undefined;
  return {
    id: kbId,
    project_id: String(r.project_id),
    name: String(r.name),
    description: String(r.description || ""),
    chunking_strategy: String(r.chunking_strategy) as RAGChunkingStrategy,
    chunk_size: Number(r.chunk_size || 512),
    chunk_overlap: Number(r.chunk_overlap || 64),
    min_chunk_length: Number(r.min_chunk_length || 40),
    max_chunk_length: Number(r.max_chunk_length || 2000),
    separators: JSON.parse(String(r.separators_json || '["\\n\\n","\\n",". "," "]')) as string[],
    preserve_headings: Boolean(r.preserve_headings),
    preserve_metadata: Boolean(r.preserve_metadata),
    remove_empty_chunks: Boolean(r.remove_empty_chunks),
    embedding_provider: String(r.embedding_provider) as RAGEmbeddingProvider,
    embedding_model: String(r.embedding_model),
    embedding_dimensions: Number(r.embedding_dimensions || 384),
    vector_db_type: String(r.vector_db_type) as RAGVectorDBType,
    index_status: String(r.index_status || "empty"),
    index_compatible: Boolean(r.index_compatible),
    last_indexed_at: r.last_indexed_at ? String(r.last_indexed_at) : null,
    document_count: docCount,
    chunk_count: chunkCount,
    vector_count: vecRow?.vector_count ?? 0,
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

function parsePromptRow(r: Record<string, unknown>): PromptTemplate {
  return {
    id: String(r.id),
    project_id: String(r.project_id),
    name: String(r.name),
    description: String(r.description || ""),
    system_prompt: String(r.system_prompt),
    user_prompt_template: String(r.user_prompt_template),
    context_template: String(r.context_template),
    citation_instructions: String(r.citation_instructions),
    fallback_behavior: String(r.fallback_behavior),
    version: Number(r.version || 1),
    versions: JSON.parse(String(r.versions_json || "[]")),
    is_default: Boolean(r.is_default),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
  };
}

function defaultRetrievalConfig(): RetrievalConfig {
  return {
    searchMode: "hybrid",
    topK: Number(getAppSetting("rag_default_top_k", "5")) || 5,
    similarityThreshold: Number(getAppSetting("rag_default_threshold", "0.15")) || 0.15,
    rrfK: 60,
    denseWeight: 0.65,
    keywordWeight: 0.35,
    rerankEnabled: true,
    rerankTopN: 5,
  };
}

// --- BACKGROUND INDEXING QUEUE ---
const CANCELLED_JOBS = new Set<string>();
const JOB_QUEUE: string[] = [];
let QUEUE_PROCESSING = false;

async function indexSingleDocumentForKb(params: {
  kb: ReturnType<typeof parseKbRow>;
  documentId: string;
  extractedText: string;
  documentName: string;
}): Promise<{ chunkCount: number; dimensions: number }> {
  const { kb, documentId, extractedText, documentName } = params;
  const chunkConfig: ChunkingConfig = {
    strategy: kb.chunking_strategy,
    chunkSize: kb.chunk_size,
    chunkOverlap: kb.chunk_overlap,
    minChunkLength: kb.min_chunk_length,
    maxChunkLength: kb.max_chunk_length,
    separators: kb.separators,
    preserveHeadings: kb.preserve_headings,
    preserveMetadata: kb.preserve_metadata,
    removeEmptyChunks: kb.remove_empty_chunks,
  };

  const generated = chunkText(extractedText, documentName, chunkConfig);
  const now = new Date().toISOString();

  // Remove any prior chunks for incremental/idempotent replacement
  db.prepare("DELETE FROM document_chunks WHERE document_id = ?").run(documentId);

  const insertChunk = db.prepare(`
    INSERT INTO document_chunks (
      id, document_id, knowledge_base_id, chunk_index, content, token_estimate, char_count,
      page_number, section, metadata_json, embedding_status, embedding_model, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const chunkIds: string[] = [];
  for (const ch of generated) {
    const cid = uid("chk");
    chunkIds.push(cid);
    insertChunk.run(
      cid,
      documentId,
      kb.id,
      ch.chunkIndex,
      ch.content,
      ch.tokenEstimate,
      ch.charCount,
      ch.pageNumber,
      ch.section,
      JSON.stringify(ch.metadata),
      "pending",
      kb.embedding_model,
      now
    );
  }

  let actualDims = kb.embedding_dimensions;
  const vectors: number[][] = [];
  if (generated.length > 0) {
    const embRes = await generateEmbeddings({
      texts: generated.map((g) => g.content),
      provider: kb.embedding_provider,
      modelName: kb.embedding_model,
      dimensions: kb.embedding_dimensions,
      normalize: true,
      ollamaUrl: getAppSetting("ollama_url", "http://localhost:11434"),
      openaiBaseUrl: getAppSetting("openai_base_url", "http://localhost:1234/v1"),
    });
    actualDims = embRes.dimensions;
    vectors.push(...embRes.vectors);
  }

  const docRow = db.prepare("SELECT file_type, created_at FROM documents WHERE id = ?").get(documentId) as
    | { file_type: string; created_at: string }
    | undefined;

  const existingIndex = readVectorIndexFromDisk(kb.id);
  // If dimensions or model match, retain vectors from other docs in this KB; otherwise start fresh for this index
  const compatibleExisting =
    existingIndex &&
    existingIndex.embeddingModel === kb.embedding_model &&
    existingIndex.embeddingProvider === kb.embedding_provider &&
    existingIndex.dimensions === actualDims;

  const retainedItems: StoredVectorItem[] = compatibleExisting
    ? existingIndex.items.filter((it) => it.documentId !== documentId)
    : [];

  const newItems: StoredVectorItem[] = generated.map((ch, i) => ({
    chunkId: chunkIds[i],
    documentId,
    documentName,
    fileType: docRow?.file_type || "txt",
    chunkIndex: ch.chunkIndex,
    pageNumber: ch.pageNumber,
    section: ch.section,
    createdAt: docRow?.created_at || now,
    vector: vectors[i] || [],
  }));

  const mergedItems = [...retainedItems, ...newItems];
  const indexPath = writeVectorIndexToDisk({
    knowledgeBaseId: kb.id,
    backendType: kb.vector_db_type,
    embeddingProvider: kb.embedding_provider,
    embeddingModel: kb.embedding_model,
    dimensions: actualDims,
    metric: "cosine",
    updatedAt: now,
    items: mergedItems,
  });

  // Also sync to Python FastAPI vector store if running
  const py = await probePythonRagService();
  if (py.available && mergedItems.length > 0) {
    fetch(`${PYTHON_SERVICE_URL}/rag/vectors/upsert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        knowledge_base_id: kb.id,
        backend_type: kb.vector_db_type,
        dimensions: actualDims,
        embedding_model: kb.embedding_model,
        items: mergedItems,
      }),
    }).catch(() => {});
  }

  db.prepare(`UPDATE document_chunks SET embedding_status = 'embedded', embedding_model = ? WHERE document_id = ?`).run(
    kb.embedding_model,
    documentId
  );

  db.prepare(`
    UPDATE documents SET chunk_count = ?, status = 'indexed', error_message = '', updated_at = ? WHERE id = ?
  `).run(generated.length, now, documentId);

  db.prepare(`
    INSERT INTO vector_indexes (
      id, knowledge_base_id, backend_type, embedding_provider, embedding_model, dimensions,
      vector_count, metric, index_path, compatible, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'cosine', ?, 1, 'ready', ?, ?)
    ON CONFLICT(knowledge_base_id) DO UPDATE SET
      backend_type = excluded.backend_type,
      embedding_provider = excluded.embedding_provider,
      embedding_model = excluded.embedding_model,
      dimensions = excluded.dimensions,
      vector_count = excluded.vector_count,
      index_path = excluded.index_path,
      compatible = 1,
      status = 'ready',
      updated_at = excluded.updated_at
  `).run(
    uid("vidx"),
    kb.id,
    kb.vector_db_type,
    kb.embedding_provider,
    kb.embedding_model,
    actualDims,
    mergedItems.length,
    indexPath,
    now,
    now
  );

  db.prepare(`
    UPDATE knowledge_bases
    SET embedding_dimensions = ?, index_status = 'ready', index_compatible = 1, last_indexed_at = ?, updated_at = ?
    WHERE id = ?
  `).run(actualDims, now, now, kb.id);

  return { chunkCount: generated.length, dimensions: actualDims };
}

async function processIndexingQueue(): Promise<void> {
  if (QUEUE_PROCESSING) return;
  QUEUE_PROCESSING = true;
  try {
    while (JOB_QUEUE.length > 0) {
      const jobId = JOB_QUEUE.shift()!;
      const jobRow = db.prepare("SELECT * FROM indexing_jobs WHERE id = ?").get(jobId) as Record<string, unknown> | undefined;
      if (!jobRow || String(jobRow.status) === "cancelled" || CANCELLED_JOBS.has(jobId)) continue;

      const kbId = String(jobRow.knowledge_base_id);
      const kbRaw = db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(kbId) as Record<string, unknown> | undefined;
      if (!kbRaw) {
        db.prepare("UPDATE indexing_jobs SET status = 'failed', error_message = 'Knowledge base deleted', completed_at = ? WHERE id = ?").run(
          new Date().toISOString(),
          jobId
        );
        continue;
      }

      const payload = JSON.parse(String(jobRow.payload_json || "{}")) as { documentIds?: string[]; rebuildAll?: boolean };
      const startedAt = new Date().toISOString();
      db.prepare("UPDATE indexing_jobs SET status = 'running', started_at = ? WHERE id = ?").run(startedAt, jobId);
      db.prepare("UPDATE knowledge_bases SET index_status = 'indexing' WHERE id = ?").run(kbId);

      try {
        const kb = parseKbRow(kbRaw);
        const docRows = (
          payload.rebuildAll
            ? db.prepare("SELECT * FROM documents WHERE knowledge_base_id = ?").all(kbId)
            : payload.documentIds?.length
            ? db
                .prepare(
                  `SELECT * FROM documents WHERE knowledge_base_id = ? AND id IN (${payload.documentIds.map(() => "?").join(",")})`
                )
                .all(kbId, ...payload.documentIds)
            : []
        ) as Record<string, unknown>[];

        if (payload.rebuildAll) {
          deleteVectorIndexFromDisk(kbId);
          db.prepare("DELETE FROM document_chunks WHERE knowledge_base_id = ?").run(kbId);
        }

        let processedDocs = 0;
        let totalChunks = 0;

        for (const d of docRows) {
          if (CANCELLED_JOBS.has(jobId)) {
            db.prepare("UPDATE indexing_jobs SET status = 'cancelled', completed_at = ? WHERE id = ?").run(
              new Date().toISOString(),
              jobId
            );
            break;
          }
          const docId = String(d.id);
          const extractedPath = String(d.extracted_text_path);
          if (!fs.existsSync(extractedPath)) {
            db.prepare("UPDATE documents SET status = 'error', error_message = 'Extracted text file missing from disk' WHERE id = ?").run(docId);
            continue;
          }
          const text = fs.readFileSync(extractedPath, "utf8");
          const res = await indexSingleDocumentForKb({
            kb: parseKbRow(db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(kbId) as Record<string, unknown>),
            documentId: docId,
            extractedText: text,
            documentName: String(d.filename),
          });
          processedDocs += 1;
          totalChunks += res.chunkCount;

          db.prepare(`
            UPDATE indexing_jobs
            SET processed_documents = ?, total_chunks = ?, processed_chunks = ?, total_embeddings = ?
            WHERE id = ?
          `).run(processedDocs, totalChunks, totalChunks, totalChunks, jobId);
        }

        if (!CANCELLED_JOBS.has(jobId)) {
          const finalVecCount = (
            db.prepare("SELECT COUNT(*) as c FROM document_chunks WHERE knowledge_base_id = ? AND embedding_status = 'embedded'").get(kbId) as {
              c: number;
            }
          ).c;
          db.prepare(`
            UPDATE indexing_jobs
            SET status = 'completed', processed_documents = ?, total_chunks = ?, processed_chunks = ?, total_embeddings = ?, completed_at = ?
            WHERE id = ?
          `).run(processedDocs, totalChunks, totalChunks, finalVecCount, new Date().toISOString(), jobId);
          db.prepare("UPDATE knowledge_bases SET index_status = ? WHERE id = ?").run(finalVecCount > 0 ? "ready" : "empty", kbId);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Indexing job failed";
        db.prepare("UPDATE indexing_jobs SET status = 'failed', error_message = ?, completed_at = ? WHERE id = ?").run(
          msg,
          new Date().toISOString(),
          jobId
        );
        db.prepare("UPDATE knowledge_bases SET index_status = 'error' WHERE id = ?").run(kbId);
      }
    }
  } finally {
    QUEUE_PROCESSING = false;
  }
}

function enqueueIndexingJob(kbId: string, jobType: string, documentIds: string[], rebuildAll = false) {
  const jobId = uid("rjob");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO indexing_jobs (
      id, knowledge_base_id, job_type, status, total_documents, processed_documents,
      total_chunks, processed_chunks, total_embeddings, payload_json, error_message, created_at
    ) VALUES (?, ?, ?, 'queued', ?, 0, 0, 0, 0, ?, '', ?)
  `).run(jobId, kbId, jobType, documentIds.length, JSON.stringify({ documentIds, rebuildAll }), now);

  JOB_QUEUE.push(jobId);
  setImmediate(() => {
    processIndexingQueue().catch(() => {});
  });
  return db.prepare("SELECT * FROM indexing_jobs WHERE id = ?").get(jobId);
}

// 1. CAPABILITIES
ragRouter.get("/capabilities", async (_req: Request, res: Response) => {
  const py = await probePythonRagService();
  res.json({
    pythonAvailable: py.available,
    pythonDevice: py.device,
    pythonCapabilities: py.capabilities,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    storageRoot: getRagStorageDir(),
    pipelineNodeTypes: RAG_PIPELINE_NODE_TYPES,
  });
});

// 2. RAG DASHBOARD
ragRouter.get("/dashboard", (req: Request, res: Response) => {
  const workspaceProjectId = req.query.project_id ? String(req.query.project_id) : null;

  const totalRagProjects = (
    workspaceProjectId
      ? db.prepare("SELECT COUNT(*) as c FROM rag_projects WHERE workspace_project_id = ?").get(workspaceProjectId)
      : db.prepare("SELECT COUNT(*) as c FROM rag_projects").get()
  ) as { c: number };

  const totalKnowledgeBases = (
    workspaceProjectId
      ? db.prepare("SELECT COUNT(*) as c FROM knowledge_bases WHERE project_id = ?").get(workspaceProjectId)
      : db.prepare("SELECT COUNT(*) as c FROM knowledge_bases").get()
  ) as { c: number };

  const totalDocs = (db.prepare("SELECT COUNT(*) as c FROM documents WHERE status = 'indexed'").get() as { c: number }).c;
  const totalChunks = (db.prepare("SELECT COUNT(*) as c FROM document_chunks").get() as { c: number }).c;
  const totalEmbeddings = (
    db.prepare("SELECT COALESCE(SUM(vector_count), 0) as s FROM vector_indexes").get() as { s: number }
  ).s;

  const queryStats = db
    .prepare(`
      SELECT
        COUNT(*) as total_queries,
        COALESCE(AVG(total_time_ms), 0) as avg_ms,
        COALESCE(SUM(CASE WHEN grounded_match = 1 THEN 1 ELSE 0 END), 0) as matched_queries
      FROM rag_messages
      WHERE role = 'assistant'
    `)
    .get() as { total_queries: number; avg_ms: number; matched_queries: number };

  const lastJob = db
    .prepare("SELECT id, knowledge_base_id, job_type, status, completed_at, created_at FROM indexing_jobs ORDER BY created_at DESC LIMIT 1")
    .get() as Record<string, unknown> | undefined;

  const recentProjectsRaw = (
    workspaceProjectId
      ? db
          .prepare(`
            SELECT rp.*, kb.name as knowledge_base_name,
              (SELECT COUNT(*) FROM documents d WHERE d.knowledge_base_id = rp.knowledge_base_id) as document_count,
              (SELECT COUNT(*) FROM document_chunks c WHERE c.knowledge_base_id = rp.knowledge_base_id) as chunk_count
            FROM rag_projects rp
            LEFT JOIN knowledge_bases kb ON rp.knowledge_base_id = kb.id
            WHERE rp.workspace_project_id = ?
            ORDER BY rp.updated_at DESC
          `)
          .all(workspaceProjectId)
      : db
          .prepare(`
            SELECT rp.*, kb.name as knowledge_base_name,
              (SELECT COUNT(*) FROM documents d WHERE d.knowledge_base_id = rp.knowledge_base_id) as document_count,
              (SELECT COUNT(*) FROM document_chunks c WHERE c.knowledge_base_id = rp.knowledge_base_id) as chunk_count
            FROM rag_projects rp
            LEFT JOIN knowledge_bases kb ON rp.knowledge_base_id = kb.id
            ORDER BY rp.updated_at DESC
          `)
          .all()
  ) as Record<string, unknown>[];

  const retrievalSuccessRate =
    queryStats.total_queries > 0 ? Number(((queryStats.matched_queries / queryStats.total_queries) * 100).toFixed(1)) : 0;

  res.json({
    stats: {
      totalProjects: totalRagProjects.c,
      totalKnowledgeBases: totalKnowledgeBases.c,
      totalDocuments: totalDocs,
      totalChunks,
      totalEmbeddings,
      totalQueries: queryStats.total_queries,
      avgResponseTimeMs: Math.round(queryStats.avg_ms || 0),
      retrievalSuccessRate,
      lastIndexingOp: lastJob || null,
      currentEmbeddingModel: getAppSetting("rag_default_embedding_model", "local-multilingual-v1"),
      currentLlmProvider: getAppSetting("ai_provider", "gemini"),
    },
    recentProjects: recentProjectsRaw.map((p) => ({
      id: String(p.id),
      workspace_project_id: String(p.workspace_project_id),
      name: String(p.name),
      description: String(p.description || ""),
      knowledge_base_id: p.knowledge_base_id ? String(p.knowledge_base_id) : null,
      knowledge_base_name: p.knowledge_base_name ? String(p.knowledge_base_name) : undefined,
      embedding_provider: String(p.embedding_provider),
      embedding_model: String(p.embedding_model),
      llm_provider: String(p.llm_provider),
      llm_model: String(p.llm_model),
      retrieval_config: JSON.parse(String(p.retrieval_config_json || "{}")),
      prompt_template_id: p.prompt_template_id ? String(p.prompt_template_id) : null,
      pipeline_id: p.pipeline_id ? String(p.pipeline_id) : null,
      document_count: Number(p.document_count || 0),
      chunk_count: Number(p.chunk_count || 0),
      created_at: String(p.created_at),
      updated_at: String(p.updated_at),
    })),
  });
});

// 3. RAG PROJECTS CRUD
ragRouter.get("/projects", (req: Request, res: Response) => {
  const workspaceProjectId = req.query.project_id ? String(req.query.project_id) : null;
  const rows = (
    workspaceProjectId
      ? db
          .prepare(`
            SELECT rp.*, kb.name as knowledge_base_name,
              (SELECT COUNT(*) FROM documents d WHERE d.knowledge_base_id = rp.knowledge_base_id) as document_count,
              (SELECT COUNT(*) FROM document_chunks c WHERE c.knowledge_base_id = rp.knowledge_base_id) as chunk_count
            FROM rag_projects rp
            LEFT JOIN knowledge_bases kb ON rp.knowledge_base_id = kb.id
            WHERE rp.workspace_project_id = ?
            ORDER BY rp.updated_at DESC
          `)
          .all(workspaceProjectId)
      : db
          .prepare(`
            SELECT rp.*, kb.name as knowledge_base_name,
              (SELECT COUNT(*) FROM documents d WHERE d.knowledge_base_id = rp.knowledge_base_id) as document_count,
              (SELECT COUNT(*) FROM document_chunks c WHERE c.knowledge_base_id = rp.knowledge_base_id) as chunk_count
            FROM rag_projects rp
            LEFT JOIN knowledge_bases kb ON rp.knowledge_base_id = kb.id
            ORDER BY rp.updated_at DESC
          `)
          .all()
  ) as Record<string, unknown>[];

  res.json(
    rows.map((p) => ({
      id: String(p.id),
      workspace_project_id: String(p.workspace_project_id),
      name: String(p.name),
      description: String(p.description || ""),
      knowledge_base_id: p.knowledge_base_id ? String(p.knowledge_base_id) : null,
      knowledge_base_name: p.knowledge_base_name ? String(p.knowledge_base_name) : undefined,
      embedding_provider: String(p.embedding_provider),
      embedding_model: String(p.embedding_model),
      llm_provider: String(p.llm_provider),
      llm_model: String(p.llm_model),
      retrieval_config: JSON.parse(String(p.retrieval_config_json || "{}")),
      prompt_template_id: p.prompt_template_id ? String(p.prompt_template_id) : null,
      pipeline_id: p.pipeline_id ? String(p.pipeline_id) : null,
      document_count: Number(p.document_count || 0),
      chunk_count: Number(p.chunk_count || 0),
      created_at: String(p.created_at),
      updated_at: String(p.updated_at),
    }))
  );
});

ragRouter.post("/projects", (req: Request, res: Response) => {
  const {
    workspace_project_id = "proj_default",
    name,
    description = "",
    knowledge_base_id = null,
    embedding_provider = getAppSetting("rag_default_embedding_provider", "local_multilingual"),
    embedding_model = getAppSetting("rag_default_embedding_model", "local-multilingual-v1"),
    llm_provider = getAppSetting("ai_provider", "gemini"),
    llm_model = getAppSetting("ai_model", "gemini-4-hydrogen"),
    retrieval_config = defaultRetrievalConfig(),
    prompt_template_id = "prm_default_grounded",
    pipeline_id = null,
  } = req.body ?? {};

  if (!name || typeof name !== "string" || !name.trim()) {
    res.status(400).json({ error: "RAG project name is required." });
    return;
  }

  const id = uid("ragproj");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO rag_projects (
      id, workspace_project_id, name, description, knowledge_base_id, embedding_provider, embedding_model,
      llm_provider, llm_model, retrieval_config_json, prompt_template_id, pipeline_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    workspace_project_id,
    name.trim(),
    String(description),
    knowledge_base_id,
    embedding_provider,
    embedding_model,
    llm_provider,
    llm_model,
    JSON.stringify(retrieval_config),
    prompt_template_id,
    pipeline_id,
    now,
    now
  );
  res.status(201).json(db.prepare("SELECT * FROM rag_projects WHERE id = ?").get(id));
});

ragRouter.patch("/projects/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare("SELECT * FROM rag_projects WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "RAG project not found." });
    return;
  }
  const body = req.body ?? {};
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE rag_projects SET
      name = ?, description = ?, knowledge_base_id = ?, embedding_provider = ?, embedding_model = ?,
      llm_provider = ?, llm_model = ?, retrieval_config_json = ?, prompt_template_id = ?, pipeline_id = ?, updated_at = ?
    WHERE id = ?
  `).run(
    typeof body.name === "string" && body.name.trim() ? body.name.trim() : String(existing.name),
    body.description !== undefined ? String(body.description) : String(existing.description),
    body.knowledge_base_id !== undefined ? body.knowledge_base_id : existing.knowledge_base_id,
    body.embedding_provider || String(existing.embedding_provider),
    body.embedding_model || String(existing.embedding_model),
    body.llm_provider || String(existing.llm_provider),
    body.llm_model || String(existing.llm_model),
    body.retrieval_config ? JSON.stringify(body.retrieval_config) : String(existing.retrieval_config_json),
    body.prompt_template_id !== undefined ? body.prompt_template_id : existing.prompt_template_id,
    body.pipeline_id !== undefined ? body.pipeline_id : existing.pipeline_id,
    now,
    id
  );
  res.json(db.prepare("SELECT * FROM rag_projects WHERE id = ?").get(id));
});

ragRouter.post("/projects/:id/duplicate", (req: Request, res: Response) => {
  const existing = db.prepare("SELECT * FROM rag_projects WHERE id = ?").get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "RAG project not found." });
    return;
  }
  const id = uid("ragproj");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO rag_projects (
      id, workspace_project_id, name, description, knowledge_base_id, embedding_provider, embedding_model,
      llm_provider, llm_model, retrieval_config_json, prompt_template_id, pipeline_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(existing.workspace_project_id),
    `${String(existing.name)} (Copy)`,
    String(existing.description || ""),
    existing.knowledge_base_id ? String(existing.knowledge_base_id) : null,
    String(existing.embedding_provider),
    String(existing.embedding_model),
    String(existing.llm_provider),
    String(existing.llm_model),
    String(existing.retrieval_config_json || "{}"),
    existing.prompt_template_id ? String(existing.prompt_template_id) : null,
    existing.pipeline_id ? String(existing.pipeline_id) : null,
    now,
    now
  );
  res.status(201).json(db.prepare("SELECT * FROM rag_projects WHERE id = ?").get(id));
});

ragRouter.get("/projects/:id/export", (req: Request, res: Response) => {
  const row = db.prepare("SELECT * FROM rag_projects WHERE id = ?").get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: "RAG project not found." });
    return;
  }
  res.json({ format: "ml_studio_rag_project_v1", project: row, exported_at: new Date().toISOString() });
});

ragRouter.delete("/projects/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM rag_projects WHERE id = ?").run(req.params.id);
  res.json({ deleted: true });
});

// 4. KNOWLEDGE BASES
ragRouter.get("/knowledge-bases", (req: Request, res: Response) => {
  const projectId = req.query.project_id ? String(req.query.project_id) : null;
  const rows = (
    projectId
      ? db.prepare("SELECT * FROM knowledge_bases WHERE project_id = ? ORDER BY updated_at DESC").all(projectId)
      : db.prepare("SELECT * FROM knowledge_bases ORDER BY updated_at DESC").all()
  ) as Record<string, unknown>[];
  res.json(rows.map(parseKbRow));
});

ragRouter.post("/knowledge-bases", (req: Request, res: Response) => {
  const b = req.body ?? {};
  if (!b.name || typeof b.name !== "string" || !b.name.trim()) {
    res.status(400).json({ error: "Knowledge base name is required." });
    return;
  }
  const id = uid("kb");
  const now = new Date().toISOString();
  const storageDir = resolveSafeRagPath("documents", id);
  fs.mkdirSync(storageDir, { recursive: true });

  db.prepare(`
    INSERT INTO knowledge_bases (
      id, project_id, name, description, chunking_strategy, chunk_size, chunk_overlap,
      min_chunk_length, max_chunk_length, separators_json, preserve_headings, preserve_metadata,
      remove_empty_chunks, embedding_provider, embedding_model, embedding_dimensions,
      vector_db_type, index_status, index_compatible, storage_dir, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'empty', 1, ?, ?, ?)
  `).run(
    id,
    b.project_id || "proj_default",
    b.name.trim(),
    String(b.description || ""),
    b.chunking_strategy || "recursive",
    Number(b.chunk_size || 512),
    Number(b.chunk_overlap ?? 64),
    Number(b.min_chunk_length || 40),
    Number(b.max_chunk_length || 2000),
    JSON.stringify(Array.isArray(b.separators) ? b.separators : ["\n\n", "\n", ". ", " "]),
    b.preserve_headings === false ? 0 : 1,
    b.preserve_metadata === false ? 0 : 1,
    b.remove_empty_chunks === false ? 0 : 1,
    b.embedding_provider || getAppSetting("rag_default_embedding_provider", "local_multilingual"),
    b.embedding_model || getAppSetting("rag_default_embedding_model", "local-multilingual-v1"),
    Number(b.embedding_dimensions || 384),
    b.vector_db_type || getAppSetting("rag_default_vector_db", "faiss_local"),
    storageDir,
    now,
    now
  );

  res.status(201).json(parseKbRow(db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(id) as Record<string, unknown>));
});

ragRouter.patch("/knowledge-bases/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Knowledge base not found." });
    return;
  }
  const b = req.body ?? {};
  const nextProvider = b.embedding_provider || String(existing.embedding_provider);
  const nextModel = b.embedding_model || String(existing.embedding_model);
  const nextDims = Number(b.embedding_dimensions || existing.embedding_dimensions);

  const vecRow = db.prepare("SELECT vector_count, embedding_provider, embedding_model, dimensions FROM vector_indexes WHERE knowledge_base_id = ?").get(id) as
    | { vector_count: number; embedding_provider: string; embedding_model: string; dimensions: number }
    | undefined;

  let indexCompatible = Number(existing.index_compatible);
  let indexStatus = String(existing.index_status);
  if (
    vecRow &&
    vecRow.vector_count > 0 &&
    (vecRow.embedding_provider !== nextProvider || vecRow.embedding_model !== nextModel || vecRow.dimensions !== nextDims)
  ) {
    indexCompatible = 0;
    indexStatus = "incompatible";
    db.prepare("UPDATE vector_indexes SET compatible = 0, status = 'incompatible' WHERE knowledge_base_id = ?").run(id);
    db.prepare("UPDATE document_chunks SET embedding_status = 'incompatible' WHERE knowledge_base_id = ?").run(id);
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE knowledge_bases SET
      name = ?, description = ?, chunking_strategy = ?, chunk_size = ?, chunk_overlap = ?,
      min_chunk_length = ?, max_chunk_length = ?, separators_json = ?, preserve_headings = ?,
      preserve_metadata = ?, remove_empty_chunks = ?, embedding_provider = ?, embedding_model = ?,
      embedding_dimensions = ?, vector_db_type = ?, index_status = ?, index_compatible = ?, updated_at = ?
    WHERE id = ?
  `).run(
    typeof b.name === "string" && b.name.trim() ? b.name.trim() : String(existing.name),
    b.description !== undefined ? String(b.description) : String(existing.description),
    b.chunking_strategy || String(existing.chunking_strategy),
    Number(b.chunk_size || existing.chunk_size),
    b.chunk_overlap !== undefined ? Number(b.chunk_overlap) : Number(existing.chunk_overlap),
    Number(b.min_chunk_length || existing.min_chunk_length),
    Number(b.max_chunk_length || existing.max_chunk_length),
    b.separators ? JSON.stringify(b.separators) : String(existing.separators_json),
    b.preserve_headings !== undefined ? (b.preserve_headings ? 1 : 0) : Number(existing.preserve_headings),
    b.preserve_metadata !== undefined ? (b.preserve_metadata ? 1 : 0) : Number(existing.preserve_metadata),
    b.remove_empty_chunks !== undefined ? (b.remove_empty_chunks ? 1 : 0) : Number(existing.remove_empty_chunks),
    nextProvider,
    nextModel,
    nextDims,
    b.vector_db_type || String(existing.vector_db_type),
    indexStatus,
    indexCompatible,
    now,
    id
  );

  res.json(parseKbRow(db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(id) as Record<string, unknown>));
});

ragRouter.post("/knowledge-bases/:id/duplicate", (req: Request, res: Response) => {
  const existing = db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Knowledge base not found." });
    return;
  }
  const id = uid("kb");
  const now = new Date().toISOString();
  const storageDir = resolveSafeRagPath("documents", id);
  fs.mkdirSync(storageDir, { recursive: true });
  db.prepare(`
    INSERT INTO knowledge_bases (
      id, project_id, name, description, chunking_strategy, chunk_size, chunk_overlap,
      min_chunk_length, max_chunk_length, separators_json, preserve_headings, preserve_metadata,
      remove_empty_chunks, embedding_provider, embedding_model, embedding_dimensions,
      vector_db_type, index_status, index_compatible, storage_dir, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'empty', 1, ?, ?, ?)
  `).run(
    id,
    String(existing.project_id),
    `${String(existing.name)} (Copy)`,
    String(existing.description || ""),
    String(existing.chunking_strategy),
    Number(existing.chunk_size || 512),
    Number(existing.chunk_overlap || 64),
    Number(existing.min_chunk_length || 40),
    Number(existing.max_chunk_length || 2000),
    String(existing.separators_json || "[]"),
    Number(existing.preserve_headings || 0),
    Number(existing.preserve_metadata || 0),
    Number(existing.remove_empty_chunks || 0),
    String(existing.embedding_provider),
    String(existing.embedding_model),
    Number(existing.embedding_dimensions || 384),
    String(existing.vector_db_type),
    storageDir,
    now,
    now
  );
  res.status(201).json(parseKbRow(db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(id) as Record<string, unknown>));
});

ragRouter.get("/knowledge-bases/:id/export", (req: Request, res: Response) => {
  const existing = db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Knowledge base not found." });
    return;
  }
  res.json({
    format: "ml_studio_kb_config_v1",
    config: parseKbRow(existing),
    exported_at: new Date().toISOString(),
  });
});

ragRouter.post("/knowledge-bases/import", (req: Request, res: Response) => {
  const { project_id = "proj_default", payload } = (req.body ?? {}) as {
    project_id?: string;
    payload?: { format?: string; config?: Record<string, unknown> };
  };
  if (!payload || payload.format !== "ml_studio_kb_config_v1" || !payload.config) {
    res.status(400).json({ error: "Invalid KB configuration package." });
    return;
  }
  const c = payload.config;
  const id = uid("kb");
  const now = new Date().toISOString();
  const storageDir = resolveSafeRagPath("documents", id);
  fs.mkdirSync(storageDir, { recursive: true });
  db.prepare(`
    INSERT INTO knowledge_bases (
      id, project_id, name, description, chunking_strategy, chunk_size, chunk_overlap,
      min_chunk_length, max_chunk_length, separators_json, preserve_headings, preserve_metadata,
      remove_empty_chunks, embedding_provider, embedding_model, embedding_dimensions,
      vector_db_type, index_status, index_compatible, storage_dir, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'empty', 1, ?, ?, ?)
  `).run(
    id,
    project_id,
    String(c.name || "Imported Knowledge Base"),
    String(c.description || ""),
    String(c.chunking_strategy || "recursive"),
    Number(c.chunk_size || 512),
    Number(c.chunk_overlap ?? 64),
    Number(c.min_chunk_length || 40),
    Number(c.max_chunk_length || 2000),
    JSON.stringify(Array.isArray(c.separators) ? c.separators : ["\n\n", "\n", ". ", " "]),
    c.preserve_headings === false ? 0 : 1,
    c.preserve_metadata === false ? 0 : 1,
    c.remove_empty_chunks === false ? 0 : 1,
    String(c.embedding_provider || "local_multilingual"),
    String(c.embedding_model || "local-multilingual-v1"),
    Number(c.embedding_dimensions || 384),
    String(c.vector_db_type || "faiss_local"),
    storageDir,
    now,
    now
  );
  res.status(201).json(parseKbRow(db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(id) as Record<string, unknown>));
});

ragRouter.post("/knowledge-bases/:id/rebuild", async (req: Request, res: Response) => {
  const kbId = req.params.id;
  const kbRaw = db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(kbId) as Record<string, unknown> | undefined;
  if (!kbRaw) {
    res.status(404).json({ error: "Knowledge base not found." });
    return;
  }
  const docs = db.prepare("SELECT id, filename, extracted_text_path FROM documents WHERE knowledge_base_id = ?").all(kbId) as {
    id: string;
    filename: string;
    extracted_text_path: string;
  }[];

  if (req.body?.sync === true) {
    deleteVectorIndexFromDisk(kbId);
    db.prepare("DELETE FROM document_chunks WHERE knowledge_base_id = ?").run(kbId);
    let totalChunks = 0;
    for (const d of docs) {
      if (!fs.existsSync(d.extracted_text_path)) continue;
      const txt = fs.readFileSync(d.extracted_text_path, "utf8");
      const out = await indexSingleDocumentForKb({
        kb: parseKbRow(db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(kbId) as Record<string, unknown>),
        documentId: d.id,
        extractedText: txt,
        documentName: d.filename,
      });
      totalChunks += out.chunkCount;
    }
    res.json({ rebuilt: true, documents: docs.length, chunks: totalChunks });
    return;
  }

  const job = enqueueIndexingJob(kbId, "rebuild_index", docs.map((d) => d.id), true);
  res.status(202).json({ queued: true, job });
});

ragRouter.post("/knowledge-bases/:id/clear", (req: Request, res: Response) => {
  const kbId = sanitizeRagId(req.params.id);
  deleteVectorIndexFromDisk(kbId);
  db.prepare("DELETE FROM document_chunks WHERE knowledge_base_id = ?").run(kbId);
  db.prepare("DELETE FROM vector_indexes WHERE knowledge_base_id = ?").run(kbId);
  db.prepare("UPDATE documents SET chunk_count = 0, status = 'pending' WHERE knowledge_base_id = ?").run(kbId);
  db.prepare("UPDATE knowledge_bases SET index_status = 'empty', index_compatible = 1, updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    kbId
  );
  res.json({ cleared: true });
});

ragRouter.delete("/knowledge-bases/:id", (req: Request, res: Response) => {
  const kbId = sanitizeRagId(req.params.id);
  deleteVectorIndexFromDisk(kbId);
  const docDir = resolveSafeRagPath("documents", kbId);
  if (fs.existsSync(docDir)) fs.rmSync(docDir, { recursive: true, force: true });
  db.prepare("DELETE FROM knowledge_bases WHERE id = ?").run(kbId);
  res.json({ deleted: true });
});

// 5. DOCUMENTS & BACKGROUND INDEXING
ragRouter.get("/knowledge-bases/:kbId/documents", (req: Request, res: Response) => {
  const rows = db.prepare("SELECT * FROM documents WHERE knowledge_base_id = ? ORDER BY created_at DESC").all(req.params.kbId) as Record<
    string,
    unknown
  >[];
  res.json(
    rows.map((d) => ({
      id: String(d.id),
      knowledge_base_id: String(d.knowledge_base_id),
      filename: String(d.filename),
      title: String(d.title),
      file_type: String(d.file_type),
      source_type: String(d.source_type),
      source_url: String(d.source_url || ""),
      file_size: Number(d.file_size || 0),
      page_count: Number(d.page_count || 1),
      char_count: Number(d.char_count || 0),
      chunk_count: Number(d.chunk_count || 0),
      content_hash: String(d.content_hash),
      metadata: JSON.parse(String(d.metadata_json || "{}")),
      status: String(d.status),
      error_message: String(d.error_message || ""),
      created_at: String(d.created_at),
      updated_at: String(d.updated_at),
    }))
  );
});

ragRouter.get("/documents/:docId/content", (req: Request, res: Response) => {
  const d = db.prepare("SELECT * FROM documents WHERE id = ?").get(req.params.docId) as Record<string, unknown> | undefined;
  if (!d) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  const textPath = String(d.extracted_text_path);
  const content = fs.existsSync(textPath) ? fs.readFileSync(textPath, "utf8") : "";
  res.json({
    id: String(d.id),
    filename: String(d.filename),
    title: String(d.title),
    file_type: String(d.file_type),
    page_count: Number(d.page_count || 1),
    char_count: Number(d.char_count || 0),
    metadata: JSON.parse(String(d.metadata_json || "{}")),
    content,
  });
});

async function storeAndIndexDocuments(params: {
  kbId: string;
  items: { filename: string; contentBase64?: string; rawText?: string; sourceType: "upload" | "url" | "paste"; sourceUrl?: string; enableOcr?: boolean }[];
  duplicatePolicy: "skip" | "update";
  autoIndexSync?: boolean;
}) {
  const { kbId, items, duplicatePolicy, autoIndexSync = true } = params;
  const safeKbId = sanitizeRagId(kbId);
  const kbRaw = db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(safeKbId) as Record<string, unknown> | undefined;
  if (!kbRaw) throw new Error("Knowledge base not found.");
  const kb = parseKbRow(kbRaw);

  const kbDocDir = resolveSafeRagPath("documents", safeKbId);
  fs.mkdirSync(kbDocDir, { recursive: true });

  const results: { filename: string; status: string; documentId?: string; error?: string; chunkCount?: number }[] = [];
  const docIdsToQueue: string[] = [];

  for (const item of items) {
    try {
      const rawBuffer = item.contentBase64 ? Buffer.from(item.contentBase64, "base64") : undefined;
      const extracted = item.sourceUrl
        ? await ingestFromUrl(item.sourceUrl)
        : await extractDocument({
            filename: item.filename,
            rawBuffer,
            rawText: item.rawText,
            enableOcr: item.enableOcr,
          });

      const dupByHash = db
        .prepare("SELECT id, filename FROM documents WHERE knowledge_base_id = ? AND content_hash = ?")
        .get(safeKbId, extracted.contentHash) as { id: string; filename: string } | undefined;

      if (dupByHash && duplicatePolicy === "skip") {
        results.push({ filename: item.filename, status: "duplicate", documentId: dupByHash.id });
        continue;
      }

      const dupByFilename = db
        .prepare("SELECT id FROM documents WHERE knowledge_base_id = ? AND filename = ?")
        .get(safeKbId, path.basename(item.filename)) as { id: string } | undefined;

      const existingId = dupByHash?.id || (duplicatePolicy === "update" ? dupByFilename?.id : undefined);
      const docId = existingId || uid("doc");
      const now = new Date().toISOString();

      const extractedFilePath = resolveSafeRagPath("documents", safeKbId, `${docId}.txt`);
      fs.writeFileSync(extractedFilePath, extracted.text, "utf8");

      let rawFilePath = "";
      if (rawBuffer) {
        rawFilePath = resolveSafeRagPath("documents", safeKbId, `${docId}.${extracted.fileType}`);
        fs.writeFileSync(rawFilePath, rawBuffer);
      }

      if (existingId) {
        db.prepare(`
          UPDATE documents SET
            title = ?, file_type = ?, source_type = ?, source_url = ?, file_size = ?,
            page_count = ?, char_count = ?, content_hash = ?, raw_file_path = ?,
            extracted_text_path = ?, metadata_json = ?, status = 'pending', error_message = '', updated_at = ?
          WHERE id = ?
        `).run(
          extracted.title,
          extracted.fileType,
          item.sourceType,
          item.sourceUrl || "",
          rawBuffer ? rawBuffer.length : Buffer.byteLength(extracted.text, "utf8"),
          extracted.pageCount,
          extracted.charCount,
          extracted.contentHash,
          rawFilePath,
          extractedFilePath,
          JSON.stringify(extracted.metadata),
          now,
          docId
        );
      } else {
        db.prepare(`
          INSERT INTO documents (
            id, knowledge_base_id, filename, title, file_type, source_type, source_url,
            file_size, page_count, char_count, chunk_count, content_hash, raw_file_path,
            extracted_text_path, metadata_json, status, error_message, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 'pending', '', ?, ?)
        `).run(
          docId,
          safeKbId,
          path.basename(item.filename),
          extracted.title,
          extracted.fileType,
          item.sourceType,
          item.sourceUrl || "",
          rawBuffer ? rawBuffer.length : Buffer.byteLength(extracted.text, "utf8"),
          extracted.pageCount,
          extracted.charCount,
          extracted.contentHash,
          rawFilePath,
          extractedFilePath,
          JSON.stringify(extracted.metadata),
          now,
          now
        );
      }

      if (autoIndexSync) {
        const indexed = await indexSingleDocumentForKb({
          kb,
          documentId: docId,
          extractedText: extracted.text,
          documentName: path.basename(item.filename),
        });
        results.push({ filename: item.filename, status: "indexed", documentId: docId, chunkCount: indexed.chunkCount });
      } else {
        docIdsToQueue.push(docId);
        db.prepare("UPDATE documents SET status = 'queued' WHERE id = ?").run(docId);
        results.push({ filename: item.filename, status: "queued", documentId: docId });
      }
    } catch (err) {
      results.push({
        filename: item.filename,
        status: "error",
        error: err instanceof Error ? err.message : "Extraction failed",
      });
    }
  }

  let job = null;
  if (docIdsToQueue.length > 0) {
    job = enqueueIndexingJob(safeKbId, "index_documents", docIdsToQueue, false);
  }
  return { results, job };
}

ragRouter.post("/knowledge-bases/:kbId/documents/upload", async (req: Request, res: Response) => {
  try {
    const { kbId } = req.params;
    const {
      files = [],
      duplicatePolicy = "skip",
      background = false,
      enableOcr = false,
    } = (req.body ?? {}) as {
      files?: { filename: string; contentBase64?: string; rawText?: string }[];
      duplicatePolicy?: "skip" | "update";
      background?: boolean;
      enableOcr?: boolean;
    };
    if (!Array.isArray(files) || files.length === 0) {
      res.status(400).json({ error: "Provide at least one file to upload." });
      return;
    }
    const out = await storeAndIndexDocuments({
      kbId,
      items: files.map((f) => ({ ...f, sourceType: "upload", enableOcr })),
      duplicatePolicy,
      autoIndexSync: !background,
    });
    res.status(201).json(out);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Upload failed" });
  }
});

ragRouter.post("/knowledge-bases/:kbId/documents/url", async (req: Request, res: Response) => {
  try {
    const { kbId } = req.params;
    const { url, duplicatePolicy = "skip" } = (req.body ?? {}) as { url?: string; duplicatePolicy?: "skip" | "update" };
    if (!url || !url.trim()) {
      res.status(400).json({ error: "URL is required." });
      return;
    }
    const out = await storeAndIndexDocuments({
      kbId,
      items: [{ filename: "webpage.html", sourceType: "url", sourceUrl: url.trim() }],
      duplicatePolicy,
      autoIndexSync: true,
    });
    if (out.results[0]?.status === "error") {
      res.status(400).json({ error: out.results[0].error });
      return;
    }
    res.status(201).json(out);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "URL ingestion failed" });
  }
});

ragRouter.post("/knowledge-bases/:kbId/documents/paste", async (req: Request, res: Response) => {
  try {
    const { kbId } = req.params;
    const { title = "pasted_note.txt", text = "", duplicatePolicy = "update" } = (req.body ?? {}) as {
      title?: string;
      text?: string;
      duplicatePolicy?: "skip" | "update";
    };
    if (!text.trim()) {
      res.status(400).json({ error: "Pasted text cannot be empty." });
      return;
    }
    const filename = title.includes(".") ? title : `${title}.txt`;
    const out = await storeAndIndexDocuments({
      kbId,
      items: [{ filename, rawText: text, sourceType: "paste" }],
      duplicatePolicy,
      autoIndexSync: true,
    });
    res.status(201).json(out);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Paste ingestion failed" });
  }
});

ragRouter.delete("/documents/:docId", (req: Request, res: Response) => {
  const row = db.prepare("SELECT * FROM documents WHERE id = ?").get(req.params.docId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: "Document not found." });
    return;
  }
  const kbId = String(row.knowledge_base_id);
  const rawPath = String(row.raw_file_path || "");
  const txtPath = String(row.extracted_text_path || "");
  if (rawPath && fs.existsSync(rawPath)) fs.unlinkSync(rawPath);
  if (txtPath && fs.existsSync(txtPath)) fs.unlinkSync(txtPath);

  const vecIdx = readVectorIndexFromDisk(kbId);
  if (vecIdx) {
    vecIdx.items = vecIdx.items.filter((it) => it.documentId !== req.params.docId);
    vecIdx.updatedAt = new Date().toISOString();
    writeVectorIndexToDisk(vecIdx);
    db.prepare("UPDATE vector_indexes SET vector_count = ?, updated_at = ? WHERE knowledge_base_id = ?").run(
      vecIdx.items.length,
      vecIdx.updatedAt,
      kbId
    );
  }

  db.prepare("DELETE FROM documents WHERE id = ?").run(req.params.docId);
  const remaining = (db.prepare("SELECT COUNT(*) as c FROM documents WHERE knowledge_base_id = ?").get(kbId) as { c: number }).c;
  if (remaining === 0) {
    db.prepare("UPDATE knowledge_bases SET index_status = 'empty' WHERE id = ?").run(kbId);
  }
  res.json({ deleted: true });
});

// Background Jobs
ragRouter.get("/jobs", (req: Request, res: Response) => {
  const kbId = req.query.knowledge_base_id ? String(req.query.knowledge_base_id) : null;
  const rows = kbId
    ? db.prepare("SELECT * FROM indexing_jobs WHERE knowledge_base_id = ? ORDER BY created_at DESC LIMIT 30").all(kbId)
    : db.prepare("SELECT * FROM indexing_jobs ORDER BY created_at DESC LIMIT 30").all();
  res.json(rows);
});

ragRouter.post("/jobs/:jobId/cancel", (req: Request, res: Response) => {
  CANCELLED_JOBS.add(req.params.jobId);
  db.prepare("UPDATE indexing_jobs SET status = 'cancelled', completed_at = ? WHERE id = ? AND status IN ('queued', 'running')").run(
    new Date().toISOString(),
    req.params.jobId
  );
  res.json({ cancelled: true });
});

ragRouter.post("/jobs/:jobId/retry", (req: Request, res: Response) => {
  const row = db.prepare("SELECT * FROM indexing_jobs WHERE id = ?").get(req.params.jobId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: "Indexing job not found." });
    return;
  }
  const payload = JSON.parse(String(row.payload_json || "{}")) as { documentIds?: string[]; rebuildAll?: boolean };
  const retried = enqueueIndexingJob(
    String(row.knowledge_base_id),
    String(row.job_type),
    payload.documentIds || [],
    Boolean(payload.rebuildAll)
  );
  res.status(202).json(retried);
});

// 6. CHUNKING STUDIO
ragRouter.get("/knowledge-bases/:kbId/chunks", (req: Request, res: Response) => {
  const docId = req.query.document_id ? String(req.query.document_id) : null;
  const rows = (
    docId
      ? db
          .prepare("SELECT * FROM document_chunks WHERE knowledge_base_id = ? AND document_id = ? ORDER BY chunk_index ASC LIMIT 500")
          .all(req.params.kbId, docId)
      : db
          .prepare("SELECT * FROM document_chunks WHERE knowledge_base_id = ? ORDER BY created_at DESC, chunk_index ASC LIMIT 500")
          .all(req.params.kbId)
  ) as Record<string, unknown>[];

  res.json(
    rows.map((c) => ({
      id: String(c.id),
      document_id: String(c.document_id),
      knowledge_base_id: String(c.knowledge_base_id),
      chunk_index: Number(c.chunk_index),
      content: String(c.content),
      token_estimate: Number(c.token_estimate),
      char_count: Number(c.char_count),
      page_number: c.page_number !== null ? Number(c.page_number) : null,
      section: String(c.section || ""),
      metadata: JSON.parse(String(c.metadata_json || "{}")),
      embedding_status: String(c.embedding_status),
      embedding_model: String(c.embedding_model || ""),
      created_at: String(c.created_at),
    }))
  );
});

ragRouter.post("/chunking/preview", (req: Request, res: Response) => {
  const { documentId, text, documentName = "preview.txt", config } = (req.body ?? {}) as {
    documentId?: string;
    text?: string;
    documentName?: string;
    config?: ChunkingConfig;
  };
  let targetText = text || "";
  let docName = documentName;

  if (documentId) {
    const docRow = db.prepare("SELECT filename, extracted_text_path FROM documents WHERE id = ?").get(documentId) as
      | { filename: string; extracted_text_path: string }
      | undefined;
    if (!docRow) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    docName = docRow.filename;
    targetText = fs.existsSync(docRow.extracted_text_path) ? fs.readFileSync(docRow.extracted_text_path, "utf8") : "";
  }

  if (!targetText.trim()) {
    res.status(400).json({ error: "Provide text or select a document to preview chunking." });
    return;
  }

  const cfg: ChunkingConfig = {
    strategy: config?.strategy || "recursive",
    chunkSize: Number(config?.chunkSize || 512),
    chunkOverlap: Number(config?.chunkOverlap ?? 64),
    minChunkLength: Number(config?.minChunkLength || 40),
    maxChunkLength: Number(config?.maxChunkLength || 2000),
    separators: config?.separators || ["\n\n", "\n", ". ", " "],
    preserveHeadings: config?.preserveHeadings ?? true,
    preserveMetadata: config?.preserveMetadata ?? true,
    removeEmptyChunks: config?.removeEmptyChunks ?? true,
  };

  const chunks = chunkText(targetText, docName, cfg);
  const avgChars = chunks.length ? Math.round(chunks.reduce((s, c) => s + c.charCount, 0) / chunks.length) : 0;
  const totalTokens = chunks.reduce((s, c) => s + c.tokenEstimate, 0);

  res.json({
    documentName: docName,
    totalChunks: chunks.length,
    avgChunkChars: avgChars,
    totalTokenEstimate: totalTokens,
    chunks,
  });
});

ragRouter.post("/chunking/compare", (req: Request, res: Response) => {
  const { documentId, text, chunkSize = 512, chunkOverlap = 64 } = (req.body ?? {}) as {
    documentId?: string;
    text?: string;
    chunkSize?: number;
    chunkOverlap?: number;
  };

  let targetText = text || "";
  let docName = "sample.md";
  if (documentId) {
    const docRow = db.prepare("SELECT filename, extracted_text_path FROM documents WHERE id = ?").get(documentId) as
      | { filename: string; extracted_text_path: string }
      | undefined;
    if (docRow && fs.existsSync(docRow.extracted_text_path)) {
      targetText = fs.readFileSync(docRow.extracted_text_path, "utf8");
      docName = docRow.filename;
    }
  }
  if (!targetText.trim()) {
    res.status(400).json({ error: "Provide text or a document for comparison." });
    return;
  }

  const strategies: RAGChunkingStrategy[] = [
    "fixed",
    "recursive",
    "paragraph",
    "sentence",
    "markdown_heading",
    "structure_aware",
  ];
  const comparisons = strategies.map((strategy) => {
    const chunks = chunkText(targetText, docName, {
      strategy,
      chunkSize,
      chunkOverlap,
      minChunkLength: 30,
      maxChunkLength: 2000,
      separators: ["\n\n", "\n", ". ", " "],
      preserveHeadings: true,
      preserveMetadata: true,
      removeEmptyChunks: true,
    });
    const avgChars = chunks.length ? Math.round(chunks.reduce((s, c) => s + c.charCount, 0) / chunks.length) : 0;
    const avgTokens = chunks.length ? Math.round(chunks.reduce((s, c) => s + c.tokenEstimate, 0) / chunks.length) : 0;
    return {
      strategy,
      totalChunks: chunks.length,
      avgChars,
      avgTokens,
      sampleFirstChunk: chunks[0]?.content.slice(0, 180) || "",
    };
  });

  res.json({ documentName: docName, comparisons });
});

// 7. EMBEDDING STUDIO
ragRouter.get("/embeddings/configs", (_req: Request, res: Response) => {
  res.json(db.prepare("SELECT * FROM embedding_configs ORDER BY created_at DESC").all());
});

ragRouter.post("/embeddings/configs", (req: Request, res: Response) => {
  const { name, provider, model_name, dimensions = 384, batch_size = 32, normalize_vectors = true, device = "auto", endpoint_url = "" } =
    req.body ?? {};
  if (!name || !provider || !model_name) {
    res.status(400).json({ error: "name, provider, and model_name are required." });
    return;
  }
  const id = uid("embcfg");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO embedding_configs (id, name, provider, model_name, dimensions, batch_size, normalize_vectors, device, endpoint_url, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, name, provider, model_name, Number(dimensions), Number(batch_size), normalize_vectors ? 1 : 0, device, endpoint_url, now);
  res.status(201).json(db.prepare("SELECT * FROM embedding_configs WHERE id = ?").get(id));
});

ragRouter.post("/embeddings/test", async (req: Request, res: Response) => {
  try {
    const {
      textA = "How does retrieval-augmented generation prevent hallucinations?",
      textB = "RAG grounds LLM answers using relevant retrieved knowledge base documents.",
      provider = "local_multilingual",
      modelName = "local-multilingual-v1",
      dimensions = 384,
      normalize = true,
      device = "auto",
    } = (req.body ?? {}) as {
      textA?: string;
      textB?: string;
      provider?: RAGEmbeddingProvider;
      modelName?: string;
      dimensions?: number;
      normalize?: boolean;
      device?: string;
    };

    const result = await generateEmbeddings({
      texts: [textA, textB],
      provider,
      modelName,
      dimensions,
      normalize,
      device,
      ollamaUrl: getAppSetting("ollama_url", "http://localhost:11434"),
      openaiBaseUrl: getAppSetting("openai_base_url", "http://localhost:1234/v1"),
    });

    const similarity = result.vectors.length === 2 ? cosineSimilarity(result.vectors[0], result.vectors[1]) : 0;
    res.json({
      provider: result.provider,
      modelName: result.modelName,
      dimensions: result.dimensions,
      device: result.device,
      elapsedMs: result.elapsedMs,
      cosineSimilarity: Number(similarity.toFixed(4)),
      sampleVectorPreview: result.vectors[0]?.slice(0, 12).map((v) => Number(v.toFixed(5))) || [],
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Embedding test failed" });
  }
});

// 8. VECTOR DATABASE
ragRouter.get("/knowledge-bases/:kbId/vectors", (req: Request, res: Response) => {
  const kbId = sanitizeRagId(req.params.kbId);
  const indexMeta = db.prepare("SELECT * FROM vector_indexes WHERE knowledge_base_id = ?").get(kbId) as Record<string, unknown> | undefined;
  const disk = readVectorIndexFromDisk(kbId);
  const docId = req.query.document_id ? String(req.query.document_id) : null;
  const fileType = req.query.file_type ? String(req.query.file_type) : null;

  let items = disk?.items || [];
  if (docId) items = items.filter((i) => i.documentId === docId);
  if (fileType) items = items.filter((i) => i.fileType.toLowerCase() === fileType.toLowerCase());

  res.json({
    index: indexMeta
      ? {
          id: String(indexMeta.id),
          knowledge_base_id: String(indexMeta.knowledge_base_id),
          backend_type: String(indexMeta.backend_type),
          embedding_provider: String(indexMeta.embedding_provider),
          embedding_model: String(indexMeta.embedding_model),
          dimensions: Number(indexMeta.dimensions),
          vector_count: Number(indexMeta.vector_count),
          metric: String(indexMeta.metric),
          compatible: Boolean(indexMeta.compatible),
          status: String(indexMeta.status),
          created_at: String(indexMeta.created_at),
          updated_at: String(indexMeta.updated_at),
        }
      : null,
    vectors: items.slice(0, 200).map((it) => ({
      chunkId: it.chunkId,
      documentId: it.documentId,
      documentName: it.documentName,
      fileType: it.fileType,
      chunkIndex: it.chunkIndex,
      pageNumber: it.pageNumber,
      section: it.section,
      dimensions: it.vector.length,
      preview: it.vector.slice(0, 8).map((v) => Number(v.toFixed(4))),
    })),
    totalMatchingVectors: items.length,
  });
});

ragRouter.get("/knowledge-bases/:kbId/vectors/export", (req: Request, res: Response) => {
  const kbId = sanitizeRagId(req.params.kbId);
  const disk = readVectorIndexFromDisk(kbId);
  if (!disk) {
    res.status(404).json({ error: "No vector index found on disk for this knowledge base." });
    return;
  }
  res.json(disk);
});

// 9. RETRIEVAL PLAYGROUND
async function executeKbRetrieval(kbId: string, query: string, config: RetrievalConfig) {
  const kbRaw = db.prepare("SELECT * FROM knowledge_bases WHERE id = ?").get(kbId) as Record<string, unknown> | undefined;
  if (!kbRaw) throw new Error("Knowledge base not found.");
  const kb = parseKbRow(kbRaw);

  if (!kb.index_compatible && config.searchMode !== "keyword") {
    throw new Error(
      `Vector index for '${kb.name}' is incompatible with the current embedding model (${kb.embedding_model}). Rebuild the index before dense/hybrid retrieval.`
    );
  }

  const chunkRows = db
    .prepare(`
      SELECT dc.*, d.filename as document_name, d.file_type
      FROM document_chunks dc
      JOIN documents d ON dc.document_id = d.id
      WHERE dc.knowledge_base_id = ?
    `)
    .all(kbId) as Record<string, unknown>[];

  if (chunkRows.length === 0) {
    return { chunks: [], retrievalTimeMs: 0, kb };
  }

  const disk = readVectorIndexFromDisk(kbId);
  if (
    disk &&
    config.searchMode !== "keyword" &&
    (disk.embeddingModel !== kb.embedding_model ||
      disk.embeddingProvider !== kb.embedding_provider ||
      disk.dimensions !== kb.embedding_dimensions)
  ) {
    throw new Error(
      `Index-query embedding space mismatch (index=${disk.embeddingModel}/${disk.dimensions}d vs KB=${kb.embedding_model}/${kb.embedding_dimensions}d). Rebuild the index.`
    );
  }

  const vecMap = new Map<string, number[]>();
  if (disk) {
    for (const item of disk.items) {
      vecMap.set(item.chunkId, item.vector);
    }
  }

  const t0 = performance.now();
  let queryVector: number[] | null = null;
  if (config.searchMode === "dense" || config.searchMode === "hybrid") {
    const emb = await generateEmbeddings({
      texts: [query],
      provider: kb.embedding_provider,
      modelName: kb.embedding_model,
      dimensions: kb.embedding_dimensions,
      normalize: true,
      ollamaUrl: getAppSetting("ollama_url", "http://localhost:11434"),
      openaiBaseUrl: getAppSetting("openai_base_url", "http://localhost:1234/v1"),
    });
    queryVector = emb.vectors[0] || null;
  }

  const searchable: SearchableChunkRecord[] = chunkRows.map((c) => ({
    chunkId: String(c.id),
    documentId: String(c.document_id),
    documentName: String(c.document_name),
    fileType: String(c.file_type),
    chunkIndex: Number(c.chunk_index),
    pageNumber: c.page_number !== null ? Number(c.page_number) : null,
    section: String(c.section || ""),
    content: String(c.content),
    createdAt: String(c.created_at),
    vector: vecMap.get(String(c.id)),
  }));

  const chunks = retrieveChunks({ query, queryVector, chunks: searchable, config });
  const retrievalTimeMs = Math.max(1, Math.round(performance.now() - t0));
  return { chunks, retrievalTimeMs, kb };
}

ragRouter.post("/retrieve", async (req: Request, res: Response) => {
  try {
    const { knowledgeBaseId, query, config } = (req.body ?? {}) as {
      knowledgeBaseId?: string;
      query?: string;
      config?: Partial<RetrievalConfig>;
    };
    if (!knowledgeBaseId || !query?.trim()) {
      res.status(400).json({ error: "knowledgeBaseId and query are required." });
      return;
    }
    const mergedCfg: RetrievalConfig = { ...defaultRetrievalConfig(), ...(config || {}) };
    const { chunks, retrievalTimeMs } = await executeKbRetrieval(knowledgeBaseId, query.trim(), mergedCfg);
    res.json({ query: query.trim(), config: mergedCfg, retrievalTimeMs, count: chunks.length, results: chunks });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Retrieval failed" });
  }
});

ragRouter.post("/retrieve/compare", async (req: Request, res: Response) => {
  try {
    const { knowledgeBaseId, query, configs } = (req.body ?? {}) as {
      knowledgeBaseId?: string;
      query?: string;
      configs?: { label: string; config: RetrievalConfig }[];
    };
    if (!knowledgeBaseId || !query?.trim() || !Array.isArray(configs) || configs.length === 0) {
      res.status(400).json({ error: "knowledgeBaseId, query, and configs array are required." });
      return;
    }
    const comparisons = [];
    for (const entry of configs.slice(0, 4)) {
      const out = await executeKbRetrieval(knowledgeBaseId, query.trim(), entry.config);
      comparisons.push({ label: entry.label, config: entry.config, retrievalTimeMs: out.retrievalTimeMs, results: out.chunks });
    }
    res.json({ query, comparisons });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Retrieval comparison failed" });
  }
});

// 10. PROMPT ENGINEERING
ragRouter.get("/prompts", (req: Request, res: Response) => {
  const projectId = req.query.project_id ? String(req.query.project_id) : null;
  const rows = (
    projectId
      ? db.prepare("SELECT * FROM prompt_templates WHERE project_id = ? OR is_default = 1 ORDER BY updated_at DESC").all(projectId)
      : db.prepare("SELECT * FROM prompt_templates ORDER BY updated_at DESC").all()
  ) as Record<string, unknown>[];
  res.json(rows.map(parsePromptRow));
});

ragRouter.post("/prompts", (req: Request, res: Response) => {
  const b = req.body ?? {};
  if (!b.name || !b.system_prompt || !b.user_prompt_template) {
    res.status(400).json({ error: "name, system_prompt, and user_prompt_template are required." });
    return;
  }
  const id = uid("prm");
  const now = new Date().toISOString();
  const initialVersion = [
    {
      version: 1,
      saved_at: now,
      system_prompt: String(b.system_prompt),
      user_prompt_template: String(b.user_prompt_template),
      context_template: String(b.context_template || "[Source {{index}}: {{document_name}}]\n{{content}}"),
      citation_instructions: String(b.citation_instructions || ""),
      fallback_behavior: String(b.fallback_behavior || ""),
    },
  ];
  db.prepare(`
    INSERT INTO prompt_templates (
      id, project_id, name, description, system_prompt, user_prompt_template, context_template,
      citation_instructions, fallback_behavior, version, versions_json, is_default, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0, ?, ?)
  `).run(
    id,
    b.project_id || "proj_default",
    String(b.name).trim(),
    String(b.description || ""),
    String(b.system_prompt),
    String(b.user_prompt_template),
    String(b.context_template || "[Source {{index}}: {{document_name}}]\n{{content}}"),
    String(b.citation_instructions || ""),
    String(b.fallback_behavior || ""),
    JSON.stringify(initialVersion),
    now,
    now
  );
  res.status(201).json(parsePromptRow(db.prepare("SELECT * FROM prompt_templates WHERE id = ?").get(id) as Record<string, unknown>));
});

ragRouter.patch("/prompts/:id", (req: Request, res: Response) => {
  const existing = db.prepare("SELECT * FROM prompt_templates WHERE id = ?").get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Prompt template not found." });
    return;
  }
  const parsed = parsePromptRow(existing);
  const b = req.body ?? {};
  const nextVersion = parsed.version + 1;
  const now = new Date().toISOString();

  const nextSystem = b.system_prompt ?? parsed.system_prompt;
  const nextUser = b.user_prompt_template ?? parsed.user_prompt_template;
  const nextCtx = b.context_template ?? parsed.context_template;
  const nextCit = b.citation_instructions ?? parsed.citation_instructions;
  const nextFallback = b.fallback_behavior ?? parsed.fallback_behavior;

  const versions = [
    ...parsed.versions,
    {
      version: nextVersion,
      saved_at: now,
      system_prompt: nextSystem,
      user_prompt_template: nextUser,
      context_template: nextCtx,
      citation_instructions: nextCit,
      fallback_behavior: nextFallback,
    },
  ].slice(-25);

  db.prepare(`
    UPDATE prompt_templates SET
      name = ?, description = ?, system_prompt = ?, user_prompt_template = ?, context_template = ?,
      citation_instructions = ?, fallback_behavior = ?, version = ?, versions_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    b.name || parsed.name,
    b.description !== undefined ? String(b.description) : parsed.description,
    nextSystem,
    nextUser,
    nextCtx,
    nextCit,
    nextFallback,
    nextVersion,
    JSON.stringify(versions),
    now,
    req.params.id
  );
  res.json(parsePromptRow(db.prepare("SELECT * FROM prompt_templates WHERE id = ?").get(req.params.id) as Record<string, unknown>));
});

ragRouter.post("/prompts/:id/restore", (req: Request, res: Response) => {
  const existing = db.prepare("SELECT * FROM prompt_templates WHERE id = ?").get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Prompt template not found." });
    return;
  }
  const parsed = parsePromptRow(existing);
  const targetVersion = Number(req.body?.version);
  const v = parsed.versions.find((x) => x.version === targetVersion);
  if (!v) {
    res.status(404).json({ error: `Version ${targetVersion} not found.` });
    return;
  }
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE prompt_templates SET
      system_prompt = ?, user_prompt_template = ?, context_template = ?,
      citation_instructions = ?, fallback_behavior = ?, version = ?, updated_at = ?
    WHERE id = ?
  `).run(v.system_prompt, v.user_prompt_template, v.context_template, v.citation_instructions, v.fallback_behavior, v.version, now, req.params.id);
  res.json(parsePromptRow(db.prepare("SELECT * FROM prompt_templates WHERE id = ?").get(req.params.id) as Record<string, unknown>));
});

ragRouter.delete("/prompts/:id", (req: Request, res: Response) => {
  const existing = db.prepare("SELECT is_default FROM prompt_templates WHERE id = ?").get(req.params.id) as { is_default: number } | undefined;
  if (existing?.is_default) {
    res.status(400).json({ error: "Cannot delete the built-in default prompt template." });
    return;
  }
  db.prepare("DELETE FROM prompt_templates WHERE id = ?").run(req.params.id);
  res.json({ deleted: true });
});

ragRouter.post("/prompts/validate", (req: Request, res: Response) => {
  const { system_prompt = "", user_prompt_template = "", context_template = "" } = req.body ?? {};
  res.json(validatePromptTemplateSpec({ system_prompt, user_prompt_template, context_template }));
});

ragRouter.post("/prompts/test", async (req: Request, res: Response) => {
  try {
    const { knowledgeBaseId, question, template, llmProvider = "gemini", llmModel = "gemini-4-hydrogen" } = req.body ?? {};
    if (!question?.trim()) {
      res.status(400).json({ error: "Test question is required." });
      return;
    }
    const chunks = knowledgeBaseId
      ? (await executeKbRetrieval(knowledgeBaseId, question.trim(), defaultRetrievalConfig())).chunks
      : [];
    const built = buildGroundedPrompt({
      question: question.trim(),
      chunks,
      chatHistory: "",
      template,
    });
    const generated = await generateRagAnswer({
      question: question.trim(),
      chunks,
      chatHistory: "",
      template,
      llmProvider,
      llmModel,
      ollamaUrl: getAppSetting("ollama_url", "http://localhost:11434"),
      openaiBaseUrl: getAppSetting("openai_base_url", "http://localhost:1234/v1"),
    });
    res.json({
      renderedSystemPrompt: built.system,
      renderedUserPrompt: built.user,
      retrievedCount: chunks.length,
      answer: generated.answer,
      citations: generated.citations,
      usedLLM: generated.usedLLM,
      generationTimeMs: generated.generationTimeMs,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Prompt test failed" });
  }
});

// 11. RAG CHAT & CONVERSATIONS
ragRouter.get("/conversations", (req: Request, res: Response) => {
  const projectId = req.query.project_id ? String(req.query.project_id) : null;
  const rows = (
    projectId
      ? db.prepare("SELECT * FROM rag_conversations WHERE project_id = ? ORDER BY updated_at DESC").all(projectId)
      : db.prepare("SELECT * FROM rag_conversations ORDER BY updated_at DESC").all()
  ) as Record<string, unknown>[];
  res.json(
    rows.map((c) => ({
      ...c,
      retrieval_config: JSON.parse(String(c.retrieval_config_json || "{}")),
    }))
  );
});

ragRouter.post("/conversations", (req: Request, res: Response) => {
  const b = req.body ?? {};
  const id = uid("rconv");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO rag_conversations (
      id, project_id, rag_project_id, knowledge_base_id, title, llm_provider, llm_model,
      retrieval_config_json, prompt_template_id, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    b.project_id || "proj_default",
    b.rag_project_id || null,
    b.knowledge_base_id || null,
    String(b.title || "New RAG Conversation"),
    b.llm_provider || getAppSetting("ai_provider", "gemini"),
    b.llm_model || getAppSetting("ai_model", "gemini-4-hydrogen"),
    JSON.stringify(b.retrieval_config || defaultRetrievalConfig()),
    b.prompt_template_id || "prm_default_grounded",
    now,
    now
  );
  const created = db.prepare("SELECT * FROM rag_conversations WHERE id = ?").get(id) as Record<string, unknown>;
  res.status(201).json({ ...created, retrieval_config: JSON.parse(String(created.retrieval_config_json || "{}")) });
});

ragRouter.delete("/conversations/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM rag_conversations WHERE id = ?").run(req.params.id);
  res.json({ deleted: true });
});

ragRouter.get("/conversations/:id/messages", (req: Request, res: Response) => {
  const rows = db.prepare("SELECT * FROM rag_messages WHERE conversation_id = ? ORDER BY created_at ASC").all(req.params.id) as Record<
    string,
    unknown
  >[];
  res.json(
    rows.map((m) => ({
      id: String(m.id),
      conversation_id: String(m.conversation_id),
      role: String(m.role),
      content: String(m.content),
      citations: JSON.parse(String(m.citations_json || "[]")),
      retrieved_chunks: JSON.parse(String(m.retrieved_chunks_json || "[]")),
      retrieved_count: Number(m.retrieved_count || 0),
      retrieval_time_ms: Number(m.retrieval_time_ms || 0),
      generation_time_ms: Number(m.generation_time_ms || 0),
      total_time_ms: Number(m.total_time_ms || 0),
      grounded_match: Boolean(m.grounded_match),
      provider_used: String(m.provider_used || ""),
      model_used: String(m.model_used || ""),
      created_at: String(m.created_at),
    }))
  );
});

ragRouter.post("/chat", async (req: Request, res: Response) => {
  try {
    const tTotalStart = performance.now();
    const {
      conversationId,
      projectId = "proj_default",
      knowledgeBaseId,
      question,
      llmProvider = "gemini",
      llmModel = "gemini-4-hydrogen",
      retrievalConfig,
      promptTemplateId = "prm_default_grounded",
      language = "en",
    } = (req.body ?? {}) as {
      conversationId?: string;
      projectId?: string;
      knowledgeBaseId?: string;
      question?: string;
      llmProvider?: "gemini" | "ollama" | "openai_compatible";
      llmModel?: string;
      retrievalConfig?: Partial<RetrievalConfig>;
      promptTemplateId?: string;
      language?: string;
    };

    if (!knowledgeBaseId) {
      res.status(400).json({ error: "Please select a Knowledge Base before querying RAG Chat." });
      return;
    }
    if (!question || !question.trim()) {
      res.status(400).json({ error: "Question cannot be empty." });
      return;
    }

    let convId = conversationId;
    const now = new Date().toISOString();
    const mergedRetConfig: RetrievalConfig = { ...defaultRetrievalConfig(), ...(retrievalConfig || {}) };

    if (!convId) {
      convId = uid("rconv");
      db.prepare(`
        INSERT INTO rag_conversations (
          id, project_id, rag_project_id, knowledge_base_id, title, llm_provider, llm_model,
          retrieval_config_json, prompt_template_id, created_at, updated_at
        ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        convId,
        projectId,
        knowledgeBaseId,
        question.trim().slice(0, 60),
        llmProvider,
        llmModel,
        JSON.stringify(mergedRetConfig),
        promptTemplateId,
        now,
        now
      );
    }

    const userMsgId = uid("rmsg");
    db.prepare(`
      INSERT INTO rag_messages (
        id, conversation_id, role, content, citations_json, retrieved_chunks_json, retrieved_count,
        retrieval_time_ms, generation_time_ms, total_time_ms, grounded_match, provider_used, model_used, created_at
      ) VALUES (?, ?, 'user', ?, '[]', '[]', 0, 0, 0, 0, 1, '', '', ?)
    `).run(userMsgId, convId, question.trim(), now);

    const priorMsgs = db
      .prepare("SELECT role, content FROM rag_messages WHERE conversation_id = ? AND id != ? ORDER BY created_at DESC LIMIT 6")
      .all(convId, userMsgId) as { role: string; content: string }[];
    const chatHistory = priorMsgs
      .reverse()
      .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content.slice(0, 300)}`)
      .join("\n");

    const promptRow = db.prepare("SELECT * FROM prompt_templates WHERE id = ?").get(promptTemplateId) as
      | Record<string, unknown>
      | undefined;
    const fallbackPromptRow = db.prepare("SELECT * FROM prompt_templates WHERE is_default = 1 LIMIT 1").get() as Record<string, unknown>;
    const template = parsePromptRow(promptRow || fallbackPromptRow);

    const { chunks, retrievalTimeMs } = await executeKbRetrieval(knowledgeBaseId, question.trim(), mergedRetConfig);
    const gen = await generateRagAnswer({
      question: question.trim(),
      chunks,
      chatHistory,
      template,
      llmProvider,
      llmModel,
      ollamaUrl: getAppSetting("ollama_url", "http://localhost:11434"),
      openaiBaseUrl: getAppSetting("openai_base_url", "http://localhost:1234/v1"),
      language,
    });

    const totalTimeMs = Math.max(1, Math.round(performance.now() - tTotalStart));
    const assistantMsgId = uid("rmsg");
    const ansNow = new Date().toISOString();

    db.prepare(`
      INSERT INTO rag_messages (
        id, conversation_id, role, content, citations_json, retrieved_chunks_json, retrieved_count,
        retrieval_time_ms, generation_time_ms, total_time_ms, grounded_match, provider_used, model_used, created_at
      ) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      assistantMsgId,
      convId,
      gen.answer,
      JSON.stringify(gen.citations),
      JSON.stringify(chunks),
      chunks.length,
      retrievalTimeMs,
      gen.generationTimeMs,
      totalTimeMs,
      gen.groundedMatch ? 1 : 0,
      gen.usedLLM ? llmProvider : "extractive_grounded",
      gen.usedLLM ? llmModel : "retrieval-extractive",
      ansNow
    );

    db.prepare("UPDATE rag_conversations SET updated_at = ?, knowledge_base_id = ?, llm_provider = ?, llm_model = ? WHERE id = ?").run(
      ansNow,
      knowledgeBaseId,
      llmProvider,
      llmModel,
      convId
    );

    res.json({
      conversationId: convId,
      message: {
        id: assistantMsgId,
        conversation_id: convId,
        role: "assistant",
        content: gen.answer,
        citations: gen.citations,
        retrieved_chunks: chunks,
        retrieved_count: chunks.length,
        retrieval_time_ms: retrievalTimeMs,
        generation_time_ms: gen.generationTimeMs,
        total_time_ms: totalTimeMs,
        grounded_match: gen.groundedMatch,
        provider_used: gen.usedLLM ? llmProvider : "extractive_grounded",
        model_used: gen.usedLLM ? llmModel : "retrieval-extractive",
        created_at: ansNow,
      },
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "RAG chat failed" });
  }
});

// 12. RAG PIPELINE BUILDER
ragRouter.get("/pipelines", (req: Request, res: Response) => {
  const projectId = req.query.project_id ? String(req.query.project_id) : null;
  const rows = (
    projectId
      ? db.prepare("SELECT * FROM rag_pipelines WHERE project_id = ? ORDER BY updated_at DESC").all(projectId)
      : db.prepare("SELECT * FROM rag_pipelines ORDER BY updated_at DESC").all()
  ) as Record<string, unknown>[];

  const pipelines = rows.map((p) => {
    const nodeRows = db.prepare("SELECT * FROM pipeline_nodes WHERE pipeline_id = ? ORDER BY created_at ASC").all(String(p.id)) as Record<
      string,
      unknown
    >[];
    return {
      id: String(p.id),
      project_id: String(p.project_id),
      name: String(p.name),
      description: String(p.description || ""),
      nodes: nodeRows.map((n) => ({
        id: String(n.node_key),
        nodeType: String(n.node_type),
        label: String(n.label),
        x: Number(n.position_x),
        y: Number(n.position_y),
        config: JSON.parse(String(n.config_json || "{}")),
      })),
      edges: JSON.parse(String(p.edges_json || "[]")),
      is_valid: Boolean(p.is_valid),
      validation_errors: JSON.parse(String(p.validation_errors_json || "[]")),
      last_executed_at: p.last_executed_at ? String(p.last_executed_at) : null,
      created_at: String(p.created_at),
      updated_at: String(p.updated_at),
    };
  });
  res.json(pipelines);
});

ragRouter.post("/pipelines/validate", (req: Request, res: Response) => {
  const { nodes = [], edges = [] } = (req.body ?? {}) as { nodes?: RAGPipelineNode[]; edges?: RAGPipelineEdge[] };
  res.json(validateRagPipeline(nodes, edges));
});

ragRouter.post("/pipelines", (req: Request, res: Response) => {
  const { project_id = "proj_default", name, description = "", nodes = [], edges = [] } = (req.body ?? {}) as {
    project_id?: string;
    name?: string;
    description?: string;
    nodes?: RAGPipelineNode[];
    edges?: RAGPipelineEdge[];
  };
  if (!name?.trim()) {
    res.status(400).json({ error: "Pipeline name is required." });
    return;
  }
  const validation = validateRagPipeline(nodes, edges);
  const id = uid("rpipe");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO rag_pipelines (id, project_id, name, description, edges_json, is_valid, validation_errors_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, project_id, name.trim(), String(description), JSON.stringify(edges), validation.valid ? 1 : 0, JSON.stringify(validation.errors), now, now);

  const insertNode = db.prepare(`
    INSERT INTO pipeline_nodes (id, pipeline_id, node_key, node_type, label, position_x, position_y, config_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const n of nodes) {
    insertNode.run(uid("pnode"), id, n.id, n.nodeType, n.label, n.x, n.y, JSON.stringify(n.config || {}), now);
  }

  res.status(201).json({ id, project_id, name: name.trim(), description, nodes, edges, is_valid: validation.valid, validation_errors: validation.errors, created_at: now, updated_at: now });
});

ragRouter.patch("/pipelines/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  const existing = db.prepare("SELECT * FROM rag_pipelines WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Pipeline not found." });
    return;
  }
  const { name, description, nodes = [], edges = [] } = (req.body ?? {}) as {
    name?: string;
    description?: string;
    nodes?: RAGPipelineNode[];
    edges?: RAGPipelineEdge[];
  };
  const validation = validateRagPipeline(nodes, edges);
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE rag_pipelines SET name = ?, description = ?, edges_json = ?, is_valid = ?, validation_errors_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    name?.trim() || String(existing.name),
    description !== undefined ? String(description) : String(existing.description),
    JSON.stringify(edges),
    validation.valid ? 1 : 0,
    JSON.stringify(validation.errors),
    now,
    id
  );
  db.prepare("DELETE FROM pipeline_nodes WHERE pipeline_id = ?").run(id);
  const insertNode = db.prepare(`
    INSERT INTO pipeline_nodes (id, pipeline_id, node_key, node_type, label, position_x, position_y, config_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const n of nodes) {
    insertNode.run(uid("pnode"), id, n.id, n.nodeType, n.label, n.x, n.y, JSON.stringify(n.config || {}), now);
  }
  res.json({ id, is_valid: validation.valid, validation_errors: validation.errors, updated_at: now });
});

ragRouter.post("/pipelines/:id/duplicate", (req: Request, res: Response) => {
  const existing = db.prepare("SELECT * FROM rag_pipelines WHERE id = ?").get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Pipeline not found." });
    return;
  }
  const newId = uid("rpipe");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO rag_pipelines (id, project_id, name, description, edges_json, is_valid, validation_errors_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId,
    String(existing.project_id),
    `${String(existing.name)} (Copy)`,
    String(existing.description || ""),
    String(existing.edges_json || "[]"),
    Number(existing.is_valid || 0),
    String(existing.validation_errors_json || "[]"),
    now,
    now
  );
  const nodes = db.prepare("SELECT * FROM pipeline_nodes WHERE pipeline_id = ?").all(req.params.id) as Record<string, unknown>[];
  const insertNode = db.prepare(`
    INSERT INTO pipeline_nodes (id, pipeline_id, node_key, node_type, label, position_x, position_y, config_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const n of nodes) {
    insertNode.run(
      uid("pnode"),
      newId,
      String(n.node_key),
      String(n.node_type),
      String(n.label),
      Number(n.position_x || 0),
      Number(n.position_y || 0),
      String(n.config_json || "{}"),
      now
    );
  }
  res.status(201).json({ id: newId });
});

ragRouter.delete("/pipelines/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM rag_pipelines WHERE id = ?").run(req.params.id);
  res.json({ deleted: true });
});

ragRouter.post("/pipelines/execute", async (req: Request, res: Response) => {
  try {
    const { pipelineId, nodes = [], edges = [], knowledgeBaseId, query = "" } = (req.body ?? {}) as {
      pipelineId?: string;
      nodes?: RAGPipelineNode[];
      edges?: RAGPipelineEdge[];
      knowledgeBaseId?: string;
      query?: string;
    };
    const validation = validateRagPipeline(nodes, edges);
    if (!validation.valid) {
      res.status(400).json({ error: validation.errors.join(" "), validation });
      return;
    }

    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const logs: { nodeId: string; nodeType: string; label: string; status: string; detail: string; elapsedMs: number }[] = [];
    let currentChunks: Awaited<ReturnType<typeof executeKbRetrieval>>["chunks"] = [];
    let finalAnswer = "";
    let finalCitations: unknown[] = [];

    for (const nodeId of validation.topologicalOrder) {
      const node = nodeMap.get(nodeId)!;
      const t0 = performance.now();
      let detail = `Executed ${node.nodeType}`;

      if ((node.nodeType === "retriever" || node.nodeType === "hybrid_search") && knowledgeBaseId && query.trim()) {
        const cfg: RetrievalConfig = {
          ...defaultRetrievalConfig(),
          searchMode: node.nodeType === "hybrid_search" ? "hybrid" : "dense",
          topK: Number(node.config?.topK || 5),
          rerankEnabled: nodes.some((x) => x.nodeType === "reranker"),
        };
        const ret = await executeKbRetrieval(knowledgeBaseId, query.trim(), cfg);
        currentChunks = ret.chunks;
        detail = `Retrieved ${currentChunks.length} chunk(s) from KB in ${ret.retrievalTimeMs} ms`;
      } else if (node.nodeType === "llm" && query.trim()) {
        const defaultPrompt = parsePromptRow(
          db.prepare("SELECT * FROM prompt_templates WHERE is_default = 1 LIMIT 1").get() as Record<string, unknown>
        );
        const gen = await generateRagAnswer({
          question: query.trim(),
          chunks: currentChunks,
          chatHistory: "",
          template: defaultPrompt,
          llmProvider: (node.config?.provider as "gemini" | "ollama" | "openai_compatible") || "gemini",
          llmModel: String(node.config?.model || "gemini-4-hydrogen"),
          ollamaUrl: getAppSetting("ollama_url", "http://localhost:11434"),
          openaiBaseUrl: getAppSetting("openai_base_url", "http://localhost:1234/v1"),
        });
        finalAnswer = gen.answer;
        finalCitations = gen.citations;
        detail = `Generated grounded response (${gen.generationTimeMs} ms, ${gen.citations.length} citations)`;
      } else if (node.nodeType === "text_splitter") {
        detail = `Configured splitter: ${String(node.config?.strategy || "recursive")} (size=${String(node.config?.chunkSize || 512)})`;
      } else if (node.nodeType === "reranker") {
        detail = `Reranked ${currentChunks.length} candidate chunks`;
      }

      logs.push({
        nodeId: node.id,
        nodeType: node.nodeType,
        label: node.label,
        status: "completed",
        detail,
        elapsedMs: Math.round((performance.now() - t0) * 100) / 100,
      });
    }

    if (pipelineId) {
      db.prepare("UPDATE rag_pipelines SET last_executed_at = ? WHERE id = ?").run(new Date().toISOString(), pipelineId);
    }

    res.json({
      valid: true,
      logs,
      retrievedChunks: currentChunks,
      answer: finalAnswer,
      citations: finalCitations,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Pipeline execution failed" });
  }
});

// 13. EVALUATION CENTER
ragRouter.get("/eval/datasets", (req: Request, res: Response) => {
  const projectId = req.query.project_id ? String(req.query.project_id) : null;
  const rows = (
    projectId
      ? db.prepare("SELECT * FROM rag_test_datasets WHERE project_id = ? ORDER BY updated_at DESC").all(projectId)
      : db.prepare("SELECT * FROM rag_test_datasets ORDER BY updated_at DESC").all()
  ) as Record<string, unknown>[];
  res.json(
    rows.map((r) => ({
      id: String(r.id),
      project_id: String(r.project_id),
      knowledge_base_id: r.knowledge_base_id ? String(r.knowledge_base_id) : null,
      name: String(r.name),
      cases: JSON.parse(String(r.cases_json || "[]")),
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    }))
  );
});

ragRouter.post("/eval/datasets", (req: Request, res: Response) => {
  const { project_id = "proj_default", knowledge_base_id = null, name, cases = [] } = req.body ?? {};
  if (!name?.trim() || !Array.isArray(cases) || cases.length === 0) {
    res.status(400).json({ error: "Dataset name and at least one test case are required." });
    return;
  }
  const id = uid("revalds");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO rag_test_datasets (id, project_id, knowledge_base_id, name, cases_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, project_id, knowledge_base_id, name.trim(), JSON.stringify(cases), now, now);
  res.status(201).json({ id, project_id, knowledge_base_id, name: name.trim(), cases, created_at: now, updated_at: now });
});

ragRouter.delete("/eval/datasets/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM rag_test_datasets WHERE id = ?").run(req.params.id);
  res.json({ deleted: true });
});

ragRouter.get("/eval/runs", (req: Request, res: Response) => {
  const projectId = req.query.project_id ? String(req.query.project_id) : null;
  const rows = (
    projectId
      ? db.prepare("SELECT * FROM rag_evaluations WHERE project_id = ? ORDER BY created_at DESC").all(projectId)
      : db.prepare("SELECT * FROM rag_evaluations ORDER BY created_at DESC").all()
  ) as Record<string, unknown>[];
  res.json(
    rows.map((r) => ({
      id: String(r.id),
      project_id: String(r.project_id),
      knowledge_base_id: String(r.knowledge_base_id),
      test_dataset_id: r.test_dataset_id ? String(r.test_dataset_id) : null,
      run_name: String(r.run_name),
      config: JSON.parse(String(r.config_json || "{}")),
      retrieval_metrics: JSON.parse(String(r.retrieval_metrics_json || "{}")),
      generation_metrics: JSON.parse(String(r.generation_metrics_json || "{}")),
      case_results: JSON.parse(String(r.case_results_json || "[]")),
      avg_latency_ms: Number(r.avg_latency_ms || 0),
      total_cases: Number(r.total_cases || 0),
      created_at: String(r.created_at),
    }))
  );
});

ragRouter.post("/eval/run", async (req: Request, res: Response) => {
  try {
    const {
      projectId = "proj_default",
      knowledgeBaseId,
      testDatasetId = null,
      runName = "RAG Evaluation Run",
      cases = [],
      retrievalConfig,
      llmProvider = "gemini",
      llmModel = "gemini-4-hydrogen",
      promptTemplateId = "prm_default_grounded",
    } = (req.body ?? {}) as {
      projectId?: string;
      knowledgeBaseId?: string;
      testDatasetId?: string | null;
      runName?: string;
      cases?: RAGTestCase[];
      retrievalConfig?: Partial<RetrievalConfig>;
      llmProvider?: "gemini" | "ollama" | "openai_compatible";
      llmModel?: string;
      promptTemplateId?: string;
    };

    if (!knowledgeBaseId) {
      res.status(400).json({ error: "knowledgeBaseId is required." });
      return;
    }

    let evalCases: RAGTestCase[] = Array.isArray(cases) ? cases : [];
    if (evalCases.length === 0 && testDatasetId) {
      const dsRow = db.prepare("SELECT cases_json FROM rag_test_datasets WHERE id = ?").get(testDatasetId) as
        | { cases_json: string }
        | undefined;
      if (dsRow) evalCases = JSON.parse(dsRow.cases_json) as RAGTestCase[];
    }
    if (evalCases.length === 0) {
      res.status(400).json({ error: "At least 1 evaluation test case is required." });
      return;
    }

    const cfg: RetrievalConfig = { ...defaultRetrievalConfig(), ...(retrievalConfig || {}) };
    const pRow = db.prepare("SELECT * FROM prompt_templates WHERE id = ?").get(promptTemplateId) as Record<string, unknown> | undefined;
    const defaultPRow = db.prepare("SELECT * FROM prompt_templates WHERE is_default = 1 LIMIT 1").get() as Record<string, unknown>;
    const template = parsePromptRow(pRow || defaultPRow);

    const caseResults: {
      caseId: string;
      question: string;
      answer: string;
      retrievedDocIds: string[];
      precisionAtK: number;
      recallAtK: number;
      mrr: number;
      ndcgAtK: number;
      hit: boolean;
      faithfulness: number;
      answerRelevance: number;
      contextRelevance: number;
      citationAccuracy: number;
      latencyMs: number;
    }[] = [];
    for (const tc of evalCases) {
      const t0 = performance.now();
      const { chunks } = await executeKbRetrieval(knowledgeBaseId, tc.question, cfg);
      const gen = await generateRagAnswer({
        question: tc.question,
        chunks,
        chatHistory: "",
        template,
        llmProvider,
        llmModel,
        ollamaUrl: getAppSetting("ollama_url", "http://localhost:11434"),
        openaiBaseUrl: getAppSetting("openai_base_url", "http://localhost:1234/v1"),
      });

      const retrievedDocIds = chunks.map((c) => c.documentId);
      const retMetrics = computeRetrievalMetrics(retrievedDocIds, tc.relevantDocIds || [], cfg.topK);
      const genMetrics = computeGenerationEstimates({
        question: tc.question,
        answer: gen.answer,
        contexts: chunks.map((c) => c.content),
        expectedAnswer: tc.expectedAnswer,
        citationCount: gen.citations.length,
      });
      const latencyMs = Math.round(performance.now() - t0);

      caseResults.push({
        caseId: tc.id || uid("case"),
        question: tc.question,
        answer: gen.answer,
        retrievedDocIds,
        precisionAtK: retMetrics.precisionAtK,
        recallAtK: retMetrics.recallAtK,
        mrr: retMetrics.mrr,
        ndcgAtK: retMetrics.ndcgAtK,
        hit: retMetrics.hit,
        faithfulness: genMetrics.faithfulness,
        answerRelevance: genMetrics.answerRelevance,
        contextRelevance: genMetrics.contextRelevance,
        citationAccuracy: genMetrics.citationAccuracy,
        latencyMs,
      });
    }

    const n = caseResults.length;
    const avg = (fn: (x: (typeof caseResults)[number]) => number) =>
      Number((caseResults.reduce((s, x) => s + fn(x), 0) / n).toFixed(4));

    const summaryRetrieval = {
      precisionAtK: avg((x) => x.precisionAtK),
      recallAtK: avg((x) => x.recallAtK),
      mrr: avg((x) => x.mrr),
      ndcgAtK: avg((x) => x.ndcgAtK),
      hitRate: Number((caseResults.filter((x) => x.hit).length / n).toFixed(4)),
    };
    const summaryGeneration = {
      answerRelevance: avg((x) => x.answerRelevance),
      faithfulness: avg((x) => x.faithfulness),
      contextRelevance: avg((x) => x.contextRelevance),
      citationAccuracy: avg((x) => x.citationAccuracy),
      isAutomatedEstimate: true,
    };
    const avgLatencyMs = Math.round(caseResults.reduce((s, x) => s + x.latencyMs, 0) / n);

    const evalId = uid("reval");
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO rag_evaluations (
        id, project_id, knowledge_base_id, test_dataset_id, run_name, config_json,
        retrieval_metrics_json, generation_metrics_json, case_results_json, avg_latency_ms, total_cases, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      evalId,
      projectId,
      knowledgeBaseId,
      testDatasetId,
      runName,
      JSON.stringify({ retrievalConfig: cfg, llmProvider, llmModel, promptTemplateId }),
      JSON.stringify(summaryRetrieval),
      JSON.stringify(summaryGeneration),
      JSON.stringify(caseResults),
      avgLatencyMs,
      n,
      now
    );

    res.status(201).json({
      id: evalId,
      project_id: projectId,
      knowledge_base_id: knowledgeBaseId,
      test_dataset_id: testDatasetId,
      run_name: runName,
      config: { retrievalConfig: cfg, llmProvider, llmModel, promptTemplateId },
      retrieval_metrics: summaryRetrieval,
      generation_metrics: summaryGeneration,
      case_results: caseResults,
      avg_latency_ms: avgLatencyMs,
      total_cases: n,
      created_at: now,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Evaluation failed" });
  }
});

ragRouter.delete("/eval/runs/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM rag_evaluations WHERE id = ?").run(req.params.id);
  res.json({ deleted: true });
});

// 14. LLM PROVIDERS & CONNECTION TESTS
ragRouter.get("/providers", (_req: Request, res: Response) => {
  const rows = db.prepare("SELECT * FROM llm_providers ORDER BY created_at ASC").all() as Record<string, unknown>[];
  res.json(
    rows.map((p) => ({
      id: String(p.id),
      name: String(p.name),
      provider_type: String(p.provider_type),
      base_url: String(p.base_url),
      default_model: String(p.default_model),
      is_enabled: Boolean(p.is_enabled),
      created_at: String(p.created_at),
      updated_at: String(p.updated_at),
    }))
  );
});

ragRouter.post("/providers", (req: Request, res: Response) => {
  const { name, provider_type, base_url, default_model } = req.body ?? {};
  if (!name || !provider_type || !base_url || !default_model) {
    res.status(400).json({ error: "name, provider_type, base_url, and default_model are required." });
    return;
  }
  const id = uid("llm");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO llm_providers (id, name, provider_type, base_url, default_model, is_enabled, config_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, '{}', ?, ?)
  `).run(id, String(name).trim(), String(provider_type), String(base_url).trim(), String(default_model).trim(), now, now);
  res.status(201).json(db.prepare("SELECT * FROM llm_providers WHERE id = ?").get(id));
});

ragRouter.delete("/providers/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM llm_providers WHERE id = ?").run(req.params.id);
  res.json({ deleted: true });
});

ragRouter.post("/providers/test", async (req: Request, res: Response) => {
  const { provider_type, base_url } = (req.body ?? {}) as { provider_type?: string; base_url?: string };
  if (provider_type === "gemini") {
    res.json({ ok: Boolean(process.env.GEMINI_API_KEY), message: process.env.GEMINI_API_KEY ? "Gemini API key active on server." : "GEMINI_API_KEY not set in server environment." });
    return;
  }
  const clean = sanitizeProviderEndpointUrl(base_url || "");
  if (!clean) {
    res.status(400).json({ ok: false, message: "Invalid endpoint URL." });
    return;
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3000);
    const endpoint = provider_type === "ollama" ? `${clean.origin}/api/tags` : `${clean.toString().replace(/\/$/, "")}/models`;
    const r = await fetch(endpoint, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) {
      res.json({ ok: false, message: `Endpoint returned HTTP ${r.status}` });
      return;
    }
    const data = (await r.json()) as { models?: { name: string }[]; data?: { id: string }[] };
    const models = provider_type === "ollama" ? (data.models || []).map((m) => m.name) : (data.data || []).map((m) => m.id);
    res.json({ ok: true, message: `Connected (${models.length} model(s) listed).`, models });
  } catch (err) {
    res.json({ ok: false, message: err instanceof Error ? err.message : "Connection failed" });
  }
});

ragRouter.get("/ollama/models", async (req: Request, res: Response) => {
  const url = String(req.query.base_url || getAppSetting("ollama_url", "http://localhost:11434"));
  const clean = sanitizeProviderEndpointUrl(url);
  if (!clean) {
    res.status(400).json({ error: "Invalid Ollama URL" });
    return;
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const r = await fetch(`${clean.origin}/api/tags`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!r.ok) {
      res.json({ models: [], reachable: false });
      return;
    }
    const data = (await r.json()) as { models?: { name: string; size?: number }[] };
    res.json({ models: (data.models || []).map((m) => m.name), reachable: true });
  } catch {
    res.json({ models: [], reachable: false });
  }
});
