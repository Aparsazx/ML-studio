import { Router } from "express";
import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { GoogleGenAI } from "@google/genai";
import { db } from "./db.ts";
import { checkResourceLimit, recordUsageEvent } from "./entitlements.ts";
import { getPythonServiceHeaders } from "./pythonClient.ts";
import {
  cancelNodeNNJob,
  deleteNodeArtifactFromDisk,
  getNodeNNJob,
  pauseNodeNNJob,
  predictWithNodeArtifact,
  promoteNodeTempArtifact,
  readArtifactFromDisk,
  resumeNodeNNJob,
  runNodeTrainingJob,
  sanitizeModelId,
  transformNNRows,
  writeImportedArtifactToDisk,
  type SavedNNArtifact,
} from "./nnEngine.ts";
import type {
  DataRow,
  EvaluationMetrics,
  NNEpochMetric,
  NNFeatureImportanceItem,
  NNLayerSpec,
  NNModelRecord,
  NNPredictionResult,
  NNTaskType,
  NNTrainingConfig,
  NNTrainingResult,
} from "../src/types.ts";

export const nnRouter = Router();

const PYTHON_SERVICE_URL = (process.env.PYTHON_SERVICE_URL || "http://127.0.0.1:8090").replace(/\/$/, "");

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function sanitizeEndpointUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed;
  } catch {
    return null;
  }
}

interface PythonHealthResponse {
  status: string;
  engine: string;
  torchVersion?: string;
  cudaAvailable?: boolean;
  device?: string;
}

async function probePythonService(): Promise<PythonHealthResponse | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 800);
    const res = await fetch(`${PYTHON_SERVICE_URL}/health`, {
      headers: getPythonServiceHeaders(),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as PythonHealthResponse;
    if (data?.engine !== "pytorch-fastapi") return null;
    return data;
  } catch {
    return null;
  }
}

interface JobMeta {
  jobId: string;
  engine: "pytorch-fastapi" | "node-cpu-engine";
  projectId: string;
  datasetId: string;
  config: NNTrainingConfig;
  startTime: number;
}

const ACTIVE_JOB_META = new Map<string, JobMeta>();

function parseNNModelRow(row: Record<string, unknown>): NNModelRecord {
  const prepSummary = row.preprocessing_json
    ? JSON.parse(String(row.preprocessing_json))
    : undefined;
  return {
    id: String(row.id),
    project_id: String(row.project_id),
    dataset_id: row.dataset_id ? String(row.dataset_id) : null,
    dataset_name: String(row.dataset_name || ""),
    name: String(row.name),
    task_type: String(row.task_type) as NNTaskType,
    architecture: JSON.parse(String(row.architecture_json || "[]")) as NNLayerSpec[],
    feature_columns: JSON.parse(String(row.feature_columns_json || "[]")) as string[],
    target_column: String(row.target_column),
    training_params: JSON.parse(String(row.training_params_json || "{}")) as NNTrainingConfig,
    metrics: JSON.parse(String(row.metrics_json || "{}")) as EvaluationMetrics,
    history: JSON.parse(String(row.history_json || "[]")) as NNEpochMetric[],
    feature_importance: JSON.parse(String(row.feature_importance_json || "[]")) as NNFeatureImportanceItem[],
    backend_engine: String(row.backend_engine || "node-cpu-engine"),
    device: String(row.device || "cpu"),
    version: String(row.version || "1.0.0"),
    created_at: String(row.created_at),
    preprocessing_summary: prepSummary,
  };
}

// 1. Health check
nnRouter.get("/health", async (_req: Request, res: Response) => {
  const py = await probePythonService();
  res.json({
    pythonAvailable: Boolean(py),
    activeBackend: py ? "pytorch-fastapi" : "node-cpu-engine",
    cudaAvailable: Boolean(py?.cudaAvailable),
    device: py?.device || "cpu",
    torchVersion: py?.torchVersion || null,
  });
});

