import { Router } from "express";
import type { Request, Response } from "express";
import crypto from "node:crypto";
import { db } from "./db.ts";
import { getClientIp, logAuditEvent, requireAuth, uid } from "./auth.ts";
import { getFreeEntitlements, getUserSubscriptionSummary, getUserUsageSnapshot } from "./entitlements.ts";
import { getPaymentGatewayAdapter, getPaymentGatewayStatus } from "./paymentAdapter.ts";

export const billingRouter = Router();

// Public pricing catalog (always reads live Toman values from DB)
billingRouter.get("/plans", (_req: Request, res: Response) => {
  const plans = db.prepare(`
    SELECT id, slug, name_en, name_fa, description_en, description_fa,
           price_toman, duration_days, tier, badge_en, badge_fa, entitlements_json, sort_order
    FROM subscription_plans
    WHERE is_active = 1
    ORDER BY sort_order ASC, price_toman ASC
  `).all() as Record<string, unknown>[];

  res.json({
    currency: "IRT",
    freeEntitlements: getFreeEntitlements(),
    gateway: getPaymentGatewayStatus(),
    plans: plans.map((p) => ({
      id: String(p.id),
      slug: String(p.slug),
      nameEn: String(p.name_en),
      nameFa: String(p.name_fa),
      descriptionEn: String(p.description_en ?? ""),
      descriptionFa: String(p.description_fa ?? ""),
      priceToman: Number(p.price_toman),
      durationDays: Number(p.duration_days),
      tier: String(p.tier),
      badgeEn: String(p.badge_en ?? ""),
      badgeFa: String(p.badge_fa ?? ""),
      entitlements: JSON.parse(String(p.entitlements_json || "{}")),
    })),
  });
});

// Current user's subscription + usage + payment history
billingRouter.get("/me", requireAuth, (req: Request, res: Response) => {
  const user = req.user!;
  const subscription = getUserSubscriptionSummary(user.id, user.role);
  const usage = getUserUsageSnapshot(user.id);
  const payments = db.prepare(`
    SELECT pt.*, sp.name_en as plan_name_en, sp.name_fa as plan_name_fa, sp.duration_days
    FROM payment_transactions pt
    LEFT JOIN subscription_plans sp ON sp.id = pt.plan_id
    WHERE pt.user_id = ?
    ORDER BY pt.created_at DESC
    LIMIT 100
  `).all(user.id) as Record<string, unknown>[];

  res.json({
    subscription,
    usage,
    gateway: getPaymentGatewayStatus(),
    payments: payments.map((p) => ({
      id: String(p.id),
      planId: String(p.plan_id),
      planSlug: String(p.plan_slug),
      planNameEn: String(p.plan_name_en ?? p.plan_slug),
      planNameFa: String(p.plan_name_fa ?? p.plan_slug),
      durationDays: Number(p.duration_days ?? 30),
      amountToman: Number(p.amount_toman),
      currency: String(p.currency),
      gateway: String(p.gateway),
      sandbox: Boolean(p.sandbox),
      authority: String(p.authority ?? ""),
      refId: String(p.ref_id ?? ""),
      status: String(p.status),
      failureReason: String(p.failure_reason ?? ""),
      refundReason: String(p.refund_reason ?? ""),
      refundedAt: p.refunded_at ? String(p.refunded_at) : null,
      verifiedAt: p.verified_at ? String(p.verified_at) : null,
      createdAt: String(p.created_at),
    })),
  });
});

