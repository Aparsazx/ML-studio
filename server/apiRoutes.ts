import { Router } from "express";
import type { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { db } from "./db.ts";
import { ensureUserDefaultProject, requireAuth, uid } from "./auth.ts";
import {
  checkResourceLimit,
  getUserSubscriptionSummary,
  isAlgorithmAllowedForUser,
  recordUsageEvent,
} from "./entitlements.ts";
import { hasExecutableArtifact, predictWithArtifact } from "../src/ml/predictor.ts";
import type { DataRow, TrainedArtifact } from "../src/types.ts";

export const apiRouter = Router();

// All workspace API endpoints require an authenticated user
apiRouter.use(requireAuth);

function ownsProject(projectId: string, userId: string): boolean {
  const row = db.prepare("SELECT id FROM projects WHERE id = ? AND user_id = ?").get(projectId, userId);
  return Boolean(row);
}

// Health & Dashboard Stats (strictly isolated to authenticated user)
apiRouter.get("/dashboard", (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    ensureUserDefaultProject(userId);

    const totalDatasets = (db.prepare("SELECT COUNT(*) as c FROM datasets WHERE user_id = ?").get(userId) as { c: number }).c;
    const totalClassicalModels = (db.prepare("SELECT COUNT(*) as c FROM models WHERE user_id = ?").get(userId) as { c: number }).c;
    const totalNnModels = (db.prepare("SELECT COUNT(*) as c FROM nn_models WHERE user_id = ?").get(userId) as { c: number }).c;
    const totalModels = totalClassicalModels + totalNnModels;
    const totalProjects = (db.prepare("SELECT COUNT(*) as c FROM projects WHERE user_id = ?").get(userId) as { c: number }).c;
    const totalClassicalExperiments = (db.prepare("SELECT COUNT(*) as c FROM experiments WHERE user_id = ?").get(userId) as { c: number }).c;
    const totalNnRuns = (db.prepare("SELECT COUNT(*) as c FROM nn_training_runs WHERE user_id = ?").get(userId) as { c: number }).c;
    const totalRlRuns = (db.prepare("SELECT COUNT(*) as c FROM rl_training_runs WHERE user_id = ?").get(userId) as { c: number }).c;
    const totalExperiments = totalClassicalExperiments + totalNnRuns + totalRlRuns;

    const recentProjects = db.prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM datasets d WHERE d.project_id = p.id AND d.user_id = ?) as dataset_count,
        (SELECT COUNT(*) FROM models m WHERE m.project_id = p.id AND m.user_id = ?) as model_count
      FROM projects p
      WHERE p.user_id = ?
      ORDER BY p.updated_at DESC
      LIMIT 6
    `).all(userId, userId, userId);

    const recentExperiments = db.prepare(`
      SELECT e.*, d.name as dataset_name
      FROM experiments e
      LEFT JOIN datasets d ON e.dataset_id = d.id AND d.user_id = ?
      WHERE e.user_id = ?
      ORDER BY e.created_at DESC
      LIMIT 10
    `).all(userId, userId);

    const recentModels = db.prepare(`
      SELECT id, project_id, dataset_id, name, algorithm, problem_type, target_column, metrics_json, version, created_at
      FROM models
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 6
    `).all(userId);

    const learningCompleted = (
      db.prepare("SELECT COUNT(*) as c FROM user_learning_progress WHERE user_id = ? AND completed = 1").get(userId) as { c: number }
    ).c;

    res.json({
      stats: {
        totalDatasets,
        totalModels,
        totalProjects,
        totalExperiments,
        learningCompleted,
      },
      recentProjects,
      recentExperiments,
      recentModels,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Database error" });
  }
});

// Projects CRUD
apiRouter.get("/projects", (req: Request, res: Response) => {
  const userId = req.user!.id;
  ensureUserDefaultProject(userId);
  const projects = db.prepare(`
    SELECT p.*,
      (SELECT COUNT(*) FROM datasets d WHERE d.project_id = p.id AND d.user_id = ?) as dataset_count,
      (SELECT COUNT(*) FROM models m WHERE m.project_id = p.id AND m.user_id = ?) as model_count,
      (SELECT COUNT(*) FROM experiments e WHERE e.project_id = p.id AND e.user_id = ?) as experiment_count
    FROM projects p
    WHERE p.user_id = ?
    ORDER BY p.updated_at DESC
  `).all(userId, userId, userId, userId);
  res.json(projects);
});

apiRouter.post("/projects", (req: Request, res: Response) => {
  const user = req.user!;
  const limitCheck = checkResourceLimit(user.id, user.role, "max_projects");
  if (!limitCheck.allowed) {
    res.status(403).json({
      error: `Project limit reached (${limitCheck.current}/${limitCheck.limit}) on your ${limitCheck.tier.toUpperCase()} plan.`,
      code: "LIMIT_REACHED",
      limitKey: "max_projects",
    });
    return;
  }

  const { name, description = "", notes = "" } = req.body ?? {};
  if (!name || typeof name !== "string" || !name.trim()) {
    res.status(400).json({ error: "Project name is required" });
    return;
  }
  const id = uid("proj");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO projects (id, user_id, name, description, notes, active_dataset_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, NULL, ?, ?)
  `).run(id, user.id, name.trim().slice(0, 120), String(description).slice(0, 500), String(notes).slice(0, 4000), now, now);

  res.status(201).json(db.prepare("SELECT * FROM projects WHERE id = ? AND user_id = ?").get(id, user.id));
});

