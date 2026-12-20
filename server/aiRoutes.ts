import { Router } from "express";
import type { Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";
import { db } from "./db.ts";
import { checkResourceLimit, recordUsageEvent } from "./entitlements.ts";

export const aiRouter = Router();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// Validate local/custom provider URLs safely
function sanitizeEndpointUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed;
  } catch {
    return null;
  }
}

aiRouter.post("/test", async (req: Request, res: Response) => {
  const { provider = "gemini", ollamaUrl = "http://localhost:11434", openaiBaseUrl = "http://localhost:1234/v1" } = req.body ?? {};

  if (provider === "gemini") {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ ok: false, error: "Gemini AI service is not configured in environment secrets." });
      return;
    }
    try {
      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: "Reply with OK.",
      });
      res.json({ ok: true, provider: "gemini", message: `Connected (${response.text?.trim() || "OK"})`, models: ["gemini-4-hydrogen", "gemini-3.1-flash-lite"] });
    } catch (err) {
      res.status(502).json({ ok: false, error: err instanceof Error ? err.message : "Gemini connection failed" });
    }
    return;
  }

  if (provider === "ollama") {
    const target = sanitizeEndpointUrl(ollamaUrl);
    if (!target) {
      res.status(400).json({ ok: false, error: "Invalid Ollama URL" });
      return;
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const r = await fetch(`${target.origin}/api/tags`, { signal: controller.signal });
      clearTimeout(timeout);
      if (!r.ok) {
        res.status(502).json({ ok: false, error: `Ollama returned HTTP ${r.status}` });
        return;
      }
      const data = (await r.json()) as { models?: { name: string }[] };
      const models = (data.models || []).map((m) => m.name);
      res.json({ ok: true, provider: "ollama", message: `Ollama reachable (${models.length} models)`, models });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: `Ollama unavailable at ${target.origin}: ${err instanceof Error ? err.message : "Connection refused"}`,
      });
    }
    return;
  }

  if (provider === "openai_compatible") {
    const target = sanitizeEndpointUrl(openaiBaseUrl);
    if (!target) {
      res.status(400).json({ ok: false, error: "Invalid OpenAI-compatible base URL" });
      return;
    }
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      const r = await fetch(`${target.toString().replace(/\/$/, "")}/models`, { signal: controller.signal });
      clearTimeout(timeout);
      if (!r.ok) {
        res.status(502).json({ ok: false, error: `Endpoint returned HTTP ${r.status}` });
        return;
      }
      const data = (await r.json()) as { data?: { id: string }[] };
      const models = (data.data || []).map((m) => m.id);
      res.json({ ok: true, provider: "openai_compatible", message: `Connected (${models.length} models)`, models });
    } catch (err) {
      res.status(503).json({
        ok: false,
        error: `Endpoint unavailable at ${target.origin}: ${err instanceof Error ? err.message : "Connection refused"}`,
      });
    }
    return;
  }

  res.status(400).json({ ok: false, error: "Unknown AI provider" });
});

