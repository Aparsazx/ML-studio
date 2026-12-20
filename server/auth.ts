import crypto from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { db } from "./db.ts";

export const SESSION_COOKIE_NAME = "mlstudio_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

export interface AuthUser {
  id: string;
  email: string;
  full_name: string;
  role: "user" | "admin";
  status: "active" | "suspended";
  email_verified: boolean;
  preferred_language: "fa" | "en";
  preferred_theme: "dark" | "light";
  avatar_url: string;
  last_login_at: string | null;
  created_at: string;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

// --- Password Hashing (scrypt with random 16-byte salt & timingSafeEqual) ---
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const N = 16384;
  const r = 8;
  const p = 1;
  const derived = crypto.scryptSync(password, salt, 64, { N, r, p }).toString("hex");
  return `scrypt$${N}$${r}$${p}$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expectedHex) {
    return false;
  }
  try {
    const derived = crypto.scryptSync(password, salt, 64, { N, r, p });
    const expected = Buffer.from(expectedHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function generateSecureToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
}

// --- Rate Limiter (sliding window in memory) ---
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(bucketKey: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const list = (rateBuckets.get(bucketKey) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= maxRequests) {
    rateBuckets.set(bucketKey, list);
    return false;
  }
  list.push(now);
  rateBuckets.set(bucketKey, list);
  return true;
}

export function resetRateLimitsForTest(): void {
  rateBuckets.clear();
}

export function getClientIp(req: Request): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim().slice(0, 64);
  }
  return (req.socket?.remoteAddress || "unknown").slice(0, 64);
}

// --- Cookie Parsing & Secure Attributes ---
export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers["x-forwarded-proto"];
  if (typeof proto === "string" && proto.split(",")[0].trim() === "https") return true;
  return process.env.NODE_ENV === "production";
}

export function setSessionCookie(req: Request, res: Response, rawToken: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const https = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAgeSec}`,
  ];
  if (https) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const parts = [`${SESSION_COOKIE_NAME}=`, "Path=/", "HttpOnly", "Max-Age=0"];
  if (https) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

// --- Session Management ---
export function createSession(userId: string, req: Request): { sessionId: string; rawToken: string; expiresAt: string } {
  const sessionId = uid("sess");
  const rawToken = generateSecureToken(32);
  const tokenHash = hashToken(rawToken);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  const ip = getClientIp(req);
  const ua = String(req.headers["user-agent"] || "").slice(0, 240);

  db.prepare(`
    INSERT INTO sessions (id, user_id, token_hash, ip_address, user_agent, created_at, last_seen_at, expires_at, revoked_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `).run(sessionId, userId, tokenHash, ip, ua, now, now, expiresAt);

  return { sessionId, rawToken, expiresAt };
}

export function rotateSession(oldSessionId: string, userId: string, req: Request): { sessionId: string; rawToken: string; expiresAt: string } {
  const now = new Date().toISOString();
  db.prepare("UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ?").run(now, oldSessionId, userId);
  return createSession(userId, req);
}

export function revokeSessionById(sessionId: string, userId: string): void {
  db.prepare("UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ?").run(new Date().toISOString(), sessionId, userId);
}

export function revokeOtherSessions(keepSessionId: string, userId: string): number {
  const res = db
    .prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND id != ? AND revoked_at IS NULL")
    .run(new Date().toISOString(), userId, keepSessionId);
  return Number(res.changes ?? 0);
}