apiRouter.patch("/projects/:id", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  const existing = db.prepare("SELECT * FROM projects WHERE id = ? AND user_id = ?").get(id, userId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  const { name, description, notes, active_dataset_id } = req.body ?? {};
  if (active_dataset_id) {
    const ownsDs = db.prepare("SELECT id FROM datasets WHERE id = ? AND user_id = ?").get(String(active_dataset_id), userId);
    if (!ownsDs) {
      res.status(404).json({ error: "Referenced dataset not found" });
      return;
    }
  }
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE projects
    SET name = ?, description = ?, notes = ?, active_dataset_id = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(
    typeof name === "string" && name.trim() ? name.trim().slice(0, 120) : String(existing.name),
    description !== undefined ? String(description).slice(0, 500) : String(existing.description ?? ""),
    notes !== undefined ? String(notes).slice(0, 4000) : String(existing.notes ?? ""),
    active_dataset_id !== undefined ? (active_dataset_id ? String(active_dataset_id) : null) : (existing.active_dataset_id ? String(existing.active_dataset_id) : null),
    now,
    id,
    userId
  );
  res.json(db.prepare("SELECT * FROM projects WHERE id = ? AND user_id = ?").get(id, userId));
});

apiRouter.delete("/projects/:id", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  if (!ownsProject(id, userId)) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  const count = (db.prepare("SELECT COUNT(*) as c FROM projects WHERE user_id = ?").get(userId) as { c: number }).c;
  if (count <= 1) {
    res.status(400).json({ error: "Cannot delete the last remaining project" });
    return;
  }
  db.prepare("DELETE FROM projects WHERE id = ? AND user_id = ?").run(id, userId);
  res.json({ deleted: true });
});

// Datasets CRUD
apiRouter.get("/datasets", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const projectId = req.query.project_id as string | undefined;
  const rows = projectId
    ? db.prepare(`
        SELECT id, project_id, name, filename, format, row_count, col_count, memory_bytes, columns_json, history_json, created_at, updated_at
        FROM datasets WHERE user_id = ? AND project_id = ? ORDER BY updated_at DESC
      `).all(userId, projectId)
    : db.prepare(`
        SELECT id, project_id, name, filename, format, row_count, col_count, memory_bytes, columns_json, history_json, created_at, updated_at
        FROM datasets WHERE user_id = ? ORDER BY updated_at DESC
      `).all(userId);
  res.json(rows);
});

