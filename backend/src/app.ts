import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env, getProviderStatus } from "./config/env.js";
import { getUploadsRoot } from "./db/database.js";
import { readStoredImageBuffer } from "./services/storageService.js";
import authRoutes from "./routes/authRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import matchRoutes from "./routes/matchRoutes.js";
import recoveryRoutes from "./routes/recoveryRoutes.js";
import campusRoutes from "./routes/campusRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );
  const allowedOrigins = env.FRONTEND_URL.split(",").map((s) => s.trim()).filter(Boolean);
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));

  // Serve sanitized uploaded images (from disk or SQLite stored_media fallback)
  const mediaFallback: express.RequestHandler = (req, res, next) => {
    const rel = req.path.replace(/^\/+/, "");
    if (!rel) return next();
    const buf = readStoredImageBuffer(rel);
    if (!buf) return next();
    res.setHeader("Content-Type", "image/jpeg");
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.send(buf);
  };
  app.use("/uploads", express.static(getUploadsRoot()), mediaFallback);
  app.use("/api/uploads", express.static(getUploadsRoot()), mediaFallback);

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "FINDR Backend",
      campus: env.CAMPUS_NAME,
      providers: getProviderStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/api/auth", authRoutes);
  app.use("/api/reports", reportRoutes);
  app.use("/api/matches", matchRoutes);
  app.use("/api", recoveryRoutes);
  app.use("/api/campus", campusRoutes);
  app.use("/api/admin", adminRoutes);

  // Global safe error handler (never leaks stack traces in production)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const message = err instanceof Error ? err.message : "Unexpected server error";
    res.status(500).json({
      error: env.NODE_ENV === "production" ? "Internal server error" : message,
    });
  });

  return app;
}
