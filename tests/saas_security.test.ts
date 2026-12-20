import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { Server } from "node:http";
import { db, initDatabase } from "../server/db.ts";
import {
  attachAuthContext,
  hashPassword,
  requireAuth,
  resetRateLimitsForTest,
  verifyPassword,
} from "../server/auth.ts";
import { authRouter } from "../server/authRoutes.ts";
import { billingRouter } from "../server/billingRoutes.ts";
import { adminRouter } from "../server/adminRoutes.ts";
import { apiRouter } from "../server/apiRoutes.ts";
import { advancedMlRouter } from "../server/advancedMlRoutes.ts";
import { ragRouter } from "../server/ragRoutes.ts";
import { requireProFeature } from "../server/entitlements.ts";
import { MODEL_REGISTRY, REGISTRY_CATEGORIES } from "../src/ml/modelRegistry.ts";
import {
  runAnomalyDetection,
  runAssociationRules,
  runDimensionalityReduction,
  runRecommendationEngine,
  runTimeSeriesForecast,
} from "../src/ml/unsupervisedAndSpecialized.ts";
import { trainRLAgent } from "../src/ml/rlEngine.ts";

describe("Commercial SaaS Auth, Isolation, Billing, Entitlements & New ML Engines", () => {
  let server: Server;
  let baseUrl = "";
  const createdEmails: string[] = [];

  before(async () => {
    initDatabase();
    resetRateLimitsForTest();

    const app = express();
    app.use(express.json({ limit: "10mb" }));
    app.use(attachAuthContext);
    app.use("/api/auth", authRouter);
    app.use("/api/billing", billingRouter);
    app.use("/api/admin", adminRouter);
    app.use("/api/ml", requireAuth, advancedMlRouter);
    app.use("/api/rag", requireAuth, requireProFeature("rag_studio"), ragRouter);
    app.use("/api", apiRouter);

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address();
        if (addr && typeof addr === "object") {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    for (const email of createdEmails) {
      const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: string } | undefined;
      if (user) {
        db.prepare("DELETE FROM audit_logs WHERE actor_user_id = ?").run(user.id);
        db.prepare("DELETE FROM usage_events WHERE user_id = ?").run(user.id);
        db.prepare("DELETE FROM payment_transactions WHERE user_id = ?").run(user.id);
        db.prepare("DELETE FROM user_subscriptions WHERE user_id = ?").run(user.id);
        db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
        db.prepare("DELETE FROM rl_training_runs WHERE user_id = ?").run(user.id);
        db.prepare("DELETE FROM advanced_ml_runs WHERE user_id = ?").run(user.id);
        db.prepare("DELETE FROM projects WHERE user_id = ?").run(user.id);
        db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
      }
    }
  });

  async function api(
    path: string,
    opts: { method?: string; body?: unknown; cookie?: string; csrf?: boolean; origin?: string } = {}
  ) {
    const headers: Record<string, string> = {};
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.cookie) headers["Cookie"] = opts.cookie;
    if (opts.csrf !== false) headers["X-Requested-With"] = "MLStudioAI";
    if (opts.origin) headers["Origin"] = opts.origin;
    const res = await fetch(`${baseUrl}${path}`, {
      method: opts.method ?? "GET",
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON
    }
    return { status: res.status, json, headers: res.headers };
  }

  function extractCookie(headers: Headers): string {
    const setCookie = headers.get("set-cookie") ?? "";
    return setCookie.split(";")[0];
  }

  it("hashes and verifies passwords with scrypt securely", () => {
    const hashed = hashPassword("StrongPass!2026");
    assert.ok(hashed.startsWith("scrypt$"));
    assert.equal(verifyPassword("StrongPass!2026", hashed), true);
    assert.equal(verifyPassword("WrongPass!2026", hashed), false);
    assert.notEqual(hashPassword("StrongPass!2026"), hashed);
  });

  it("blocks unauthenticated access to protected endpoints", async () => {
    for (const p of ["/api/projects", "/api/billing/me", "/api/admin/analytics", "/api/ml/rl/runs", "/api/rag/projects"]) {
      const res = await api(p);
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${p}`);
    }
  });

  it("serves public subscription plans with exact integer Toman pricing", async () => {
    const res = await api("/api/billing/plans");
    assert.equal(res.status, 200);
    const plans = (res.json.plans ?? []) as { slug: string; priceToman: number; durationDays: number }[];
    const bySlug = Object.fromEntries(plans.map((p) => [p.slug, p]));
    assert.equal(bySlug.monthly.priceToman, 200000);
    assert.equal(bySlug.monthly.durationDays, 30);
    assert.equal(bySlug.quarterly.priceToman, 550000);
    assert.equal(bySlug.quarterly.durationDays, 90);
    assert.equal(bySlug.yearly.priceToman, 1500000);
    assert.equal(bySlug.yearly.durationDays, 365);
  });

  it("enforces strict tenant isolation (IDOR), CSRF checks, Free/Pro gating, idempotent billing, and admin RBAC", async () => {
    const suffix = Date.now().toString(36);
    const emailA = `usera_${suffix}@test.local`;
    const emailB = `userb_${suffix}@test.local`;
    createdEmails.push(emailA, emailB);

    // Register User A & User B
    const regA = await api("/api/auth/register", {
      method: "POST",
      body: { email: emailA, password: "Password123!", fullName: "User A" },
    });
    assert.equal(regA.status, 201);
    const cookieA = extractCookie(regA.headers);
    assert.ok(cookieA.includes("mlstudio_session="));

    const regB = await api("/api/auth/register", {
      method: "POST",
      body: { email: emailB, password: "Password123!", fullName: "User B" },
    });
    assert.equal(regB.status, 201);
    const cookieB = extractCookie(regB.headers);

    // CSRF rejection for cross-origin cookie mutation without custom header
    const csrfBlocked = await api("/api/projects", {
      method: "POST",
      cookie: cookieA,
      csrf: false,
      origin: "https://evil.example.com",
      body: { name: "CSRF Project" },
    });
    assert.equal(csrfBlocked.status, 403);

    // User A creates a project & dataset
    const projA = await api("/api/projects", {
      method: "POST",
      cookie: cookieA,
      body: { name: "Private Project A" },
    });
    assert.equal(projA.status, 201);
    const projAId = String(projA.json.id);

    const dsA = await api("/api/datasets", {
      method: "POST",
      cookie: cookieA,
      body: {
        project_id: projAId,
        name: "Secret Dataset A",
        filename: "secret.csv",
        format: "csv",
        columns: ["x", "y"],
        rows: [{ x: 1, y: 2 }],
        memory_bytes: 128,
      },
    });
    assert.equal(dsA.status, 201);
    const dsAId = String(dsA.json.id);

    // User B CANNOT see or mutate User A's project or dataset
    const listB = await api("/api/projects", { cookie: cookieB });
    const listBIds = (Array.isArray(listB.json) ? listB.json : []).map((p: { id: string }) => p.id);
    assert.ok(!listBIds.includes(projAId));

    const getDsFromB = await api(`/api/datasets/${dsAId}`, { cookie: cookieB });
    assert.ok([403, 404].includes(getDsFromB.status));

    const delProjFromB = await api(`/api/projects/${projAId}`, { method: "DELETE", cookie: cookieB });
    assert.ok([403, 404].includes(delProjFromB.status));

    // Free user A is gated from Pro execution (RAG, RL training, Pro ML algorithms) and Admin API
    assert.equal((await api("/api/rag/projects", { cookie: cookieA })).status, 403);
    assert.equal(
      (
        await api("/api/ml/rl/runs", {
          method: "POST",
          cookie: cookieA,
          body: { projectId: projAId, environment: "gridworld_5x5", algorithm: "q_learning", episodes: 20 },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await api("/api/ml/runs", {
          method: "POST",
          cookie: cookieA,
          body: { projectId: projAId, category: "anomaly_detection", algorithm: "isolation_forest" },
        })
      ).status,
      403
    );
    assert.equal((await api("/api/admin/analytics", { cookie: cookieA })).status, 403);

    // Idempotent Sandbox Checkout for User A
    const idemKey = `idem_${suffix}`;
    const checkout1 = await api("/api/billing/checkout", {
      method: "POST",
      cookie: cookieA,
      body: { planSlug: "monthly", idempotencyKey: idemKey },
    });
    assert.equal(checkout1.status, 201);
    const txId = String(checkout1.json.transactionId);

    const checkout2 = await api("/api/billing/checkout", {
      method: "POST",
      cookie: cookieA,
      body: { planSlug: "monthly", idempotencyKey: idemKey },
    });
    assert.equal(String(checkout2.json.transactionId), txId);

    // Server-side verification activates Pro exactly once
    const verify1 = await api("/api/billing/verify", {
      method: "POST",
      cookie: cookieA,
      body: { transactionId: txId, sandboxResult: "success" },
    });
    assert.equal(verify1.status, 200);
    assert.equal(verify1.json.status, "succeeded");

    // Duplicate verify does not double-extend subscription
    const me1 = await api("/api/auth/me", { cookie: cookieA });
    const sub1 = me1.json.subscription as { tier: string; expiresAt: string };
    assert.equal(sub1.tier, "pro");

    const verify2 = await api("/api/billing/verify", {
      method: "POST",
      cookie: cookieA,
      body: { transactionId: txId, sandboxResult: "success" },
    });
    assert.equal(verify2.status, 200);
    const me2 = await api("/api/auth/me", { cookie: cookieA });
    const sub2 = me2.json.subscription as { tier: string; expiresAt: string };
    assert.equal(sub2.expiresAt, sub1.expiresAt);

    // Upgraded Pro User A can now execute RL runs & access RAG endpoints
    assert.equal(
      (
        await api("/api/ml/rl/runs", {
          method: "POST",
          cookie: cookieA,
          body: { projectId: projAId, environment: "gridworld_5x5", algorithm: "q_learning", episodes: 20 },
        })
      ).status,
      201
    );
    assert.equal((await api(`/api/rag/projects?project_id=${projAId}`, { cookie: cookieA })).status, 200);

    // Logout revokes session
    const logoutRes = await api("/api/auth/logout", { method: "POST", cookie: cookieA });
    assert.equal(logoutRes.status, 200);
    const afterLogout = await api("/api/auth/me", { cookie: cookieA });
    assert.equal(afterLogout.status, 401);
  });

  it("verifies catalog completeness (91 models across 10 categories) and real execution of specialized ML & RL engines", () => {
    assert.equal(REGISTRY_CATEGORIES.length, 10);
    assert.equal(MODEL_REGISTRY.length, 91);

    const rows = [
      { a: 1, b: 2, c: 3, label: "x" },
      { a: 2, b: 4, c: 5, label: "x" },
      { a: 3, b: 6, c: 7, label: "x" },
      { a: 10, b: 12, c: 14, label: "y" },
      { a: 11, b: 13, c: 15, label: "y" },
      { a: 12, b: 14, c: 16, label: "y" },
      { a: 50, b: 55, c: 60, label: "outlier" },
    ];
    const pca = runDimensionalityReduction(rows, ["a", "b", "c"], "pca", 2, "label");
    assert.equal(pca.points.length, rows.length);

    const rules = runAssociationRules(
      [
        ["bread", "milk"],
        ["bread", "milk", "butter"],
        ["bread", "eggs"],
        ["milk", "butter"],
      ],
      "apriori",
      0.25,
      0.5
    );
    assert.ok(rules.frequentItemsets.length > 0);

    const anomaly = runAnomalyDetection(rows, ["a", "b", "c"], "isolation_forest", 0.15);
    assert.equal(anomaly.scores.length, rows.length);

    const ts = runTimeSeriesForecast([10, 12, 13, 15, 16, 18, 20, 22, 23, 25, 27, 29, 31, 33], "arima", 4);
    assert.equal(ts.history.filter((h) => h.type === "future").length, 4);

    const rec = runRecommendationEngine(
      [
        { userId: "u1", itemId: "i1", rating: 5 },
        { userId: "u1", itemId: "i2", rating: 4 },
        { userId: "u2", itemId: "i1", rating: 5 },
        { userId: "u2", itemId: "i3", rating: 4 },
        { userId: "u3", itemId: "i2", rating: 5 },
        { userId: "u3", itemId: "i3", rating: 5 },
      ],
      "user_cf",
      "u1",
      2
    );
    assert.ok(rec.recommendations.length > 0);

    const rl = trainRLAgent({
      environment: "gridworld_5x5",
      algorithm: "q_learning",
      episodes: 40,
      learningRate: 0.25,
      gamma: 0.92,
      epsilon: 0.2,
      seed: 42,
    });
    assert.equal(rl.episodeRewards.length, 40);
    assert.ok(rl.policyGrid.length > 0);
  });
});
