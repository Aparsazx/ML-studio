import { Router } from "express";
import type { Request, Response } from "express";
import { db } from "./db.ts";
import {
  checkRateLimit,
  clearSessionCookie,
  createSession,
  ensureUserDefaultProject,
  generateSecureToken,
  getClientIp,
  hashPassword,
  hashToken,
  isValidEmail,
  logAuditEvent,
  requireAuth,
  revokeOtherSessions,
  revokeSessionById,
  rotateSession,
  sanitizePublicUser,
  setSessionCookie,
  uid,
  verifyPassword,
} from "./auth.ts";
import { getPlatformConfig, getUserSubscriptionSummary, getUserUsageSnapshot } from "./entitlements.ts";

export const authRouter = Router();

// Check whether first-run admin bootstrap is available (only true when zero admins exist)
authRouter.get("/setup-status", (_req: Request, res: Response) => {
  const adminCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }).c;
  const featureFlags = getPlatformConfig<Record<string, boolean>>("feature_flags", { registration_enabled: true });
  res.json({
    needsAdminSetup: adminCount === 0,
    registrationEnabled: featureFlags.registration_enabled !== false,
  });
});

// One-time atomic first-run admin claim endpoint (permanently locked once any admin exists)
authRouter.post("/bootstrap-admin", (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`bootstrap:${ip}`, 5, 15 * 60 * 1000)) {
    res.status(429).json({ error: "Too many attempts. Please try again later." });
    return;
  }

  const adminCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get() as { c: number }).c;
  if (adminCount > 0) {
    res.status(403).json({ error: "Admin account has already been initialized." });
    return;
  }

  const { email, password, fullName = "Platform Administrator" } = req.body ?? {};
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!isValidEmail(cleanEmail)) {
    res.status(400).json({ error: "A valid email address is required." });
    return;
  }
  if (typeof password !== "string" || password.length < 10) {
    res.status(400).json({ error: "Admin password must be at least 10 characters." });
    return;
  }

  const now = new Date().toISOString();
  const existingUser = db.prepare("SELECT id FROM users WHERE email = ?").get(cleanEmail) as { id: string } | undefined;
  let userId: string;

  if (existingUser) {
    userId = existingUser.id;
    db.prepare("UPDATE users SET role = 'admin', password_hash = ?, email_verified = 1, updated_at = ? WHERE id = ?").run(
      hashPassword(password),
      now,
      userId
    );
  } else {
    userId = uid("usr");
    db.prepare(`
      INSERT INTO users (id, email, full_name, password_hash, role, status, email_verified, preferred_language, preferred_theme, created_at, updated_at)
      VALUES (?, ?, ?, ?, 'admin', 'active', 1, 'fa', 'dark', ?, ?)
    `).run(userId, cleanEmail, String(fullName).trim() || "Platform Administrator", hashPassword(password), now, now);
  }

  ensureUserDefaultProject(userId);
  const sess = createSession(userId, req);
  setSessionCookie(req, res, sess.rawToken);
  logAuditEvent(userId, "admin.bootstrap", "user", userId, { email: cleanEmail }, ip);

  res.status(201).json({
    ok: true,
    user: { id: userId, email: cleanEmail, fullName: String(fullName).trim(), role: "admin", emailVerified: true },
    sessionExpiresAt: sess.expiresAt,
  });
});