// Create checkout order & pending payment transaction
billingRouter.post("/checkout", requireAuth, async (req: Request, res: Response) => {
  const user = req.user!;
  const { planSlug, idempotencyKey: clientKey, callbackBaseUrl } = req.body ?? {};
  if (typeof planSlug !== "string" || !planSlug.trim()) {
    res.status(400).json({ error: "planSlug is required." });
    return;
  }

  const plan = db.prepare(`
    SELECT * FROM subscription_plans WHERE slug = ? AND is_active = 1 LIMIT 1
  `).get(planSlug.trim()) as Record<string, unknown> | undefined;

  if (!plan) {
    res.status(404).json({ error: "Selected subscription plan not found." });
    return;
  }

  const idemKey =
    typeof clientKey === "string" && clientKey.trim().length >= 8
      ? `${user.id}:${clientKey.trim().slice(0, 80)}`
      : `${user.id}:${uid("idem")}`;

  // Check idempotency: if order already created for this key, return it without duplicate charge
  const existingTx = db.prepare("SELECT * FROM payment_transactions WHERE idempotency_key = ? AND user_id = ?").get(
    idemKey,
    user.id
  ) as Record<string, unknown> | undefined;

  if (existingTx) {
    res.json({
      transactionId: String(existingTx.id),
      amountToman: Number(existingTx.amount_toman),
      gateway: String(existingTx.gateway),
      sandbox: Boolean(existingTx.sandbox),
      authority: String(existingTx.authority ?? ""),
      status: String(existingTx.status),
      idempotentReplay: true,
    });
    return;
  }

  let adapter;
  try {
    adapter = getPaymentGatewayAdapter();
  } catch (err) {
    res.status(503).json({ error: err instanceof Error ? err.message : "Payment gateway not configured." });
    return;
  }

  const txId = uid("pay");
  const amountToman = Math.round(Number(plan.price_toman));
  const now = new Date().toISOString();

  // Build safe callback URL anchored to request origin or configured APP_URL
  const defaultOrigin =
    process.env.APP_URL ||
    `${String(req.headers["x-forwarded-proto"] || req.protocol)}://${String(req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000")}`;
  const baseCallback = typeof callbackBaseUrl === "string" && callbackBaseUrl.startsWith(defaultOrigin)
    ? callbackBaseUrl
    : `${defaultOrigin}/`;

  try {
    const gatewayOrder = await adapter.createPayment({
      transactionId: txId,
      amountToman,
      description: `ML Studio AI — ${String(plan.name_en)} (${Number(plan.duration_days)} days)`,
      callbackUrl: baseCallback,
      userEmail: user.email,
    });

    db.prepare(`
      INSERT INTO payment_transactions (
        id, user_id, plan_id, plan_slug, amount_toman, currency, gateway, sandbox,
        idempotency_key, authority, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'IRT', ?, ?, ?, ?, 'pending', ?, ?)
    `).run(
      txId,
      user.id,
      String(plan.id),
      String(plan.slug),
      amountToman,
      gatewayOrder.gateway,
      gatewayOrder.sandbox ? 1 : 0,
      idemKey,
      gatewayOrder.authority,
      now,
      now
    );

    logAuditEvent(user.id, "billing.checkout_created", "payment", txId, { planSlug: plan.slug, amountToman, gateway: gatewayOrder.gateway }, getClientIp(req));

    res.status(201).json({
      transactionId: txId,
      planSlug: String(plan.slug),
      planNameEn: String(plan.name_en),
      planNameFa: String(plan.name_fa),
      durationDays: Number(plan.duration_days),
      amountToman,
      gateway: gatewayOrder.gateway,
      sandbox: gatewayOrder.sandbox,
      authority: gatewayOrder.authority,
      redirectUrl: gatewayOrder.redirectUrl,
      status: "pending",
    });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : "Failed to initialize payment gateway." });
  }
});

// Helper: idempotent activation/extension of Pro subscription once payment is verified
export function activateSubscriptionForPayment(txId: string, refId: string): { subscriptionId: string; startsAt: string; expiresAt: string; alreadyActivated: boolean } {
  const tx = db.prepare("SELECT * FROM payment_transactions WHERE id = ?").get(txId) as Record<string, unknown> | undefined;
  if (!tx) throw new Error("Payment transaction not found.");

  // Guard against duplicate callbacks activating twice
  const existingSub = db.prepare("SELECT id, starts_at, expires_at FROM user_subscriptions WHERE payment_id = ? LIMIT 1").get(txId) as
    | { id: string; starts_at: string; expires_at: string }
    | undefined;
  if (existingSub) {
    return {
      subscriptionId: existingSub.id,
      startsAt: existingSub.starts_at,
      expiresAt: existingSub.expires_at,
      alreadyActivated: true,
    };
  }

  const plan = db.prepare("SELECT * FROM subscription_plans WHERE id = ? LIMIT 1").get(String(tx.plan_id)) as
    | { id: string; slug: string; duration_days: number }
    | undefined;
  if (!plan) throw new Error("Associated subscription plan no longer exists.");

  const nowDate = new Date();
  const now = nowDate.toISOString();

  // If user already has an active subscription, extend from its expiration date rather than losing remaining days
  const currentActive = db.prepare(`
    SELECT expires_at FROM user_subscriptions
    WHERE user_id = ? AND status = 'active' AND expires_at > ?
    ORDER BY expires_at DESC LIMIT 1
  `).get(String(tx.user_id), now) as { expires_at: string } | undefined;

  const baseMs = currentActive ? new Date(currentActive.expires_at).getTime() : nowDate.getTime();
  const startsAt = new Date(baseMs).toISOString();
  const expiresAt = new Date(baseMs + Number(plan.duration_days) * 24 * 60 * 60 * 1000).toISOString();
  const subscriptionId = uid("sub");

  db.prepare(`
    UPDATE payment_transactions
    SET status = 'succeeded', ref_id = ?, verified_at = ?, updated_at = ?
    WHERE id = ? AND status = 'pending'
  `).run(refId, now, now, txId);

  db.prepare(`
    INSERT INTO user_subscriptions (
      id, user_id, plan_id, plan_slug, status, starts_at, expires_at, payment_id, auto_renew, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'active', ?, ?, ?, 0, ?, ?)
  `).run(subscriptionId, String(tx.user_id), plan.id, plan.slug, startsAt, expiresAt, txId, now, now);

  return { subscriptionId, startsAt, expiresAt, alreadyActivated: false };
}

