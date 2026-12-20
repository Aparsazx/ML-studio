import { Router } from "express";
import type { Request, Response } from "express";
import { db } from "./db.ts";
import { getClientIp, logAuditEvent, requireAdmin } from "./auth.ts";
import { getPlatformConfig, getUserSubscriptionSummary, setPlatformConfig } from "./entitlements.ts";
import { getPaymentGatewayAdapter, getPaymentGatewayStatus } from "./paymentAdapter.ts";

export const adminRouter = Router();

// Every admin route requires server-verified admin role
adminRouter.use(requireAdmin);

// Product & SaaS Analytics
adminRouter.get("/analytics", (_req: Request, res: Response) => {
  const totalUsers = (db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }).c;
  const activeUsers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE status = 'active'").get() as { c: number }).c;
  const verifiedUsers = (db.prepare("SELECT COUNT(*) as c FROM users WHERE email_verified = 1").get() as { c: number }).c;
  const nowIso = new Date().toISOString();
  const activeSubscribers = (
    db.prepare("SELECT COUNT(DISTINCT user_id) as c FROM user_subscriptions WHERE status = 'active' AND expires_at > ?").get(nowIso) as { c: number }
  ).c;

  const revenueRow = db.prepare(`
    SELECT COALESCE(SUM(amount_toman), 0) as total, COUNT(*) as count
    FROM payment_transactions
    WHERE status = 'succeeded' AND sandbox = 0
  `).get() as { total: number; count: number };

  const sandboxRevenueRow = db.prepare(`
    SELECT COALESCE(SUM(amount_toman), 0) as total, COUNT(*) as count
    FROM payment_transactions
    WHERE status = 'succeeded' AND sandbox = 1
  `).get() as { total: number; count: number };

  const planDistribution = db.prepare(`
    SELECT plan_slug, COUNT(*) as count
    FROM user_subscriptions
    WHERE status = 'active' AND expires_at > ?
    GROUP BY plan_slug
  `).all(nowIso) as { plan_slug: string; count: number }[];

  const usageByResource = db.prepare(`
    SELECT resource_type, SUM(quantity) as total
    FROM usage_events
    GROUP BY resource_type
    ORDER BY total DESC
  `).all() as { resource_type: string; total: number }[];

  const totalDatasets = (db.prepare("SELECT COUNT(*) as c FROM datasets").get() as { c: number }).c;
  const totalModels =
    (db.prepare("SELECT COUNT(*) as c FROM models").get() as { c: number }).c +
    (db.prepare("SELECT COUNT(*) as c FROM nn_models").get() as { c: number }).c;
  const totalRagDocs = (db.prepare("SELECT COUNT(*) as c FROM documents").get() as { c: number }).c;
  const totalRlRuns = (db.prepare("SELECT COUNT(*) as c FROM rl_training_runs").get() as { c: number }).c;

  res.json({
    users: {
      total: totalUsers,
      active: activeUsers,
      verified: verifiedUsers,
      activeSubscribers,
      freeUsers: Math.max(0, totalUsers - activeSubscribers),
    },
    revenue: {
      liveRevenueToman: Number(revenueRow.total ?? 0),
      livePaymentsCount: Number(revenueRow.count ?? 0),
      sandboxRevenueToman: Number(sandboxRevenueRow.total ?? 0),
      sandboxPaymentsCount: Number(sandboxRevenueRow.count ?? 0),
    },
    planDistribution,
    platformUsage: {
      totalDatasets,
      totalModels,
      totalRagDocs,
      totalRlRuns,
      byResource: usageByResource,
    },
    gateway: getPaymentGatewayStatus(),
  });
});

// User Management
adminRouter.get("/users", (req: Request, res: Response) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
  const rows = q
    ? (db.prepare(`
        SELECT id, email, full_name, role, status, email_verified, preferred_language, last_login_at, created_at
        FROM users
        WHERE lower(email) LIKE ? OR lower(full_name) LIKE ?
        ORDER BY created_at DESC LIMIT 200
      `).all(`%${q}%`, `%${q}%`) as Record<string, unknown>[])
    : (db.prepare(`
        SELECT id, email, full_name, role, status, email_verified, preferred_language, last_login_at, created_at
        FROM users
        ORDER BY created_at DESC LIMIT 200
      `).all() as Record<string, unknown>[]);

  res.json(
    rows.map((u) => {
      const uidVal = String(u.id);
      const roleVal = u.role === "admin" ? "admin" : "user";
      const sub = getUserSubscriptionSummary(uidVal, roleVal);
      const datasetCount = (db.prepare("SELECT COUNT(*) as c FROM datasets WHERE user_id = ?").get(uidVal) as { c: number }).c;
      const modelCount =
        (db.prepare("SELECT COUNT(*) as c FROM models WHERE user_id = ?").get(uidVal) as { c: number }).c +
        (db.prepare("SELECT COUNT(*) as c FROM nn_models WHERE user_id = ?").get(uidVal) as { c: number }).c;
      return {
        id: uidVal,
        email: String(u.email),
        fullName: String(u.full_name ?? ""),
        role: roleVal,
        status: String(u.status),
        emailVerified: Boolean(u.email_verified),
        preferredLanguage: String(u.preferred_language ?? "fa"),
        lastLoginAt: u.last_login_at ? String(u.last_login_at) : null,
        createdAt: String(u.created_at),
        subscriptionTier: sub.tier,
        subscriptionStatus: sub.status,
        subscriptionPlan: sub.planSlug,
        subscriptionExpiresAt: sub.expiresAt,
        datasetCount,
        modelCount,
      };
    })
  );
});