// 2. Start NN Training Job
nnRouter.post("/train", async (req: Request, res: Response) => {
  try {
    const { projectId = "proj_default", config, rows } = (req.body ?? {}) as {
      projectId?: string;
      config?: NNTrainingConfig;
      rows?: DataRow[];
    };

    if (!config || !Array.isArray(config.featureColumns) || config.featureColumns.length === 0 || !config.targetColumn) {
      res.status(400).json({ error: "featureColumns and targetColumn are required." });
      return;
    }

    if (req.user) {
      const limitCheck = checkResourceLimit(req.user.id, req.user.role, "max_nn_runs_per_month");
      if (!limitCheck.allowed) {
        res.status(403).json({
          error: `Monthly Neural Network training limit reached (${limitCheck.current}/${limitCheck.limit}) on your ${limitCheck.tier.toUpperCase()} plan.`,
          code: "PRO_REQUIRED",
          feature: "nn_studio",
        });
        return;
      }
      const ownsProj = db.prepare("SELECT id FROM projects WHERE id = ? AND user_id = ?").get(projectId, req.user.id);
      if (!ownsProj) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
    }

    let datasetRows: DataRow[] = Array.isArray(rows) ? rows : [];
    let datasetName = config.datasetName || "";

    if (datasetRows.length === 0 && config.datasetId) {
      const dsRow = (req.user
        ? db.prepare("SELECT name, rows_json FROM datasets WHERE id = ? AND user_id = ?").get(config.datasetId, req.user.id)
        : db.prepare("SELECT name, rows_json FROM datasets WHERE id = ?").get(config.datasetId)) as
        | { name: string; rows_json: string }
        | undefined;
      if (!dsRow) {
        res.status(404).json({ error: "Dataset not found for training." });
        return;
      }
      datasetRows = JSON.parse(dsRow.rows_json) as DataRow[];
      datasetName = datasetName || dsRow.name;
    }

    if (req.user) {
      recordUsageEvent(req.user.id, "nn_train", 1, { taskType: config.taskType, epochs: config.epochs });
    }

    if (datasetRows.length < 12) {
      res.status(400).json({ error: "At least 12 dataset rows are required to train a neural network." });
      return;
    }

    const normalizedConfig: NNTrainingConfig = {
      ...config,
      datasetName,
      epochs: Math.max(1, Math.min(500, Number(config.epochs) || 40)),
      batchSize: Math.max(1, Math.min(2048, Number(config.batchSize) || 32)),
      learningRate: Math.max(1e-6, Math.min(1.0, Number(config.learningRate) || 0.001)),
      validationSplit: Math.max(0.05, Math.min(0.4, Number(config.validationSplit) || 0.15)),
      earlyStoppingPatience: Math.max(2, Math.min(100, Number(config.earlyStoppingPatience) || 10)),
      randomSeed: Number.isFinite(Number(config.randomSeed)) ? Number(config.randomSeed) : 42,
      preprocessing: {
        missingStrategy: config.preprocessing?.missingStrategy || "median",
        scalingStrategy: config.preprocessing?.scalingStrategy || "standard",
        testSplit: Math.max(0.05, Math.min(0.45, Number(config.preprocessing?.testSplit) || 0.2)),
      },
    };

    const jobId = uid("nnjob");
    const now = new Date().toISOString();
    const pyHealth = await probePythonService();
    const engine: "pytorch-fastapi" | "node-cpu-engine" = pyHealth ? "pytorch-fastapi" : "node-cpu-engine";
    const device = pyHealth?.device || "cpu";

    db.prepare(`
      INSERT INTO nn_training_runs (
        id, project_id, dataset_id, model_id, task_type, status, backend_engine, device,
        epochs_completed, duration_ms, config_json, metrics_json, history_json, error_message, created_at
      ) VALUES (?, ?, ?, NULL, ?, 'preparing', ?, ?, 0, 0, ?, '{}', '[]', '', ?)
    `).run(
      jobId,
      projectId,
      normalizedConfig.datasetId || null,
      normalizedConfig.taskType,
      engine,
      device,
      JSON.stringify(normalizedConfig),
      now
    );

    ACTIVE_JOB_META.set(jobId, {
      jobId,
      engine,
      projectId,
      datasetId: normalizedConfig.datasetId,
      config: normalizedConfig,
      startTime: Date.now(),
    });

    if (engine === "pytorch-fastapi") {
      const pyRes = await fetch(`${PYTHON_SERVICE_URL}/train`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId,
          taskType: normalizedConfig.taskType,
          featureColumns: normalizedConfig.featureColumns,
          targetColumn: normalizedConfig.targetColumn,
          rows: datasetRows,
          layers: normalizedConfig.layers,
          epochs: normalizedConfig.epochs,
          batchSize: normalizedConfig.batchSize,
          learningRate: normalizedConfig.learningRate,
          optimizer: normalizedConfig.optimizer,
          lossFunction: normalizedConfig.lossFunction,
          validationSplit: normalizedConfig.validationSplit,
          earlyStopping: normalizedConfig.earlyStopping,
          earlyStoppingPatience: normalizedConfig.earlyStoppingPatience,
          randomSeed: normalizedConfig.randomSeed,
          preprocessing: normalizedConfig.preprocessing,
        }),
      });
      if (!pyRes.ok) {
        const errText = await pyRes.text();
        throw new Error(`PyTorch service rejected training job: ${errText}`);
      }
    } else {
      runNodeTrainingJob(jobId, datasetRows, normalizedConfig, (outcome) => {
        if (outcome.status === "completed" && outcome.result) {
          db.prepare(`
            UPDATE nn_training_runs
            SET status = 'completed', epochs_completed = ?, duration_ms = ?, metrics_json = ?, history_json = ?
            WHERE id = ?
          `).run(
            outcome.result.history.length,
            outcome.result.durationMs,
            JSON.stringify(outcome.result.metrics),
            JSON.stringify(outcome.result.history),
            jobId
          );
        } else if (outcome.status === "failed") {
          db.prepare(`UPDATE nn_training_runs SET status = 'failed', error_message = ? WHERE id = ?`).run(
            outcome.error || "Training failed",
            jobId
          );
        } else if (outcome.status === "cancelled") {
          db.prepare(`UPDATE nn_training_runs SET status = 'cancelled' WHERE id = ?`).run(jobId);
        }
      });
    }

    res.status(202).json({ jobId, backendEngine: engine, device });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to start NN training" });
  }
});

// 3. SSE Training Stream
nnRouter.get("/train/:jobId/stream", async (req: Request, res: Response) => {
  const { jobId } = req.params;
  const meta = ACTIVE_JOB_META.get(jobId);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  if (meta?.engine === "pytorch-fastapi") {
    try {
      const pyStream = await fetch(`${PYTHON_SERVICE_URL}/train/${encodeURIComponent(jobId)}/stream`);
      if (!pyStream.ok || !pyStream.body) {
        sendEvent({ type: "failed", error: `PyTorch SSE stream unavailable (HTTP ${pyStream.status})` });
        res.end();
        return;
      }
      const reader = pyStream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const textChunk = decoder.decode(value, { stream: true });
        res.write(textChunk);
        buffer += textChunk;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          try {
            const ev = JSON.parse(line.slice(5).trim()) as {
              type?: string;
              result?: NNTrainingResult;
              error?: string;
            };
            if (ev.type === "completed" && ev.result) {
              db.prepare(`
                UPDATE nn_training_runs
                SET status = 'completed', epochs_completed = ?, duration_ms = ?, metrics_json = ?, history_json = ?
                WHERE id = ?
              `).run(
                ev.result.history.length,
                ev.result.durationMs,
                JSON.stringify(ev.result.metrics),
                JSON.stringify(ev.result.history),
                jobId
              );
            } else if (ev.type === "failed") {
              db.prepare(`UPDATE nn_training_runs SET status = 'failed', error_message = ? WHERE id = ?`).run(
                ev.error || "PyTorch training error",
                jobId
              );
            } else if (ev.type === "status" && (ev as { status?: string }).status === "cancelled") {
              db.prepare(`UPDATE nn_training_runs SET status = 'cancelled' WHERE id = ?`).run(jobId);
            }
          } catch {
            // ignore non-json SSE line
          }
        }
      }
      res.end();
    } catch (err) {
      sendEvent({ type: "failed", error: err instanceof Error ? err.message : "Stream failed" });
      res.end();
    }
    return;
  }

  const nodeJob = getNodeNNJob(jobId);
  if (!nodeJob) {
    sendEvent({ type: "failed", error: "Training job not found" });
    res.end();
    return;
  }

  for (const ev of nodeJob.events) {
    if (ev.type === "_eof") {
      res.end();
      return;
    }
    sendEvent(ev);
  }

  const onEvent = (ev: Record<string, unknown>) => {
    if (ev.type === "_eof") {
      nodeJob.emitter.off("event", onEvent);
      res.end();
      return;
    }
    sendEvent(ev);
  };

  nodeJob.emitter.on("event", onEvent);
  req.on("close", () => {
    nodeJob.emitter.off("event", onEvent);
  });
});

