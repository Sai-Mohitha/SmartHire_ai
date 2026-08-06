import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import passport from "passport";
import { config } from "./config/index.js";
import { configurePassport } from "./config/passport.js";
import authRoutes from "./routes/authRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";
import { errorHandler } from "./middleware/errorHandler.js";

const app = express();

/* ── Middleware ─────────────────────────────── */
app.use(
  cors({
    origin: config.clientUrl,
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());
app.use(passport.initialize());
configurePassport();

/* ── Routes ─────────────────────────────────── */
app.get("/api/health", (req, res) => {
  res.json({ success: true, message: "SmartHire AI API is running." });
});

app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);

/* ── 404 + Error handler ────────────────────── */
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found." });
});
app.use(errorHandler);

/* ── Start ──────────────────────────────────── */
const server = app.listen(config.port, () => {
  console.log(`SmartHire AI backend running on http://localhost:${config.port}`);
});

export default app;
export { server };