// Register
authRouter.post("/register", (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`register:${ip}`, 15, 15 * 60 * 1000)) {
    res.status(429).json({ error: "Too many registration attempts. Please try again later." });
    return;
  }

  const featureFlags = getPlatformConfig<Record<string, boolean>>("feature_flags", { registration_enabled: true });
  if (featureFlags.registration_enabled === false) {
    res.status(403).json({ error: "New registrations are temporarily disabled." });
    return;
  }

  const { email, password, fullName = "", preferredLanguage = "fa" } = req.body ?? {};
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (!isValidEmail(cleanEmail)) {
    res.status(400).json({ error: "Please enter a valid email address." });
    return;
  }
  if (typeof password !== "string" || password.length < 8) {
    res.status(400).json({ error: "Password must be at least 8 characters long." });
    return;
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(cleanEmail);
  if (existing) {
    res.status(409).json({ error: "An account with this email already exists." });
    return;
  }

  const userId = uid("usr");
  const now = new Date().toISOString();
  const lang = preferredLanguage === "en" ? "en" : "fa";
  const passwordHash = hashPassword(password);

  db.prepare(`
    INSERT INTO users (id, email, full_name, password_hash, role, status, email_verified, preferred_language, preferred_theme, last_login_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'user', 'active', 0, ?, 'dark', ?, ?, ?)
  `).run(userId, cleanEmail, String(fullName).trim().slice(0, 120), passwordHash, lang, now, now, now);

  ensureUserDefaultProject(userId);

  // Create email verification token (safe non-secret preview returned only when SMTP is not configured in dev)
  const rawVerifyToken = generateSecureToken(24);
  const verifyExpires = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();
  db.prepare(`
    INSERT INTO email_verifications (id, user_id, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(uid("ev"), userId, hashToken(rawVerifyToken), verifyExpires, now);

  const sess = createSession(userId, req);
  setSessionCookie(req, res, sess.rawToken);
  logAuditEvent(userId, "auth.register", "user", userId, { email: cleanEmail }, ip);

  const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
  res.status(201).json({
    user: {
      id: userId,
      email: cleanEmail,
      fullName: String(fullName).trim(),
      role: "user",
      status: "active",
      emailVerified: false,
      preferredLanguage: lang,
      preferredTheme: "dark",
      avatarUrl: "",
      lastLoginAt: now,
      createdAt: now,
    },
    subscription: getUserSubscriptionSummary(userId, "user"),
    usage: getUserUsageSnapshot(userId),
    sessionExpiresAt: sess.expiresAt,
    ...(process.env.NODE_ENV !== "production" && !smtpConfigured ? { devVerificationToken: rawVerifyToken } : {}),
  });
});

// Login (with session rotation & rate limiting)
authRouter.post("/login", (req: Request, res: Response) => {
  const ip = getClientIp(req);
  const { email, password } = req.body ?? {};
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";

  if (!checkRateLimit(`login:${ip}:${cleanEmail}`, 10, 10 * 60 * 1000)) {
    res.status(429).json({ error: "Too many login attempts. Please wait a few minutes and try again." });
    return;
  }

  if (!cleanEmail || typeof password !== "string" || !password) {
    res.status(400).json({ error: "Email and password are required." });
    return;
  }

  const row = db.prepare(`
    SELECT id, email, full_name, password_hash, role, status, email_verified, preferred_language, preferred_theme, avatar_url, created_at
    FROM users WHERE email = ?
  `).get(cleanEmail) as Record<string, unknown> | undefined;

  if (!row || !verifyPassword(password, String(row.password_hash))) {
    res.status(401).json({ error: "Invalid email or password." });
    return;
  }

  if (row.status !== "active") {
    res.status(403).json({ error: "Your account has been suspended. Please contact support." });
    return;
  }

  const now = new Date().toISOString();
  const userId = String(row.id);
  db.prepare("UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?").run(now, now, userId);

  const sess = createSession(userId, req);
  setSessionCookie(req, res, sess.rawToken);
  logAuditEvent(userId, "auth.login", "user", userId, {}, ip);

  const role = row.role === "admin" ? "admin" : "user";
  res.json({
    user: {
      id: userId,
      email: String(row.email),
      fullName: String(row.full_name ?? ""),
      role,
      status: "active",
      emailVerified: Boolean(row.email_verified),
      preferredLanguage: row.preferred_language === "en" ? "en" : "fa",
      preferredTheme: row.preferred_theme === "light" ? "light" : "dark",
      avatarUrl: String(row.avatar_url ?? ""),
      lastLoginAt: now,
      createdAt: String(row.created_at),
    },
    subscription: getUserSubscriptionSummary(userId, role),
    usage: getUserUsageSnapshot(userId),
    sessionExpiresAt: sess.expiresAt,
  });
});

// Logout
authRouter.post("/logout", requireAuth, (req: Request, res: Response) => {
  if (req.user) {
    revokeSessionById(req.user.sessionId, req.user.id);
    logAuditEvent(req.user.id, "auth.logout", "session", req.user.sessionId, {}, getClientIp(req));
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// Current user session + subscription + usage + favorites
authRouter.get("/me", requireAuth, (req: Request, res: Response) => {
  const user = req.user!;
  const favorites = (
    db.prepare("SELECT model_key FROM model_favorites WHERE user_id = ? ORDER BY created_at DESC").all(user.id) as { model_key: string }[]
  ).map((r) => r.model_key);

  res.json({
    user: sanitizePublicUser(user),
    subscription: getUserSubscriptionSummary(user.id, user.role),
    usage: getUserUsageSnapshot(user.id),
    favorites,
  });
});

// Update profile / preferences
authRouter.patch("/profile", requireAuth, (req: Request, res: Response) => {
  const user = req.user!;
  const { fullName, preferredLanguage, preferredTheme } = req.body ?? {};
  const nextName = typeof fullName === "string" ? fullName.trim().slice(0, 120) : user.full_name;
  const nextLang = preferredLanguage === "en" ? "en" : preferredLanguage === "fa" ? "fa" : user.preferred_language;
  const nextTheme = preferredTheme === "light" ? "light" : preferredTheme === "dark" ? "dark" : user.preferred_theme;
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE users SET full_name = ?, preferred_language = ?, preferred_theme = ?, updated_at = ? WHERE id = ?
  `).run(nextName, nextLang, nextTheme, now, user.id);

  res.json({
    user: {
      ...sanitizePublicUser(user),
      fullName: nextName,
      preferredLanguage: nextLang,
      preferredTheme: nextTheme,
    },
  });
});