// 4. Job Controls (Pause / Resume / Cancel)
nnRouter.post("/train/:jobId/pause", async (req: Request, res: Response) => {
  const { jobId } = req.params;
  const meta = ACTIVE_JOB_META.get(jobId);
  if (meta?.engine === "pytorch-fastapi") {
    const r = await fetch(`${PYTHON_SERVICE_URL}/train/${encodeURIComponent(jobId)}/pause`, { method: "POST" });
    res.status(r.status).json(await r.json());
    return;
  }
  const ok = pauseNodeNNJob(jobId);
  if (!ok) {
    res.status(404).json({ error: "Training job not found" });
    return;
  }
  res.json({ paused: true });
});

nnRouter.post("/train/:jobId/resume", async (req: Request, res: Response) => {
  const { jobId } = req.params;
  const meta = ACTIVE_JOB_META.get(jobId);
  if (meta?.engine === "pytorch-fastapi") {
    const r = await fetch(`${PYTHON_SERVICE_URL}/train/${encodeURIComponent(jobId)}/resume`, { method: "POST" });
    res.status(r.status).json(await r.json());
    return;
  }
  const ok = resumeNodeNNJob(jobId);
  if (!ok) {
    res.status(404).json({ error: "Training job not found" });
    return;
  }
  res.json({ paused: false });
});

nnRouter.post("/train/:jobId/cancel", async (req: Request, res: Response) => {
  const { jobId } = req.params;
  const meta = ACTIVE_JOB_META.get(jobId);
  if (meta?.engine === "pytorch-fastapi") {
    const r = await fetch(`${PYTHON_SERVICE_URL}/train/${encodeURIComponent(jobId)}/cancel`, { method: "POST" });
    res.status(r.status).json(await r.json());
    return;
  }
  const ok = cancelNodeNNJob(jobId);
  if (!ok) {
    res.status(404).json({ error: "Training job not found" });
    return;
  }
  res.json({ cancelled: true });
});

// 5. NN Models CRUD (metadata in SQLite, weights on disk)
nnRouter.get("/models", (req: Request, res: Response) => {
  const projectId = req.query.project_id as string | undefined;
  const userId = req.user?.id;
  const rows = (
    userId
      ? projectId
        ? db
            .prepare(`
              SELECT id, project_id, dataset_id, dataset_name, name, task_type, architecture_json,
                     feature_columns_json, target_column, training_params_json, metrics_json,
                     history_json, feature_importance_json, backend_engine, device, version, created_at
              FROM nn_models WHERE user_id = ? AND project_id = ? ORDER BY created_at DESC
            `)
            .all(userId, projectId)
        : db
            .prepare(`
              SELECT id, project_id, dataset_id, dataset_name, name, task_type, architecture_json,
                     feature_columns_json, target_column, training_params_json, metrics_json,
                     history_json, feature_importance_json, backend_engine, device, version, created_at
              FROM nn_models WHERE user_id = ? ORDER BY created_at DESC
            `)
            .all(userId)
      : projectId
      ? db
          .prepare(`
            SELECT id, project_id, dataset_id, dataset_name, name, task_type, architecture_json,
                   feature_columns_json, target_column, training_params_json, metrics_json,
                   history_json, feature_importance_json, backend_engine, device, version, created_at
            FROM nn_models WHERE project_id = ? ORDER BY created_at DESC
          `)
          .all(projectId)
      : db
          .prepare(`
            SELECT id, project_id, dataset_id, dataset_name, name, task_type, architecture_json,
                   feature_columns_json, target_column, training_params_json, metrics_json,
                   history_json, feature_importance_json, backend_engine, device, version, created_at
            FROM nn_models ORDER BY created_at DESC
          `)
          .all()
  ) as Record<string, unknown>[];

  const mapped = rows.map((r) => {
    const parsed = parseNNModelRow(r);
    const artifact = readArtifactFromDisk(parsed.id);
    if (artifact) {
      parsed.preprocessing_summary = artifact.preprocessing;
      parsed.class_labels = artifact.classLabels;
      parsed.total_parameters = artifact.totalParameters;
    }
    return parsed;
  });
  res.json(mapped);
});

