import { Router } from "express";
import type { Request, Response } from "express";
import { db } from "./db.ts";
import { uid } from "./auth.ts";
import { getUserSubscriptionSummary, isAlgorithmAllowedForUser, recordUsageEvent } from "./entitlements.ts";
import { runPythonOptionalCheck } from "./pythonClient.ts";

export const advancedMlRouter = Router();

// Honest capability check for optional Python packages (xgboost, lightgbm, catboost, hdbscan, umap, prophet, statsmodels, torch)
advancedMlRouter.get("/capabilities", async (_req: Request, res: Response) => {
  const pythonCaps = await runPythonOptionalCheck();
  res.json({
    nativeTsReady: true,
    pythonServiceReachable: pythonCaps.reachable,
    pythonPackages: pythonCaps.packages,
    message: pythonCaps.reachable
      ? "Python FastAPI optional acceleration service connected."
      : "Running in native TypeScript engine mode. Optional Python packages require PYTHON_SERVICE_URL.",
  });
});

// Save & list advanced ML studio runs (Dim Reduction, Association Rules, Anomaly Detection, Time Series, Recommendations)
advancedMlRouter.get("/runs", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const category = typeof req.query.category === "string" ? req.query.category : "";
  const rows = category
    ? db.prepare(`
        SELECT * FROM advanced_ml_runs WHERE user_id = ? AND category = ? ORDER BY created_at DESC LIMIT 50
      `).all(userId, category)
    : db.prepare(`
        SELECT * FROM advanced_ml_runs WHERE user_id = ? ORDER BY created_at DESC LIMIT 50
      `).all(userId);
  res.json(rows);
});

advancedMlRouter.post("/runs", (req: Request, res: Response) => {
  const user = req.user!;
  const { projectId, datasetId = null, category, algorithm, engine = "native-ts", config = {}, metrics = {}, result = {}, durationMs = 0 } = req.body ?? {};
  if (!projectId || !category || !algorithm) {
    res.status(400).json({ error: "projectId, category, and algorithm are required." });
    return;
  }

  const sub = getUserSubscriptionSummary(user.id, user.role);
  if (!isAlgorithmAllowedForUser(String(algorithm), sub)) {
    res.status(403).json({
      error: `Algorithm "${String(algorithm)}" requires an active Pro subscription.`,
      code: "PRO_REQUIRED",
    });
    return;
  }

  const ownsProj = db.prepare("SELECT id FROM projects WHERE id = ? AND user_id = ?").get(String(projectId), user.id);
  if (!ownsProj) {
    res.status(404).json({ error: "Project not found." });
    return;
  }

  const id = uid("aml");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO advanced_ml_runs (
      id, user_id, project_id, dataset_id, category, algorithm, engine,
      config_json, metrics_json, result_json, duration_ms, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    user.id,
    String(projectId),
    datasetId ? String(datasetId) : null,
    String(category).slice(0, 48),
    String(algorithm).slice(0, 80),
    String(engine).slice(0, 32),
    JSON.stringify(config),
    JSON.stringify(metrics),
    JSON.stringify(result),
    Number(durationMs) || 0,
    now
  );
  recordUsageEvent(user.id, "model_train", 1, { category, algorithm, engine });
  res.status(201).json(db.prepare("SELECT * FROM advanced_ml_runs WHERE id = ? AND user_id = ?").get(id, user.id));
});

// Reinforcement Learning Studio runs (Pro feature)
advancedMlRouter.get("/rl/runs", (req: Request, res: Response) => {
  const userId = req.user!.id;
  const rows = db.prepare("SELECT * FROM rl_training_runs WHERE user_id = ? ORDER BY created_at DESC LIMIT 50").all(userId);
  res.json(rows);
});

advancedMlRouter.post("/rl/runs", (req: Request, res: Response) => {
  const user = req.user!;
  const sub = getUserSubscriptionSummary(user.id, user.role);
  if (!sub.entitlements.rl_studio) {
    res.status(403).json({
      error: "Reinforcement Learning Studio requires an active Pro subscription.",
      code: "PRO_REQUIRED",
      feature: "rl_studio",
    });
    return;
  }

  const { projectId, environment, algorithm, episodes = 0, config = {}, metrics = {}, rewards = [], policy = {}, durationMs = 0 } = req.body ?? {};
  if (!projectId || !environment || !algorithm) {
    res.status(400).json({ error: "projectId, environment, and algorithm are required." });
    return;
  }
  const ownsProj = db.prepare("SELECT id FROM projects WHERE id = ? AND user_id = ?").get(String(projectId), user.id);
  if (!ownsProj) {
    res.status(404).json({ error: "Project not found." });
    return;
  }

  const id = uid("rlr");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO rl_training_runs (
      id, user_id, project_id, environment, algorithm, episodes,
      config_json, metrics_json, rewards_json, policy_json, duration_ms, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    user.id,
    String(projectId),
    String(environment).slice(0, 64),
    String(algorithm).slice(0, 64),
    Number(episodes) || 0,
    JSON.stringify(config),
    JSON.stringify(metrics),
    JSON.stringify(rewards),
    JSON.stringify(policy),
    Number(durationMs) || 0,
    now
  );
  recordUsageEvent(user.id, "rl_train", 1, { environment, algorithm, episodes });
  res.status(201).json(db.prepare("SELECT * FROM rl_training_runs WHERE id = ? AND user_id = ?").get(id, user.id));
});

advancedMlRouter.delete("/rl/runs/:id", (req: Request, res: Response) => {
  db.prepare("DELETE FROM rl_training_runs WHERE id = ? AND user_id = ?").run(String(req.params.id), req.user!.id);
  res.json({ deleted: true });
});