apiRouter.get("/datasets/:id", (req: Request, res: Response) => {
  const ds = db.prepare("SELECT * FROM datasets WHERE id = ? AND user_id = ?").get(String(req.params.id), req.user!.id);
  if (!ds) {
    res.status(404).json({ error: "Dataset not found" });
    return;
  }
  res.json(ds);
});

apiRouter.post("/datasets", (req: Request, res: Response) => {
  const user = req.user!;
  const limitCheck = checkResourceLimit(user.id, user.role, "max_datasets");
  if (!limitCheck.allowed) {
    res.status(403).json({
      error: `Dataset limit reached (${limitCheck.current}/${limitCheck.limit}) on your ${limitCheck.tier.toUpperCase()} plan.`,
      code: "LIMIT_REACHED",
      limitKey: "max_datasets",
    });
    return;
  }

  const { project_id, name, filename, format, columns, rows, memory_bytes = 0 } = req.body ?? {};
  if (!project_id || !name || !Array.isArray(columns) || !Array.isArray(rows)) {
    res.status(400).json({ error: "Missing required dataset fields" });
    return;
  }
  if (!ownsProject(String(project_id), user.id)) {
    res.status(404).json({ error: "Target project not found" });
    return;
  }
  const id = uid("ds");
  const now = new Date().toISOString();
  const rowsJson = JSON.stringify(rows);
  db.prepare(`
    INSERT INTO datasets (
      id, user_id, project_id, name, filename, format, row_count, col_count, memory_bytes,
      columns_json, rows_json, original_rows_json, history_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    user.id,
    String(project_id),
    String(name).slice(0, 160),
    String(filename || `${name}.csv`).slice(0, 200),
    String(format || "csv").slice(0, 16),
    rows.length,
    columns.length,
    Number(memory_bytes) || rowsJson.length,
    JSON.stringify(columns),
    rowsJson,
    rowsJson,
    JSON.stringify([]),
    now,
    now
  );

  db.prepare("UPDATE projects SET active_dataset_id = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(id, now, String(project_id), user.id);
  res.status(201).json(db.prepare("SELECT * FROM datasets WHERE id = ? AND user_id = ?").get(id, user.id));
});

apiRouter.patch("/datasets/:id", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  const existing = db.prepare("SELECT * FROM datasets WHERE id = ? AND user_id = ?").get(id, userId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Dataset not found" });
    return;
  }
  const { name, columns, rows, history, memory_bytes, overwrite_original } = req.body ?? {};
  const now = new Date().toISOString();
  const nextColumns = columns !== undefined ? JSON.stringify(columns) : String(existing.columns_json);
  const nextRows = rows !== undefined ? JSON.stringify(rows) : String(existing.rows_json);
  const nextHistory = history !== undefined ? JSON.stringify(history) : String(existing.history_json);
  const nextRowCount = Array.isArray(rows) ? rows.length : Number(existing.row_count);
  const nextColCount = Array.isArray(columns) ? columns.length : Number(existing.col_count);
  const nextOriginal = overwrite_original ? nextRows : String(existing.original_rows_json);

  db.prepare(`
    UPDATE datasets
    SET name = ?, columns_json = ?, rows_json = ?, original_rows_json = ?, history_json = ?,
        row_count = ?, col_count = ?, memory_bytes = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(
    typeof name === "string" && name.trim() ? name.trim().slice(0, 160) : String(existing.name),
    nextColumns,
    nextRows,
    nextOriginal,
    nextHistory,
    nextRowCount,
    nextColCount,
    memory_bytes !== undefined ? Number(memory_bytes) : nextRows.length,
    now,
    id,
    userId
  );
  res.json(db.prepare("SELECT * FROM datasets WHERE id = ? AND user_id = ?").get(id, userId));
});

apiRouter.post("/datasets/:id/restore", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  const existing = db.prepare("SELECT * FROM datasets WHERE id = ? AND user_id = ?").get(id, userId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Dataset not found" });
    return;
  }
  const originalRows = JSON.parse(String(existing.original_rows_json)) as Record<string, unknown>[];
  const columns = originalRows.length > 0 ? Object.keys(originalRows[0]) : JSON.parse(String(existing.columns_json));
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE datasets
    SET rows_json = original_rows_json, columns_json = ?, row_count = ?, col_count = ?, history_json = '[]', updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(JSON.stringify(columns), originalRows.length, columns.length, now, id, userId);

  res.json(db.prepare("SELECT * FROM datasets WHERE id = ? AND user_id = ?").get(id, userId));
});