nnRouter.post("/models", async (req: Request, res: Response) => {
  try {
    const {
      project_id = "proj_default",
      name,
      config,
      trainingResult,
      version = "1.0.0",
    } = (req.body ?? {}) as {
      project_id?: string;
      name?: string;
      config?: NNTrainingConfig;
      trainingResult?: NNTrainingResult;
      version?: string;
    };

    if (!name || !name.trim() || !config || !trainingResult || !trainingResult.tempArtifactId) {
      res.status(400).json({ error: "Model name, config, and trainingResult.tempArtifactId are required." });
      return;
    }

    if (req.user) {
      const ownsProj = db.prepare("SELECT id FROM projects WHERE id = ? AND user_id = ?").get(project_id, req.user.id);
      if (!ownsProj) {
        res.status(404).json({ error: "Project not found" });
        return;
      }
    }

    sanitizeModelId(trainingResult.tempArtifactId);
    const modelId = uid("nnmdl");

    if (trainingResult.backendEngine === "pytorch-fastapi") {
      const pySave = await fetch(`${PYTHON_SERVICE_URL}/models/save`, {
        method: "POST",
        headers: getPythonServiceHeaders(),
        body: JSON.stringify({
          tempArtifactId: trainingResult.tempArtifactId,
          targetModelId: modelId,
        }),
      });
      if (!pySave.ok) {
        const err = await pySave.text();
        res.status(500).json({ error: `Failed to persist PyTorch weights: ${err}` });
        return;
      }
    } else {
      promoteNodeTempArtifact(trainingResult.tempArtifactId, modelId);
    }

    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO nn_models (
        id, user_id, project_id, dataset_id, dataset_name, name, task_type, architecture_json,
        feature_columns_json, target_column, training_params_json, metrics_json,
        history_json, feature_importance_json, backend_engine, device, model_file_ref, version, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      modelId,
      req.user?.id ?? null,
      project_id,
      config.datasetId || null,
      config.datasetName || "",
      name.trim(),
      trainingResult.taskType,
      JSON.stringify(config.layers),
      JSON.stringify(config.featureColumns),
      config.targetColumn,
      JSON.stringify(config),
      JSON.stringify(trainingResult.metrics),
      JSON.stringify(trainingResult.history),
      JSON.stringify(trainingResult.featureImportance),
      trainingResult.backendEngine,
      trainingResult.device,
      modelId,
      String(version),
      now
    );

    db.prepare("UPDATE nn_training_runs SET model_id = ? WHERE id = ?").run(modelId, trainingResult.jobId);
    db.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").run(now, project_id);

    const savedRow = db.prepare(`
      SELECT id, project_id, dataset_id, dataset_name, name, task_type, architecture_json,
             feature_columns_json, target_column, training_params_json, metrics_json,
             history_json, feature_importance_json, backend_engine, device, version, created_at
      FROM nn_models WHERE id = ?
    `).get(modelId) as Record<string, unknown>;

    const parsed = parseNNModelRow(savedRow);
    parsed.preprocessing_summary = trainingResult.preprocessingSummary;
    parsed.class_labels = trainingResult.classLabels;
    parsed.total_parameters = trainingResult.totalParameters;
    res.status(201).json(parsed);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to save neural network model" });
  }
});

nnRouter.patch("/models/:id", (req: Request, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.id;
  const existing = userId
    ? db.prepare("SELECT id FROM nn_models WHERE id = ? AND user_id = ?").get(id, userId)
    : db.prepare("SELECT id FROM nn_models WHERE id = ?").get(id);
  if (!existing) {
    res.status(404).json({ error: "Neural network model not found" });
    return;
  }
  const { name } = req.body ?? {};
  if (!name || typeof name !== "string" || !name.trim()) {
    res.status(400).json({ error: "Valid model name is required" });
    return;
  }
  if (userId) {
    db.prepare("UPDATE nn_models SET name = ? WHERE id = ? AND user_id = ?").run(name.trim(), id, userId);
  } else {
    db.prepare("UPDATE nn_models SET name = ? WHERE id = ?").run(name.trim(), id);
  }
  const updated = db.prepare(`
    SELECT id, project_id, dataset_id, dataset_name, name, task_type, architecture_json,
           feature_columns_json, target_column, training_params_json, metrics_json,
           history_json, feature_importance_json, backend_engine, device, version, created_at
    FROM nn_models WHERE id = ?
  `).get(id) as Record<string, unknown>;
  res.json(parseNNModelRow(updated));
});

nnRouter.delete("/models/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  const userId = req.user?.id;
  const row = (userId
    ? db.prepare("SELECT model_file_ref, backend_engine FROM nn_models WHERE id = ? AND user_id = ?").get(id, userId)
    : db.prepare("SELECT model_file_ref, backend_engine FROM nn_models WHERE id = ?").get(id)) as
    | { model_file_ref: string; backend_engine: string }
    | undefined;
  if (userId && !row) {
    res.status(404).json({ error: "Neural network model not found" });
    return;
  }
  if (row) {
    deleteNodeArtifactFromDisk(row.model_file_ref);
    if (row.backend_engine === "pytorch-fastapi") {
      fetch(`${PYTHON_SERVICE_URL}/models/${encodeURIComponent(row.model_file_ref)}`, {
        method: "DELETE",
        headers: getPythonServiceHeaders(),
      }).catch(() => {});
    }
  }
  if (userId) {
    db.prepare("DELETE FROM nn_models WHERE id = ? AND user_id = ?").run(id, userId);
  } else {
    db.prepare("DELETE FROM nn_models WHERE id = ?").run(id);
  }
  res.json({ deleted: true });
});

nnRouter.get("/models/:id/export", (req: Request, res: Response) => {
  const { id } = req.params;
  const row = db.prepare("SELECT * FROM nn_models WHERE id = ?").get(id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: "Neural network model not found" });
    return;
  }
  const parsed = parseNNModelRow(row);
  const diskArtifact = readArtifactFromDisk(String(row.model_file_ref));
  res.json({
    format: "ml_studio_nn_package_v1",
    name: parsed.name,
    task_type: parsed.task_type,
    dataset_name: parsed.dataset_name,
    feature_columns: parsed.feature_columns,
    target_column: parsed.target_column,
    architecture: parsed.architecture,
    training_params: parsed.training_params,
    metrics: parsed.metrics,
    history: parsed.history,
    feature_importance: parsed.feature_importance,
    backend_engine: parsed.backend_engine,
    version: parsed.version,
    artifact: diskArtifact,
    exported_at: new Date().toISOString(),
  });
});

