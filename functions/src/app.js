import express from "express";
import cors from "cors";

import authRoutes from "./routes/auth.js";
import learnerRoutes from "./routes/learners.js";
import contentRoutes from "./routes/content.js";

const app = express();
app.disable("x-powered-by");

// Browsers: the web app on the same host as the API (Firebase Hosting rewrites /api to this function)
// is always allowed. Other origins must be listed in ALLOWED_ORIGINS (comma-separated). The
// Android app (Capacitor) runs from https://localhost, which is allowed by default.
// Requests carry a bearer token, not cookies, so credentials are never needed.
const ALLOWED_ORIGINS = new Set([
  "http://localhost:5173",
  "https://localhost",
  "capacitor://localhost",
  ...(process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),
]);

app.use(cors((req, cb) => {
  const origin = req.headers.origin;
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim();
  const sameSite = origin && host && origin === `https://${host}`;
  cb(null, { origin: !origin || sameSite || ALLOWED_ORIGINS.has(origin) });
}));
app.use(express.json({ limit: "10kb" }));

app.get("/api/v1/health", (_req, res) => res.json({ ok: true }));

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/learners", learnerRoutes);
app.use("/api/v1/content", contentRoutes);

app.use((err, _req, res, _next) => {
  if (err?.type === "entity.too.large") return res.status(413).json({ error: "Request too large" });
  if (err instanceof SyntaxError) return res.status(400).json({ error: "Invalid JSON" });
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

export default app;