apiRouter.delete("/datasets/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM datasets WHERE id = ? AND user_id = ?").run(String(req.params.id), req.user!.id);
  res.json({ deleted: true });
});

// Models CRUD
apiRouter.get("/models", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const projectId = req.query.project_id as string | undefined;
  const rows = projectId
    ? db.prepare(`
        SELECT m.*, d.name as dataset_name
        FROM models m LEFT JOIN datasets d ON m.dataset_id = d.id AND d.user_id = ?
        WHERE m.user_id = ? AND m.project_id = ? ORDER BY m.created_at DESC
      `).all(userId, userId, projectId)
    : db.prepare(`
        SELECT m.*, d.name as dataset_name
        FROM models m LEFT JOIN datasets d ON m.dataset_id = d.id AND d.user_id = ?
        WHERE m.user_id = ? ORDER BY m.created_at DESC
      `).all(userId, userId);
  res.json(rows);
});

apiRouter.post("/models", (req: Request, res: Response) => {
  const user = req.user!;
  const {
    project_id,
    dataset_id = null,
    name,
    algorithm,
    problem_type,
    target_column = null,
    feature_columns = [],
    params = {},
    metrics = {},
    artifact = {},
    version = "1.0.0",
  } = req.body ?? {};

  if (!project_id || !name || !algorithm || !problem_type) {
    res.status(400).json({ error: "Missing required model fields" });
    return;
  }
  if (!ownsProject(String(project_id), user.id)) {
    res.status(404).json({ error: "Project not found" });
    return;
  }

  // Server-side entitlement & monthly limit enforcement
  const sub = getUserSubscriptionSummary(user.id, user.role);
  if (!isAlgorithmAllowedForUser(String(algorithm), sub)) {
    res.status(403).json({
      error: `Algorithm "${String(algorithm)}" requires an active Pro subscription.`,
      code: "PRO_REQUIRED",
      algorithm: String(algorithm),
    });
    return;
  }
  const limitCheck = checkResourceLimit(user.id, user.role, "max_trained_models_per_month");
  if (!limitCheck.allowed) {
    res.status(403).json({
      error: `Monthly model training limit reached (${limitCheck.current}/${limitCheck.limit}) on your ${limitCheck.tier.toUpperCase()} plan.`,
      code: "LIMIT_REACHED",
      limitKey: "max_trained_models_per_month",
    });
    return;
  }

  const id = uid("mdl");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO models (
      id, user_id, project_id, dataset_id, name, algorithm, problem_type, target_column,
      feature_columns_json, params_json, metrics_json, artifact_json, version, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    user.id,
    String(project_id),
    dataset_id,
    String(name).slice(0, 160),
    String(algorithm).slice(0, 80),
    String(problem_type).slice(0, 40),
    target_column,
    JSON.stringify(feature_columns),
    JSON.stringify(params),
    JSON.stringify(metrics),
    JSON.stringify(artifact),
    String(version).slice(0, 24),
    now
  );

  recordUsageEvent(user.id, "model_train", 1, { algorithm: String(algorithm), modelId: id });
  db.prepare("UPDATE projects SET updated_at = ? WHERE id = ? AND user_id = ?").run(now, String(project_id), user.id);
  res.status(201).json(db.prepare("SELECT * FROM models WHERE id = ? AND user_id = ?").get(id, user.id));
});

