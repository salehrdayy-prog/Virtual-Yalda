const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Pool } = require("pg");
const rateLimit = require("express-rate-limit");
require("dotenv").config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
const DATABASE_URL = process.env.DATABASE_URL;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || `http://localhost:${PORT}`;
const TOKEN_TTL = "7d";

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error("JWT_SECRET must be set to a random value of at least 32 characters.");
  process.exit(1);
}
if (!DATABASE_URL) {
  console.error("DATABASE_URL is missing. Add your Neon PostgreSQL connection string to the environment.");
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: false } : undefined,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: CLIENT_ORIGIN === "*" ? true : CLIENT_ORIGIN.split(",").map(v => v.trim()) }));
app.use(express.json({ limit: "20kb" }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false }));

function cleanText(value, max = 32) {
  return String(value || "").trim().replace(/[<>\u0000-\u001F]/g, "").slice(0, max);
}
function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: TOKEN_TTL, issuer: "virtual-yalda" });
}
function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ success: false, message: "برای ادامه وارد حساب شوید." });
  try {
    req.user = jwt.verify(token, JWT_SECRET, { issuer: "virtual-yalda" });
    next();
  } catch {
    return res.status(401).json({ success: false, message: "نشست شما معتبر نیست؛ دوباره وارد شوید." });
  }
}

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ success: true, app: "Virtual Yalda", status: "running", database: "connected", version: "0.2.0", timestamp: new Date().toISOString() });
  } catch (error) {
    console.error("Health database check failed:", error.message);
    res.status(503).json({ success: false, app: "Virtual Yalda", status: "degraded", database: "disconnected" });
  }
});

app.post("/api/auth/register", async (req, res, next) => {
  try {
    const displayName = cleanText(req.body.displayName, 32);
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (displayName.length < 2) return res.status(400).json({ success: false, message: "نام نمایشی باید حداقل ۲ حرف باشد." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return res.status(400).json({ success: false, message: "ایمیل معتبر وارد کنید." });
    if (password.length < 8 || password.length > 72) return res.status(400).json({ success: false, message: "رمز عبور باید بین ۸ تا ۷۲ کاراکتر باشد." });
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      `INSERT INTO virtual_yalda.users (display_name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, display_name, email, created_at`,
      [displayName, email, passwordHash]
    );
    const user = result.rows[0];
    const token = signToken({ sub: user.id, role: "user", displayName: user.display_name });
    res.status(201).json({ success: true, message: "حساب شما ساخته شد.", token, user: { id: user.id, displayName: user.display_name, email: user.email } });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ success: false, message: "این ایمیل قبلاً ثبت شده است." });
    next(error);
  }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const password = String(req.body.password || "");
    if (!email || !password) return res.status(400).json({ success: false, message: "ایمیل و رمز عبور را وارد کنید." });
    const result = await pool.query("SELECT id, display_name, email, password_hash FROM virtual_yalda.users WHERE email = $1", [email]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ success: false, message: "ایمیل یا رمز عبور اشتباه است." });
    const token = signToken({ sub: user.id, role: "user", displayName: user.display_name });
    res.json({ success: true, message: "با موفقیت وارد شدید.", token, user: { id: user.id, displayName: user.display_name, email: user.email } });
  } catch (error) { next(error); }
});

app.post("/api/auth/guest", (req, res) => {
  const displayName = cleanText(req.body.displayName || "مهمان یلدا", 32) || "مهمان یلدا";
  const guestId = require("crypto").randomUUID();
  const token = signToken({ sub: guestId, role: "guest", displayName });
  res.json({ success: true, message: "به جشن خوش آمدی.", token, user: { id: guestId, displayName, role: "guest" } });
});

app.get("/api/me", authenticate, async (req, res, next) => {
  try {
    if (req.user.role === "guest") return res.json({ success: true, user: { id: req.user.sub, displayName: req.user.displayName, role: "guest" } });
    const result = await pool.query("SELECT id, display_name, email, created_at FROM virtual_yalda.users WHERE id = $1", [req.user.sub]);
    if (!result.rows[0]) return res.status(404).json({ success: false, message: "حساب پیدا نشد." });
    const user = result.rows[0];
    res.json({ success: true, user: { id: user.id, displayName: user.display_name, email: user.email, role: "user", createdAt: user.created_at } });
  } catch (error) { next(error); }
});

const frontendPath = path.join(__dirname, "..", "frontend");
app.use(express.static(frontendPath));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ success: false, message: "API route not found." });
  return res.sendFile(path.join(frontendPath, "index.html"), error => { if (error) next(error); });
});
app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ success: false, message: "خطای داخلی سرور رخ داد." });
});

const server = app.listen(PORT, () => console.log(`Virtual Yalda is running on port ${PORT}`));
async function shutdown() {
  server.close(async () => { await pool.end(); process.exit(0); });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