nnRouter.post("/models/import", (req: Request, res: Response) => {
  try {
    const { project_id = "proj_default", payload } = (req.body ?? {}) as {
      project_id?: string;
      payload?: Record<string, unknown>;
    };
    if (!payload || typeof payload !== "object") {
      res.status(400).json({ error: "Invalid import payload." });
      return;
    }
    if (payload.format !== "ml_studio_nn_package_v1" || !payload.task_type || !Array.isArray(payload.architecture)) {
      res.status(400).json({ error: "Unsupported or invalid neural network package schema." });
      return;
    }

    const modelId = uid("nnmdl");
    const artifact = payload.artifact as SavedNNArtifact | null | undefined;
    if (artifact) {
      writeImportedArtifactToDisk(modelId, artifact);
    } else {
      res.status(400).json({ error: "Package does not contain portable JSON neural network weights." });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO nn_models (
        id, project_id, dataset_id, dataset_name, name, task_type, architecture_json,
        feature_columns_json, target_column, training_params_json, metrics_json,
        history_json, feature_importance_json, backend_engine, device, model_file_ref, version, created_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'node-cpu-engine', 'cpu', ?, ?, ?)
    `).run(
      modelId,
      project_id,
      String(payload.dataset_name || "Imported"),
      String(payload.name || "Imported Neural Network"),
      String(payload.task_type),
      JSON.stringify(payload.architecture),
      JSON.stringify(payload.feature_columns || []),
      String(payload.target_column || "target"),
      JSON.stringify(payload.training_params || {}),
      JSON.stringify(payload.metrics || {}),
      JSON.stringify(payload.history || []),
      JSON.stringify(payload.feature_importance || []),
      modelId,
      String(payload.version || "1.0.0"),
      now
    );

    const saved = db.prepare(`
      SELECT id, project_id, dataset_id, dataset_name, name, task_type, architecture_json,
             feature_columns_json, target_column, training_params_json, metrics_json,
             history_json, feature_importance_json, backend_engine, device, version, created_at
      FROM nn_models WHERE id = ?
    `).get(modelId) as Record<string, unknown>;

    res.status(201).json(parseNNModelRow(saved));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Import failed" });
  }
});

// 6. Live Neural Network Inference
async function executeNNPrediction(
  modelId: string,
  inputRows: DataRow[]
): Promise<{ results: NNPredictionResult[]; modelMeta: NNModelRecord | null }> {
  sanitizeModelId(modelId);

  if (modelId.startsWith("tmp_")) {
    const nodeArtifact = readArtifactFromDisk(modelId);
    if (nodeArtifact) {
      const results = predictWithNodeArtifact(
        modelId,
        modelId,
        "Unsaved Trained Model",
        "target",
        inputRows
      );
      return { results, modelMeta: null };
    }
    const pyRes = await fetch(`${PYTHON_SERVICE_URL}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId, rows: inputRows }),
    });
    if (!pyRes.ok) {
      throw new Error(await pyRes.text());
    }
    const pyData = (await pyRes.json()) as {
      predictions: {
        prediction: string | number;
        confidence: number | null;
        probabilities?: { label: string; probability: number }[];
        validationNotes: string[];
      }[];
      featureImportance: NNFeatureImportanceItem[];
      metrics: EvaluationMetrics;
      device: string;
      latencyMs: number;
    };
    const results: NNPredictionResult[] = pyData.predictions.map((p, idx) => ({
      modelId,
      modelName: "Unsaved Trained Model",
      taskType: p.confidence === null ? "regression" : "classification",
      targetColumn: "target",
      prediction: p.prediction,
      confidence: p.confidence === null ? null : p.confidence,
      probabilities: p.probabilities,
      validInput: p.validationNotes.length === 0,
      validationNotes: p.validationNotes,
      processedFeatures: inputRows[idx] as Record<string, string | number | boolean | null>,
      featureImportance: pyData.featureImportance,
      metrics: pyData.metrics,
      backendEngine: "pytorch-fastapi",
      device: pyData.device,
      latencyMs: pyData.latencyMs,
    }));
    return { results, modelMeta: null };
  }

  const row = db.prepare("SELECT * FROM nn_models WHERE id = ?").get(modelId) as Record<string, unknown> | undefined;
  if (!row) {
    throw new Error("Saved neural network model not found.");
  }
  const modelMeta = parseNNModelRow(row);
  const ref = String(row.model_file_ref);

  if (modelMeta.backend_engine === "pytorch-fastapi") {
    const pyRes = await fetch(`${PYTHON_SERVICE_URL}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ modelId: ref, rows: inputRows }),
    });
    if (!pyRes.ok) {
      throw new Error(`PyTorch inference failed: ${await pyRes.text()}`);
    }
    const pyData = (await pyRes.json()) as {
      predictions: {
        prediction: string | number;
        confidence: number | null;
        probabilities?: { label: string; probability: number }[];
        validationNotes: string[];
      }[];
      featureImportance: NNFeatureImportanceItem[];
      metrics: EvaluationMetrics;
      device: string;
      latencyMs: number;
    };

    const results: NNPredictionResult[] = pyData.predictions.map((p, idx) => ({
      modelId: modelMeta.id,
      modelName: modelMeta.name,
      taskType: modelMeta.task_type,
      targetColumn: modelMeta.target_column,
      prediction: p.prediction,
      confidence: modelMeta.task_type === "regression" ? null : p.confidence,
      probabilities: modelMeta.task_type === "regression" ? undefined : p.probabilities,
      validInput: p.validationNotes.length === 0,
      validationNotes: p.validationNotes,
      processedFeatures: inputRows[idx] as Record<string, string | number | boolean | null>,
      featureImportance: pyData.featureImportance.length ? pyData.featureImportance : modelMeta.feature_importance,
      metrics: modelMeta.metrics,
      backendEngine: "pytorch-fastapi",
      device: pyData.device,
      latencyMs: pyData.latencyMs,
    }));
    return { results, modelMeta };
  }

  const results = predictWithNodeArtifact(
    ref,
    modelMeta.id,
    modelMeta.name,
    modelMeta.target_column,
    inputRows
  );
  return { results, modelMeta };
}

nnRouter.post("/predict", async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as {
      modelId?: string;
      input?: DataRow;
      rows?: DataRow[];
    };
    if (!body.modelId) {
      res.status(400).json({ error: "modelId is required." });
      return;
    }
    const rows: DataRow[] = Array.isArray(body.rows)
      ? body.rows
      : body.input && typeof body.input === "object"
      ? [body.input]
      : [];
    if (rows.length === 0) {
      res.status(400).json({ error: "Provide { input: {...} } or { rows: [...] } with at least 1 sample." });
      return;
    }
    if (rows.length > 5000) {
      res.status(413).json({ error: "Batch inference limit is 5,000 rows per request." });
      return;
    }
    const { results } = await executeNNPrediction(body.modelId, rows);
    res.json({
      count: results.length,
      predictions: results,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Prediction failed" });
  }
});

// 7. AI Model Chat (Mode A: Model Prediction | Mode B: Knowledge-Based AI Assistant)
function extractFeaturesFromMessage(
  message: string,
  featureColumns: string[]
): { extracted: DataRow; matchedCount: number } {
  const extracted: DataRow = {};
  const trimmed = message.trim();

  // Try JSON object inside message first
  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>;
      for (const col of featureColumns) {
        const direct = parsed[col];
        const lowerKey = Object.keys(parsed).find((k) => k.toLowerCase() === col.toLowerCase());
        const val = direct !== undefined ? direct : lowerKey ? parsed[lowerKey] : undefined;
        if (val !== undefined && val !== null) {
          extracted[col] = val as string | number | boolean;
        }
      }
      if (Object.keys(extracted).length > 0) {
        return { extracted, matchedCount: Object.keys(extracted).length };
      }
    } catch {
      // Fall through to key=value parsing
    }
  }

  // Match key=value or key: value pairs case-insensitively
  for (const col of featureColumns) {
    const escaped = col.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(?:^|[\\s,;\\n])${escaped}\\s*(?:=|:|is|برابر)\\s*("([^"]*)"|'([^']*)'|([^,;\\n]+))`, "i");
    const m = trimmed.match(regex);
    if (m) {
      const rawVal = (m[2] ?? m[3] ?? m[4] ?? "").trim();
      if (rawVal) {
        const num = Number(rawVal);
        extracted[col] = Number.isFinite(num) && /^-?\d+(\.\d+)?$/.test(rawVal) ? num : rawVal;
      }
    }
  }

  return { extracted, matchedCount: Object.keys(extracted).length };
}

