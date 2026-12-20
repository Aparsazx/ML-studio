import "dotenv/config";
import http from "node:http";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { initDatabase } from "./server/db.ts";
import { attachAuthContext, bootstrapAdminFromEnv, requireAuth } from "./server/auth.ts";
import { requireProFeature } from "./server/entitlements.ts";
import { authRouter } from "./server/authRoutes.ts";
import { billingRouter } from "./server/billingRoutes.ts";
import { adminRouter } from "./server/adminRoutes.ts";
import { apiRouter } from "./server/apiRoutes.ts";
import { aiRouter } from "./server/aiRoutes.ts";
import { nnRouter } from "./server/nnRoutes.ts";
import { ragRouter } from "./server/ragRoutes.ts";
import { advancedMlRouter } from "./server/advancedMlRoutes.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  initDatabase();
  bootstrapAdminFromEnv();

  const app = express();
  const httpServer = http.createServer(app);
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "25mb" }));

  // Baseline security headers (no X-Frame-Options because AI Studio runs inside an iframe)
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    next();
  });

  app.use(attachAuthContext);

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Public auth & pricing routes
  app.use("/api/auth", authRouter);
  app.use("/api/billing", billingRouter);

  // Admin-only routes (server-verified admin role)
  app.use("/api/admin", adminRouter);

  // Authenticated & entitlement-checked workspace routes
  app.use("/api/ai", requireAuth, aiRouter);
  app.use("/api/nn", requireAuth, nnRouter);
  app.use("/api/rag", requireAuth, requireProFeature("rag_studio"), ragRouter);
  app.use("/api/ml", requireAuth, advancedMlRouter);
  app.use("/api", apiRouter);

  if (process.env.NODE_ENV !== "production") {
    const hmrDisabled = process.env.DISABLE_HMR === "true" || process.env.DISABLE_HMR === "1";
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : { server: httpServer },
        ws: hmrDisabled ? false : { server: httpServer },
      },
      plugins: [
        {
          name: "safe-vite-client-hmr",
          transform(code, id) {
            if (id.includes("vite/dist/client/client.mjs")) {
              if (hmrDisabled) {
                return code.replace(
                  "transport.connect(createHMRHandler(handleMessage));",
                  "/* HMR disabled: skipped WebSocket connect */"
                );
              }
              return code.replace(
                "transport.connect(createHMRHandler(handleMessage));",
                "Promise.resolve(transport.connect(createHMRHandler(handleMessage))).catch(() => {});"
              );
            }
          },
        },
      ],
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`ML Studio AI server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