adminRouter.patch("/users/:id", (req: Request, res: Response) => {
  const targetId = String(req.params.id);
  const actor = req.user!;
  const target = db.prepare("SELECT id, role, status FROM users WHERE id = ?").get(targetId) as
    | { id: string; role: string; status: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  const { status, role } = req.body ?? {};
  const nextStatus = status === "suspended" ? "suspended" : status === "active" ? "active" : target.status;
  const nextRole = role === "admin" ? "admin" : role === "user" ? "user" : target.role;

  // Prevent admin from locking themselves out
  if (targetId === actor.id && (nextStatus === "suspended" || nextRole !== "admin")) {
    res.status(400).json({ error: "You cannot suspend or demote your own admin account." });
    return;
  }

  const now = new Date().toISOString();
  db.prepare("UPDATE users SET status = ?, role = ?, updated_at = ? WHERE id = ?").run(nextStatus, nextRole, now, targetId);
  if (nextStatus === "suspended") {
    db.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").run(now, targetId);
  }
  logAuditEvent(actor.id, "admin.user_updated", "user", targetId, { status: nextStatus, role: nextRole }, getClientIp(req));
  res.json({ ok: true, id: targetId, status: nextStatus, role: nextRole });
});

// Subscription & Plans Management
adminRouter.get("/plans", (_req: Request, res: Response) => {
  const plans = db.prepare("SELECT * FROM subscription_plans ORDER BY sort_order ASC").all() as Record<string, unknown>[];
  res.json(
    plans.map((p) => ({
      id: String(p.id),
      slug: String(p.slug),
      nameEn: String(p.name_en),
      nameFa: String(p.name_fa),
      descriptionEn: String(p.description_en ?? ""),
      descriptionFa: String(p.description_fa ?? ""),
      priceToman: Number(p.price_toman),
      durationDays: Number(p.duration_days),
      isActive: Boolean(p.is_active),
      entitlements: JSON.parse(String(p.entitlements_json || "{}")),
      updatedAt: String(p.updated_at),
    }))
  );
});

adminRouter.patch("/plans/:id", (req: Request, res: Response) => {
  const planId = String(req.params.id);
  const existing = db.prepare("SELECT * FROM subscription_plans WHERE id = ?").get(planId) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: "Plan not found" });
    return;
  }
  const { priceToman, durationDays, isActive, nameEn, nameFa, entitlements } = req.body ?? {};
  const nextPrice = Number.isInteger(priceToman) && priceToman > 0 ? priceToman : Number(existing.price_toman);
  const nextDuration = Number.isInteger(durationDays) && durationDays > 0 ? durationDays : Number(existing.duration_days);
  const nextActive = typeof isActive === "boolean" ? (isActive ? 1 : 0) : Number(existing.is_active);
  const nextEnt = entitlements && typeof entitlements === "object" ? JSON.stringify(entitlements) : String(existing.entitlements_json);
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE subscription_plans
    SET name_en = ?, name_fa = ?, price_toman = ?, duration_days = ?, is_active = ?, entitlements_json = ?, updated_at = ?
    WHERE id = ?
  `).run(
    typeof nameEn === "string" && nameEn.trim() ? nameEn.trim() : String(existing.name_en),
    typeof nameFa === "string" && nameFa.trim() ? nameFa.trim() : String(existing.name_fa),
    nextPrice,
    nextDuration,
    nextActive,
    nextEnt,
    now,
    planId
  );

  logAuditEvent(req.user!.id, "admin.plan_updated", "plan", planId, { priceToman: nextPrice, durationDays: nextDuration }, getClientIp(req));
  res.json({ ok: true });
});

// Payments & Refunds
adminRouter.get("/payments", (_req: Request, res: Response) => {
  const rows = db.prepare(`
    SELECT pt.*, u.email as user_email, u.full_name as user_name
    FROM payment_transactions pt
    LEFT JOIN users u ON u.id = pt.user_id
    ORDER BY pt.created_at DESC
    LIMIT 250
  `).all() as Record<string, unknown>[];

  res.json(
    rows.map((p) => ({
      id: String(p.id),
      userId: String(p.user_id),
      userEmail: String(p.user_email ?? ""),
      userName: String(p.user_name ?? ""),
      planSlug: String(p.plan_slug),
      amountToman: Number(p.amount_toman),
      gateway: String(p.gateway),
      sandbox: Boolean(p.sandbox),
      authority: String(p.authority ?? ""),
      refId: String(p.ref_id ?? ""),
      status: String(p.status),
      failureReason: String(p.failure_reason ?? ""),
      refundReason: String(p.refund_reason ?? ""),
      refundedAt: p.refunded_at ? String(p.refunded_at) : null,
      createdAt: String(p.created_at),
    }))
  );
});

adminRouter.post("/payments/:id/refund", async (req: Request, res: Response) => {
  const txId = String(req.params.id);
  const { reason = "Admin initiated refund" } = req.body ?? {};
  const tx = db.prepare("SELECT * FROM payment_transactions WHERE id = ?").get(txId) as Record<string, unknown> | undefined;
  if (!tx) {
    res.status(404).json({ error: "Payment transaction not found" });
    return;
  }
  if (tx.status !== "succeeded") {
    res.status(400).json({ error: "Only succeeded payments can be refunded." });
    return;
  }

  let message = "Refund recorded.";
  try {
    const adapter = getPaymentGatewayAdapter();
    const r = await adapter.refundPayment(String(tx.authority ?? ""), Number(tx.amount_toman));
    message = r.message;
  } catch {
    // Allow marking manual bank refund in DB
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE payment_transactions
    SET status = 'refunded', refund_reason = ?, refunded_at = ?, updated_at = ?
    WHERE id = ?
  `).run(String(reason).slice(0, 240), now, now, txId);

  db.prepare(`
    UPDATE user_subscriptions SET status = 'canceled', canceled_at = ?, updated_at = ? WHERE payment_id = ?
  `).run(now, now, txId);

  logAuditEvent(req.user!.id, "admin.payment_refunded", "payment", txId, { reason }, getClientIp(req));
  res.json({ ok: true, message });
});