aiRouter.post("/chat", async (req: Request, res: Response) => {
  const {
    projectId = "proj_default",
    message,
    context = {},
    provider = "gemini",
    model = "gemini-4-hydrogen",
    ollamaUrl = "http://localhost:11434",
    openaiBaseUrl = "http://localhost:1234/v1",
    language = "en",
  } = req.body ?? {};

  if (!message || typeof message !== "string" || !message.trim()) {
    res.status(400).json({ error: "Message is required" });
    return;
  }

  const user = req.user;
  const userId = user?.id ?? null;
  if (user) {
    const limitCheck = checkResourceLimit(user.id, user.role, "max_ai_messages_per_month");
    if (!limitCheck.allowed) {
      res.status(403).json({
        error: `Monthly AI message limit reached (${limitCheck.current}/${limitCheck.limit}) on your ${limitCheck.tier.toUpperCase()} plan.`,
        code: "LIMIT_REACHED",
      });
      return;
    }
    const owns = db.prepare("SELECT id FROM projects WHERE id = ? AND user_id = ?").get(projectId, user.id);
    if (!owns) {
      res.status(404).json({ error: "Project not found" });
      return;
    }
  }

  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO ai_messages (id, user_id, project_id, role, content, provider, model, created_at)
    VALUES (?, ?, ?, 'user', ?, ?, ?, ?)
  `).run(uid("msg"), userId, projectId, message.trim(), provider, model, now);
  if (user) {
    recordUsageEvent(user.id, "ai_message", 1, { provider, model });
  }

  const recentHistory = userId
    ? (db.prepare(`
        SELECT role, content FROM ai_messages WHERE user_id = ? AND project_id = ? ORDER BY created_at DESC LIMIT 12
      `).all(userId, projectId) as { role: string; content: string }[])
    : (db.prepare(`
        SELECT role, content FROM ai_messages WHERE project_id = ? ORDER BY created_at DESC LIMIT 12
      `).all(projectId) as { role: string; content: string }[]);
  recentHistory.reverse();

  const systemPrompt = `You are the integrated Machine Learning Engineer & Tutor inside ML Studio AI.
Strictly obey these integrity rules:
1. NEVER pretend to have executed code, modified files, or trained a model yourself. You may suggest Python/Scikit-Learn code or studio actions, and clearly tell the user to review and run them in the studio.
2. Base your advice directly on the live workspace context below. If no dataset or model is loaded yet, say so clearly and guide the user on what to import or configure.
3. Respond in ${language === "fa" ? "Persian (Farsi) with clear technical ML terms" : "clear, concise English"}.
4. Format code blocks in fenced \`\`\`python blocks so users can review or copy them safely.

LIVE WORKSPACE CONTEXT:
${JSON.stringify(context, null, 2)}`;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const sendEvent = (payload: Record<string, unknown>) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  let fullReply = "";

  try {
    if (provider === "gemini") {
      const ai = getGeminiClient();
      if (!ai) {
        sendEvent({ error: "Gemini API key is not configured on the server. Check Settings > Secrets or configure local Ollama." });
        res.end();
        return;
      }
      const allowedModel = model === "gemini-3.1-flash-lite" ? "gemini-3.1-flash-lite" : "gemini-4-hydrogen";
      const historyText = recentHistory
        .slice(0, -1)
        .map((m) => `${m.role === "user" ? "User" : "Assistant"}: ${m.content}`)
        .join("\n\n");

      const promptWithHistory = historyText
        ? `Previous conversation:\n${historyText}\n\nCurrent user question:\n${message.trim()}`
        : message.trim();

      const stream = await ai.models.generateContentStream({
        model: allowedModel,
        contents: promptWithHistory,
        config: {
          systemInstruction: systemPrompt,
        },
      });

      for await (const chunk of stream) {
        const text = chunk.text ?? "";
        if (text) {
          fullReply += text;
          sendEvent({ delta: text });
        }
      }
    } else if (provider === "ollama") {
      const target = sanitizeEndpointUrl(ollamaUrl);
      if (!target) {
        sendEvent({ error: "Invalid Ollama URL" });
        res.end();
        return;
      }
      const ollamaRes = await fetch(`${target.origin}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: true,
          messages: [
            { role: "system", content: systemPrompt },
            ...recentHistory.map((m) => ({ role: m.role, content: m.content })),
          ],
        }),
      });
      if (!ollamaRes.ok || !ollamaRes.body) {
        sendEvent({ error: `Ollama error HTTP ${ollamaRes.status}` });
        res.end();
        return;
      }
      const reader = ollamaRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try {
            const parsed = JSON.parse(line) as { message?: { content?: string } };
            const delta = parsed.message?.content ?? "";
            if (delta) {
              fullReply += delta;
              sendEvent({ delta });
            }
          } catch {
            // ignore partial line
          }
        }
      }
    } else if (provider === "openai_compatible") {
      const target = sanitizeEndpointUrl(openaiBaseUrl);
      if (!target) {
        sendEvent({ error: "Invalid OpenAI-compatible URL" });
        res.end();
        return;
      }
      const apiRes = await fetch(`${target.toString().replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: true,
          messages: [
            { role: "system", content: systemPrompt },
            ...recentHistory.map((m) => ({ role: m.role, content: m.content })),
          ],
        }),
      });
      if (!apiRes.ok || !apiRes.body) {
        sendEvent({ error: `OpenAI-compatible endpoint error HTTP ${apiRes.status}` });
        res.end();
        return;
      }
      const reader = apiRes.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const dataStr = trimmed.slice(5).trim();
          if (dataStr === "[DONE]") continue;
          try {
            const parsed = JSON.parse(dataStr) as { choices?: { delta?: { content?: string } }[] };
            const delta = parsed.choices?.[0]?.delta?.content ?? "";
            if (delta) {
              fullReply += delta;
              sendEvent({ delta });
            }
          } catch {
            // ignore
          }
        }
      }
    }

    if (fullReply) {
      db.prepare(`
        INSERT INTO ai_messages (id, user_id, project_id, role, content, provider, model, created_at)
        VALUES (?, ?, ?, 'assistant', ?, ?, ?, ?)
      `).run(uid("msg"), userId, projectId, fullReply, provider, model, new Date().toISOString());
    }

    sendEvent({ done: true });
    res.end();
  } catch (err) {
    sendEvent({ error: err instanceof Error ? err.message : "Streaming AI request failed" });
    res.end();
  }
});