// Server-side Payment Verification (idempotent)
billingRouter.post("/verify", requireAuth, async (req: Request, res: Response) => {
  const user = req.user!;
  const { transactionId, authority, sandboxResult } = req.body ?? {};

  let tx: Record<string, unknown> | undefined;
  if (typeof transactionId === "string" && transactionId.trim()) {
    tx = db.prepare("SELECT * FROM payment_transactions WHERE id = ? AND user_id = ?").get(transactionId.trim(), user.id) as
      | Record<string, unknown>
      | undefined;
  } else if (typeof authority === "string" && authority.trim()) {
    tx = db.prepare("SELECT * FROM payment_transactions WHERE authority = ? AND user_id = ?").get(authority.trim(), user.id) as
      | Record<string, unknown>
      | undefined;
  }

  if (!tx) {
    res.status(404).json({ error: "Payment transaction not found." });
    return;
  }

  const txId = String(tx.id);
  // Idempotent return if already succeeded
  if (tx.status === "succeeded") {
    res.json({
      ok: true,
      idempotentReplay: true,
      status: "succeeded",
      refId: String(tx.ref_id ?? ""),
      subscription: getUserSubscriptionSummary(user.id, user.role),
    });
    return;
  }

  if (tx.status !== "pending") {
    res.status(409).json({ error: `Payment transaction is already finalized (${String(tx.status)}).`, status: String(tx.status) });
    return;
  }

  let adapter;
  try {
    adapter = getPaymentGatewayAdapter();
  } catch (err) {
    res.status(503).json({ error: err instanceof Error ? err.message : "Payment gateway unavailable." });
    return;
  }

  // Strictly disallow sandboxResult override when adapter is live
  const safeSandboxResult =
    adapter.isSandbox && (sandboxResult === "failed" || sandboxResult === "canceled" || sandboxResult === "success")
      ? sandboxResult
      : undefined;

  const verifyRes = await adapter.verifyPayment({
    authority: String(tx.authority ?? ""),
    amountToman: Number(tx.amount_toman),
    sandboxResult: safeSandboxResult,
  });

  const now = new Date().toISOString();
  if (!verifyRes.verified) {
    db.prepare(`
      UPDATE payment_transactions
      SET status = ?, failure_reason = ?, updated_at = ?
      WHERE id = ? AND status = 'pending'
    `).run(verifyRes.status, verifyRes.failureReason || "Verification failed", now, txId);

    logAuditEvent(user.id, "billing.payment_failed", "payment", txId, { status: verifyRes.status, reason: verifyRes.failureReason }, getClientIp(req));
    res.status(402).json({
      ok: false,
      status: verifyRes.status,
      error: verifyRes.failureReason || "Payment verification failed.",
    });
    return;
  }

  const activation = activateSubscriptionForPayment(txId, verifyRes.refId || `REF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`);
  logAuditEvent(user.id, "billing.payment_verified", "payment", txId, { refId: verifyRes.refId, expiresAt: activation.expiresAt }, getClientIp(req));

  res.json({
    ok: true,
    status: "succeeded",
    refId: verifyRes.refId,
    alreadyActivated: activation.alreadyActivated,
    subscription: getUserSubscriptionSummary(user.id, user.role),
  });
});