// Platform Configuration (free limits, feature flags, disabled models, gateway status)
adminRouter.get("/config", (_req: Request, res: Response) => {
  res.json({
    freeLimits: getPlatformConfig("free_limits", {
      max_projects: 2,
      max_datasets: 5,
      max_trained_models_per_month: 20,
      max_nn_runs_per_month: 2,
      max_rag_documents: 3,
      max_ai_messages_per_month: 25,
    }),
    featureFlags: getPlatformConfig("feature_flags", {
      nn_studio_free_preview: true,
      rag_studio_enabled: true,
      rl_studio_enabled: true,
      python_service_enabled: true,
      registration_enabled: true,
      email_verification_required: false,
    }),
    disabledModels: getPlatformConfig<string[]>("disabled_models", []),
    gateway: getPaymentGatewayStatus(),
  });
});

adminRouter.patch("/config", (req: Request, res: Response) => {
  const actor = req.user!;
  const { freeLimits, featureFlags, disabledModels } = req.body ?? {};
  if (freeLimits && typeof freeLimits === "object") {
    setPlatformConfig("free_limits", freeLimits, actor.id, "Free plan usage limits");
  }
  if (featureFlags && typeof featureFlags === "object") {
    setPlatformConfig("feature_flags", featureFlags, actor.id, "Global feature flags");
  }
  if (Array.isArray(disabledModels)) {
    setPlatformConfig(
      "disabled_models",
      disabledModels.filter((x): x is string => typeof x === "string").slice(0, 150),
      actor.id,
      "Globally disabled models"
    );
  }
  logAuditEvent(actor.id, "admin.config_updated", "platform_config", "global", {}, getClientIp(req));
  res.json({ ok: true });
});

// Audit Logs
adminRouter.get("/audit-logs", (_req: Request, res: Response) => {
  const rows = db.prepare(`
    SELECT a.*, u.email as actor_email
    FROM audit_logs a
    LEFT JOIN users u ON u.id = a.actor_user_id
    ORDER BY a.created_at DESC
    LIMIT 150
  `).all() as Record<string, unknown>[];

  res.json(
    rows.map((r) => ({
      id: String(r.id),
      actorEmail: String(r.actor_email ?? "system"),
      action: String(r.action),
      targetType: String(r.target_type ?? ""),
      targetId: String(r.target_id ?? ""),
      details: JSON.parse(String(r.details_json || "{}")),
      ipAddress: String(r.ip_address ?? ""),
      createdAt: String(r.created_at),
    }))
  );
});