apiRouter.patch("/models/:id", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const id = String(req.params.id);
  const existing = db.prepare("SELECT * FROM models WHERE id = ? AND user_id = ?").get(id, userId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Model not found" });
    return;
  }
  const { name } = req.body ?? {};
  if (typeof name === "string" && name.trim()) {
    db.prepare("UPDATE models SET name = ? WHERE id = ? AND user_id = ?").run(name.trim().slice(0, 160), id, userId);
  }
  res.json(db.prepare("SELECT * FROM models WHERE id = ? AND user_id = ?").get(id, userId));
});

apiRouter.delete("/models/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM models WHERE id = ? AND user_id = ?").run(String(req.params.id), req.user!.id);
  res.json({ deleted: true });
});

// Live Production Inference Endpoint
apiRouter.post("/models/:id/predict", (req: Request, res: Response) => {
  const start = performance.now();
  const row = db.prepare("SELECT * FROM models WHERE id = ? AND user_id = ?").get(String(req.params.id), req.user!.id) as
    | Record<string, unknown>
    | undefined;
  if (!row) {
    res.status(404).json({ error: "Saved model not found" });
    return;
  }

  let artifact: TrainedArtifact;
  try {
    artifact = JSON.parse(String(row.artifact_json || "{}")) as TrainedArtifact;
  } catch {
    res.status(500).json({ error: "Corrupted model artifact JSON" });
    return;
  }

  if (!hasExecutableArtifact(artifact)) {
    res.status(422).json({
      error: "This saved model only contains metadata and no trained weights. Retrain and save the model in Training Center to enable live production inference.",
    });
    return;
  }

  const body = req.body as Record<string, unknown> | unknown[] | undefined;
  let inputRows: DataRow[] = [];
  if (Array.isArray(body)) {
    inputRows = body as DataRow[];
  } else if (body && typeof body === "object") {
    if (Array.isArray(body.rows)) {
      inputRows = body.rows as DataRow[];
    } else if (body.input && typeof body.input === "object" && !Array.isArray(body.input)) {
      inputRows = [body.input as DataRow];
    } else if (body.inputs && typeof body.inputs === "object" && !Array.isArray(body.inputs)) {
      inputRows = [body.inputs as DataRow];
    }
  }

  if (!Array.isArray(inputRows) || inputRows.length === 0) {
    res.status(400).json({
      error: "Request body must provide { input: {...} } or { rows: [{...}, ...] } with at least 1 row.",
    });
    return;
  }

  if (inputRows.length > 5000) {
    res.status(413).json({ error: "Batch inference limit is 5,000 rows per request." });
    return;
  }

  try {
    const predictions = predictWithArtifact(inputRows, artifact);
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    res.json({
      model_id: String(row.id),
      model_name: String(row.name),
      algorithm: String(row.algorithm),
      problem_type: String(row.problem_type),
      target_column: row.target_column ? String(row.target_column) : null,
      count: predictions.length,
      latency_ms: latencyMs,
      predictions,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Prediction failed" });
  }
});

// Experiments CRUD
apiRouter.get("/experiments", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const projectId = req.query.project_id as string | undefined;
  const rows = projectId
    ? db.prepare(`
        SELECT e.*, d.name as dataset_name
        FROM experiments e LEFT JOIN datasets d ON e.dataset_id = d.id AND d.user_id = ?
        WHERE e.user_id = ? AND e.project_id = ? ORDER BY e.created_at DESC
      `).all(userId, userId, projectId)
    : db.prepare(`
        SELECT e.*, d.name as dataset_name
        FROM experiments e LEFT JOIN datasets d ON e.dataset_id = d.id AND d.user_id = ?
        WHERE e.user_id = ? ORDER BY e.created_at DESC
      `).all(userId, userId);
  res.json(rows);
});

apiRouter.post("/experiments", (req: Request, res: Response) => {
  const user = req.user!;
  const {
    project_id,
    dataset_id = null,
    model_id = null,
    algorithm,
    problem_type,
    status = "completed",
    duration_ms = 0,
    config = {},
    metrics = {},
  } = req.body ?? {};
  if (!project_id || !algorithm || !problem_type) {
    res.status(400).json({ error: "Missing required experiment fields" });
    return;
  }
  if (!ownsProject(String(project_id), user.id)) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  const id = uid("exp");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO experiments (
      id, user_id, project_id, dataset_id, model_id, algorithm, problem_type, status, duration_ms, config_json, metrics_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    user.id,
    String(project_id),
    dataset_id,
    model_id,
    String(algorithm),
    String(problem_type),
    String(status),
    Number(duration_ms),
    JSON.stringify(config),
    JSON.stringify(metrics),
    now
  );
  db.prepare("UPDATE projects SET updated_at = ? WHERE id = ? AND user_id = ?").run(now, String(project_id), user.id);
  res.status(201).json(db.prepare("SELECT * FROM experiments WHERE id = ? AND user_id = ?").get(id, user.id));
});

apiRouter.delete("/experiments/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM experiments WHERE id = ? AND user_id = ?").run(String(req.params.id), req.user!.id);
  res.json({ deleted: true });
});