// Change password (rotates current session & revokes other sessions)
authRouter.post("/change-password", requireAuth, (req: Request, res: Response) => {
  const user = req.user!;
  const { currentPassword, newPassword } = req.body ?? {};
  if (typeof currentPassword !== "string" || typeof newPassword !== "string" || newPassword.length < 8) {
    res.status(400).json({ error: "Current password and a new password (min 8 characters) are required." });
    return;
  }

  const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as { password_hash: string } | undefined;
  if (!row || !verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: "Current password is incorrect." });
    return;
  }

  db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(
    hashPassword(newPassword),
    new Date().toISOString(),
    user.id
  );
  revokeOtherSessions(user.sessionId, user.id);
  const rotated = rotateSession(user.sessionId, user.id, req);
  setSessionCookie(req, res, rotated.rawToken);
  logAuditEvent(user.id, "auth.change_password", "user", user.id, {}, getClientIp(req));

  res.json({ ok: true, sessionExpiresAt: rotated.expiresAt });
});

// Verify Email
authRouter.post("/verify-email", (req: Request, res: Response) => {
  const { token } = req.body ?? {};
  if (typeof token !== "string" || !token.trim()) {
    res.status(400).json({ error: "Verification token is required." });
    return;
  }
  const tokenHash = hashToken(token.trim());
  const row = db.prepare(`
    SELECT id, user_id, expires_at, used_at FROM email_verifications WHERE token_hash = ?
  `).get(tokenHash) as { id: string; user_id: string; expires_at: string; used_at: string | null } | undefined;

  if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
    res.status(400).json({ error: "Invalid or expired verification token." });
    return;
  }

  const now = new Date().toISOString();
  db.prepare("UPDATE email_verifications SET used_at = ? WHERE id = ?").run(now, row.id);
  db.prepare("UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?").run(now, row.user_id);
  res.json({ ok: true });
});

// Request new verification token
authRouter.post("/resend-verification", requireAuth, (req: Request, res: Response) => {
  const user = req.user!;
  if (user.email_verified) {
    res.json({ ok: true, alreadyVerified: true });
    return;
  }
  const rawToken = generateSecureToken(24);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24).toISOString();
  db.prepare(`
    INSERT INTO email_verifications (id, user_id, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(uid("ev"), user.id, hashToken(rawToken), expiresAt, now);

  const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);
  res.json({
    ok: true,
    message: smtpConfigured ? "Verification email sent." : "Verification token generated (SMTP not configured in this environment).",
    ...(process.env.NODE_ENV !== "production" && !smtpConfigured ? { devVerificationToken: rawToken } : {}),
  });
});

// Forgot password (always returns neutral 200 to prevent account enumeration)
authRouter.post("/forgot-password", (req: Request, res: Response) => {
  const ip = getClientIp(req);
  if (!checkRateLimit(`forgot:${ip}`, 8, 15 * 60 * 1000)) {
    res.status(429).json({ error: "Too many requests. Please wait before trying again." });
    return;
  }
  const { email } = req.body ?? {};
  const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const user = cleanEmail ? (db.prepare("SELECT id FROM users WHERE email = ?").get(cleanEmail) as { id: string } | undefined) : undefined;
  let devResetToken: string | undefined;

  if (user) {
    const rawToken = generateSecureToken(24);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60).toISOString();
    db.prepare(`
      INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(uid("pr"), user.id, hashToken(rawToken), expiresAt, now);
    if (process.env.NODE_ENV !== "production" && !(process.env.SMTP_HOST && process.env.SMTP_USER)) {
      devResetToken = rawToken;
    }
  }

  res.json({
    ok: true,
    message: "If an account exists for this email, a password reset link has been issued.",
    ...(devResetToken ? { devResetToken } : {}),
  });
});

