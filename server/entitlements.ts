import type { Request, Response, NextFunction } from "express";
import { db } from "./db.ts";
import { uid } from "./auth.ts";

export interface PlanEntitlements {
  all_ml_algorithms: boolean;
  advanced_ml_studios: boolean;
  nn_studio: boolean;
  nn_chat: boolean;
  rl_studio: boolean;
  rag_studio: boolean;
  ai_assistant: boolean;
  code_export: boolean;
  max_projects: number;
  max_datasets: number;
  max_trained_models_per_month: number;
  max_nn_runs_per_month: number;
  max_rag_documents: number;
  max_ai_messages_per_month: number;
}

export interface UserSubscriptionSummary {
  tier: "free" | "pro";
  status: "free" | "active" | "expired" | "canceled";
  planId: string | null;
  planSlug: string | null;
  planNameEn: string;
  planNameFa: string;
  startsAt: string | null;
  expiresAt: string | null;
  daysRemaining: number;
  entitlements: PlanEntitlements;
}

export const FREE_ALGORITHMS = new Set([
  "linear_regression",
  "multiple_linear_regression",
  "logistic_regression",
  "decision_tree_regressor",
  "decision_tree_classifier",
  "knn",
  "naive_bayes",
  "kmeans",
]);

export function getPlatformConfig<T>(key: string, fallback: T): T {
  const row = db.prepare("SELECT value_json FROM platform_config WHERE key = ?").get(key) as { value_json: string } | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

export function setPlatformConfig(key: string, value: unknown, updatedBy: string, description = ""): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO platform_config (key, value_json, description, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at
  `).run(key, JSON.stringify(value), description, updatedBy, now);
}

export function getFreeEntitlements(): PlanEntitlements {
  const limits = getPlatformConfig<Record<string, number>>("free_limits", {
    max_projects: 2,
    max_datasets: 5,
    max_trained_models_per_month: 20,
    max_nn_runs_per_month: 2,
    max_rag_documents: 3,
    max_ai_messages_per_month: 25,
  });
  return {
    all_ml_algorithms: false,
    advanced_ml_studios: false,
    nn_studio: false,
    nn_chat: false,
    rl_studio: false,
    rag_studio: false,
    ai_assistant: true,
    code_export: true,
    max_projects: Number(limits.max_projects ?? 2),
    max_datasets: Number(limits.max_datasets ?? 5),
    max_trained_models_per_month: Number(limits.max_trained_models_per_month ?? 20),
    max_nn_runs_per_month: Number(limits.max_nn_runs_per_month ?? 2),
    max_rag_documents: Number(limits.max_rag_documents ?? 3),
    max_ai_messages_per_month: Number(limits.max_ai_messages_per_month ?? 25),
  };
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function recordUsageEvent(userId: string, resourceType: string, quantity = 1, meta: Record<string, unknown> = {}): void {
  try {
    db.prepare(`
      INSERT INTO usage_events (id, user_id, resource_type, quantity, month_key, meta_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(uid("use"), userId, resourceType, quantity, getCurrentMonthKey(), JSON.stringify(meta), new Date().toISOString());
  } catch {
    // Non-fatal
  }
}

export function getUserSubscriptionSummary(userId: string, role: "user" | "admin" = "user"): UserSubscriptionSummary {
  const now = Date.now();

  // Admins always retain full Pro platform capabilities for QA and operations
  if (role === "admin") {
    const proPlan = db.prepare("SELECT entitlements_json FROM subscription_plans WHERE slug = 'yearly' LIMIT 1").get() as
      | { entitlements_json: string }
      | undefined;
    const ent = proPlan ? (JSON.parse(proPlan.entitlements_json) as PlanEntitlements) : {
      ...getFreeEntitlements(),
      all_ml_algorithms: true,
      advanced_ml_studios: true,
      nn_studio: true,
      nn_chat: true,
      rl_studio: true,
      rag_studio: true,
      max_projects: 500,
      max_datasets: 1000,
      max_trained_models_per_month: 5000,
      max_nn_runs_per_month: 1000,
      max_rag_documents: 5000,
      max_ai_messages_per_month: 10000,
    };
    return {
      tier: "pro",
      status: "active",
      planId: "admin_override",
      planSlug: "admin",
      planNameEn: "Admin Full Access",
      planNameFa: "دسترسی کامل مدیر",
      startsAt: null,
      expiresAt: null,
      daysRemaining: 9999,
      entitlements: ent,
    };
  }

  // Mark any stale active subscriptions as expired automatically
  db.prepare(`
    UPDATE user_subscriptions
    SET status = 'expired', updated_at = ?
    WHERE user_id = ? AND status = 'active' AND expires_at <= ?
  `).run(new Date().toISOString(), userId, new Date().toISOString());

  const active = db.prepare(`
    SELECT us.*, sp.name_en, sp.name_fa, sp.entitlements_json
    FROM user_subscriptions us
    INNER JOIN subscription_plans sp ON sp.id = us.plan_id
    WHERE us.user_id = ? AND us.status = 'active' AND us.expires_at > ?
    ORDER BY us.expires_at DESC
    LIMIT 1
  `).get(userId, new Date().toISOString()) as Record<string, unknown> | undefined;

  if (active) {
    const expMs = new Date(String(active.expires_at)).getTime();
    const daysRemaining = Math.max(0, Math.ceil((expMs - now) / (1000 * 60 * 60 * 24)));
    return {
      tier: "pro",
      status: "active",
      planId: String(active.plan_id),
      planSlug: String(active.plan_slug),
      planNameEn: String(active.name_en),
      planNameFa: String(active.name_fa),
      startsAt: String(active.starts_at),
      expiresAt: String(active.expires_at),
      daysRemaining,
      entitlements: JSON.parse(String(active.entitlements_json)) as PlanEntitlements,
    };
  }

  const lastSub = db.prepare(`
    SELECT us.status, us.expires_at, sp.name_en, sp.name_fa
    FROM user_subscriptions us
    INNER JOIN subscription_plans sp ON sp.id = us.plan_id
    WHERE us.user_id = ?
    ORDER BY us.expires_at DESC
    LIMIT 1
  `).get(userId) as Record<string, unknown> | undefined;

  return {
    tier: "free",
    status: lastSub ? (String(lastSub.status) === "canceled" ? "canceled" : "expired") : "free",
    planId: null,
    planSlug: "free",
    planNameEn: "Free Plan",
    planNameFa: "پلن رایگان",
    startsAt: null,
    expiresAt: lastSub ? String(lastSub.expires_at) : null,
    daysRemaining: 0,
    entitlements: getFreeEntitlements(),
  };
}

export function getUserUsageSnapshot(userId: string) {
  const monthKey = getCurrentMonthKey();
  const projects = (db.prepare("SELECT COUNT(*) as c FROM projects WHERE user_id = ?").get(userId) as { c: number }).c;
  const datasets = (db.prepare("SELECT COUNT(*) as c FROM datasets WHERE user_id = ?").get(userId) as { c: number }).c;
  const modelsTotal =
    (db.prepare("SELECT COUNT(*) as c FROM models WHERE user_id = ?").get(userId) as { c: number }).c +
    (db.prepare("SELECT COUNT(*) as c FROM nn_models WHERE user_id = ?").get(userId) as { c: number }).c;
  const ragDocuments = (
    db.prepare(`
      SELECT COUNT(*) as c FROM documents d
      INNER JOIN knowledge_bases kb ON kb.id = d.knowledge_base_id
      WHERE kb.user_id = ?
    `).get(userId) as { c: number }
  ).c;

  const monthlyCounts = db.prepare(`
    SELECT resource_type, SUM(quantity) as total
    FROM usage_events
    WHERE user_id = ? AND month_key = ?
    GROUP BY resource_type
  `).all(userId, monthKey) as { resource_type: string; total: number }[];

  const map = new Map(monthlyCounts.map((r) => [r.resource_type, Number(r.total ?? 0)]));

  return {
    monthKey,
    projects,
    datasets,
    modelsTotal,
    ragDocuments,
    trainedModelsThisMonth: map.get("model_train") ?? 0,
    nnRunsThisMonth: map.get("nn_train") ?? 0,
    aiMessagesThisMonth: map.get("ai_message") ?? 0,
  };
}

export function isAlgorithmAllowedForUser(algorithm: string, sub: UserSubscriptionSummary): boolean {
  const disabled = getPlatformConfig<string[]>("disabled_models", []);
  if (disabled.includes(algorithm)) return false;
  if (sub.tier === "pro" || sub.entitlements.all_ml_algorithms) return true;
  return FREE_ALGORITHMS.has(algorithm);
}

export function requireProFeature(featureKey: keyof PlanEntitlements) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: "Authentication required", code: "AUTH_REQUIRED" });
      return;
    }
    const sub = getUserSubscriptionSummary(req.user.id, req.user.role);
    const allowed = Boolean(sub.entitlements[featureKey]);
    if (!allowed) {
      res.status(403).json({
        error: `This capability (${featureKey}) requires an active Pro subscription.`,
        code: "PRO_REQUIRED",
        feature: featureKey,
        upgradeUrl: "/pricing",
      });
      return;
    }
    next();
  };
}

export function checkResourceLimit(
  userId: string,
  role: "user" | "admin",
  limitKey:
    | "max_projects"
    | "max_datasets"
    | "max_trained_models_per_month"
    | "max_nn_runs_per_month"
    | "max_rag_documents"
    | "max_ai_messages_per_month"
): { allowed: boolean; current: number; limit: number; tier: "free" | "pro" } {
  const sub = getUserSubscriptionSummary(userId, role);
  const usage = getUserUsageSnapshot(userId);
  const limit = Number(sub.entitlements[limitKey] ?? 0);

  let current = 0;
  if (limitKey === "max_projects") current = usage.projects;
  else if (limitKey === "max_datasets") current = usage.datasets;
  else if (limitKey === "max_trained_models_per_month") current = usage.trainedModelsThisMonth;
  else if (limitKey === "max_nn_runs_per_month") current = usage.nnRunsThisMonth;
  else if (limitKey === "max_rag_documents") current = usage.ragDocuments;
  else if (limitKey === "max_ai_messages_per_month") current = usage.aiMessagesThisMonth;

  return {
    allowed: role === "admin" || current < limit,
    current,
    limit,
    tier: sub.tier,
  };
}