function isAnalyticalQuestion(msg: string): boolean {
  return /\b(why|explain|how|metric|metrics|accuracy|f1|rmse|mae|r2|loss|overfit|underfit|important|importance|shap|feature|architecture|layer|summary|compare|improve|better)\b|(چرا|توضیح|چطور|دقت|متریک|معماری|مهم|ویژگی|بهبود|آموزش|خطا)/i.test(
    msg
  );
}

async function generateGroundedAIExplanation(params: {
  provider: string;
  model: string;
  ollamaUrl: string;
  openaiBaseUrl: string;
  language: string;
  question: string;
  modelMeta: NNModelRecord;
  predictionResult?: NNPredictionResult;
}): Promise<{ text: string; usedLLM: boolean }> {
  const { provider, model, ollamaUrl, openaiBaseUrl, language, question, modelMeta, predictionResult } = params;

  const contextObj = {
    modelName: modelMeta.name,
    taskType: modelMeta.task_type,
    targetColumn: modelMeta.target_column,
    featureColumns: modelMeta.feature_columns,
    architecture: modelMeta.architecture,
    backendEngine: modelMeta.backend_engine,
    device: modelMeta.device,
    measuredEvaluationMetrics: modelMeta.metrics,
    trainingHistorySummary:
      modelMeta.history.length > 0
        ? {
            epochsCompleted: modelMeta.history.length,
            initialTrainLoss: modelMeta.history[0].trainLoss,
            finalTrainLoss: modelMeta.history[modelMeta.history.length - 1].trainLoss,
            initialValLoss: modelMeta.history[0].valLoss,
            finalValLoss: modelMeta.history[modelMeta.history.length - 1].valLoss,
            finalValAcc: modelMeta.history[modelMeta.history.length - 1].valAcc ?? null,
          }
        : null,
    statisticalFeatureImportance: modelMeta.feature_importance,
    liveMeasuredPrediction: predictionResult
      ? {
          prediction: predictionResult.prediction,
          confidence: predictionResult.confidence,
          probabilities: predictionResult.probabilities ?? null,
          processedFeatures: predictionResult.processedFeatures,
          validationNotes: predictionResult.validationNotes,
        }
      : null,
  };

  const systemPrompt = `You are the Grounded Neural Network Analyst in ML Studio AI.
STRICT SCIENTIFIC INTEGRITY RULES:
1. Only cite numbers, metrics, architecture layers, feature importance scores, and predictions present in VERIFIED MODEL DATA below. Never fabricate values.
2. For regression models, NEVER invent or mention a classification-style confidence percentage (confidence is strictly null).
3. Clearly separate:
   - Measured Model Results / Evaluation Metrics
   - Statistical Feature Importance (gradient attribution / SHAP)
   - AI Interpretation & Recommendations
4. Respond in ${language === "fa" ? "clear, natural Persian (Farsi) keeping technical ML terms accurate" : "clear, concise English"}.

VERIFIED MODEL DATA:
${JSON.stringify(contextObj, null, 2)}`;

  if (provider === "gemini") {
    const ai = getGeminiClient();
    if (ai) {
      try {
        const allowedModel = model === "gemini-3.1-flash-lite" ? "gemini-3.1-flash-lite" : "gemini-4-hydrogen";
        const resp = await ai.models.generateContent({
          model: allowedModel,
          contents: question,
          config: { systemInstruction: systemPrompt },
        });
        if (resp.text?.trim()) {
          return { text: resp.text.trim(), usedLLM: true };
        }
      } catch {
        // fall through to deterministic grounded report
      }
    }
  } else if (provider === "ollama") {
    const target = sanitizeEndpointUrl(ollamaUrl);
    if (target) {
      try {
        const r = await fetch(`${target.origin}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            stream: false,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: question },
            ],
          }),
        });
        if (r.ok) {
          const data = (await r.json()) as { message?: { content?: string } };
          if (data.message?.content?.trim()) return { text: data.message.content.trim(), usedLLM: true };
        }
      } catch {
        // fall through
      }
    }
  } else if (provider === "openai_compatible") {
    const target = sanitizeEndpointUrl(openaiBaseUrl);
    if (target) {
      try {
        const r = await fetch(`${target.toString().replace(/\/$/, "")}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model,
            stream: false,
            messages: [
              { role: "system", content: systemPrompt },
              { role: "user", content: question },
            ],
          }),
        });
        if (r.ok) {
          const data = (await r.json()) as { choices?: { message?: { content?: string } }[] };
          const text = data.choices?.[0]?.message?.content?.trim();
          if (text) return { text, usedLLM: true };
        }
      } catch {
        // fall through
      }
    }
  }

  // Honest deterministic grounded summary when no external LLM is configured/reachable
  const topFeats = modelMeta.feature_importance
    .slice(0, 4)
    .map((f) => `${f.feature} (${(f.importance * 100).toFixed(1)}%)`)
    .join(", ");
  const metricsStr = Object.entries(modelMeta.metrics)
    .filter(([, v]) => typeof v === "number")
    .map(([k, v]) => `${k.toUpperCase()}: ${(v as number).toFixed(4)}`)
    .join(" | ");

  if (language === "fa") {
    return {
      usedLLM: false,
      text: [
        `**نتایج اندازه‌گیری‌شده مدل (${modelMeta.name}):**`,
        `- نوع مسئله: ${modelMeta.task_type === "classification" ? "طبقه‌بندی (Classification)" : "رگرسیون (Regression)"} روی هدف \`${modelMeta.target_column}\``,
        `- متریک‌های ارزیابی روی داده تست: ${metricsStr || "ثبت نشده"}`,
        predictionResult
          ? `- خروجی پیش‌بینی واقعی مدل: **${predictionResult.prediction}**${
              predictionResult.confidence !== null
                ? ` (اطمینان: ${(predictionResult.confidence * 100).toFixed(1)}٪)`
                : " (برای رگرسیون مقدار پیوسته خروجی داده می‌شود)"
            }`
          : "",
        "",
        `**اهمیت آماری ویژگی‌ها (Gradient Attribution):**`,
        topFeats ? `- مهم‌ترین ویژگی‌ها: ${topFeats}` : "- داده‌ای ثبت نشده است.",
        "",
        `**توضیح ساختار شبکه:**`,
        `- تعداد لایه‌ها: ${modelMeta.architecture.length} لایه، موتور اجرا: \`${modelMeta.backend_engine}\` (${modelMeta.device})`,
      ]
        .filter(Boolean)
        .join("\n"),
    };
  }

  return {
    usedLLM: false,
    text: [
      `**Measured Model Results (${modelMeta.name}):**`,
      `- Task: ${modelMeta.task_type} predicting \`${modelMeta.target_column}\``,
      `- Test Set Metrics: ${metricsStr || "Not recorded"}`,
      predictionResult
        ? `- Measured Prediction: **${predictionResult.prediction}**${
            predictionResult.confidence !== null
              ? ` (Confidence: ${(predictionResult.confidence * 100).toFixed(1)}%)`
              : " (Regression point prediction)"
          }`
        : "",
      "",
      `**Statistical Feature Importance:**`,
      topFeats ? `- Top drivers: ${topFeats}` : "- Unavailable",
      "",
      `**Architecture Summary:**`,
      `- ${modelMeta.architecture.length} configured layers running on \`${modelMeta.backend_engine}\` (${modelMeta.device}).`,
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

nnRouter.get("/chat/history", (req: Request, res: Response) => {
  const projectId = String(req.query.project_id || "proj_default");
  const modelId = req.query.model_id ? String(req.query.model_id) : null;
  const rows = (
    modelId
      ? db
          .prepare("SELECT * FROM nn_chat_messages WHERE project_id = ? AND model_id = ? ORDER BY created_at ASC")
          .all(projectId, modelId)
      : db
          .prepare("SELECT * FROM nn_chat_messages WHERE project_id = ? ORDER BY created_at ASC")
          .all(projectId)
  ) as Record<string, unknown>[];

  res.json(
    rows.map((r) => ({
      id: String(r.id),
      project_id: String(r.project_id),
      model_id: r.model_id ? String(r.model_id) : null,
      mode: String(r.mode) as "auto" | "prediction" | "assistant",
      role: String(r.role) as "user" | "assistant",
      content: String(r.content),
      meta: JSON.parse(String(r.meta_json || "{}")),
      created_at: String(r.created_at),
    }))
  );
});

nnRouter.delete("/chat/history", (req: Request, res: Response) => {
  const projectId = String(req.query.project_id || "proj_default");
  const modelId = req.query.model_id ? String(req.query.model_id) : null;
  if (modelId) {
    db.prepare("DELETE FROM nn_chat_messages WHERE project_id = ? AND model_id = ?").run(projectId, modelId);
  } else {
    db.prepare("DELETE FROM nn_chat_messages WHERE project_id = ?").run(projectId);
  }
  res.json({ cleared: true });
});

nnRouter.post("/chat", async (req: Request, res: Response) => {
  try {
    const {
      projectId = "proj_default",
      modelId,
      mode = "auto",
      message = "",
      structuredInput = null,
      provider = "gemini",
      aiModel = "gemini-4-hydrogen",
      ollamaUrl = "http://localhost:11434",
      openaiBaseUrl = "http://localhost:1234/v1",
      language = "en",
      lastPrediction = undefined,
    } = (req.body ?? {}) as {
      projectId?: string;
      modelId?: string;
      mode?: "auto" | "prediction" | "assistant";
      message?: string;
      structuredInput?: DataRow | null;
      provider?: string;
      aiModel?: string;
      ollamaUrl?: string;
      openaiBaseUrl?: string;
      language?: string;
      lastPrediction?: NNPredictionResult;
    };

    if (!modelId) {
      res.status(400).json({ error: "Please select a trained Neural Network model first." });
      return;
    }

    const row = db.prepare("SELECT * FROM nn_models WHERE id = ?").get(modelId) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: "Selected Neural Network model was not found." });
      return;
    }
    const modelMeta = parseNNModelRow(row);

    const hasStructured =
      structuredInput &&
      typeof structuredInput === "object" &&
      Object.values(structuredInput).some((v) => v !== null && v !== undefined && String(v).trim() !== "");

    const parsedFromText = extractFeaturesFromMessage(message, modelMeta.feature_columns);

    const mergedInput: DataRow | null = hasStructured
      ? { ...(structuredInput as DataRow), ...parsedFromText.extracted }
      : parsedFromText.matchedCount > 0
      ? parsedFromText.extracted
      : null;

    const userDisplayText =
      message.trim() ||
      (mergedInput ? `Predict with inputs: ${JSON.stringify(mergedInput)}` : "Analyze model");

    const nowUser = new Date().toISOString();
    const userMsgId = uid("nnmsg");
    db.prepare(`
      INSERT INTO nn_chat_messages (id, project_id, model_id, mode, role, content, meta_json, created_at)
      VALUES (?, ?, ?, ?, 'user', ?, '{}', ?)
    `).run(userMsgId, projectId, modelId, mode, userDisplayText, nowUser);

    let predictionResult: NNPredictionResult | undefined = undefined;
    let responseKind: "prediction" | "explanation" | "hybrid" = "explanation";
    let explanationSource: "measured_metrics" | "statistical_importance" | "ai_interpretation" =
      "measured_metrics";
    let replyContent = "";

    const wantsPrediction =
      mode === "prediction" || (mode === "auto" && mergedInput !== null);
    const wantsExplanation =
      mode === "assistant" ||
      (mode === "auto" && (mergedInput === null || isAnalyticalQuestion(message)));

    if (wantsPrediction) {
      if (!mergedInput) {
        replyContent =
          language === "fa"
            ? `برای اجرای پیش‌بینی واقعی (Mode A)، لطفاً مقادیر ویژگی‌های مدل را وارد کنید:\n\`${modelMeta.feature_columns.join("`, `")}\`\nمثال: \`${modelMeta.feature_columns[0]} = 10\``
            : `To run real Neural Network prediction (Mode A), provide feature values for:\n\`${modelMeta.feature_columns.join("`, `")}\`\nExample: \`${modelMeta.feature_columns[0]} = 10\``;
        responseKind = "prediction";
      } else {
        const { results } = await executeNNPrediction(modelId, [mergedInput]);
        predictionResult = results[0];
        responseKind = wantsExplanation ? "hybrid" : "prediction";

        if (!wantsExplanation) {
          if (language === "fa") {
            replyContent = [
              `**نتیجه واقعی شبکه عصبی (${modelMeta.name}):**`,
              `- پیش‌بینی هدف (\`${modelMeta.target_column}\`): **${predictionResult.prediction}**`,
              predictionResult.confidence !== null
                ? `- اطمینان مدل (Classification Confidence): **${(predictionResult.confidence * 100).toFixed(1)}٪**`
                : `- نوع خروجی: مقدار عددی پیوسته (Regression — بدون درصد اطمینان ساختگی)`,
              predictionResult.validationNotes.length > 0
                ? `- هشدار ورودی: ${predictionResult.validationNotes.join(" | ")}`
                : `- وضعیت ورودی: تمام ویژگی‌های ارائه‌شده معتبر پردازش شدند.`,
            ].join("\n");
          } else {
            replyContent = [
              `**Measured Neural Network Prediction (${modelMeta.name}):**`,
              `- Predicted \`${modelMeta.target_column}\`: **${predictionResult.prediction}**`,
              predictionResult.confidence !== null
                ? `- Confidence: **${(predictionResult.confidence * 100).toFixed(1)}%**`
                : `- Output Type: Continuous regression value (no synthetic confidence score)`,
              predictionResult.validationNotes.length > 0
                ? `- Input Notes: ${predictionResult.validationNotes.join(" | ")}`
                : `- Input Validation: Validated and scaled cleanly.`,
            ].join("\n");
          }
        }
      }
    }

    if (wantsExplanation && (!wantsPrediction || predictionResult)) {
      const grounded = await generateGroundedAIExplanation({
        provider,
        model: aiModel,
        ollamaUrl,
        openaiBaseUrl,
        language,
        question: userDisplayText,
        modelMeta,
        predictionResult: predictionResult || lastPrediction,
      });
      replyContent = grounded.text;
      explanationSource = grounded.usedLLM ? "ai_interpretation" : "measured_metrics";
    }

    const nowAssistant = new Date().toISOString();
    const assistantMsgId = uid("nnmsg");
    const metaPayload = {
      responseKind,
      predictionResult,
      explanationSource,
    };

    db.prepare(`
      INSERT INTO nn_chat_messages (id, project_id, model_id, mode, role, content, meta_json, created_at)
      VALUES (?, ?, ?, ?, 'assistant', ?, ?, ?)
    `).run(assistantMsgId, projectId, modelId, mode, replyContent, JSON.stringify(metaPayload), nowAssistant);

    res.json({
      userMessage: {
        id: userMsgId,
        project_id: projectId,
        model_id: modelId,
        mode,
        role: "user",
        content: userDisplayText,
        meta: {},
        created_at: nowUser,
      },
      assistantMessage: {
        id: assistantMsgId,
        project_id: projectId,
        model_id: modelId,
        mode,
        role: "assistant",
        content: replyContent,
        meta: metaPayload,
        created_at: nowAssistant,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "AI Model Chat failed" });
  }
});