// Reset password
authRouter.post("/reset-password", (req: Request, res: Response) => {
  const { token, newPassword } = req.body ?? {};
  if (typeof token !== "string" || !token.trim() || typeof newPassword !== "string" || newPassword.length < 8) {
    res.status(400).json({ error: "Valid reset token and new password (min 8 characters) are required." });
    return;
  }
  const row = db.prepare(`
    SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?
  `).get(hashToken(token.trim())) as { id: string; user_id: string; expires_at: string; used_at: string | null } | undefined;

  if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
    res.status(400).json({ error: "Invalid or expired reset token." });
    return;
  }

  const now = new Date().toISOString();
  db.prepare("UPDATE password_resets SET used_at = ? WHERE id = ?").run(now, row.id);
  db.prepare("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?").run(hashPassword(newPassword), now, row.user_id);
  // Revoke all existing sessions after password reset
  db.prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL").run(now, row.user_id);
  logAuditEvent(row.user_id, "auth.reset_password", "user", row.user_id, {}, getClientIp(req));

  res.json({ ok: true });
});

// Active Sessions
authRouter.get("/sessions", requireAuth, (req: Request, res: Response) => {
  const user = req.user!;
  const rows = db.prepare(`
    SELECT id, ip_address, user_agent, created_at, last_seen_at, expires_at
    FROM sessions
    WHERE user_id = ? AND revoked_at IS NULL AND expires_at > ?
    ORDER BY last_seen_at DESC
  `).all(user.id, new Date().toISOString()) as Record<string, unknown>[];

  res.json(
    rows.map((r) => ({
      id: String(r.id),
      ipAddress: String(r.ip_address ?? ""),
      userAgent: String(r.user_agent ?? ""),
      createdAt: String(r.created_at),
      lastSeenAt: String(r.last_seen_at),
      expiresAt: String(r.expires_at),
      isCurrent: String(r.id) === user.sessionId,
    }))
  );
});

authRouter.post("/sessions/revoke-others", requireAuth, (req: Request, res: Response) => {
  const user = req.user!;
  const revokedCount = revokeOtherSessions(user.sessionId, user.id);
  logAuditEvent(user.id, "auth.revoke_other_sessions", "user", user.id, { revokedCount }, getClientIp(req));
  res.json({ ok: true, revokedCount });
});

authRouter.delete("/sessions/:id", requireAuth, (req: Request, res: Response) => {
  const user = req.user!;
  const sessionId = String(req.params.id);
  revokeSessionById(sessionId, user.id);
  if (sessionId === user.sessionId) {
    clearSessionCookie(req, res);
  }
  res.json({ ok: true });
});

// Favorites in Model Catalog
authRouter.get("/favorites", requireAuth, (req: Request, res: Response) => {
  const rows = db.prepare("SELECT model_key FROM model_favorites WHERE user_id = ? ORDER BY created_at DESC").all(req.user!.id) as {
    model_key: string;
  }[];
  res.json(rows.map((r) => r.model_key));
});

authRouter.post("/favorites/toggle", requireAuth, (req: Request, res: Response) => {
  const { modelKey } = req.body ?? {};
  if (typeof modelKey !== "string" || !modelKey.trim()) {
    res.status(400).json({ error: "modelKey is required" });
    return;
  }
  const key = modelKey.trim().slice(0, 80);
  const existing = db.prepare("SELECT 1 FROM model_favorites WHERE user_id = ? AND model_key = ?").get(req.user!.id, key);
  if (existing) {
    db.prepare("DELETE FROM model_favorites WHERE user_id = ? AND model_key = ?").run(req.user!.id, key);
    res.json({ modelKey: key, favorited: false });
  } else {
    db.prepare("INSERT INTO model_favorites (user_id, model_key, created_at) VALUES (?, ?, ?)").run(
      req.user!.id,
      key,
      new Date().toISOString()
    );
    res.json({ modelKey: key, favorited: true });
  }
});

// Account Deletion (requires password confirmation)
authRouter.delete("/account", requireAuth, (req: Request, res: Response) => {
  const user = req.user!;
  const { password } = req.body ?? {};
  if (typeof password !== "string" || !password) {
    res.status(400).json({ error: "Password confirmation is required to delete your account." });
    return;
  }
  const row = db.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as { password_hash: string } | undefined;
  if (!row || !verifyPassword(password, row.password_hash)) {
    res.status(400).json({ error: "Incorrect password." });
    return;
  }

  // Delete user-owned projects (cascades to datasets, models, experiments, NN, RAG records)
  db.prepare("DELETE FROM projects WHERE user_id = ?").run(user.id);
  db.prepare("DELETE FROM users WHERE id = ?").run(user.id);
  clearSessionCookie(req, res);
  logAuditEvent(null, "auth.account_deleted", "user", user.id, { email: user.email }, getClientIp(req));
  res.json({ ok: true });
});