// Saved Visualizations
apiRouter.get("/charts", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const projectId = req.query.project_id as string | undefined;
  const rows = projectId
    ? db.prepare("SELECT * FROM saved_charts WHERE user_id = ? AND project_id = ? ORDER BY created_at DESC").all(userId, projectId)
    : db.prepare("SELECT * FROM saved_charts WHERE user_id = ? ORDER BY created_at DESC").all(userId);
  res.json(rows);
});

apiRouter.post("/charts", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const { project_id, dataset_id, title, config } = req.body ?? {};
  if (!project_id || !dataset_id || !title || !config) {
    res.status(400).json({ error: "Missing required chart fields" });
    return;
  }
  if (!ownsProject(String(project_id), userId)) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  const id = uid("cht");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO saved_charts (id, user_id, project_id, dataset_id, title, config_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, userId, String(project_id), String(dataset_id), String(title), JSON.stringify(config), now);
  res.status(201).json(db.prepare("SELECT * FROM saved_charts WHERE id = ? AND user_id = ?").get(id, userId));
});

apiRouter.delete("/charts/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM saved_charts WHERE id = ? AND user_id = ?").run(String(req.params.id), req.user!.id);
  res.json({ deleted: true });
});

// Per-user Learning Progress
apiRouter.get("/learning", (req: Request, res: Response) => {
  const rows = db.prepare("SELECT * FROM user_learning_progress WHERE user_id = ? ORDER BY module_id ASC").all(req.user!.id);
  res.json(rows);
});