export function extractRawSessionToken(req: Request): { token: string | null; viaCookie: boolean } {
  const auth = req.headers.authorization;
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    const t = auth.slice(7).trim();
    if (t) return { token: t, viaCookie: false };
  }
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function lookupSessionUser(rawToken: string): AuthUser | null {
  const tokenHash = hashToken(rawToken);
  const row = db.prepare(`
    SELECT s.id as session_id, s.expires_at, s.revoked_at,
           u.id, u.email, u.full_name, u.role, u.status, u.email_verified,
           u.preferred_language, u.preferred_theme, u.avatar_url, u.last_login_at, u.created_at
    FROM sessions s
    INNER JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash) as Record<string, unknown> | undefined;

  if (!row) return null;
  if (row.revoked_at) return null;
  if (new Date(String(row.expires_at)).getTime() <= Date.now()) return null;
  if (row.status !== "active") return null;

  // Touch last_seen_at opportunistically (non-blocking)
  db.prepare("UPDATE sessions SET last_seen_at = ? WHERE id = ?").run(new Date().toISOString(), String(row.session_id));

  return {
    id: String(row.id),
    email: String(row.email),
    full_name: String(row.full_name ?? ""),
    role: row.role === "admin" ? "admin" : "user",
    status: "active",
    email_verified: Boolean(row.email_verified),
    preferred_language: row.preferred_language === "en" ? "en" : "fa",
    preferred_theme: row.preferred_theme === "light" ? "light" : "dark",
    avatar_url: String(row.avatar_url ?? ""),
    last_login_at: row.last_login_at ? String(row.last_login_at) : null,
    created_at: String(row.created_at),
    sessionId: String(row.session_id),
  };
}

// --- CSRF Protection for Cookie-Authenticated Mutations ---
function isCsrfSafeForCookie(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return true;

  // Custom header cannot be set cross-site without CORS preflight
  if (req.headers["x-requested-with"] === "MLStudioAI" || req.headers["x-csrf-protection"] === "1") {
    return true;
  }

  const origin = req.headers.origin;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  if (typeof origin === "string" && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
    return false;
  }

  // Allow non-browser HTTP clients (e.g., server-side callbacks/tests) when no cross-site Origin header is sent
  return !origin;
}

export function attachAuthContext(req: Request, _res: Response, next: NextFunction): void {
  const { token } = extractRawSessionToken(req);
  if (token) {
    const user = lookupSessionUser(token);
    if (user) req.user = user;
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const { token, viaCookie } = extractRawSessionToken(req);
  if (!token) {
    res.status(401).json({ error: "Authentication required", code: "AUTH_REQUIRED" });
    return;
  }
  if (viaCookie && !isCsrfSafeForCookie(req)) {
    res.status(403).json({ error: "CSRF validation failed", code: "CSRF_FAILED" });
    return;
  }
  const user = lookupSessionUser(token);
  if (!user) {
    res.status(401).json({ error: "Invalid or expired session", code: "SESSION_EXPIRED" });
    return;
  }
  req.user = user;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  requireAuth(req, res, () => {
    if (!req.user || req.user.role !== "admin") {
      res.status(403).json({ error: "Administrator privileges required", code: "ADMIN_REQUIRED" });
      return;
    }
    next();
  });
}

// --- Audit Logging ---
export function logAuditEvent(
  actorUserId: string | null,
  action: string,
  targetType = "",
  targetId = "",
  details: Record<string, unknown> = {},
  ipAddress = ""
): void {
  try {
    db.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, details_json, ip_address, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(uid("aud"), actorUserId, action, targetType, targetId, JSON.stringify(details), ipAddress, new Date().toISOString());
  } catch {
    // Audit write failures should never crash user flow
  }
}

// --- Env-based Admin Bootstrapping (never uses hardcoded plaintext password) ---
export function bootstrapAdminFromEnv(): void {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword || adminPassword.length < 10) {
    return;
  }
  const existing = db.prepare("SELECT id, role FROM users WHERE email = ?").get(adminEmail) as { id: string; role: string } | undefined;
  const now = new Date().toISOString();
  if (existing) {
    if (existing.role !== "admin") {
      db.prepare("UPDATE users SET role = 'admin', updated_at = ? WHERE id = ?").run(now, existing.id);
    }
    return;
  }
  const id = uid("usr");
  db.prepare(`
    INSERT INTO users (id, email, full_name, password_hash, role, status, email_verified, preferred_language, preferred_theme, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'admin', 'active', 1, 'fa', 'dark', ?, ?)
  `).run(id, adminEmail, "Platform Administrator", hashPassword(adminPassword), now, now);
}

export function ensureUserDefaultProject(userId: string): string {
  const existing = db.prepare("SELECT id FROM projects WHERE user_id = ? ORDER BY created_at ASC LIMIT 1").get(userId) as
    | { id: string }
    | undefined;
  if (existing) return existing.id;

  const projectId = uid("proj");
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO projects (id, user_id, name, description, notes, active_dataset_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, '', NULL, ?, ?)
  `).run(projectId, userId, "فضای کاری اصلی", "پروژه پیش‌فرض برای کاوش داده، آموزش مدل‌ها و آزمایش‌های هوش مصنوعی.", now, now);

  // Seed default grounded prompt template for the new user
  const promptId = uid("prm");
  db.prepare(`
    INSERT INTO prompt_templates (
      id, user_id, project_id, name, description, system_prompt, user_prompt_template, context_template,
      citation_instructions, fallback_behavior, version, versions_json, is_default, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?)
  `).run(
    promptId,
    userId,
    projectId,
    "Strict Grounded RAG Assistant",
    "Default retrieval-grounded prompt with mandatory citations.",
    "You are an accurate AI assistant. Answer ONLY from the provided context and cite [Source N].",
    "History:\n{chat_history}\n\nContext:\n{context}\n\nQuestion: {question}",
    "[Source {{index}}: {{document_name}} | Chunk #{{chunk_index}}]\n{{content}}",
    "Cite supporting sources inline like [Source 1].",
    "If context is insufficient, state clearly that the documents do not contain enough information.",
    JSON.stringify([{ version: 1, saved_at: now }]),
    now,
    now
  );

  return projectId;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function sanitizePublicUser(user: AuthUser) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    role: user.role,
    status: user.status,
    emailVerified: user.email_verified,
    preferredLanguage: user.preferred_language,
    preferredTheme: user.preferred_theme,
    avatarUrl: user.avatar_url,
    lastLoginAt: user.last_login_at,
    createdAt: user.created_at,
  };
}