apiRouter.put("/learning/:moduleId", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const moduleId = Number(req.params.moduleId);
  if (!Number.isInteger(moduleId) || moduleId < 1 || moduleId > 20) {
    res.status(400).json({ error: "Invalid module ID" });
    return;
  }
  const { completed = false, quiz_score = 0, notes = "" } = req.body ?? {};
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO user_learning_progress (user_id, module_id, completed, quiz_score, notes, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, module_id) DO UPDATE SET
      completed = excluded.completed,
      quiz_score = MAX(user_learning_progress.quiz_score, excluded.quiz_score),
      notes = excluded.notes,
      updated_at = excluded.updated_at
  `).run(userId, moduleId, completed ? 1 : 0, Number(quiz_score) || 0, String(notes).slice(0, 4000), now);

  res.json(db.prepare("SELECT * FROM user_learning_progress WHERE user_id = ? AND module_id = ?").get(userId, moduleId));
});

// Per-user Settings (falls back to global defaults with Persian language default)
apiRouter.get("/settings", (req: Request, res: Response) => {
  const user = req.user!;
  const globalRows = db.prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const userRows = db.prepare("SELECT key, value FROM user_settings WHERE user_id = ?").all(user.id) as { key: string; value: string }[];
  const map: Record<string, string> = {};
  for (const r of globalRows) map[r.key] = r.value;
  map.language = user.preferred_language || "fa";
  map.theme = user.preferred_theme || "dark";
  for (const r of userRows) map[r.key] = r.value;
  res.json(map);
});

apiRouter.put("/settings", (req: Request, res: Response) => {
  const user = req.user!;
  const updates = req.body ?? {};
  const upsert = db.prepare(`
    INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?)
    ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value
  `);
  for (const [k, v] of Object.entries(updates)) {
    if (typeof k === "string" && v !== undefined) {
      upsert.run(user.id, k.slice(0, 80), String(v).slice(0, 500));
      if (k === "language" && (v === "fa" || v === "en")) {
        db.prepare("UPDATE users SET preferred_language = ?, updated_at = ? WHERE id = ?").run(v, new Date().toISOString(), user.id);
      }
      if (k === "theme" && (v === "dark" || v === "light")) {
        db.prepare("UPDATE users SET preferred_theme = ?, updated_at = ? WHERE id = ?").run(v, new Date().toISOString(), user.id);
      }
    }
  }
  const globalRows = db.prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const userRows = db.prepare("SELECT key, value FROM user_settings WHERE user_id = ?").all(user.id) as { key: string; value: string }[];
  const map: Record<string, string> = {};
  for (const r of globalRows) map[r.key] = r.value;
  for (const r of userRows) map[r.key] = r.value;
  res.json(map);
});

// AI Message History (strictly isolated per user)
apiRouter.get("/ai/history", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const projectId = String(req.query.project_id || "");
  if (!projectId || !ownsProject(projectId, userId)) {
    res.json([]);
    return;
  }
  const rows = db.prepare("SELECT * FROM ai_messages WHERE user_id = ? AND project_id = ? ORDER BY created_at ASC").all(userId, projectId);
  res.json(rows);
});

apiRouter.delete("/ai/history", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const projectId = String(req.query.project_id || "");
  db.prepare("DELETE FROM ai_messages WHERE user_id = ? AND project_id = ?").run(userId, projectId);
  res.json({ cleared: true });
});

// Download 1-Click Windows Installer (.bat)
apiRouter.get("/installer/windows-script", (_req: Request, res: Response) => {
  try {
    const batPath = path.resolve(process.cwd(), "install-windows.bat");
    const content = fs.readFileSync(batPath, "utf8").replace(/\r?\n/g, "\r\n");
    res.setHeader("Content-Type", "application/x-msdos-program; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="install-windows.bat"');
    res.send(content);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to read installer script" });
  }
});

// Download Complete Offline Desktop Setup Bundle (.zip)
apiRouter.get("/installer/windows-bundle", async (_req: Request, res: Response) => {
  try {
    const rootDir = process.cwd();
    const zip = new JSZip();
    const bundleRoot = zip.folder("ml-studio-ai");
    if (!bundleRoot) {
      res.status(500).json({ error: "Failed to initialize zip archive" });
      return;
    }

    const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "data", ".aistudio", ".vscode", ".venv", "__pycache__"]);
    const SKIP_FILES = new Set([".env", "package-lock.json"]);

    const addDirectoryToZip = (dirPath: string, zipFolder: JSZip) => {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(entry.name) || entry.name.startsWith(".")) continue;
          const subFolder = zipFolder.folder(entry.name);
          if (subFolder) addDirectoryToZip(path.join(dirPath, entry.name), subFolder);
        } else if (entry.isFile()) {
          if (SKIP_FILES.has(entry.name) || entry.name.endsWith(".db") || entry.name.endsWith(".db-wal") || entry.name.endsWith(".db-shm")) {
            continue;
          }
          const fullPath = path.join(dirPath, entry.name);
          if (entry.name.endsWith(".bat")) {
            const text = fs.readFileSync(fullPath, "utf8").replace(/\r?\n/g, "\r\n");
            zipFolder.file(entry.name, text);
          } else {
            zipFolder.file(entry.name, fs.readFileSync(fullPath));
          }
        }
      }
    };

    addDirectoryToZip(rootDir, bundleRoot);

    const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", 'attachment; filename="ML-Studio-AI-Windows-Setup.zip"');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to generate setup zip" });
  }
});
