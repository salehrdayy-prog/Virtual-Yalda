const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const jwt = require("jsonwebtoken");
const { Pool } = require("pg");
const rateLimit = require("express-rate-limit");
require("dotenv").config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
const DATABASE_URL = process.env.DATABASE_URL;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || `http://localhost:${PORT}`;
const TOKEN_TTL = "24h";
function liveKitHttpUrl() {
  return String(process.env.LIVEKIT_URL || "").trim().replace(/^wss:/i, "https:").replace(/^ws:/i, "http:");
}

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
// Render runs the app behind one trusted reverse-proxy hop.
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: CLIENT_ORIGIN === "*" ? true : CLIENT_ORIGIN.split(",").map(v => v.trim()) }));
app.use(express.json({ limit: "10kb" }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60 * 1000, limit: 40, standardHeaders: "draft-7", legacyHeaders: false }));

function cleanDisplayName(value) {
  return String(value || "")
    .normalize("NFKC")
    .trim()
    .replace(/[<>\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 32);
}

function signGuestToken(displayName, role = "guest") {
  const guestId = crypto.randomUUID();
  return jwt.sign(
    { sub: guestId, role, displayName },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL, issuer: "virtual-yalda", audience: "virtual-yalda-users" }
  );
}

function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ success: false, message: "ابتدا با نام نمایشی وارد جشن شوید." });
  try {
    req.user = jwt.verify(token, JWT_SECRET, {
      issuer: "virtual-yalda",
      audience: "virtual-yalda-users"
    });
    req.authToken = token;
    next();
  } catch {
    return res.status(401).json({ success: false, message: "اعتبار ورود تمام شده است؛ دوباره با نام خود وارد شوید." });
  }
}

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({
      success: true,
      app: "Virtual Yalda",
      status: "running",
      database: "connected",
      authentication: "account-based-guest-and-blogger",
      version: "0.3.4",
      bloggerRegistration: "enabled",
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error("Health database check failed:", error.message);
    res.status(503).json({ success: false, app: "Virtual Yalda", status: "degraded", database: "disconnected" });
  }
});

app.post("/api/auth/guest", (req, res) => {
  const displayName = cleanDisplayName(req.body && req.body.displayName);
  const requestedRole = req.body && req.body.role ? String(req.body.role) : "guest";
  if (requestedRole !== "guest") {
    return res.status(403).json({ success: false, message: "ورود بلاگر با حساب کاربری مستقل در مرحله بعد فعال می‌شود." });
  }
  if (displayName.length < 2) {
    return res.status(400).json({ success: false, message: "نام نمایشی باید حداقل ۲ حرف داشته باشد." });
  }
  const token = signGuestToken(displayName, requestedRole);
  res.status(200).json({
    success: true,
    message: "به جشن شب یلدا خوش آمدی!",
    token,
    user: { displayName, role: requestedRole }
  });
});


function signAccountToken(user) {
  return jwt.sign(
    { sub: String(user.id), role: "blogger", displayName: user.display_name, username: user.username },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL, issuer: "virtual-yalda", audience: "virtual-yalda-users" }
  );
}
function derivePassword(password, salt) {
  return new Promise((resolve, reject) => crypto.scrypt(password, salt, 64, (error, key) => error ? reject(error) : resolve(key)));
}
const bloggerAuthLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false });
app.post("/api/auth/blogger/register", bloggerAuthLimit, async (req, res) => {
  const username = String(req.body && req.body.username || "").trim();
  const displayName = cleanDisplayName(req.body && req.body.displayName).slice(0, 60);
  const password = String(req.body && req.body.password || "");
  if (!/^@[A-Za-z0-9_]{4,31}$/.test(username)) return res.status(400).json({ success: false, message: "نام کاربری باید با @ شروع شود و حداقل ۵ نویسه داشته باشد." });
  if (displayName.length < 2) return res.status(400).json({ success: false, message: "نام نمایشی باید حداقل ۲ نویسه داشته باشد." });
  if (password.length < 8 || password.length > 128) return res.status(400).json({ success: false, message: "رمز عبور باید بین ۸ تا ۱۲۸ نویسه باشد." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const exists = await client.query("SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1", [username]);
    if (exists.rowCount) { await client.query("ROLLBACK"); return res.status(409).json({ success: false, message: "این نام کاربری قبلاً ثبت شده است." }); }
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = (await derivePassword(password, salt)).toString("hex");
    const passwordHash = "scrypt$" + salt + "$" + hash;
    const created = await client.query(
      "INSERT INTO users (username, password_hash, display_name) VALUES ($1, $2, $3) RETURNING id, username, display_name",
      [username, passwordHash, displayName]
    );
    const user = created.rows[0];
    await client.query("INSERT INTO user_roles (user_id, role, status) VALUES ($1, 'blogger', 'active')", [user.id]);
    await client.query("INSERT INTO blogger_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [user.id]);
    await client.query("INSERT INTO user_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [user.id]);
    await client.query("COMMIT");
    await pool.query("UPDATE users SET last_login_at = NOW(), last_activity_at = NOW() WHERE id = $1", [user.id]);
    res.status(201).json({ success: true, message: "حساب بلاگر با موفقیت ساخته شد.", token: signAccountToken(user), user: { id: user.id, username: user.username, displayName: user.display_name, role: "blogger" } });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "23505") return res.status(409).json({ success: false, message: "این نام کاربری قبلاً ثبت شده است." });
    console.error("Blogger registration failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت‌نام فعلاً ممکن نیست؛ ساختار دیتابیس را بررسی کن." });
  } finally { if (client) client.release(); }
});
app.post("/api/auth/blogger/login", bloggerAuthLimit, async (req, res) => {
  const username = String(req.body && req.body.username || "").trim();
  const password = String(req.body && req.body.password || "");
  if (!/^@[A-Za-z0-9_]{4,31}$/.test(username) || password.length < 1 || password.length > 128) return res.status(400).json({ success: false, message: "نام کاربری یا رمز عبور معتبر نیست." });
  try {
    const result = await pool.query(
      "SELECT u.id, u.username, u.display_name, u.password_hash FROM users u JOIN user_roles r ON r.user_id = u.id AND r.role = 'blogger' AND r.status = 'active' WHERE LOWER(u.username) = LOWER($1) AND u.account_status = 'active' LIMIT 1",
      [username]
    );
    const user = result.rows[0];
    if (!user || !String(user.password_hash).startsWith("scrypt$")) return res.status(401).json({ success: false, message: "نام کاربری یا رمز عبور اشتباه است." });
    const parts = user.password_hash.split("$");
    if (parts.length !== 3) return res.status(401).json({ success: false, message: "نام کاربری یا رمز عبور اشتباه است." });
    const expected = Buffer.from(parts[2], "hex");
    const actual = await derivePassword(password, parts[1]);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return res.status(401).json({ success: false, message: "نام کاربری یا رمز عبور اشتباه است." });
    await pool.query("UPDATE users SET last_login_at = NOW(), last_activity_at = NOW() WHERE id = $1", [user.id]);
    res.json({ success: true, message: "ورود موفق بود.", token: signAccountToken(user), user: { id: user.id, username: user.username, displayName: user.display_name, role: "blogger" } });
  } catch (error) {
    console.error("Blogger login failed:", error.message);
    res.status(503).json({ success: false, message: "ورود فعلاً ممکن نیست؛ کمی بعد دوباره تلاش کن." });
  }
});


function signGuestAccountToken(user) {
  return jwt.sign(
    {
      sub: crypto.randomUUID(),
      accountId: String(user.id),
      role: "guest",
      displayName: user.display_name,
      username: user.username
    },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL, issuer: "virtual-yalda", audience: "virtual-yalda-users" }
  );
}
app.post("/api/auth/guest/register", bloggerAuthLimit, async (req, res) => {
  const username = String(req.body && req.body.username || "").trim();
  const displayName = cleanDisplayName(req.body && req.body.displayName).slice(0, 60);
  const password = String(req.body && req.body.password || "");
  if (!/^@[A-Za-z0-9_]{4,31}$/.test(username)) return res.status(400).json({ success: false, message: "نام کاربری باید با @ شروع شود و حداقل ۵ نویسه داشته باشد." });
  if (displayName.length < 2) return res.status(400).json({ success: false, message: "نام نمایشی باید حداقل ۲ نویسه داشته باشد." });
  if (password.length < 8 || password.length > 128) return res.status(400).json({ success: false, message: "رمز عبور باید بین ۸ تا ۱۲۸ نویسه باشد." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const exists = await client.query("SELECT id FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1", [username]);
    if (exists.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "این نام کاربری قبلاً ثبت شده است." });
    }
    const salt = crypto.randomBytes(16).toString("hex");
    const hash = (await derivePassword(password, salt)).toString("hex");
    const created = await client.query(
      "INSERT INTO users (username, password_hash, display_name) VALUES ($1, $2, $3) RETURNING id, username, display_name",
      [username, "scrypt$" + salt + "$" + hash, displayName]
    );
    const user = created.rows[0];
    await client.query("INSERT INTO user_roles (user_id, role, status) VALUES ($1, 'guest', 'active')", [user.id]);
    await client.query("INSERT INTO user_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [user.id]);
    await client.query("COMMIT");
    await pool.query("UPDATE users SET last_login_at = NOW(), last_activity_at = NOW() WHERE id = $1", [user.id]);
    res.status(201).json({
      success: true,
      message: "حساب مهمان ساخته شد.",
      token: signGuestAccountToken(user),
      user: { id: user.id, username: user.username, displayName: user.display_name, role: "guest" }
    });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Guest registration failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت‌نام مهمان فعلاً ممکن نیست؛ کمی بعد دوباره تلاش کن." });
  } finally {
    if (client) client.release();
  }
});
app.post("/api/auth/guest/login", bloggerAuthLimit, async (req, res) => {
  const username = String(req.body && req.body.username || "").trim();
  const password = String(req.body && req.body.password || "");
  if (!/^@[A-Za-z0-9_]{4,31}$/.test(username) || password.length < 1 || password.length > 128) {
    return res.status(400).json({ success: false, message: "نام کاربری یا رمز عبور معتبر نیست." });
  }
  try {
    const result = await pool.query(
      "SELECT u.id, u.username, u.display_name, u.password_hash FROM users u JOIN user_roles r ON r.user_id = u.id AND r.role = 'guest' AND r.status = 'active' WHERE LOWER(u.username) = LOWER($1) AND u.account_status = 'active' LIMIT 1",
      [username]
    );
    const user = result.rows[0];
    if (!user || !String(user.password_hash).startsWith("scrypt$")) {
      return res.status(401).json({ success: false, message: "نام کاربری یا رمز عبور اشتباه است." });
    }
    const parts = user.password_hash.split("$");
    if (parts.length !== 3) return res.status(401).json({ success: false, message: "نام کاربری یا رمز عبور اشتباه است." });
    const expected = Buffer.from(parts[2], "hex");
    const actual = await derivePassword(password, parts[1]);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
      return res.status(401).json({ success: false, message: "نام کاربری یا رمز عبور اشتباه است." });
    }
    await pool.query("UPDATE users SET last_login_at = NOW(), last_activity_at = NOW() WHERE id = $1", [user.id]);
    res.json({
      success: true,
      message: "ورود موفق بود.",
      token: signGuestAccountToken(user),
      user: { id: user.id, username: user.username, displayName: user.display_name, role: "guest" }
    });
  } catch (error) {
    console.error("Guest login failed:", error.message);
    res.status(503).json({ success: false, message: "ورود مهمان فعلاً ممکن نیست؛ کمی بعد دوباره تلاش کن." });
  }
});


const adminAuthLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 6, standardHeaders: "draft-7", legacyHeaders: false });
app.post("/api/auth/admin/login", adminAuthLimit, async (req, res) => {
  const username = String(req.body && req.body.username || "").trim();
  const password = String(req.body && req.body.password || "");
  if (!/^@[A-Za-z0-9_]{4,31}$/.test(username) || password.length < 1 || password.length > 128) return res.status(400).json({ success: false, message: "نام کاربری یا رمز عبور معتبر نیست." });
  try {
    const result = await pool.query("SELECT u.id, u.username, u.display_name, u.password_hash, a.id AS admin_id, a.role_id, r.role_key FROM users u JOIN admin_accounts a ON a.user_id = u.id JOIN admin_roles r ON r.id = a.role_id WHERE LOWER(u.username) = LOWER($1) AND u.account_status = 'active' AND a.status = 'active' AND (a.suspended_until IS NULL OR a.suspended_until <= NOW()) LIMIT 1", [username]);
    const user = result.rows[0];
    if (!user || !String(user.password_hash).startsWith("scrypt$")) return res.status(401).json({ success: false, message: "نام کاربری یا رمز عبور اشتباه است." });
    const parts = user.password_hash.split("$");
    if (parts.length !== 3) return res.status(401).json({ success: false, message: "نام کاربری یا رمز عبور اشتباه است." });
    const expected = Buffer.from(parts[2], "hex");
    const actual = await derivePassword(password, parts[1]);
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return res.status(401).json({ success: false, message: "نام کاربری یا رمز عبور اشتباه است." });
    const perms = await pool.query("SELECT p.permission_key FROM admin_role_permissions rp JOIN admin_permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1 UNION SELECT p.permission_key FROM admin_permission_overrides o JOIN admin_permissions p ON p.id = o.permission_id WHERE o.admin_id = $2 AND o.effect = 'allow'", [user.role_id, user.admin_id]);
    const token = jwt.sign(
      { sub: String(user.id), role: "admin", adminId: String(user.admin_id), adminRole: user.role_key, permissions: perms.rows.map(row => row.permission_key) },
      JWT_SECRET,
      { expiresIn: "8h", issuer: "virtual-yalda", audience: "virtual-yalda-users" }
    );
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    await pool.query("INSERT INTO admin_sessions (admin_id, session_token_hash, ip_address, user_agent, expires_at) VALUES ($1, $2, $3, $4, NOW() + INTERVAL '8 hours')", [user.admin_id, tokenHash, req.ip || null, String(req.headers["user-agent"] || "").slice(0, 500)]);
    await pool.query("INSERT INTO admin_audit_logs (actor_admin_id, action_key, target_type, target_id, metadata) VALUES ($1, 'admin.login', 'admin_account', $1::text, '{}'::jsonb)", [user.admin_id]);
    res.json({ success: true, token, user: { username: user.username, displayName: user.display_name, role: "admin", adminRole: user.role_key } });
  } catch (error) {
    console.error("Admin login failed:", error.message);
    res.status(503).json({ success: false, message: "ورود مدیر ممکن نشد." });
  }
});
function requireAdminPermission(permissionKey) {
  return async (req, res, next) => {
    if (!req.user || req.user.role !== "admin" || !/^\d+$/.test(String(req.user.adminId || "")) || !/^\d+$/.test(String(req.user.sub || "")) || !req.authToken) {
      return res.status(403).json({ success: false, message: "دسترسی مدیریتی لازم است." });
    }
    try {
      const tokenHash = crypto.createHash("sha256").update(req.authToken).digest("hex");
      const admin = await pool.query("SELECT a.id, a.role_id FROM admin_accounts a JOIN admin_sessions s ON s.admin_id = a.id WHERE a.id = $1 AND a.user_id = $2 AND a.status = 'active' AND (a.suspended_until IS NULL OR a.suspended_until <= NOW()) AND s.session_token_hash = $3 AND s.revoked_at IS NULL AND s.expires_at > NOW() LIMIT 1", [req.user.adminId, req.user.sub, tokenHash]);
      if (!admin.rowCount) return res.status(401).json({ success: false, message: "نشست مدیریتی معتبر نیست." });
      const access = await pool.query("SELECT p.permission_key, o.effect FROM admin_permissions p LEFT JOIN admin_role_permissions rp ON rp.permission_id = p.id AND rp.role_id = $1 LEFT JOIN admin_permission_overrides o ON o.permission_id = p.id AND o.admin_id = $2 WHERE p.permission_key = $3 LIMIT 1", [admin.rows[0].role_id, req.user.adminId, permissionKey]);
      const row = access.rows[0];
      const allowed = row && (row.effect === "deny" ? false : row.effect === "allow" || Boolean(row.permission_key && await pool.query("SELECT 1 FROM admin_role_permissions rp JOIN admin_permissions p ON p.id = rp.permission_id WHERE rp.role_id = $1 AND p.permission_key = $2 LIMIT 1", [admin.rows[0].role_id, permissionKey]).then(r => r.rowCount)));
      if (!allowed) return res.status(403).json({ success: false, message: "این سطح دسترسی برای حساب مدیر فعال نیست." });
      req.admin = { id: String(req.user.adminId), userId: String(req.user.sub), permission: permissionKey };
      next();
    } catch (error) {
      console.error("Admin permission check failed:", error.message);
      res.status(503).json({ success: false, message: "بررسی دسترسی مدیر ممکن نشد." });
    }
  };
}


app.get("/api/admin/rooms/monitor", authenticate, requireAdminPermission("rooms.monitor"), async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT r.id, r.title, r.room_type AS \"roomType\", r.status, r.capacity, r.started_at AS \"startedAt\", r.host_disconnected_at AS \"hostDisconnectedAt\", r.host_return_deadline AS \"hostReturnDeadline\", (r.host_return_deadline IS NOT NULL AND r.host_return_deadline > NOW()) AS \"hostAway\", CASE WHEN r.host_return_deadline > NOW() THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (r.host_return_deadline - NOW()))))::int ELSE 0 END AS \"hostReturnSeconds\", u.display_name AS \"creatorName\", COUNT(p.guest_id) FILTER (WHERE (p.left_at IS NULL AND p.last_seen_at > NOW() - INTERVAL '60 seconds') OR p.seat_reserved_until > NOW())::int AS \"activeGuests\" FROM creator_live_rooms r JOIN users u ON u.id = r.creator_user_id LEFT JOIN creator_live_guest_participants p ON p.room_id = r.id WHERE r.status IN ('scheduled', 'live', 'paused') GROUP BY r.id, u.display_name ORDER BY r.started_at DESC NULLS LAST, r.created_at DESC LIMIT 100"
    );
    res.json({ success: true, rooms: result.rows });
  } catch (error) {
    console.error("Admin room monitor failed:", error.message);
    res.status(503).json({ success: false, message: "پایش اتاق‌ها ممکن نشد." });
  }
});
app.get("/api/admin/rooms/:roomId/events", authenticate, requireAdminPermission("rooms.monitor"), async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const result = await pool.query("SELECT e.id, e.event_type AS \"eventType\", e.event_data AS \"eventData\", e.created_at AS \"createdAt\", u.display_name AS \"actorName\" FROM creator_live_room_events e LEFT JOIN users u ON u.id = e.actor_user_id WHERE e.room_id = $1 ORDER BY e.created_at DESC LIMIT 100", [roomId]);
    res.json({ success: true, events: result.rows });
  } catch (error) {
    console.error("Admin room events failed:", error.message);
    res.status(503).json({ success: false, message: "گزارش رویدادهای اتاق دریافت نشد." });
  }
});
app.get("/api/admin/audit/recent", authenticate, requireAdminPermission("audit.view"), async (req, res) => {
  try {
    const result = await pool.query("SELECT l.id, l.action_key AS \"actionKey\", l.target_type AS \"targetType\", l.target_id AS \"targetId\", l.outcome, l.reason, l.metadata, l.created_at AS \"createdAt\", u.display_name AS \"actorName\" FROM admin_audit_logs l LEFT JOIN admin_accounts a ON a.id = l.actor_admin_id LEFT JOIN users u ON u.id = a.user_id ORDER BY l.created_at DESC LIMIT 100");
    res.json({ success: true, logs: result.rows });
  } catch (error) {
    console.error("Admin audit list failed:", error.message);
    res.status(503).json({ success: false, message: "گزارش مدیریتی دریافت نشد." });
  }
});

app.get("/api/admin/users/reports", authenticate, requireAdminPermission("users.manage"), async (req, res) => {
  const status = String(req.query.status || "");
  if (status && !["pending", "reviewed", "action_taken", "dismissed"].includes(status)) return res.status(400).json({ success: false, message: "وضعیت گزارش معتبر نیست." });
  try {
    const result = await pool.query(
      `SELECT r.id, r.category, r.details, r.status, r.created_at AS "createdAt",
              reporter.username AS "reporterUsername", reporter.display_name AS "reporterName",
              target.username AS "reportedUsername", target.display_name AS "reportedName"
       FROM virtual_yalda.user_reports r
       JOIN users reporter ON reporter.id = r.reporter_user_id
       JOIN users target ON target.id = r.reported_user_id
       WHERE ($1 = '' OR r.status = $1)
       ORDER BY r.created_at DESC LIMIT 200`,
      [status]
    );
    res.json({ success: true, reports: result.rows });
  } catch (error) {
    console.error("User reports list failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت گزارش‌های کاربران ممکن نشد." });
  }
});
app.post("/api/admin/users/reports/:reportId/review", authenticate, requireAdminPermission("users.manage"), async (req, res) => {
  const reportId = String(req.params.reportId || "");
  const status = String(req.body && req.body.status || "");
  if (!/^\d+$/.test(reportId) || !["reviewed", "action_taken", "dismissed"].includes(status)) return res.status(400).json({ success: false, message: "نتیجه بررسی گزارش معتبر نیست." });
  try {
    const result = await pool.query(
      `UPDATE virtual_yalda.user_reports
       SET status = $2, reviewed_by_admin_id = $3, reviewed_at = NOW()
       WHERE id = $1 AND status = 'pending'
       RETURNING id, status`,
      [reportId, status, req.admin.id]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, message: "گزارش در انتظار بررسی پیدا نشد." });
    await pool.query(
      "INSERT INTO admin_audit_logs (actor_admin_id, action_key, target_type, target_id, metadata) VALUES ($1, 'users.report_review', 'user_report', $2, $3::jsonb)",
      [req.admin.id, reportId, JSON.stringify({ status })]
    );
    res.json({ success: true, report: result.rows[0], message: "نتیجه بررسی گزارش ثبت شد." });
  } catch (error) {
    console.error("User report review failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت نتیجه بررسی گزارش ممکن نشد." });
  }
});

app.get("/api/admin/advertising/requests", authenticate, requireAdminPermission("ads.review"), async (req, res) => {
  const status = String(req.query.status || "");
  const allowedStatuses = new Set(["pending", "under_review", "approved", "rejected", "closed"]);
  if (status && !allowedStatuses.has(status)) return res.status(400).json({ success: false, message: "وضعیت درخواست معتبر نیست." });
  try {
    const result = await pool.query(
      "SELECT r.id, r.contact_name AS \"contactName\", r.contact, r.details, r.status, r.approved_amount_toman AS \"approvedAmountToman\", r.payment_status AS \"paymentStatus\", r.created_at AS \"createdAt\", u.username AS \"advertiserUsername\", u.display_name AS \"advertiserName\" FROM virtual_yalda.advertising_requests r LEFT JOIN users u ON u.id = r.advertiser_user_id WHERE ($1 = '' OR r.status = $1) ORDER BY r.created_at DESC LIMIT 100",
      [status]
    );
    res.json({ success: true, requests: result.rows });
  } catch (error) {
    console.error("Admin advertising list failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت درخواست‌های تبلیغاتی ممکن نشد." });
  }
});
app.post("/api/admin/advertising/requests/:requestId/review", authenticate, requireAdminPermission("ads.review"), async (req, res) => {
  const requestId = String(req.params.requestId || "");
  const status = String(req.body && req.body.status || "");
  const amount = Number(req.body && req.body.approvedAmountToman);
  if (!/^\d+$/.test(requestId)) return res.status(400).json({ success: false, message: "شناسه درخواست معتبر نیست." });
  if (!["approved", "rejected"].includes(status)) return res.status(400).json({ success: false, message: "تصمیم بررسی معتبر نیست." });
  if (status === "approved" && (!Number.isSafeInteger(amount) || amount < 1000 || amount > 1000000000)) return res.status(400).json({ success: false, message: "مبلغ تاییدشده باید بین ۱٬۰۰۰ تا ۱٬۰۰۰٬۰۰۰٬۰۰۰ تومان باشد." });
  try {
    const result = await pool.query(
      "UPDATE virtual_yalda.advertising_requests SET status = $2, reviewed_at = NOW(), approved_amount_toman = CASE WHEN $2 = 'approved' THEN $3 ELSE NULL END, payment_status = CASE WHEN $2 = 'approved' THEN 'pending' ELSE 'not_required' END, payment_due_at = CASE WHEN $2 = 'approved' THEN NOW() + INTERVAL '7 days' ELSE NULL END WHERE id = $1 AND status IN ('pending', 'under_review') RETURNING id, advertiser_user_id, status, approved_amount_toman",
      [requestId, status, status === "approved" ? amount : null]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, message: "درخواست در انتظار بررسی پیدا نشد." });
    const row = result.rows[0];
    await pool.query(
      "INSERT INTO admin_audit_logs (actor_admin_id, action_key, target_type, target_id, metadata) VALUES ($1, $2, 'advertising_request', $3, $4::jsonb)",
      [req.admin.id, status === "approved" ? "ads.approve" : "ads.reject", requestId, JSON.stringify({ amountToman: row.approved_amount_toman || null })]
    );
    if (row.advertiser_user_id) {
      const body = status === "approved"
        ? "درخواست تبلیغت تایید شد. مبلغ قابل پرداخت: " + Number(row.approved_amount_toman).toLocaleString("fa-IR") + " تومان."
        : "درخواست تبلیغت تایید نشد و نیازی به پرداخت نیست.";
      await pool.query(
        "INSERT INTO app_notifications (user_id, category, title, body, action_url) VALUES ($1, 'advertising_review', $2, $3, 'advertiser-requests.html')",
        [row.advertiser_user_id, status === "approved" ? "درخواست تبلیغ تایید شد" : "نتیجه بررسی تبلیغ", body]
      );
    }
    res.json({ success: true, message: status === "approved" ? "درخواست تایید شد؛ اکنون پرداخت لازم است." : "درخواست رد شد؛ پرداختی لازم نیست.", request: row });
  } catch (error) {
    console.error("Admin advertising review failed:", error.message);
    res.status(503).json({ success: false, message: "بررسی درخواست تبلیغ انجام نشد." });
  }
});
app.get("/api/advertising/my-requests", authenticate, async (req, res) => {
  const userId = String(req.user.accountId || "");
  if (req.user.role !== "guest" || !/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای دیدن درخواست‌ها باید با حساب تبلیغ‌کننده وارد شوی." });
  try {
    const role = await pool.query("SELECT 1 FROM user_roles WHERE user_id = $1 AND role = 'advertiser' AND status = 'active' LIMIT 1", [userId]);
    if (!role.rowCount) return res.status(403).json({ success: false, message: "پنل تبلیغ‌کننده برای این حساب فعال نیست." });
    const result = await pool.query("SELECT id, contact_name AS \"contactName\", details, status, approved_amount_toman AS \"approvedAmountToman\", payment_status AS \"paymentStatus\", payment_due_at AS \"paymentDueAt\", created_at AS \"createdAt\" FROM virtual_yalda.advertising_requests WHERE advertiser_user_id = $1 ORDER BY created_at DESC LIMIT 100", [userId]);
    res.json({ success: true, requests: result.rows });
  } catch (error) {
    console.error("Advertiser requests read failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت درخواست‌های تو ممکن نشد." });
  }
});

app.post("/api/auth/admin/logout", authenticate, async (req, res) => {
  if (req.user.role !== "admin" || !req.user.adminId || !req.authToken) return res.status(403).json({ success: false, message: "نشست مدیریتی معتبر نیست." });
  try {
    const tokenHash = crypto.createHash("sha256").update(req.authToken).digest("hex");
    await pool.query("UPDATE admin_sessions SET revoked_at = NOW() WHERE admin_id = $1 AND session_token_hash = $2 AND revoked_at IS NULL", [req.user.adminId, tokenHash]);
    res.json({ success: true });
  } catch (error) {
    console.error("Admin logout failed:", error.message);
    res.status(503).json({ success: false, message: "خروج مدیر کامل نشد." });
  }
});
const presenceRateLimit = rateLimit({ windowMs: 60 * 1000, limit: 90, standardHeaders: "draft-7", legacyHeaders: false });
app.post("/api/presence/heartbeat", presenceRateLimit, async (req, res) => {
  const visitorId = String(req.body && req.body.visitorId || "");
  if (!/^[a-f0-9-]{36}$/i.test(visitorId)) return res.status(400).json({ success: false, message: "شناسه حضور نامعتبر است." });
  let accountId = null;
  const authHeader = String(req.headers.authorization || "");
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  if (bearerToken) {
    try {
      const user = jwt.verify(bearerToken, JWT_SECRET, { issuer: "virtual-yalda", audience: "virtual-yalda-users" });
      const candidate = user.role === "blogger" ? user.sub : user.role === "guest" ? user.accountId : null;
      const candidateText = String(candidate || "");
      if (candidateText.length > 0 && candidateText.length <= 18 && [...candidateText].every(character => character >= "0" && character <= "9")) accountId = candidateText;
    } catch {
      accountId = null;
    }
  }
  try {
    await pool.query(
      `INSERT INTO virtual_yalda.presence_sessions (visitor_id, account_id, last_seen)
       VALUES ($1, $2, NOW())
       ON CONFLICT (visitor_id) DO UPDATE
       SET account_id = EXCLUDED.account_id, last_seen = NOW()`,
      [visitorId, accountId]
    );
    const result = await pool.query(
      `SELECT COUNT(DISTINCT account_id)::int AS count
       FROM virtual_yalda.presence_sessions
       WHERE account_id IS NOT NULL AND last_seen > NOW() - INTERVAL '90 seconds'`
    );
    res.json({ success: true, count: result.rows[0].count });
  } catch (error) {
    console.error("Presence heartbeat failed:", error.message);
    res.status(503).json({ success: false, message: "شمارنده موقتاً در دسترس نیست." });
  }
});

app.post("/api/auth/advertiser/activate", authenticate, bloggerAuthLimit, async (req, res) => {
  const accountId = String(req.user.accountId || "");
  const brandName = String(req.body && req.body.brandName || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 120);
  if (req.user.role !== "guest" || !/^\d+$/.test(accountId)) return res.status(403).json({ success: false, message: "برای فعال‌کردن پنل تبلیغ‌کننده ابتدا با حساب مهمان ثبت‌نام‌شده وارد شو." });
  if (brandName.length < 2) return res.status(400).json({ success: false, message: "نام برند یا کسب‌وکار باید حداقل ۲ نویسه باشد." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const account = await client.query("SELECT id FROM users WHERE id = $1 AND account_status = 'active' FOR UPDATE", [accountId]);
    if (!account.rowCount) { await client.query("ROLLBACK"); return res.status(404).json({ success: false, message: "حساب کاربری فعال پیدا نشد." }); }
    const role = await client.query("SELECT id FROM user_roles WHERE user_id = $1 AND role = 'advertiser' LIMIT 1", [accountId]);
    if (role.rowCount) {
      await client.query("UPDATE user_roles SET status = 'active', updated_at = NOW() WHERE id = $1", [role.rows[0].id]);
    } else {
      await client.query("INSERT INTO user_roles (user_id, role, status) VALUES ($1, 'advertiser', 'active')", [accountId]);
    }
    await client.query(
      "INSERT INTO advertising_profiles (user_id, brand_name, contact_method, contact_value) VALUES ($1, $2, 'other', $3) ON CONFLICT (user_id) DO UPDATE SET brand_name = EXCLUDED.brand_name, contact_method = EXCLUDED.contact_method, contact_value = EXCLUDED.contact_value, updated_at = NOW()",
      [accountId, brandName, String(req.body && req.body.contactValue || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 500) || "از طریق فرم سایت"]
    );
    await client.query("COMMIT");
    res.json({ success: true, message: "حساب تبلیغ‌کننده به همین حساب کاربری اضافه شد.", brandName });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Advertiser activation failed:", error.message);
    res.status(503).json({ success: false, message: "فعال‌سازی پنل تبلیغ‌کننده انجام نشد." });
  } finally {
    if (client) client.release();
  }
});


app.post("/api/advertising/requests", authenticate, rateLimit({ windowMs: 60 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false }), async (req, res) => {
  const contactName = String(req.body && req.body.contactName || "").trim().slice(0, 80);
  const contact = String(req.body && req.body.contact || "").trim().slice(0, 120);
  const details = String(req.body && req.body.details || "").trim().slice(0, 1200);
  const accountId = String(req.user.accountId || "");
  if (req.user.role !== "guest" || !/^\d+$/.test(accountId)) return res.status(403).json({ success: false, message: "برای ارسال درخواست تبلیغ باید با حساب ثبت‌نام‌شده وارد شوی." });
  if (contactName.length < 2 || contact.length < 3 || details.length < 10) return res.status(400).json({ success: false, message: "لطفاً همه فیلدها را کامل و درست وارد کن." });
  try {
    const advertiser = await pool.query("SELECT 1 FROM user_roles WHERE user_id = $1 AND role = 'advertiser' AND status = 'active' LIMIT 1", [accountId]);
    if (!advertiser.rowCount) return res.status(403).json({ success: false, message: "ابتدا پنل تبلیغ‌کننده را با همین حساب فعال کن." });
    await pool.query("INSERT INTO virtual_yalda.advertising_requests (advertiser_user_id, contact_name, contact, details) VALUES ($1, $2, $3, $4)", [accountId, contactName, contact, details]);
    res.status(201).json({ success: true, message: "درخواست تبلیغ ثبت شد و برای بررسی مدیریت ذخیره شد." });
  } catch (error) {
    console.error("Advertising request failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت درخواست فعلاً ممکن نیست. کمی بعد دوباره تلاش کن." });
  }
});


const profileWriteLimit = rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false });
const profileReadLimit = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false });
app.get("/api/profile/me", authenticate, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای ویرایش پروفایل باید با حساب ثبت‌نام‌شده وارد شوی." });
  try {
    await pool.query("INSERT INTO user_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [userId]);
    const result = await pool.query("SELECT u.username, u.display_name AS \"displayName\", p.biography, p.interests, p.is_private AS \"isPrivate\", p.comments_enabled AS \"commentsEnabled\", p.profile_visible AS \"profileVisible\", p.is_hidden AS \"isHidden\", p.show_biography AS \"showBiography\", p.show_interests AS \"showInterests\" FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE u.id = $1 LIMIT 1", [userId]);
    if (!result.rowCount) return res.status(404).json({ success: false, message: "پروفایل پیدا نشد." });
    res.json({ success: true, profile: result.rows[0] });
  } catch (error) {
    console.error("Profile settings read failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت پروفایل ممکن نشد." });
  }
});
app.put("/api/profile/me", authenticate, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای ویرایش پروفایل باید با حساب ثبت‌نام‌شده وارد شوی." });
  const biography = String(req.body && req.body.biography || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 500);
  const interests = Array.isArray(req.body && req.body.interests) ? req.body.interests.map(x => String(x).normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 40)).filter(Boolean).slice(0, 10) : [];
  const keys = ["isPrivate", "commentsEnabled", "profileVisible", "isHidden", "showBiography", "showInterests"];
  for (const key of keys) if (req.body && req.body[key] !== undefined && typeof req.body[key] !== "boolean") return res.status(400).json({ success: false, message: "یکی از تنظیمات حریم خصوصی معتبر نیست." });
  const values = keys.map(key => typeof (req.body && req.body[key]) === "boolean" ? req.body[key] : null);
  try {
    await pool.query("INSERT INTO user_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [userId]);
    const result = await pool.query("UPDATE user_profiles SET biography = $2, interests = $3::jsonb, is_private = COALESCE($4,is_private), comments_enabled = COALESCE($5,comments_enabled), profile_visible = COALESCE($6,profile_visible), is_hidden = COALESCE($7,is_hidden), show_biography = COALESCE($8,show_biography), show_interests = COALESCE($9,show_interests), updated_at = NOW() WHERE user_id = $1 RETURNING biography, interests, is_private AS \"isPrivate\", comments_enabled AS \"commentsEnabled\", profile_visible AS \"profileVisible\", is_hidden AS \"isHidden\", show_biography AS \"showBiography\", show_interests AS \"showInterests\"", [userId, biography, JSON.stringify(interests), ...values]);
    res.json({ success: true, message: "تنظیمات پروفایل ذخیره شد.", profile: result.rows[0] });
  } catch (error) {
    console.error("Profile settings update failed:", error.message);
    res.status(503).json({ success: false, message: "ذخیره تنظیمات پروفایل ممکن نشد." });
  }
});

app.get("/api/profiles/:username", authenticate, async (req, res) => {
  const username = String(req.params.username || "").trim();
  const viewerId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  if (!/^[A-Za-z0-9_@]{5,32}$/.test(username) || !/^\d+$/.test(viewerId)) return res.status(400).json({ success: false, message: "نام کاربری یا نشست معتبر نیست." });
  try {
    const target = await pool.query("SELECT u.id, u.username, u.display_name AS \"displayName\", p.biography, p.interests, p.is_private AS \"isPrivate\", p.comments_enabled AS \"commentsEnabled\", p.show_biography AS \"showBiography\", p.show_interests AS \"showInterests\" FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE LOWER(u.username) = LOWER($1) AND p.profile_visible = TRUE AND p.is_hidden = FALSE LIMIT 1", [username.startsWith("@") ? username : "@" + username]);
    if (!target.rowCount) return res.status(404).json({ success: false, message: "این پروفایل در دسترس نیست." });
    const profile = target.rows[0];
    const isOwner = String(profile.id) === viewerId;
    if (profile.isPrivate && !isOwner) return res.json({ success: true, profile: { username: profile.username, displayName: profile.displayName, isPrivate: true }, comments: [], reactions: [], isFavorite: false });
    const [comments, reactions, favorite] = await Promise.all([
      pool.query("SELECT c.id, c.body, c.created_at AS \"createdAt\", u.username, u.display_name AS \"displayName\" FROM profile_comments c JOIN users u ON u.id = c.author_user_id WHERE c.profile_owner_user_id = $1 AND c.status = 'visible' ORDER BY c.created_at DESC LIMIT 50", [profile.id]),
      pool.query("SELECT reaction, COUNT(*)::int AS count FROM profile_reactions WHERE profile_owner_user_id = $1 GROUP BY reaction ORDER BY count DESC", [profile.id]),
      pool.query("SELECT 1 FROM profile_favorites WHERE user_id = $1 AND target_user_id = $2 LIMIT 1", [viewerId, profile.id])
    ]);
    if (!profile.showBiography) profile.biography = null;
    if (!profile.showInterests) profile.interests = [];
    if (!profile.showBiography) profile.biography = null;
    if (!profile.showInterests) profile.interests = [];
    res.json({ success: true, profile, comments: profile.commentsEnabled ? comments.rows : [], reactions: reactions.rows, isFavorite: Boolean(favorite.rowCount), isOwner });
  } catch (error) {
    console.error("Public profile read failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت پروفایل ممکن نشد." });
  }
});
app.post("/api/profiles/:username/report", authenticate, profileWriteLimit, async (req, res) => {
  const reporterId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  const username = String(req.params.username || "").trim();
  const category = String(req.body && req.body.category || "").trim();
  const details = String(req.body && req.body.details || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 1000);
  const allowedCategories = new Set(["harassment", "spam", "impersonation", "inappropriate", "other"]);
  if (!/^\d+$/.test(reporterId)) return res.status(403).json({ success: false, message: "برای گزارش کاربر باید وارد حساب شوی." });
  if (!/^[A-Za-z0-9_@]{5,32}$/.test(username) || !allowedCategories.has(category) || details.length < 5) return res.status(400).json({ success: false, message: "دسته‌بندی و توضیح گزارش را کامل کن." });
  try {
    const target = await pool.query("SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND account_status = 'active' LIMIT 1", [username.startsWith("@") ? username : "@" + username]);
    if (!target.rowCount) return res.status(404).json({ success: false, message: "کاربر موردنظر پیدا نشد." });
    if (String(target.rows[0].id) === reporterId) return res.status(400).json({ success: false, message: "نمی‌توانی حساب خودت را گزارش کنی." });
    const inserted = await pool.query(
      `INSERT INTO virtual_yalda.user_reports (reporter_user_id, reported_user_id, category, details)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING
       RETURNING id, status`,
      [reporterId, target.rows[0].id, category, details]
    );
    if (!inserted.rowCount) return res.status(409).json({ success: false, message: "برای این کاربر یک گزارش باز از طرف تو وجود دارد." });
    res.status(201).json({ success: true, message: "گزارش تو برای بررسی به مدیریت ارسال شد.", report: inserted.rows[0] });
  } catch (error) {
    console.error("User report submission failed:", error.message);
    res.status(503).json({ success: false, message: "ارسال گزارش ممکن نشد. کمی بعد دوباره تلاش کن." });
  }
});

app.get("/api/profile/reports/mine", authenticate, async (req, res) => {
  const reporterId = String(req.user && req.user.accountId || "");
  if (!/^\d+$/.test(reporterId)) return res.status(403).json({ success: false, message: "برای دیدن گزارش‌ها باید با حساب ثبت‌نام‌شده وارد شوی." });
  try {
    const result = await pool.query(
      `SELECT r.id, r.category, r.details, r.status,
              r.created_at AS "createdAt", r.reviewed_at AS "reviewedAt",
              u.username AS "reportedUsername", u.display_name AS "reportedDisplayName"
       FROM virtual_yalda.user_reports r
       JOIN users u ON u.id = r.reported_user_id
       WHERE r.reporter_user_id = $1
       ORDER BY r.created_at DESC
       LIMIT 100`,
      [reporterId]
    );
    res.json({ success: true, reports: result.rows });
  } catch (error) {
    console.error("My user reports read failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت گزارش‌های تو ممکن نشد." });
  }
});

app.post("/api/profiles/:username/comments", authenticate, profileWriteLimit, async (req, res) => {
  const authorId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  const username = String(req.params.username || "").trim();
  const body = String(req.body && req.body.body || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 1200);
  if (!/^\d+$/.test(authorId)) return res.status(403).json({ success: false, message: "برای ثبت نظر باید وارد حساب شوی." });
  if (!/^[A-Za-z0-9_@]{5,32}$/.test(username) || body.length < 2) return res.status(400).json({ success: false, message: "متن نظر یا نام کاربری معتبر نیست." });
  try {
    const target = await pool.query("SELECT u.id, p.is_private FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE LOWER(u.username) = LOWER($1) AND p.profile_visible = TRUE AND p.is_hidden = FALSE AND p.comments_enabled = TRUE LIMIT 1", [username.startsWith("@") ? username : "@" + username]);
    if (!target.rowCount) return res.status(404).json({ success: false, message: "نظرگذاری برای این پروفایل فعال نیست." });
    if (target.rows[0].is_private && String(target.rows[0].id) !== authorId) return res.status(403).json({ success: false, message: "این پروفایل خصوصی است." });
    const inserted = await pool.query("INSERT INTO profile_comments (profile_owner_user_id, author_user_id, body) VALUES ($1, $2, $3) RETURNING id, body, created_at AS \"createdAt\"", [target.rows[0].id, authorId, body]);
    if (String(target.rows[0].id) !== authorId) await pool.query("INSERT INTO app_notifications (user_id, category, title, body, action_url) VALUES ($1, 'profile_comment', 'نظر جدید روی پروفایلت', $2, 'profile.html')", [target.rows[0].id, req.user.displayName + " برای پروفایلت نظر گذاشت."]);
    res.status(201).json({ success: true, comment: { ...inserted.rows[0], displayName: req.user.displayName, username: req.user.username || null } });
  } catch (error) {
    console.error("Profile comment failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت نظر ممکن نشد." });
  }
});
app.post("/api/profiles/:username/reaction", authenticate, profileWriteLimit, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  const username = String(req.params.username || "").trim();
  const reaction = String(req.body && req.body.reaction || "").trim();
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای واکنش باید وارد حساب شوی." });
  if (!["❤️", "👏", "😂", "🌟"].includes(reaction)) return res.status(400).json({ success: false, message: "واکنش معتبر نیست." });
  try {
    const target = await pool.query("SELECT u.id, p.is_private FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE LOWER(u.username) = LOWER($1) AND p.profile_visible = TRUE AND p.is_hidden = FALSE LIMIT 1", [username.startsWith("@") ? username : "@" + username]);
    if (!target.rowCount) return res.status(404).json({ success: false, message: "پروفایل پیدا نشد." });
    if (target.rows[0].is_private && String(target.rows[0].id) !== userId) return res.status(403).json({ success: false, message: "این پروفایل خصوصی است." });
    const existing = await pool.query("SELECT reaction FROM profile_reactions WHERE profile_owner_user_id = $1 AND user_id = $2 LIMIT 1", [target.rows[0].id, userId]);
    if (existing.rowCount && existing.rows[0].reaction === reaction) {
      await pool.query("DELETE FROM profile_reactions WHERE profile_owner_user_id = $1 AND user_id = $2", [target.rows[0].id, userId]);
      return res.json({ success: true, reaction: null });
    }
    await pool.query("INSERT INTO profile_reactions (profile_owner_user_id, user_id, reaction) VALUES ($1, $2, $3) ON CONFLICT (profile_owner_user_id, user_id) DO UPDATE SET reaction = EXCLUDED.reaction, created_at = NOW()", [target.rows[0].id, userId, reaction]);
    if (String(target.rows[0].id) !== userId) await pool.query("INSERT INTO app_notifications (user_id, category, title, body, action_url) VALUES ($1, 'profile_reaction', 'واکنش جدید روی پروفایلت', $2, 'profile.html')", [target.rows[0].id, req.user.displayName + " به پروفایلت واکنش نشان داد."]);
    res.json({ success: true, reaction });
  } catch (error) {
    console.error("Profile reaction failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت واکنش ممکن نشد." });
  }
});
app.post("/api/profiles/:username/favorite", authenticate, profileWriteLimit, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  const username = String(req.params.username || "").trim();
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای علاقه‌مندی‌ها باید وارد حساب شوی." });
  try {
    const target = await pool.query("SELECT u.id, p.is_private FROM users u JOIN user_profiles p ON p.user_id = u.id WHERE LOWER(u.username) = LOWER($1) AND p.profile_visible = TRUE AND p.is_hidden = FALSE LIMIT 1", [username.startsWith("@") ? username : "@" + username]);
    if (!target.rowCount) return res.status(404).json({ success: false, message: "پروفایل پیدا نشد." });
    if (target.rows[0].is_private) return res.status(403).json({ success: false, message: "این پروفایل خصوصی است." });
    if (String(target.rows[0].id) === userId) return res.status(400).json({ success: false, message: "نمی‌توانی پروفایل خودت را به علاقه‌مندی‌ها اضافه کنی." });
    const removed = await pool.query("DELETE FROM profile_favorites WHERE user_id = $1 AND target_user_id = $2 RETURNING id", [userId, target.rows[0].id]);
    const isFavorite = !removed.rowCount;
    if (isFavorite) {
      await pool.query("INSERT INTO profile_favorites (user_id, target_user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [userId, target.rows[0].id]);
      await pool.query("INSERT INTO app_notifications (user_id, category, title, body, action_url) VALUES ($1, 'profile_favorite', 'افزوده‌شدن به علاقه‌مندی‌ها', $2, 'profile.html')", [target.rows[0].id, req.user.displayName + " پروفایلت را به علاقه‌مندی‌ها اضافه کرد."]);
    }
    res.json({ success: true, isFavorite });
  } catch (error) {
    console.error("Profile favorite failed:", error.message);
    res.status(503).json({ success: false, message: "تغییر علاقه‌مندی ممکن نشد." });
  }
});

app.get("/api/favorites", authenticate, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای دیدن علاقه‌مندی‌ها باید وارد حساب شوی." });
  try {
    const result = await pool.query("SELECT u.username, u.display_name AS \"displayName\", p.biography, p.interests FROM profile_favorites f JOIN users u ON u.id = f.target_user_id JOIN user_profiles p ON p.user_id = u.id WHERE f.user_id = $1 AND p.profile_visible = TRUE AND p.is_hidden = FALSE AND p.is_private = FALSE ORDER BY f.created_at DESC LIMIT 100", [userId]);
    res.json({ success: true, favorites: result.rows });
  } catch (error) {
    console.error("Favorites list failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت علاقه‌مندی‌ها ممکن نشد." });
  }
});
app.get("/api/notifications", authenticate, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای دیدن اعلان‌ها باید با حساب ثبت‌نام‌شده وارد شوی." });
  try {
    const result = await pool.query("SELECT id, category, title, body, importance, action_url AS \"actionUrl\", read_at AS \"readAt\", created_at AS \"createdAt\" FROM app_notifications WHERE user_id = $1 AND archived_at IS NULL ORDER BY created_at DESC LIMIT 100", [userId]);
    res.json({ success: true, notifications: result.rows, unreadCount: result.rows.filter(item => !item.readAt).length });
  } catch (error) {
    console.error("Notifications read failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت اعلان‌ها ممکن نشد." });
  }
});
app.post("/api/notifications/:notificationId/read", authenticate, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  const notificationId = String(req.params.notificationId || "");
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای مدیریت اعلان‌ها باید وارد شوی." });
  if (!/^\d+$/.test(notificationId)) return res.status(400).json({ success: false, message: "شناسه اعلان معتبر نیست." });
  try {
    const result = await pool.query("UPDATE app_notifications SET read_at = COALESCE(read_at, NOW()) WHERE id = $1 AND user_id = $2 RETURNING id", [notificationId, userId]);
    if (!result.rowCount) return res.status(404).json({ success: false, message: "اعلان پیدا نشد." });
    res.json({ success: true });
  } catch (error) {
    console.error("Notification mark read failed:", error.message);
    res.status(503).json({ success: false, message: "به‌روزرسانی اعلان ممکن نشد." });
  }
});
app.get("/api/notifications/preferences", authenticate, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای تنظیم اعلان‌ها باید وارد حساب شوی." });
  try {
    await pool.query("INSERT INTO notification_preferences (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING", [userId]);
    const result = await pool.query("SELECT in_app_enabled AS \"inAppEnabled\", sound_enabled AS \"soundEnabled\", room_updates_enabled AS \"roomUpdatesEnabled\", profile_activity_enabled AS \"profileActivityEnabled\", advertising_enabled AS \"advertisingEnabled\", system_announcements_enabled AS \"systemAnnouncementsEnabled\" FROM notification_preferences WHERE user_id = $1", [userId]);
    res.json({ success: true, preferences: result.rows[0] });
  } catch (error) {
    console.error("Notification preferences read failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت تنظیمات اعلان‌ها ممکن نشد." });
  }
});
app.put("/api/notifications/preferences", authenticate, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای تنظیم اعلان‌ها باید وارد حساب شوی." });
  const keys = ["inAppEnabled", "soundEnabled", "roomUpdatesEnabled", "profileActivityEnabled", "advertisingEnabled", "systemAnnouncementsEnabled"];
  for (const key of keys) if (typeof (req.body && req.body[key]) !== "boolean") return res.status(400).json({ success: false, message: "همه تنظیمات اعلان‌ها باید مشخص شوند." });
  try {
    const values = keys.map(key => req.body[key]);
    const result = await pool.query("INSERT INTO notification_preferences (user_id, in_app_enabled, sound_enabled, room_updates_enabled, profile_activity_enabled, advertising_enabled, system_announcements_enabled) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (user_id) DO UPDATE SET in_app_enabled=EXCLUDED.in_app_enabled, sound_enabled=EXCLUDED.sound_enabled, room_updates_enabled=EXCLUDED.room_updates_enabled, profile_activity_enabled=EXCLUDED.profile_activity_enabled, advertising_enabled=EXCLUDED.advertising_enabled, system_announcements_enabled=EXCLUDED.system_announcements_enabled, updated_at=NOW() RETURNING in_app_enabled AS \"inAppEnabled\", sound_enabled AS \"soundEnabled\", room_updates_enabled AS \"roomUpdatesEnabled\", profile_activity_enabled AS \"profileActivityEnabled\", advertising_enabled AS \"advertisingEnabled\", system_announcements_enabled AS \"systemAnnouncementsEnabled\"", [userId, ...values]);
    res.json({ success: true, preferences: result.rows[0], message: "تنظیمات اعلان‌ها ذخیره شد." });
  } catch (error) {
    console.error("Notification preferences update failed:", error.message);
    res.status(503).json({ success: false, message: "ذخیره تنظیمات اعلان‌ها ممکن نشد." });
  }
});

app.post("/api/notifications/read-all", authenticate, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای مدیریت اعلان‌ها باید وارد شوی." });
  try {
    const result = await pool.query("UPDATE app_notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL AND archived_at IS NULL", [userId]);
    res.json({ success: true, updated: result.rowCount });
  } catch (error) {
    console.error("Notification read-all failed:", error.message);
    res.status(503).json({ success: false, message: "علامت‌گذاری اعلان‌ها ممکن نشد." });
  }
});

app.get("/api/me", authenticate, (req, res) => {
  res.json({
    success: true,
    user: {
      id: req.user.accountId || req.user.sub,
      sessionId: req.user.sub,
      username: req.user.username || null,
      displayName: req.user.displayName,
      role: req.user.role || "guest"
    }
  });
});



const creatorRoomReadLimit = rateLimit({ windowMs: 60 * 1000, limit: 60, standardHeaders: "draft-7", legacyHeaders: false });
const creatorRoomWriteLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
function requireBlogger(req, res, next) {
  if (!req.user || req.user.role !== "blogger" || !/^\d+$/.test(String(req.user.sub || ""))) {
    return res.status(403).json({ success: false, message: "این امکان فقط برای حساب بلاگر فعال است." });
  }
  next();
}
app.get("/api/creator/rooms", authenticate, requireBlogger, creatorRoomReadLimit, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, room_type AS "roomType", title, description, capacity, status,
              guest_entry_open AS "guestEntryOpen", chat_enabled AS "chatEnabled",
              scheduled_start_at AS "scheduledStartAt", created_at AS "createdAt"
       FROM creator_live_rooms
       WHERE creator_user_id = $1
       ORDER BY created_at DESC
       LIMIT 20`,
      [req.user.sub]
    );
    res.json({ success: true, rooms: result.rows });
  } catch (error) {
    console.error("Creator room list failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت اتاق‌ها ممکن نشد. ساختار جداول اتاق را بررسی کن." });
  }
});
app.post("/api/creator/rooms", authenticate, requireBlogger, creatorRoomWriteLimit, async (req, res) => {
  const roomType = String(req.body && req.body.roomType || "");
  const title = String(req.body && req.body.title || "").normalize("NFKC").trim().replace(/[<>\x00-\x1F\x7F]/g, "").replace(/\s+/g, " ").slice(0, 120);
  const description = String(req.body && req.body.description || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 1000);
  const capacity = Number(req.body && req.body.capacity);
  if (!["audio", "video"].includes(roomType)) return res.status(400).json({ success: false, message: "نوع اتاق معتبر نیست." });
  if (title.length < 3) return res.status(400).json({ success: false, message: "نام اتاق باید حداقل ۳ نویسه باشد." });
  if (!Number.isInteger(capacity) || capacity < 3 || capacity > 30) return res.status(400).json({ success: false, message: "ظرفیت باید بین ۳ تا ۳۰ نفر باشد." });
  try {
    const result = await pool.query(
      `INSERT INTO creator_live_rooms
        (creator_user_id, room_type, title, description, capacity, status, scheduled_start_at)
       VALUES ($1, $2, $3, $4, $5, 'scheduled', NOW())
       RETURNING id, room_type AS "roomType", title, description, capacity, status,
                 guest_entry_open AS "guestEntryOpen", chat_enabled AS "chatEnabled",
                 scheduled_start_at AS "scheduledStartAt", created_at AS "createdAt"`,
      [req.user.sub, roomType, title, description || null, capacity]
    );
    const room = result.rows[0];
    await pool.query(
      "INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, 'room_created', $3::jsonb)",
      [room.id, req.user.sub, JSON.stringify({ roomType, capacity })]
    );
    res.status(201).json({ success: true, message: "اتاق آماده شد. برای پخش زنده باید اتصال LiveKit فعال شود.", room });
  } catch (error) {
    if (error.code === "23505") return res.status(409).json({ success: false, message: "در حال حاضر یک اتاق باز داری. ابتدا آن را پایان بده." });
    console.error("Creator room creation failed:", error.message);
    res.status(503).json({ success: false, message: "ساخت اتاق انجام نشد. جداول مرحله اتاق‌ها و نقش بلاگر را بررسی کن." });
  }
});
app.post("/api/creator/rooms/:roomId/end", authenticate, requireBlogger, creatorRoomWriteLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const result = await pool.query(
      `UPDATE creator_live_rooms
       SET status = 'ended', ended_at = NOW(), guest_entry_open = FALSE, updated_at = NOW()
       WHERE id = $1 AND creator_user_id = $2 AND status IN ('scheduled', 'live', 'paused')
       RETURNING id, status, ended_at AS "endedAt"`,
      [roomId, req.user.sub]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, message: "اتاق باز متعلق به حساب تو پیدا نشد." });
    await pool.query(
      "INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, 'room_ended', '{}'::jsonb)",
      [roomId, req.user.sub]
    );
    if (process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET) {
      const { RoomServiceClient } = await import("livekit-server-sdk");
      const service = new RoomServiceClient(liveKitHttpUrl(), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
      await service.deleteRoom("vy_" + roomId.replace(/-/g, "")).catch(error => console.error("Ended LiveKit room cleanup failed:", error.message));
    }
    res.json({ success: true, message: "اتاق پایان یافت.", room: result.rows[0] });
  } catch (error) {
    console.error("Creator room end failed:", error.message);
    res.status(503).json({ success: false, message: "پایان‌دادن به اتاق ممکن نشد." });
  }
});




app.get("/api/creator/rooms/:roomId/assistant", authenticate, requireBlogger, creatorRoomReadLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const result = await pool.query(
      `SELECT a.id, a.assistant_user_id AS "assistantUserId",
              u.username, u.display_name AS "displayName",
              a.can_mute_guests AS "canMuteGuests",
              a.can_invite_to_stage AS "canInviteToStage",
              a.can_manage_speech_requests AS "canManageSpeechRequests",
              a.can_restrict_chat AS "canRestrictChat",
              a.can_manage_during_host_absence AS "canManageDuringHostAbsence"
       FROM creator_live_room_assistants a
       JOIN creator_live_rooms r ON r.id = a.room_id
       JOIN users u ON u.id = a.assistant_user_id
       WHERE a.room_id = $1 AND r.creator_user_id = $2 LIMIT 1`,
      [roomId, req.user.sub]
    );
    res.json({ success: true, assistant: result.rows[0] || null });
  } catch (error) {
    console.error("Creator assistant lookup failed:", error.message);
    res.status(503).json({ success: false, message: "اطلاعات مدیر کمکی دریافت نشد." });
  }
});
app.put("/api/creator/rooms/:roomId/assistant", authenticate, requireBlogger, creatorRoomWriteLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const username = String(req.body && req.body.username || "").trim();
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  if (!/^@[A-Za-z0-9_]{4,31}$/.test(username)) return res.status(400).json({ success: false, message: "نام کاربری مدیر کمکی معتبر نیست." });
  const permissionKeys = [
    "canMuteGuests", "canInviteToStage", "canManageSpeechRequests",
    "canRestrictChat", "canManageDuringHostAbsence"
  ];
  for (const key of permissionKeys) {
    if (req.body && req.body[key] !== undefined && typeof req.body[key] !== "boolean") {
      return res.status(400).json({ success: false, message: "یکی از تنظیمات دسترسی معتبر نیست." });
    }
  }
  try {
    const room = await pool.query(
      "SELECT id FROM creator_live_rooms WHERE id = $1 AND creator_user_id = $2 AND status IN ('scheduled', 'live', 'paused') LIMIT 1",
      [roomId, req.user.sub]
    );
    if (!room.rowCount) return res.status(404).json({ success: false, message: "اتاق باز متعلق به این حساب پیدا نشد." });
    const target = await pool.query(
      `SELECT u.id, u.username, u.display_name
       FROM users u
       JOIN user_roles r ON r.user_id = u.id AND r.role = 'guest' AND r.status = 'active'
       WHERE LOWER(u.username) = LOWER($1) AND u.account_status = 'active'
       LIMIT 1`,
      [username]
    );
    if (!target.rowCount) return res.status(404).json({ success: false, message: "حساب مهمان ثبت‌نام‌شده‌ای با این نام کاربری پیدا نشد." });
    if (String(target.rows[0].id) === String(req.user.sub)) return res.status(400).json({ success: false, message: "نمی‌توانی خودت را مدیر کمکی اتاقت انتخاب کنی." });
    const p = Object.fromEntries(permissionKeys.map(key => [key, Boolean(req.body && req.body[key])]));
    const saved = await pool.query(
      `INSERT INTO creator_live_room_assistants
        (room_id, assistant_user_id, can_mute_guests, can_invite_to_stage,
         can_manage_speech_requests, can_restrict_chat, can_manage_during_host_absence)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (room_id) DO UPDATE SET
         assistant_user_id = EXCLUDED.assistant_user_id,
         can_mute_guests = EXCLUDED.can_mute_guests,
         can_invite_to_stage = EXCLUDED.can_invite_to_stage,
         can_manage_speech_requests = EXCLUDED.can_manage_speech_requests,
         can_restrict_chat = EXCLUDED.can_restrict_chat,
         can_manage_during_host_absence = EXCLUDED.can_manage_during_host_absence,
         appointed_at = NOW()
       RETURNING id, assistant_user_id AS "assistantUserId",
         can_mute_guests AS "canMuteGuests",
         can_invite_to_stage AS "canInviteToStage",
         can_manage_speech_requests AS "canManageSpeechRequests",
         can_restrict_chat AS "canRestrictChat",
         can_manage_during_host_absence AS "canManageDuringHostAbsence"`,
      [roomId, target.rows[0].id, p.canMuteGuests, p.canInviteToStage, p.canManageSpeechRequests, p.canRestrictChat, p.canManageDuringHostAbsence]
    );
    await pool.query(
      "INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, 'assistant_appointed', $3::jsonb)",
      [roomId, req.user.sub, JSON.stringify({ assistantUserId: target.rows[0].id, permissions: p })]
    );
    res.json({ success: true, message: "مدیر کمکی اتاق تنظیم شد.", assistant: { ...saved.rows[0], username: target.rows[0].username, displayName: target.rows[0].display_name } });
  } catch (error) {
    console.error("Creator assistant assignment failed:", error.message);
    res.status(503).json({ success: false, message: "تنظیم مدیر کمکی انجام نشد." });
  }
});
app.delete("/api/creator/rooms/:roomId/assistant", authenticate, requireBlogger, creatorRoomWriteLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const removed = await pool.query(
      `DELETE FROM creator_live_room_assistants a
       USING creator_live_rooms r
       WHERE a.room_id = r.id AND a.room_id = $1 AND r.creator_user_id = $2
       RETURNING a.assistant_user_id AS "assistantUserId"`,
      [roomId, req.user.sub]
    );
    if (!removed.rowCount) return res.status(404).json({ success: false, message: "مدیر کمکی فعالی برای این اتاق ثبت نشده است." });
    await pool.query(
      "INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, 'assistant_removed', $3::jsonb)",
      [roomId, req.user.sub, JSON.stringify({ assistantUserId: removed.rows[0].assistantUserId })]
    );
    res.json({ success: true, message: "مدیر کمکی از اتاق برداشته شد." });
  } catch (error) {
    console.error("Creator assistant removal failed:", error.message);
    res.status(503).json({ success: false, message: "حذف مدیر کمکی انجام نشد." });
  }
});

const hostPresenceLimit = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false });
app.post("/api/creator/rooms/:roomId/heartbeat", authenticate, requireBlogger, hostPresenceLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)) {
    return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  }
  try {
    const result = await pool.query(
      `UPDATE creator_live_rooms
       SET host_last_seen_at = NOW(),
           host_disconnected_at = NULL,
           host_return_deadline = NULL,
           updated_at = NOW()
       WHERE id = $1 AND creator_user_id = $2
         AND status IN ('scheduled', 'live')
         AND (host_return_deadline IS NULL OR host_return_deadline > NOW())
       RETURNING id, status`,
      [roomId, req.user.sub]
    );
    if (!result.rowCount) return res.status(409).json({ success: false, message: "مهلت بازگشت به پایان رسیده یا اتاق دیگر فعال نیست." });
    res.json({ success: true, room: result.rows[0] });
  } catch (error) {
    console.error("Creator room heartbeat failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت حضور برگزارکننده ممکن نشد." });
  }
});
app.post("/api/creator/rooms/:roomId/disconnect", authenticate, requireBlogger, hostPresenceLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  const identity = String(req.body && req.body.identity || "");
  const expectedPrefix = "blogger_" + String(req.user.sub) + "_";
  if (identity && (!identity.startsWith(expectedPrefix) || identity.length > 180)) {
    return res.status(400).json({ success: false, message: "شناسه اتصال برگزارکننده معتبر نیست." });
  }
  try {
    if (identity && process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET) {
      try {
        const { RoomServiceClient } = await import("livekit-server-sdk");
        const service = new RoomServiceClient(liveKitHttpUrl(), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
        const participants = await service.listParticipants("vy_" + roomId.replace(/-/g, ""));
        const anotherHostIsConnected = participants.some(participant =>
          participant.identity !== identity && participant.identity.startsWith(expectedPrefix)
        );
        if (anotherHostIsConnected) {
          await pool.query(
            "UPDATE creator_live_rooms SET host_last_seen_at = NOW(), host_disconnected_at = NULL, host_return_deadline = NULL, updated_at = NOW() WHERE id = $1 AND creator_user_id = $2 AND status = 'live'",
            [roomId, req.user.sub]
          );
          return res.json({ success: true, stillConnectedOnAnotherDevice: true, message: "برگزارکننده از دستگاه دیگری همچنان متصل است." });
        }
      } catch (presenceError) {
        console.warn("Could not verify other host devices before disconnect:", presenceError.message);
      }
    }
    const result = await pool.query(
      "UPDATE creator_live_rooms SET host_disconnected_at = COALESCE(host_disconnected_at, NOW()), host_return_deadline = COALESCE(host_return_deadline, NOW() + INTERVAL '5 minutes'), updated_at = NOW() WHERE id = $1 AND creator_user_id = $2 AND status = 'live' RETURNING host_return_deadline AS \"hostReturnDeadline\"",
      [roomId, req.user.sub]
    );
    if (!result.rowCount) return res.status(409).json({ success: false, message: "اتاق زنده‌ای برای ثبت خروج پیدا نشد." });
    res.json({ success: true, message: "مهلت پنج‌دقیقه‌ای بازگشت ثبت شد.", ...result.rows[0] });
  } catch (error) {
    console.error("Creator room disconnect failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت خروج برگزارکننده ممکن نشد." });
  }
});

const liveKitTokenLimit = rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false });
app.post("/api/creator/rooms/:roomId/livekit-token", authenticate, requireBlogger, liveKitTokenLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)) {
    return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  }
  const liveKitUrl = String(process.env.LIVEKIT_URL || "").trim();
  const liveKitKey = String(process.env.LIVEKIT_API_KEY || "").trim();
  const liveKitSecret = String(process.env.LIVEKIT_API_SECRET || "").trim();
  if (!liveKitUrl || !liveKitKey || !liveKitSecret) {
    return res.status(503).json({ success: false, code: "LIVEKIT_NOT_CONFIGURED", message: "اتصال سرویس صوتی و تصویری هنوز روی سرور تنظیم نشده است." });
  }
  try {
    const found = await pool.query(
      "SELECT id, room_type, title, capacity, status, host_return_deadline FROM creator_live_rooms WHERE id = $1 AND creator_user_id = $2 AND (host_return_deadline IS NULL OR host_return_deadline > NOW()) LIMIT 1",
      [roomId, req.user.sub]
    );
    const room = found.rows[0];
    if (!room) return res.status(404).json({ success: false, message: "اتاق متعلق به این حساب پیدا نشد." });
    if (!["scheduled", "live"].includes(room.status)) return res.status(409).json({ success: false, message: "این اتاق فعال نیست." });
    const { AccessToken, RoomServiceClient, TrackSource } = await import("livekit-server-sdk");
    const roomName = "vy_" + String(room.id).replace(/-/g, "");
    const liveKitApiUrl = liveKitUrl.replace(/^wss:/i, "https:").replace(/^ws:/i, "http:");
    const roomService = new RoomServiceClient(liveKitApiUrl, liveKitKey, liveKitSecret);
    let liveRooms = await roomService.listRooms([roomName]);
    if (!liveRooms.some(item => item.name === roomName)) {
      try {
        await roomService.createRoom({ name: roomName, maxParticipants: room.capacity, emptyTimeout: 300 });
      } catch (createError) {
        liveRooms = await roomService.listRooms([roomName]);
        if (!liveRooms.some(item => item.name === roomName)) throw createError;
      }
    }
    await pool.query(
      "UPDATE creator_live_rooms SET status = 'live', started_at = COALESCE(started_at, NOW()), host_last_seen_at = NOW(), host_disconnected_at = NULL, host_return_deadline = NULL, updated_at = NOW() WHERE id = $1 AND creator_user_id = $2 AND status IN ('scheduled', 'live')",
      [roomId, req.user.sub]
    );
    const hostIdentity = "blogger_" + String(req.user.sub) + "_" + crypto.randomUUID();
    const access = new AccessToken(liveKitKey, liveKitSecret, {
      identity: hostIdentity,
      name: String(req.user.displayName || "Blogger").slice(0, 64),
      ttl: "2h"
    });
    access.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishSources: room.room_type === "audio"
        ? [TrackSource.MICROPHONE]
        : [TrackSource.MICROPHONE, TrackSource.CAMERA, TrackSource.SCREEN_SHARE],
      canPublishData: true
    });
    const token = await access.toJwt();
    res.json({
      success: true,
      serverUrl: liveKitUrl,
      token,
      identity: hostIdentity,
      room: { id: room.id, title: room.title, roomType: room.room_type, capacity: room.capacity }
    });
  } catch (error) {
    console.error("LiveKit host token failed:", error.message);
    res.status(503).json({ success: false, message: "آماده‌سازی اتاق زنده انجام نشد. تنظیمات سرویس و دسترسی سرور را بررسی کن." });
  }
});


const guestRoomLimit = rateLimit({ windowMs: 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false });
function requireGuest(req, res, next) {
  if (!req.user || req.user.role !== "guest" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(req.user.sub || "")) ||
      !/^\d+$/.test(String(req.user.accountId || ""))) {
    return res.status(403).json({ success: false, message: "برای ورود به اتاق باید با حساب مهمان ثبت‌نام‌شده وارد شده باشی." });
  }
  next();
}

app.post("/api/assistant/rooms/:roomId/livekit-token", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  const liveKitUrl = String(process.env.LIVEKIT_URL || "").trim();
  const liveKitKey = String(process.env.LIVEKIT_API_KEY || "").trim();
  const liveKitSecret = String(process.env.LIVEKIT_API_SECRET || "").trim();
  if (!liveKitUrl || !liveKitKey || !liveKitSecret) return res.status(503).json({ success: false, message: "سرویس اتاق زنده تنظیم نشده است." });
  try {
    const found = await pool.query(
      "SELECT r.id, r.room_type, r.title, r.capacity, r.status, r.chat_enabled, r.paused_message, (r.host_return_deadline IS NOT NULL AND r.host_return_deadline > NOW()) AS host_away, a.can_mute_guests, a.can_invite_to_stage, a.can_manage_speech_requests, a.can_restrict_chat, a.can_manage_during_host_absence FROM creator_live_rooms r JOIN creator_live_room_assistants a ON a.room_id = r.id WHERE r.id = $1 AND a.assistant_user_id = $2 AND r.status = 'live' AND (r.host_return_deadline IS NULL OR r.host_return_deadline > NOW()) LIMIT 1",
      [roomId, req.user.accountId]
    );
    const room = found.rows[0];
    if (!room) return res.status(404).json({ success: false, message: "اتاق فعال یا انتصاب مدیر کمکی برای این حساب پیدا نشد." });
    if (room.host_away && !room.can_manage_during_host_absence) return res.status(403).json({ success: false, message: "وبلاگر خارج از اتاق است و اجازه مدیریت در زمان غیبت برای تو فعال نیست." });
    const { AccessToken, TrackSource } = await import("livekit-server-sdk");
    const roomName = "vy_" + String(room.id).replace(/-/g, "");
    const canSpeak = Boolean(room.can_invite_to_stage || room.can_manage_speech_requests);
    const access = new AccessToken(liveKitKey, liveKitSecret, {
      identity: "assistant_" + String(req.user.accountId) + "_" + crypto.randomUUID(),
      name: String(req.user.displayName || "مدیر کمکی").slice(0, 64),
      ttl: "2h"
    });
    access.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: canSpeak,
      canSubscribe: true,
      canPublishSources: canSpeak ? [TrackSource.MICROPHONE] : [],
      canPublishData: true
    });
    const token = await access.toJwt();
    await pool.query(
      "INSERT INTO creator_live_room_participants (room_id, user_id, participant_role, stage_status, microphone_allowed, microphone_enabled, camera_allowed, camera_enabled, joined_at, left_at, last_seen_at) VALUES ($1, $2, 'assistant', 'audience', $3, FALSE, FALSE, FALSE, NOW(), NULL, NOW()) ON CONFLICT (room_id, user_id) DO UPDATE SET participant_role = 'assistant', microphone_allowed = EXCLUDED.microphone_allowed, left_at = NULL, last_seen_at = NOW()",
      [roomId, req.user.accountId, canSpeak]
    );
    res.json({
      success: true, serverUrl: liveKitUrl, token,
      room: { id: room.id, title: room.title, roomType: room.room_type, capacity: room.capacity, chatEnabled: room.chat_enabled, pausedMessage: room.paused_message },
      permissions: { canSpeak, canMuteGuests: room.can_mute_guests, canInviteToStage: room.can_invite_to_stage, canManageSpeechRequests: room.can_manage_speech_requests, canRestrictChat: room.can_restrict_chat, canManageDuringHostAbsence: room.can_manage_during_host_absence }
    });
  } catch (error) {
    console.error("Assistant LiveKit token failed:", error.message);
    res.status(503).json({ success: false, message: "ورود مدیر کمکی به اتاق ممکن نشد." });
  }
});

app.get("/api/assistant/rooms/:roomId/participants", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const access = await pool.query("SELECT a.id FROM creator_live_room_assistants a JOIN creator_live_rooms r ON r.id = a.room_id WHERE a.room_id = $1 AND a.assistant_user_id = $2 AND r.status = 'live' AND (r.host_return_deadline IS NULL OR r.host_return_deadline > NOW()) LIMIT 1", [roomId, req.user.accountId]);
    if (!access.rowCount) return res.status(403).json({ success: false, message: "دسترسی مدیر کمکی به این اتاق فعال نیست." });
    const result = await pool.query("SELECT DISTINCT ON (p.account_id) p.account_id AS \"accountId\", u.username, u.display_name AS \"displayName\", rp.microphone_allowed AS \"microphoneAllowed\", rp.camera_allowed AS \"cameraAllowed\", rp.stage_status AS \"stageStatus\" FROM creator_live_guest_participants p JOIN users u ON u.id = p.account_id LEFT JOIN creator_live_room_participants rp ON rp.room_id = p.room_id AND rp.user_id = p.account_id WHERE p.room_id = $1 AND p.account_id IS NOT NULL AND p.left_at IS NULL AND p.last_seen_at > NOW() - INTERVAL '60 seconds' ORDER BY p.account_id, p.last_seen_at DESC", [roomId]);
    res.json({ success: true, participants: result.rows });
  } catch (error) {
    console.error("Assistant participants list failed:", error.message);
    res.status(503).json({ success: false, message: "فهرست مهمان‌ها دریافت نشد." });
  }
});
app.post("/api/assistant/rooms/:roomId/participants/:accountId/mute", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const targetId = String(req.params.accountId || "");
  if (!validRoomId(roomId) || !/^\d+$/.test(targetId)) return res.status(400).json({ success: false, message: "شناسه اتاق یا مهمان معتبر نیست." });
  if (targetId === String(req.user.accountId)) return res.status(400).json({ success: false, message: "نمی‌توانی میکروفون خودت را از پنل مهمان محدود کنی." });
  try {
    const access = await pool.query("SELECT r.room_type, a.can_mute_guests, a.can_manage_during_host_absence FROM creator_live_rooms r JOIN creator_live_room_assistants a ON a.room_id = r.id WHERE r.id = $1 AND a.assistant_user_id = $2 AND r.status = 'live' AND (r.host_return_deadline IS NULL OR r.host_return_deadline > NOW()) AND (r.host_return_deadline IS NULL OR a.can_manage_during_host_absence = TRUE) LIMIT 1", [roomId, req.user.accountId]);
    if (!access.rowCount || !access.rows[0].can_mute_guests) return res.status(403).json({ success: false, message: "اجازه محدودکردن میکروفون مهمان‌ها برایت فعال نیست." });
    const sessions = await pool.query("SELECT gp.guest_id, COALESCE(rp.camera_allowed, FALSE) AS camera_allowed FROM creator_live_guest_participants gp LEFT JOIN creator_live_room_participants rp ON rp.room_id = gp.room_id AND rp.user_id = gp.account_id WHERE gp.room_id = $1 AND gp.account_id = $2 AND gp.left_at IS NULL AND gp.last_seen_at > NOW() - INTERVAL '60 seconds'", [roomId, targetId]);
    if (!sessions.rowCount) return res.status(404).json({ success: false, message: "مهمان در حال حاضر در اتاق نیست." });
    const { RoomServiceClient, TrackSource } = await import("livekit-server-sdk");
    const service = new RoomServiceClient(liveKitHttpUrl(), String(process.env.LIVEKIT_API_KEY), String(process.env.LIVEKIT_API_SECRET));
    for (const session of sessions.rows) {
      const sources = access.rows[0].room_type !== "audio" && session.camera_allowed ? [TrackSource.CAMERA] : [];
      await service.updateParticipant("vy_" + roomId.replace(/-/g, ""), "guest_" + session.guest_id, { permission: { canPublish: sources.length > 0, canSubscribe: true, canPublishData: true, canPublishSources: sources } });
    }
    await pool.query("UPDATE creator_live_room_participants SET microphone_allowed = FALSE, microphone_enabled = FALSE, stage_status = 'audience' WHERE room_id = $1 AND user_id = $2", [roomId, targetId]);
    await pool.query("INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, 'assistant_guest_muted', $3::jsonb)", [roomId, req.user.accountId, JSON.stringify({ guestUserId: targetId })]);
    res.json({ success: true, message: "میکروفون مهمان محدود شد." });
  } catch (error) {
    console.error("Assistant guest mute failed:", error.message);
    res.status(503).json({ success: false, message: "محدودکردن میکروفون مهمان ممکن نشد." });
  }
});
app.post("/api/assistant/rooms/:roomId/participants/:accountId/invite", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const targetId = String(req.params.accountId || "");
  if (!validRoomId(roomId) || !/^\d+$/.test(targetId)) return res.status(400).json({ success: false, message: "شناسه اتاق یا مهمان معتبر نیست." });
  if (targetId === String(req.user.accountId)) return res.status(400).json({ success: false, message: "نمی‌توانی خودت را دعوت کنی." });
  try {
    const access = await pool.query("SELECT r.room_type, a.can_invite_to_stage FROM creator_live_rooms r JOIN creator_live_room_assistants a ON a.room_id = r.id WHERE r.id = $1 AND a.assistant_user_id = $2 AND r.status = 'live' AND (r.host_return_deadline IS NULL OR r.host_return_deadline > NOW()) AND (r.host_return_deadline IS NULL OR a.can_manage_during_host_absence = TRUE) LIMIT 1", [roomId, req.user.accountId]);
    if (!access.rowCount || !access.rows[0].can_invite_to_stage) return res.status(403).json({ success: false, message: "اجازه دعوت مهمان به جایگاه صحبت برایت فعال نیست." });
    const sessions = await pool.query("SELECT gp.guest_id, COALESCE(rp.camera_allowed, FALSE) AS camera_allowed FROM creator_live_guest_participants gp LEFT JOIN creator_live_room_participants rp ON rp.room_id = gp.room_id AND rp.user_id = gp.account_id WHERE gp.room_id = $1 AND gp.account_id = $2 AND gp.left_at IS NULL AND gp.last_seen_at > NOW() - INTERVAL '60 seconds'", [roomId, targetId]);
    if (!sessions.rowCount) return res.status(404).json({ success: false, message: "مهمان در حال حاضر در اتاق نیست." });
    const { RoomServiceClient, TrackSource } = await import("livekit-server-sdk");
    const service = new RoomServiceClient(liveKitHttpUrl(), String(process.env.LIVEKIT_API_KEY), String(process.env.LIVEKIT_API_SECRET));
    for (const session of sessions.rows) {
      const sources = [
        TrackSource.MICROPHONE,
        ...(access.rows[0].room_type !== "audio" && session.camera_allowed ? [TrackSource.CAMERA] : [])
      ];
      await service.updateParticipant("vy_" + roomId.replace(/-/g, ""), "guest_" + session.guest_id, { permission: { canPublish: true, canSubscribe: true, canPublishData: true, canPublishSources: sources } });
    }
    await pool.query("UPDATE creator_live_room_participants SET microphone_allowed = TRUE, stage_status = 'invited' WHERE room_id = $1 AND user_id = $2", [roomId, targetId]);
    await pool.query("UPDATE creator_live_stage_requests SET status = 'accepted', handled_at = NOW(), handled_by = $2 WHERE room_id = $1 AND user_id = $3 AND status = 'pending'", [roomId, req.user.accountId, targetId]);
    await pool.query("INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, 'assistant_guest_invited', $3::jsonb)", [roomId, req.user.accountId, JSON.stringify({ guestUserId: targetId })]);
    res.json({ success: true, message: "مهمان به جایگاه صحبت دعوت شد." });
  } catch (error) {
    console.error("Assistant guest invite failed:", error.message);
    res.status(503).json({ success: false, message: "دعوت مهمان به صحبت ممکن نشد." });
  }
});

app.post("/api/assistant/rooms/:roomId/heartbeat", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const result = await pool.query(
      "UPDATE creator_live_room_participants p SET last_seen_at = NOW() FROM creator_live_room_assistants a JOIN creator_live_rooms r ON r.id = a.room_id WHERE p.room_id = r.id AND p.user_id = a.assistant_user_id AND r.id = $1 AND a.assistant_user_id = $2 AND r.status = 'live' AND (r.host_return_deadline IS NULL OR r.host_return_deadline > NOW()) RETURNING p.id",
      [roomId, req.user.accountId]
    );
    if (!result.rowCount) return res.status(409).json({ success: false, message: "دسترسی مدیر کمکی به این اتاق پایان یافته است." });
    res.json({ success: true });
  } catch (error) {
    console.error("Assistant room heartbeat failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت حضور مدیر کمکی ممکن نشد." });
  }
});
app.post("/api/assistant/rooms/:roomId/leave", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    await pool.query("UPDATE creator_live_room_participants SET left_at = NOW(), microphone_enabled = FALSE, last_seen_at = NOW() WHERE room_id = $1 AND user_id = $2 AND participant_role = 'assistant'", [roomId, req.user.accountId]);
    res.json({ success: true });
  } catch (error) {
    console.error("Assistant room leave failed:", error.message);
    res.status(503).json({ success: false, message: "خروج مدیر کمکی ثبت نشد." });
  }
});

app.get("/api/challenges", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.id, c.public_id AS "publicId", c.title, c.description, c.category,
              c.challenge_type AS "challengeType", c.difficulty,
              c.starts_at AS "startsAt", c.ends_at AS "endsAt",
              (SELECT COUNT(*)::int FROM challenge_questions q WHERE q.challenge_id = c.id) AS "questionCount",
              (SELECT COUNT(*)::int FROM challenge_participants p WHERE p.challenge_id = c.id AND p.status IN ('joined','submitted')) AS "participantCount",
              EXISTS (SELECT 1 FROM challenge_participants p WHERE p.challenge_id = c.id AND p.user_id = $1 AND p.status <> 'withdrawn') AS "isJoined",
              (SELECT p.status FROM challenge_participants p WHERE p.challenge_id = c.id AND p.user_id = $1 LIMIT 1) AS "participationStatus"
       FROM challenges c
       WHERE c.status IN ('published','active')
         AND (c.starts_at IS NULL OR c.starts_at <= NOW())
         AND (c.ends_at IS NULL OR c.ends_at > NOW())
       ORDER BY c.starts_at NULLS FIRST, c.published_at DESC NULLS LAST, c.created_at DESC
       LIMIT 100`,
      [req.user.accountId]
    );
    const teams = await pool.query(
      `SELECT t.id, t.challenge_id AS "challengeId", t.team_name AS "teamName",
              COUNT(m.id)::int AS "memberCount"
       FROM challenge_teams t
       LEFT JOIN challenge_team_members m ON m.team_id = t.id
       JOIN challenges c ON c.id = t.challenge_id
       WHERE c.status IN ('published','active')
         AND c.challenge_type = 'team'
         AND (c.starts_at IS NULL OR c.starts_at <= NOW())
         AND (c.ends_at IS NULL OR c.ends_at > NOW())
       GROUP BY t.id
       ORDER BY t.created_at ASC`
    );
    res.json({ success: true, challenges: result.rows, teams: teams.rows });
  } catch (error) {
    console.error("Guest challenge list failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت چالش‌ها ممکن نشد." });
  }
});

app.post("/api/challenges/:challengeId/join", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const challengeId = String(req.params.challengeId || "");
  const teamId = req.body && req.body.teamId != null ? String(req.body.teamId) : "";
  if (!/^\d+$/.test(challengeId) || !Number.isSafeInteger(Number(challengeId))) {
    return res.status(400).json({ success: false, message: "شناسه چالش معتبر نیست." });
  }
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const challenge = await client.query(
      "SELECT id, challenge_type AS \"challengeType\" FROM challenges WHERE id = $1 AND status IN ('published','active') AND (starts_at IS NULL OR starts_at <= NOW()) AND (ends_at IS NULL OR ends_at > NOW()) FOR UPDATE",
      [challengeId]
    );
    if (!challenge.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "این چالش در حال حاضر برای شرکت‌کردن فعال نیست." });
    }
    const challengeType = challenge.rows[0].challengeType;
    if (challengeType === "team") {
      if (!/^\d+$/.test(teamId)) {
        await client.query("ROLLBACK");
        return res.status(400).json({ success: false, message: "برای ورود به چالش گروهی، یک گروه را انتخاب کن." });
      }
      const team = await client.query("SELECT id FROM challenge_teams WHERE id = $1 AND challenge_id = $2 FOR UPDATE", [teamId, challengeId]);
      if (!team.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ success: false, message: "گروه انتخاب‌شده برای این چالش پیدا نشد." });
      }
      await client.query(
        "INSERT INTO challenge_team_members (team_id, user_id) VALUES ($1, $2) ON CONFLICT (team_id, user_id) DO NOTHING",
        [teamId, req.user.accountId]
      );
    } else if (teamId) {
      await client.query("ROLLBACK");
      return res.status(400).json({ success: false, message: "این چالش انفرادی است و گروه نمی‌خواهد." });
    }
    await client.query(
      `INSERT INTO challenge_participants (challenge_id, user_id, team_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (challenge_id, user_id)
       DO UPDATE SET team_id = EXCLUDED.team_id,
                     status = CASE WHEN challenge_participants.status = 'withdrawn' THEN 'joined' ELSE challenge_participants.status END`,
      [challengeId, req.user.accountId, teamId || null]
    );
    await client.query("COMMIT");
    res.status(200).json({ success: true, message: "با موفقیت به چالش پیوستی." });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Guest challenge join failed:", error.message);
    res.status(503).json({ success: false, message: "پیوستن به چالش ممکن نشد." });
  } finally {
    if (client) client.release();
  }
});

app.get("/api/challenges/:challengeId", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const challengeId = String(req.params.challengeId || "");
  if (!/^\d+$/.test(challengeId) || !Number.isSafeInteger(Number(challengeId))) {
    return res.status(400).json({ success: false, message: "شناسه چالش معتبر نیست." });
  }
  try {
    const participation = await pool.query(
      "SELECT status, team_id AS \"teamId\" FROM challenge_participants WHERE challenge_id = $1 AND user_id = $2 AND status IN ('joined','submitted') LIMIT 1",
      [challengeId, req.user.accountId]
    );
    if (!participation.rowCount) return res.status(403).json({ success: false, message: "ابتدا به این چالش بپیوند." });
    const challenge = await pool.query(
      `SELECT id, title, description, category, challenge_type AS "challengeType",
              difficulty, starts_at AS "startsAt", ends_at AS "endsAt", status
       FROM challenges WHERE id = $1 AND status IN ('published','active')
         AND (starts_at IS NULL OR starts_at <= NOW())
         AND (ends_at IS NULL OR ends_at > NOW()) LIMIT 1`,
      [challengeId]
    );
    if (!challenge.rowCount) return res.status(404).json({ success: false, message: "این چالش دیگر فعال نیست." });
    const questions = await pool.query(
      `SELECT q.id, q.question_text AS "questionText", q.question_type AS "questionType",
              q.display_order AS "displayOrder",
              (SELECT a.selected_option_id FROM challenge_answers a WHERE a.question_id = q.id AND a.user_id = $2 LIMIT 1) AS "selectedOptionId",
              (SELECT a.answer_text FROM challenge_answers a WHERE a.question_id = q.id AND a.user_id = $2 LIMIT 1) AS "answerText"
       FROM challenge_questions q
       WHERE q.challenge_id = $1
       ORDER BY q.display_order ASC, q.id ASC`,
      [challengeId, req.user.accountId]
    );
    const options = await pool.query(
      `SELECT o.id, q.id AS "questionId", o.option_text AS "optionText", o.display_order AS "displayOrder"
       FROM challenge_question_options o
       JOIN challenge_questions q ON q.id = o.question_id
       WHERE q.challenge_id = $1
       ORDER BY q.display_order ASC, o.display_order ASC`,
      [challengeId]
    );
    const grouped = questions.rows.map(question => ({
      ...question,
      options: options.rows.filter(option => String(option.questionId) === String(question.id))
    }));
    res.json({ success: true, challenge: challenge.rows[0], participation: participation.rows[0], questions: grouped });
  } catch (error) {
    console.error("Guest challenge detail failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت محتوای چالش ممکن نشد." });
  }
});

app.post("/api/challenges/:challengeId/answers", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const challengeId = String(req.params.challengeId || "");
  const questionId = String(req.body && req.body.questionId || "");
  const selectedOptionId = req.body && req.body.selectedOptionId != null ? String(req.body.selectedOptionId) : "";
  const answerText = String(req.body && req.body.answerText || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 3000);
  if (!/^\d+$/.test(challengeId) || !/^\d+$/.test(questionId) || !Number.isSafeInteger(Number(challengeId)) || !Number.isSafeInteger(Number(questionId))) {
    return res.status(400).json({ success: false, message: "شناسه چالش یا پرسش معتبر نیست." });
  }
  try {
    const participant = await pool.query(
      "SELECT status FROM challenge_participants WHERE challenge_id = $1 AND user_id = $2 LIMIT 1",
      [challengeId, req.user.accountId]
    );
    if (!participant.rowCount || participant.rows[0].status !== "joined") return res.status(403).json({ success: false, message: "امکان ثبت پاسخ برای این چالش وجود ندارد." });
    const challenge = await pool.query(
      "SELECT id FROM challenges WHERE id = $1 AND status IN ('published','active') AND (starts_at IS NULL OR starts_at <= NOW()) AND (ends_at IS NULL OR ends_at > NOW()) LIMIT 1",
      [challengeId]
    );
    if (!challenge.rowCount) return res.status(409).json({ success: false, message: "زمان پاسخ‌گویی به این چالش فعال نیست." });
    const question = await pool.query("SELECT id, question_type AS \"questionType\" FROM challenge_questions WHERE id = $1 AND challenge_id = $2 LIMIT 1", [questionId, challengeId]);
    if (!question.rowCount) return res.status(404).json({ success: false, message: "پرسش متعلق به این چالش نیست." });
    let optionId = null, textAnswer = null;
    if (question.rows[0].questionType === "multiple_choice") {
      if (!/^\d+$/.test(selectedOptionId)) return res.status(400).json({ success: false, message: "یک گزینه را انتخاب کن." });
      const option = await pool.query("SELECT id FROM challenge_question_options WHERE id = $1 AND question_id = $2 LIMIT 1", [selectedOptionId, questionId]);
      if (!option.rowCount) return res.status(400).json({ success: false, message: "گزینه انتخاب‌شده معتبر نیست." });
      optionId = selectedOptionId;
    } else {
      if (answerText.length < 1) return res.status(400).json({ success: false, message: "پاسخت را بنویس." });
      textAnswer = answerText;
    }
    await pool.query(
      `INSERT INTO challenge_answers (challenge_id, question_id, user_id, selected_option_id, answer_text, is_final)
       VALUES ($1, $2, $3, $4, $5, FALSE)
       ON CONFLICT (question_id, user_id)
       DO UPDATE SET selected_option_id = EXCLUDED.selected_option_id,
                     answer_text = EXCLUDED.answer_text,
                     updated_at = NOW()`,
      [challengeId, questionId, req.user.accountId, optionId, textAnswer]
    );
    res.json({ success: true, message: "پاسخت ذخیره شد." });
  } catch (error) {
    console.error("Guest challenge answer failed:", error.message);
    res.status(503).json({ success: false, message: "ذخیره پاسخ ممکن نشد." });
  }
});

app.post("/api/challenges/:challengeId/submit", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const challengeId = String(req.params.challengeId || "");
  if (!/^\d+$/.test(challengeId) || !Number.isSafeInteger(Number(challengeId))) {
    return res.status(400).json({ success: false, message: "شناسه چالش معتبر نیست." });
  }
  try {
    const result = await pool.query(
      `UPDATE challenge_participants p
       SET status = 'submitted', submitted_at = COALESCE(submitted_at, NOW())
       FROM challenges c
       WHERE p.challenge_id = c.id AND p.challenge_id = $1 AND p.user_id = $2
         AND p.status = 'joined' AND c.status IN ('published','active')
         AND (c.ends_at IS NULL OR c.ends_at > NOW())
       RETURNING p.id`,
      [challengeId, req.user.accountId]
    );
    if (!result.rowCount) return res.status(409).json({ success: false, message: "امکان تحویل پاسخ‌ها در حال حاضر وجود ندارد." });
    await pool.query("UPDATE challenge_answers SET is_final = TRUE, updated_at = NOW() WHERE challenge_id = $1 AND user_id = $2", [challengeId, req.user.accountId]);
    res.json({ success: true, message: "پاسخ‌ها با موفقیت تحویل داده شدند." });
  } catch (error) {
    console.error("Guest challenge submit failed:", error.message);
    res.status(503).json({ success: false, message: "تحویل پاسخ‌ها ممکن نشد." });
  }
});

app.get("/api/story-rooms", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT g.id, g.session_id AS "sessionId", s.session_code AS "sessionCode",
              s.session_settings->>'title' AS title, g.current_turn AS "currentTurn",
              g.max_players AS "maxPlayers", g.story_status AS status,
              COUNT(p.id) FILTER (WHERE p.player_status IN ('joined','playing'))::int AS "playerCount",
              EXISTS (SELECT 1 FROM mini_game_session_players mine WHERE mine.session_id = s.id AND mine.user_id = $1 AND mine.player_status IN ('joined','playing','finished')) AS "isJoined"
       FROM group_story_rooms g
       JOIN mini_game_sessions s ON s.id = g.session_id
       LEFT JOIN mini_game_session_players p ON p.session_id = s.id
       WHERE g.story_status IN ('open','paused') AND s.status = 'active'
       GROUP BY g.id, s.id
       ORDER BY g.created_at DESC
       LIMIT 60`,
      [req.user.accountId]
    );
    res.json({ success: true, rooms: result.rows });
  } catch (error) {
    console.error("Group story list failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت داستان‌های گروهی ممکن نشد." });
  }
});

app.post("/api/story-rooms", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const title = String(req.body && req.body.title || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 120);
  const maxPlayers = Number(req.body && req.body.maxPlayers || 8);
  const turnLimit = Number(req.body && req.body.turnLimit || 1);
  if (title.length < 3 || !Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 30 || !Number.isInteger(turnLimit) || turnLimit < 1 || turnLimit > 20) {
    return res.status(400).json({ success: false, message: "عنوان، ظرفیت یا تعداد نوبت‌ها معتبر نیست." });
  }
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const code = crypto.randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase();
    const session = await client.query(
      "INSERT INTO mini_game_sessions (session_code, game_key, owner_user_id, mode, difficulty, status, session_settings) VALUES ($1, 'group_story', $2, 'multiplayer', 'medium', 'active', $3::jsonb) RETURNING id",
      [code, req.user.accountId, JSON.stringify({ title })]
    );
    const story = await client.query(
      "INSERT INTO group_story_rooms (session_id, turn_limit, current_turn, max_players, story_status) VALUES ($1, $2, 0, $3, 'open') RETURNING id",
      [session.rows[0].id, turnLimit, maxPlayers]
    );
    await client.query(
      "INSERT INTO mini_game_session_players (session_id, user_id, player_status, joined_at) VALUES ($1, $2, 'joined', NOW()) ON CONFLICT (session_id, user_id) DO NOTHING",
      [session.rows[0].id, req.user.accountId]
    );
    await client.query("COMMIT");
    res.status(201).json({ success: true, roomId: story.rows[0].id, message: "اتاق داستان گروهی ساخته شد." });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Group story creation failed:", error.message);
    res.status(503).json({ success: false, message: "ساخت اتاق داستان گروهی ممکن نشد." });
  } finally {
    if (client) client.release();
  }
});

app.get("/api/story-rooms/:roomId", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!/^\d+$/.test(roomId) || !Number.isSafeInteger(Number(roomId))) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const room = await pool.query(
      `SELECT g.id, g.session_id AS "sessionId", g.turn_limit AS "turnLimit",
              g.current_turn AS "currentTurn", g.max_players AS "maxPlayers",
              g.story_status AS status, s.session_code AS "sessionCode",
              s.session_settings->>'title' AS title, s.owner_user_id AS "ownerUserId",
              u.display_name AS "ownerDisplayName",
              COUNT(p.id) FILTER (WHERE p.player_status IN ('joined','playing'))::int AS "playerCount",
              EXISTS (SELECT 1 FROM mini_game_session_players mine WHERE mine.session_id = s.id AND mine.user_id = $2 AND mine.player_status IN ('joined','playing','finished')) AS "isJoined",
              BOOL_OR(p.user_id = $2 AND p.player_status IN ('joined','playing')) AS "canContribute",
              (SELECT COUNT(*)::int FROM group_story_contributions mine WHERE mine.story_room_id = g.id AND mine.user_id = $2) AS "myContributionCount"
       FROM group_story_rooms g
       JOIN mini_game_sessions s ON s.id = g.session_id
       JOIN users u ON u.id = s.owner_user_id
       LEFT JOIN mini_game_session_players p ON p.session_id = s.id
       WHERE g.id = $1
       GROUP BY g.id, s.id, u.id
       LIMIT 1`,
      [roomId, req.user.accountId]
    );
    if (!room.rowCount) return res.status(404).json({ success: false, message: "اتاق داستان پیدا نشد." });
    const contributions = await pool.query(
      `SELECT c.turn_number AS "turnNumber", c.contribution, c.submitted_at AS "submittedAt",
              u.display_name AS "displayName"
       FROM group_story_contributions c
       JOIN users u ON u.id = c.user_id
       WHERE c.story_room_id = $1
       ORDER BY c.turn_number ASC`,
      [roomId]
    );
    res.json({ success: true, room: room.rows[0], contributions: contributions.rows });
  } catch (error) {
    console.error("Group story detail failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت داستان ممکن نشد." });
  }
});

app.post("/api/story-rooms/:roomId/join", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!/^\d+$/.test(roomId) || !Number.isSafeInteger(Number(roomId))) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const room = await client.query(
      "SELECT g.session_id AS \"sessionId\", g.max_players AS \"maxPlayers\", g.story_status AS status FROM group_story_rooms g WHERE g.id = $1 FOR UPDATE",
      [roomId]
    );
    if (!room.rowCount || room.rows[0].status !== "open") {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "این داستان دیگر برای پیوستن باز نیست." });
    }
    const count = await client.query("SELECT COUNT(*)::int AS count FROM mini_game_session_players WHERE session_id = $1 AND player_status IN ('joined','playing')", [room.rows[0].sessionId]);
    const existing = await client.query("SELECT id FROM mini_game_session_players WHERE session_id = $1 AND user_id = $2 AND player_status IN ('joined','playing')", [room.rows[0].sessionId, req.user.accountId]);
    if (!existing.rowCount && count.rows[0].count >= room.rows[0].maxPlayers) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "ظرفیت این داستان تکمیل است." });
    }
    await client.query(
      "INSERT INTO mini_game_session_players (session_id, user_id, player_status, joined_at) VALUES ($1, $2, 'joined', NOW()) ON CONFLICT (session_id, user_id) DO UPDATE SET player_status = 'joined', joined_at = COALESCE(mini_game_session_players.joined_at, NOW())",
      [room.rows[0].sessionId, req.user.accountId]
    );
    await client.query("COMMIT");
    res.json({ success: true, message: "به داستان گروهی پیوستی." });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Group story join failed:", error.message);
    res.status(503).json({ success: false, message: "پیوستن به داستان ممکن نشد." });
  } finally {
    if (client) client.release();
  }
});

app.post("/api/story-rooms/:roomId/contributions", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const contribution = String(req.body && req.body.contribution || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 1200);
  if (!/^\d+$/.test(roomId) || !Number.isSafeInteger(Number(roomId)) || contribution.length < 1) return res.status(400).json({ success: false, message: "متن داستان یا شناسه اتاق معتبر نیست." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const room = await client.query("SELECT g.session_id AS \"sessionId\", g.current_turn AS \"currentTurn\", g.story_status AS status FROM group_story_rooms g WHERE g.id = $1 FOR UPDATE", [roomId]);
    if (!room.rowCount || room.rows[0].status !== "open") {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "این داستان در حال حاضر پذیرای ادامه متن نیست." });
    }
    const player = await client.query("SELECT id FROM mini_game_session_players WHERE session_id = $1 AND user_id = $2 AND player_status IN ('joined','playing') LIMIT 1", [room.rows[0].sessionId, req.user.accountId]);
    if (!player.rowCount) {
      await client.query("ROLLBACK");
      return res.status(403).json({ success: false, message: "ابتدا به داستان گروهی بپیوند." });
    }
    const contributed = await client.query("SELECT COUNT(*)::int AS count FROM group_story_contributions WHERE story_room_id = $1 AND user_id = $2", [roomId, req.user.accountId]);
    const turnLimit = await client.query("SELECT turn_limit AS value FROM group_story_rooms WHERE id = $1", [roomId]);
    if (contributed.rows[0].count >= Number(turnLimit.rows[0].value)) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "تعداد نوبت‌های داستانی تو به پایان رسیده است." });
    }
    const nextTurn = Number(room.rows[0].currentTurn) + 1;
    await client.query(
      "INSERT INTO group_story_contributions (story_room_id, user_id, turn_number, contribution) VALUES ($1, $2, $3, $4)",
      [roomId, req.user.accountId, nextTurn, contribution]
    );
    await client.query("UPDATE group_story_rooms SET current_turn = $2 WHERE id = $1", [roomId, nextTurn]);
    await client.query("COMMIT");
    res.status(201).json({ success: true, message: "بخش داستانت ثبت شد." });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Group story contribution failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت بخش داستان ممکن نشد." });
  } finally {
    if (client) client.release();
  }
});

app.post("/api/story-rooms/:roomId/close", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!/^\d+$/.test(roomId) || !Number.isSafeInteger(Number(roomId))) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const result = await pool.query(
      `UPDATE group_story_rooms g
       SET story_status = 'completed'
       FROM mini_game_sessions s
       WHERE g.id = $1 AND g.session_id = s.id AND s.owner_user_id = $2 AND g.story_status IN ('open','paused')
       RETURNING g.session_id AS "sessionId"`,
      [roomId, req.user.accountId]
    );
    if (!result.rowCount) return res.status(403).json({ success: false, message: "فقط سازنده داستان می‌تواند آن را پایان دهد." });
    await pool.query("UPDATE mini_game_sessions SET status = 'completed', ended_at = NOW() WHERE id = $1", [result.rows[0].sessionId]);
    res.json({ success: true, message: "داستان گروهی پایان یافت." });
  } catch (error) {
    console.error("Group story close failed:", error.message);
    res.status(503).json({ success: false, message: "پایان‌دادن داستان ممکن نشد." });
  }
});

const recreationQuizQuestions = {
  easy: [
    { question: "کدام میوه نماد مشهور شب یلداست؟", options: ["انار", "موز", "نارگیل", "آناناس"], correctIndex: 0 },
    { question: "شب یلدا در نیم‌کره شمالی آغاز کدام فصل است؟", options: ["زمستان", "بهار", "تابستان", "پاییز"], correctIndex: 0 },
    { question: "سراینده شاهنامه کیست؟", options: ["فردوسی", "حافظ", "سعدی", "خیام"], correctIndex: 0 },
    { question: "کدام شاعر با فال یلدا شناخته می‌شود؟", options: ["حافظ", "نیما", "عطار", "باباطاهر"], correctIndex: 0 }
  ],
  medium: [
    { question: "واژه یلدا ریشه در کدام زبان دارد؟", options: ["سریانی", "لاتین", "چینی", "ترکی"], correctIndex: 0 },
    { question: "انقلاب زمستانی در نیم‌کره شمالی معمولاً در کدام ماه میلادی است؟", options: ["دسامبر", "مارس", "ژوئن", "سپتامبر"], correctIndex: 0 },
    { question: "کدام اثر از نظامی گنجوی است؟", options: ["خمسه", "شاهنامه", "بوستان", "مثنوی"], correctIndex: 0 },
    { question: "کدام گزینه از آیین‌های رایج یلداست؟", options: ["قصه‌گویی و شعرخوانی", "خانه‌تکانی نوروز", "سیزده‌به‌در", "آب‌پاشان"], correctIndex: 0 }
  ],
  hard: [
    { question: "عامل اصلی ایجاد فصل‌ها چیست؟", options: ["کجی محور زمین", "تغییر اندازه خورشید", "توقف چرخش زمین", "فاصله ثابت ماه"], correctIndex: 0 },
    { question: "کدام اثر از عطار نیشابوری است؟", options: ["منطق‌الطیر", "هفت‌پیکر", "لیلی و مجنون", "گرشاسپ‌نامه"], correctIndex: 0 },
    { question: "کدام شاعر اثر «حدیقه» را سروده است؟", options: ["سنایی", "فردوسی", "حافظ", "سعدی"], correctIndex: 0 },
    { question: "در کدام ناحیه تفاوت طول روز و شب در طول سال معمولاً کمتر است؟", options: ["استوا", "قطب شمال", "قطب جنوب", "عرض‌های جغرافیایی بالا"], correctIndex: 0 }
  ]
};

async function createRecreationQuizRound(client, roomId, roundNumber, difficulty) {
  const bank = recreationQuizQuestions[difficulty] || recreationQuizQuestions.medium;
  const previous = await client.query(
    "SELECT round_data->>'question' AS question FROM recreation_rounds WHERE room_id = $1",
    [roomId]
  );
  const used = new Set(previous.rows.map(row => row.question));
  const available = bank.filter(item => !used.has(item.question));
  const question = (available.length ? available : bank)[Math.floor(Math.random() * (available.length || bank.length))];
  const shuffledOptions = question.options.map((text, index) => ({ text, correct: index === question.correctIndex }))
    .sort(() => Math.random() - 0.5);
  const roundData = {
    question: question.question,
    options: shuffledOptions.map(option => option.text),
    correctIndex: shuffledOptions.findIndex(option => option.correct)
  };
  return client.query(
    "INSERT INTO recreation_rounds (room_id, round_number, status, started_at, round_data) VALUES ($1, $2, 'active', NOW(), $3::jsonb) RETURNING id",
    [roomId, roundNumber, JSON.stringify(roundData)]
  );
}

app.get("/api/recreation/games", authenticate, requireGuest, guestRoomLimit, async (_req, res) => {
  try {
    const result = await pool.query(
      "SELECT game_key AS \"gameKey\", title, description, min_players AS \"minPlayers\", max_players AS \"maxPlayers\", sort_order AS \"sortOrder\" FROM recreation_catalog WHERE is_enabled = TRUE AND supports_multiplayer = TRUE ORDER BY sort_order, id"
    );
    res.json({ success: true, games: result.rows });
  } catch (error) {
    console.error("Recreation catalog read failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت بازی‌های گروهی ممکن نشد." });
  }
});

app.get("/api/recreation/rooms", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const gameKey = String(req.query.gameKey || "");
  try {
    const result = await pool.query(
      `SELECT r.id, r.title, r.mode, r.difficulty, r.status, r.max_players AS "maxPlayers",
              r.created_at AS "createdAt", c.game_key AS "gameKey",
              c.title AS "gameTitle", c.min_players AS "minPlayers",
              u.display_name AS "ownerDisplayName",
              COUNT(p.id) FILTER (WHERE p.status IN ('joined','ready','playing'))::int AS "playerCount",
              EXISTS (SELECT 1 FROM recreation_room_participants mine WHERE mine.room_id = r.id AND mine.user_id = $1 AND mine.status IN ('joined','ready','playing','finished')) AS "isJoined"
       FROM recreation_game_rooms r
       JOIN recreation_catalog c ON c.id = r.game_id
       JOIN users u ON u.id = r.owner_user_id
       LEFT JOIN recreation_room_participants p ON p.room_id = r.id
       WHERE (r.status IN ('waiting','in_progress')
              OR (r.status = 'completed' AND EXISTS (
                   SELECT 1 FROM recreation_room_participants history
                   WHERE history.room_id = r.id AND history.user_id = $1
                 )))
         AND ($2 = '' OR c.game_key = $2)
       GROUP BY r.id, c.id, u.id
       ORDER BY CASE WHEN r.status = 'in_progress' THEN 0 ELSE 1 END, r.created_at DESC
       LIMIT 60`,
      [req.user.accountId, gameKey]
    );
    res.json({ success: true, rooms: result.rows });
  } catch (error) {
    console.error("Recreation room list failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت اتاق‌های بازی ممکن نشد." });
  }
});

app.post("/api/recreation/rooms", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const gameKey = String(req.body && req.body.gameKey || "");
  const title = String(req.body && req.body.title || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 120);
  const difficulty = String(req.body && req.body.difficulty || "medium");
  const maxPlayers = Number(req.body && req.body.maxPlayers);
  if (!["trivia_duel","group_quiz"].includes(gameKey) || title.length < 3 || !["easy","medium","hard"].includes(difficulty) || !Number.isInteger(maxPlayers)) {
    return res.status(400).json({ success: false, message: "اطلاعات ساخت اتاق بازی معتبر نیست." });
  }
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const catalog = await client.query("SELECT id, game_key, min_players, max_players FROM recreation_catalog WHERE game_key = $1 AND is_enabled = TRUE AND supports_multiplayer = TRUE LIMIT 1", [gameKey]);
    if (!catalog.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "این بازی گروهی در دسترس نیست." });
    }
    const game = catalog.rows[0];
    if (maxPlayers < game.min_players || maxPlayers > game.max_players || (gameKey === "trivia_duel" && maxPlayers !== 2)) {
      await client.query("ROLLBACK");
      return res.status(400).json({ success: false, message: "ظرفیت انتخاب‌شده برای این بازی معتبر نیست." });
    }
    const code = crypto.randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase();
    const room = await client.query(
      "INSERT INTO recreation_game_rooms (room_code, game_id, owner_user_id, title, mode, difficulty, status, max_players, settings) VALUES ($1, $2, $3, $4, $5, $6, 'waiting', $7, $8::jsonb) RETURNING id",
      [code, game.id, req.user.accountId, title, gameKey === "trivia_duel" ? "two_player" : "group", difficulty, maxPlayers, JSON.stringify({ rounds: 5 })]
    );
    await client.query(
      "INSERT INTO recreation_room_participants (room_id, user_id, participant_role, status, joined_at) VALUES ($1, $2, 'owner', 'joined', NOW())",
      [room.rows[0].id, req.user.accountId]
    );
    await client.query("COMMIT");
    res.status(201).json({ success: true, roomId: room.rows[0].id, message: "اتاق بازی ساخته شد." });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Recreation room create failed:", error.message);
    res.status(503).json({ success: false, message: "ساخت اتاق بازی ممکن نشد." });
  } finally {
    if (client) client.release();
  }
});

app.post("/api/recreation/rooms/:roomId/join", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!/^\d+$/.test(roomId) || !Number.isSafeInteger(Number(roomId))) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const room = await client.query("SELECT id, max_players AS \"maxPlayers\", status FROM recreation_game_rooms WHERE id = $1 FOR UPDATE", [roomId]);
    if (!room.rowCount || room.rows[0].status !== "waiting") {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "این اتاق دیگر برای پیوستن باز نیست." });
    }
    const existing = await client.query("SELECT id FROM recreation_room_participants WHERE room_id = $1 AND user_id = $2 AND status IN ('joined','ready','playing') LIMIT 1", [roomId, req.user.accountId]);
    const count = await client.query("SELECT COUNT(*)::int AS count FROM recreation_room_participants WHERE room_id = $1 AND status IN ('joined','ready','playing')", [roomId]);
    if (!existing.rowCount && count.rows[0].count >= room.rows[0].maxPlayers) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "ظرفیت اتاق تکمیل است." });
    }
    await client.query(
      "INSERT INTO recreation_room_participants (room_id, user_id, participant_role, status, joined_at) VALUES ($1, $2, 'player', 'joined', NOW()) ON CONFLICT (room_id, user_id) DO UPDATE SET status = 'joined', left_at = NULL, joined_at = COALESCE(recreation_room_participants.joined_at, NOW())",
      [roomId, req.user.accountId]
    );
    await client.query("COMMIT");
    res.json({ success: true, message: "به اتاق بازی پیوستی." });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Recreation room join failed:", error.message);
    res.status(503).json({ success: false, message: "پیوستن به اتاق بازی ممکن نشد." });
  } finally {
    if (client) client.release();
  }
});

app.post("/api/recreation/rooms/:roomId/start", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!/^\d+$/.test(roomId) || !Number.isSafeInteger(Number(roomId))) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const room = await client.query(
      `SELECT r.id, r.owner_user_id AS "ownerUserId", r.status, r.difficulty,
              c.min_players AS "minPlayers"
       FROM recreation_game_rooms r JOIN recreation_catalog c ON c.id = r.game_id
       WHERE r.id = $1 FOR UPDATE`,
      [roomId]
    );
    if (!room.rowCount || String(room.rows[0].ownerUserId) !== String(req.user.accountId) || room.rows[0].status !== "waiting") {
      await client.query("ROLLBACK");
      return res.status(403).json({ success: false, message: "فقط سازنده اتاقِ در انتظار می‌تواند بازی را شروع کند." });
    }
    const participants = await client.query("SELECT id FROM recreation_room_participants WHERE room_id = $1 AND status IN ('joined','ready') ORDER BY joined_at ASC", [roomId]);
    if (participants.rowCount < room.rows[0].minPlayers) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "برای شروع، تعداد بازیکنان کافی نیست." });
    }
    await client.query("UPDATE recreation_game_rooms SET status = 'in_progress', started_at = NOW(), updated_at = NOW() WHERE id = $1", [roomId]);
    await client.query("UPDATE recreation_room_participants SET status = 'playing' WHERE room_id = $1 AND status IN ('joined','ready')", [roomId]);
    await createRecreationQuizRound(client, roomId, 1, room.rows[0].difficulty);
    await client.query("COMMIT");
    res.json({ success: true, message: "بازی شروع شد." });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Recreation game start failed:", error.message);
    res.status(503).json({ success: false, message: "شروع بازی ممکن نشد." });
  } finally {
    if (client) client.release();
  }
});

app.get("/api/recreation/rooms/:roomId", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!/^\d+$/.test(roomId) || !Number.isSafeInteger(Number(roomId))) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const room = await pool.query(
      `SELECT r.id, r.title, r.mode, r.difficulty, r.status, r.max_players AS "maxPlayers",
              r.owner_user_id AS "ownerUserId", c.game_key AS "gameKey", c.title AS "gameTitle", c.min_players AS "minPlayers",
              u.display_name AS "ownerDisplayName"
       FROM recreation_game_rooms r
       JOIN recreation_catalog c ON c.id = r.game_id
       JOIN users u ON u.id = r.owner_user_id
       WHERE r.id = $1 LIMIT 1`,
      [roomId]
    );
    if (!room.rowCount) return res.status(404).json({ success: false, message: "اتاق بازی پیدا نشد." });
    const participants = await pool.query(
      `SELECT p.id AS "participantId", p.user_id AS "userId", u.display_name AS "displayName",
              p.participant_role AS role, p.status, COALESCE(p.final_score,0) AS score, p.placement
       FROM recreation_room_participants p JOIN users u ON u.id = p.user_id
       WHERE p.room_id = $1 AND p.status <> 'left'
       ORDER BY p.joined_at ASC`,
      [roomId]
    );
    const isParticipant = participants.rows.some(player => String(player.userId) === String(req.user.accountId));
    const round = isParticipant ? await pool.query(
      "SELECT id, round_number AS \"roundNumber\", status, round_data AS \"roundData\" FROM recreation_rounds WHERE room_id = $1 ORDER BY round_number DESC LIMIT 1",
      [roomId]
    ) : { rowCount: 0, rows: [] };
    let currentRound = null;
    if (round.rowCount) {
      const row = round.rows[0];
      const data = row.roundData || {};
      const answered = await pool.query("SELECT participant_id FROM recreation_round_results WHERE round_id = $1", [row.id]);
      const myParticipant = participants.rows.find(p => String(p.userId) === String(req.user.accountId));
      const myAnswered = Boolean(myParticipant && answered.rows.some(a => String(a.participant_id) === String(myParticipant.participantId)));
      currentRound = {
        id: row.id, roundNumber: row.roundNumber, status: row.status,
        question: data.question, options: data.options,
        correctIndex: row.status === "completed" ? data.correctIndex : null,
        answeredCount: answered.rowCount, myAnswered
      };
    }
    res.json({ success: true, room: room.rows[0], participants: participants.rows, isParticipant, currentRound });
  } catch (error) {
    console.error("Recreation game detail failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت وضعیت بازی ممکن نشد." });
  }
});

app.post("/api/recreation/rooms/:roomId/answer", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const selectedIndex = Number(req.body && req.body.selectedIndex);
  if (!/^\d+$/.test(roomId) || !Number.isSafeInteger(Number(roomId)) || !Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
    return res.status(400).json({ success: false, message: "پاسخ یا شناسه اتاق معتبر نیست." });
  }
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const room = await client.query("SELECT id, status FROM recreation_game_rooms WHERE id = $1 FOR UPDATE", [roomId]);
    if (!room.rowCount || room.rows[0].status !== "in_progress") {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "این بازی در حال حاضر فعال نیست." });
    }
    const round = await client.query("SELECT id, round_number, round_data FROM recreation_rounds WHERE room_id = $1 AND status = 'active' ORDER BY round_number DESC LIMIT 1 FOR UPDATE", [roomId]);
    if (!round.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "پرسش فعالی برای پاسخ‌دادن وجود ندارد." });
    }
    const participant = await client.query("SELECT id FROM recreation_room_participants WHERE room_id = $1 AND user_id = $2 AND status = 'playing' LIMIT 1", [roomId, req.user.accountId]);
    if (!participant.rowCount) {
      await client.query("ROLLBACK");
      return res.status(403).json({ success: false, message: "تو بازیکن فعال این اتاق نیستی." });
    }
    const already = await client.query("SELECT id FROM recreation_round_results WHERE round_id = $1 AND participant_id = $2 LIMIT 1", [round.rows[0].id, participant.rows[0].id]);
    if (already.rowCount) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "پاسخ این مرحله را قبلاً ثبت کرده‌ای." });
    }
    const roundData = round.rows[0].round_data || {};
    const isCorrect = selectedIndex === Number(roundData.correctIndex);
    const points = isCorrect ? 100 : 0;
    await client.query(
      "INSERT INTO recreation_round_results (round_id, participant_id, score, outcome, result_data) VALUES ($1, $2, $3, $4, $5::jsonb)",
      [round.rows[0].id, participant.rows[0].id, points, isCorrect ? "won" : "lost", JSON.stringify({ selectedIndex, isCorrect })]
    );
    await client.query("UPDATE recreation_room_participants SET final_score = COALESCE(final_score,0) + $2 WHERE id = $1", [participant.rows[0].id, points]);
    const counts = await client.query(
      "SELECT COUNT(*) FILTER (WHERE status = 'playing')::int AS players, (SELECT COUNT(*)::int FROM recreation_round_results WHERE round_id = $1) AS answered FROM recreation_room_participants WHERE room_id = $2",
      [round.rows[0].id, roomId]
    );
    let roundCompleted = counts.rows[0].answered >= counts.rows[0].players;
    if (roundCompleted) {
      await client.query("UPDATE recreation_rounds SET status = 'completed', ended_at = NOW() WHERE id = $1", [round.rows[0].id]);
      if (Number(round.rows[0].round_number) < 5) {
        const difficulty = await client.query("SELECT difficulty FROM recreation_game_rooms WHERE id = $1", [roomId]);
        await createRecreationQuizRound(client, roomId, Number(round.rows[0].round_number) + 1, difficulty.rows[0].difficulty);
      } else {
        await client.query("UPDATE recreation_game_rooms SET status = 'completed', ended_at = NOW(), updated_at = NOW() WHERE id = $1", [roomId]);
        await client.query("UPDATE recreation_room_participants SET status = 'finished' WHERE room_id = $1 AND status = 'playing'", [roomId]);
        await client.query(
          `WITH ranked AS (
             SELECT id, ROW_NUMBER() OVER (ORDER BY final_score DESC, joined_at ASC) AS rank
             FROM recreation_room_participants WHERE room_id = $1
           )
           UPDATE recreation_room_participants p SET placement = ranked.rank
           FROM ranked WHERE p.id = ranked.id`,
          [roomId]
        );
      }
    }
    await client.query("COMMIT");
    res.json({ success: true, message: roundCompleted ? "همه پاسخ‌ها ثبت شد؛ مرحله بعد آماده است." : "پاسخت ثبت شد. منتظر بقیه بازیکنان بمان.", roundCompleted });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Recreation answer submit failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت پاسخ بازی ممکن نشد." });
  } finally {
    if (client) client.release();
  }
});

app.post("/api/recreation/rooms/:roomId/leave", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!/^\d+$/.test(roomId) || !Number.isSafeInteger(Number(roomId))) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");
    const room = await client.query(
      `SELECT r.id, r.status, r.owner_user_id AS "ownerUserId", c.min_players AS "minPlayers"
       FROM recreation_game_rooms r
       JOIN recreation_catalog c ON c.id = r.game_id
       WHERE r.id = $1 FOR UPDATE`,
      [roomId]
    );
    if (!room.rowCount || !["waiting","in_progress"].includes(room.rows[0].status)) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "این اتاق دیگر فعال نیست." });
    }
    const participant = await client.query(
      "SELECT id FROM recreation_room_participants WHERE room_id = $1 AND user_id = $2 AND status IN ('joined','ready','playing') LIMIT 1",
      [roomId, req.user.accountId]
    );
    if (!participant.rowCount) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "عضویت فعالی در این اتاق پیدا نشد." });
    }
    const isOwner = String(room.rows[0].ownerUserId) === String(req.user.accountId);
    await client.query(
      "UPDATE recreation_room_participants SET status = 'left', left_at = NOW() WHERE id = $1",
      [participant.rows[0].id]
    );
    const remaining = await client.query(
      "SELECT COUNT(*)::int AS count FROM recreation_room_participants WHERE room_id = $1 AND status IN ('joined','ready','playing')",
      [roomId]
    );
    const shouldCancel = isOwner || remaining.rows[0].count < Number(room.rows[0].minPlayers);
    if (shouldCancel) {
      await client.query("UPDATE recreation_game_rooms SET status = 'cancelled', ended_at = NOW(), updated_at = NOW() WHERE id = $1", [roomId]);
      await client.query("UPDATE recreation_room_participants SET status = 'left', left_at = COALESCE(left_at, NOW()) WHERE room_id = $1 AND status IN ('joined','ready','playing')");
      await client.query("UPDATE recreation_rounds SET status = 'cancelled', ended_at = NOW() WHERE room_id = $1 AND status = 'active'", [roomId]);
    }
    await client.query("COMMIT");
    res.json({
      success: true,
      message: shouldCancel
        ? (isOwner ? "با خروج سازنده، اتاق بازی بسته شد." : "تعداد بازیکنان کافی نماند و مسابقه پایان یافت.")
        : "از اتاق بازی خارج شدی؛ بازی برای بقیه ادامه دارد."
    });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Recreation room leave failed:", error.message);
    res.status(503).json({ success: false, message: "خروج از اتاق بازی ممکن نشد." });
  } finally {
    if (client) client.release();
  }
});

app.get("/api/rooms/live", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT r.id, r.room_type AS "roomType", r.title, r.description,
              r.capacity, r.status, r.chat_enabled AS "chatEnabled",
              r.created_at AS "createdAt", r.ended_at AS "endedAt",
              r.host_disconnected_at AS "hostDisconnectedAt",
              r.host_return_deadline AS "hostReturnDeadline",
              (r.status = 'live' AND r.host_return_deadline IS NOT NULL AND r.host_return_deadline > NOW()) AS "hostAway",
              (r.status = 'live' AND r.guest_entry_open = TRUE AND r.host_return_deadline IS NULL) AS "canJoin",
              u.display_name AS "creatorName",
              EXISTS (SELECT 1 FROM creator_live_room_assistants a WHERE a.room_id = r.id AND a.assistant_user_id = $1) AS "isAssistant",
              EXISTS (SELECT 1 FROM creator_live_room_assistants a WHERE a.room_id = r.id AND a.assistant_user_id = $1 AND r.status = 'live' AND (r.host_return_deadline IS NULL OR r.host_return_deadline > NOW()) AND (r.host_return_deadline IS NULL OR a.can_manage_during_host_absence = TRUE)) AS "canAssistantJoin",
              EXISTS (SELECT 1 FROM creator_live_guest_participants gp WHERE gp.room_id = r.id AND gp.account_id = $1) AS "hasParticipated",
              EXISTS (SELECT 1 FROM creator_live_room_feedback f WHERE f.room_id = r.id AND f.guest_user_id = $1) AS "hasRated"
       FROM creator_live_rooms r
       JOIN users u ON u.id = r.creator_user_id
       WHERE (r.status = 'live' AND (
                r.guest_entry_open = TRUE
                OR (r.host_return_deadline IS NOT NULL AND r.host_return_deadline > NOW())
              ))
          OR r.status IN ('ended', 'cancelled')
       ORDER BY CASE WHEN r.status = 'live' THEN 0 ELSE 1 END,
                r.started_at DESC NULLS LAST, r.ended_at DESC NULLS LAST
       LIMIT 60`,
      [req.user.accountId]
    );
    res.json({ success: true, rooms: result.rows });
  } catch (error) {
    console.error("Live room listing failed:", error.message);
    res.status(503).json({ success: false, message: "فهرست اتاق‌ها فعلاً در دسترس نیست." });
  }
});
app.post("/api/rooms/:roomId/join", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  console.info("Guest room join request received", { roomId, role: req.user && req.user.role });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomId)) {
    return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  }
  const liveKitUrl = String(process.env.LIVEKIT_URL || "").trim();
  const liveKitKey = String(process.env.LIVEKIT_API_KEY || "").trim();
  const liveKitSecret = String(process.env.LIVEKIT_API_SECRET || "").trim();
  if (!liveKitUrl || !liveKitKey || !liveKitSecret) {
    console.error("Guest room join blocked: LiveKit environment variables are missing");
    return res.status(503).json({ success: false, code: "LIVEKIT_NOT_CONFIGURED", message: "سرویس صوتی و تصویری هنوز روی سرور تنظیم نشده است." });
  }
  let client;
  let joinStage = "database_connect";
  try {
    client = await pool.connect();
    joinStage = "database_transaction";
    await client.query("BEGIN");
    joinStage = "find_room";
    const found = await client.query(
      "SELECT id, room_type, title, capacity, status, guest_entry_open FROM creator_live_rooms WHERE id = $1 AND (host_return_deadline IS NULL OR host_return_deadline > NOW()) FOR UPDATE",
      [roomId]
    );
    const room = found.rows[0];
    if (!room || room.status !== "live" || !room.guest_entry_open) {
      await client.query("ROLLBACK");
      return res.status(404).json({ success: false, message: "این اتاق فعال نیست یا ورود مهمان بسته شده است." });
    }
    joinStage = "check_existing_guest";
    const existing = await client.query(
      "SELECT id FROM creator_live_guest_participants WHERE room_id = $1 AND (guest_id = $2 OR account_id = $3) AND ((left_at IS NULL AND last_seen_at > NOW() - INTERVAL '60 seconds') OR seat_reserved_until > NOW()) LIMIT 1",
      [roomId, req.user.sub, req.user.accountId]
    );
    joinStage = "check_room_capacity";
    const count = await client.query(
      `SELECT (
         COUNT(DISTINCT COALESCE(g.account_id::text, g.guest_id::text))
         + 1
         + (
           SELECT COUNT(*)::int
           FROM creator_live_room_participants assistant
           WHERE assistant.room_id = $1
             AND assistant.participant_role = 'assistant'
             AND assistant.left_at IS NULL
             AND assistant.last_seen_at > NOW() - INTERVAL '60 seconds'
         )
       )::int AS count
       FROM creator_live_guest_participants g
       WHERE g.room_id = $1
         AND ((g.left_at IS NULL AND g.last_seen_at > NOW() - INTERVAL '60 seconds') OR g.seat_reserved_until > NOW())`,
      [roomId]
    );
    if (!existing.rowCount && count.rows[0].count >= room.capacity) {
      await client.query("ROLLBACK");
      return res.status(409).json({ success: false, message: "ظرفیت این اتاق تکمیل است." });
    }
    joinStage = "save_guest_participant";
    await client.query(
      `INSERT INTO creator_live_guest_participants (room_id, guest_id, account_id, display_name, joined_at, last_seen_at, left_at, seat_reserved_until)
       VALUES ($1, $2, $3, $4, NOW(), NOW(), NULL, NULL)
       ON CONFLICT (room_id, guest_id) DO UPDATE
       SET account_id = EXCLUDED.account_id, display_name = EXCLUDED.display_name,
           last_seen_at = NOW(), left_at = NULL, seat_reserved_until = NULL`,
      [roomId, req.user.sub, req.user.accountId, cleanDisplayName(req.user.displayName)]
    );
    await client.query(
      "INSERT INTO creator_live_room_participants (room_id, user_id, participant_role, stage_status, microphone_allowed, microphone_enabled, camera_allowed, camera_enabled, joined_at, left_at, last_seen_at) VALUES ($1, $2, 'guest', 'audience', FALSE, FALSE, $3, FALSE, NOW(), NULL, NOW()) ON CONFLICT (room_id, user_id) DO UPDATE SET participant_role = 'guest', joined_at = LEAST(creator_live_room_participants.joined_at, NOW()), left_at = NULL, last_seen_at = NOW()",
      [roomId, req.user.accountId, room.room_type !== "audio"]
    );
    const guestPermissions = await client.query("SELECT microphone_allowed, camera_allowed FROM creator_live_room_participants WHERE room_id = $1 AND user_id = $2 LIMIT 1", [roomId, req.user.accountId]);
    const microphoneAllowed = Boolean(guestPermissions.rows[0] && guestPermissions.rows[0].microphone_allowed);
    const cameraAllowed = Boolean(guestPermissions.rows[0] && guestPermissions.rows[0].camera_allowed);
    joinStage = "commit_guest_participant";
    await client.query("COMMIT");
    joinStage = "load_livekit_sdk";
    const { AccessToken, TrackSource } = await import("livekit-server-sdk");
    joinStage = "create_guest_token";
    const access = new AccessToken(liveKitKey, liveKitSecret, {
      identity: "guest_" + String(req.user.sub),
      name: cleanDisplayName(req.user.displayName),
      ttl: "2h"
    });
    access.addGrant({
      roomJoin: true,
      room: "vy_" + String(room.id).replace(/-/g, ""),
      canPublish: microphoneAllowed || cameraAllowed,
      canSubscribe: true,
      canPublishSources: [
        ...(microphoneAllowed ? [TrackSource.MICROPHONE] : []),
        ...(cameraAllowed && room.room_type !== "audio" ? [TrackSource.CAMERA] : [])
      ],
      canPublishData: true
    });
    joinStage = "sign_guest_token";
    const guestToken = await access.toJwt();
    joinStage = "return_guest_token";
    res.json({
      success: true,
      serverUrl: liveKitUrl,
      token: guestToken,
      room: { id: room.id, title: room.title, roomType: room.room_type, capacity: room.capacity }
    });
  } catch (error) {
    if (client) await client.query("ROLLBACK").catch(() => {});
    console.error("Guest room join failed", { stage: joinStage, name: error && error.name, code: error && error.code, message: error && error.message, stack: error && error.stack });
    res.status(503).json({ success: false, code: "GUEST_ROOM_JOIN_FAILED", stage: joinStage, message: "ورود به اتاق انجام نشد.", diagnostic: "مرحله ناموفق: " + joinStage });
  } finally {
    if (client) client.release();
  }
});

app.get("/api/rooms/:roomId/permissions", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const result = await pool.query("SELECT microphone_allowed AS \"microphoneAllowed\", camera_allowed AS \"cameraAllowed\", chat_restricted AS \"chatRestricted\", stage_status AS \"stageStatus\" FROM creator_live_room_participants WHERE room_id = $1 AND user_id = $2 AND left_at IS NULL AND last_seen_at > NOW() - INTERVAL '60 seconds' LIMIT 1", [roomId, req.user.accountId]);
    if (!result.rowCount) return res.status(404).json({ success: false, message: "عضویت فعال در این اتاق پیدا نشد." });
    res.json({ success: true, permissions: result.rows[0] });
  } catch (error) {
    console.error("Guest room permissions failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت دسترسی‌های اتاق ممکن نشد." });
  }
});
app.post("/api/rooms/:roomId/stage-request", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const participant = await pool.query("SELECT p.id, r.status FROM creator_live_room_participants p JOIN creator_live_rooms r ON r.id = p.room_id WHERE p.room_id = $1 AND p.user_id = $2 AND p.participant_role = 'guest' AND p.left_at IS NULL AND p.last_seen_at > NOW() - INTERVAL '60 seconds' AND r.status = 'live' LIMIT 1", [roomId, req.user.accountId]);
    if (!participant.rowCount) return res.status(403).json({ success: false, message: "برای درخواست صحبت باید ابتدا وارد اتاق شوی." });
    const existing = await pool.query("SELECT id FROM creator_live_stage_requests WHERE room_id = $1 AND user_id = $2 AND status = 'pending' LIMIT 1", [roomId, req.user.accountId]);
    if (existing.rowCount) return res.json({ success: true, message: "درخواست صحبتت از قبل در صف است.", requestId: existing.rows[0].id });
    const result = await pool.query("INSERT INTO creator_live_stage_requests (room_id, user_id, status) VALUES ($1, $2, 'pending') RETURNING id", [roomId, req.user.accountId]);
    await pool.query("UPDATE creator_live_room_participants SET stage_status = 'requested' WHERE room_id = $1 AND user_id = $2", [roomId, req.user.accountId]);
    await pool.query("INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, 'stage_requested', $3::jsonb)", [roomId, req.user.accountId, JSON.stringify({ requestId: result.rows[0].id })]);
    res.status(201).json({ success: true, message: "درخواست صحبتت برای وبلاگر ارسال شد.", requestId: result.rows[0].id });
  } catch (error) {
    console.error("Stage request failed:", error.message);
    res.status(503).json({ success: false, message: "ارسال درخواست صحبت ممکن نشد." });
  }
});
app.get("/api/creator/rooms/:roomId/stage-requests", authenticate, creatorRoomReadLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const room = await pool.query("SELECT r.creator_user_id, r.host_return_deadline, EXISTS (SELECT 1 FROM creator_live_room_assistants a WHERE a.room_id = r.id AND a.assistant_user_id = $2 AND a.can_manage_speech_requests = TRUE AND (r.host_return_deadline IS NULL OR a.can_manage_during_host_absence = TRUE)) AS assistant_allowed FROM creator_live_rooms r WHERE r.id = $1 AND r.status = 'live' AND (r.host_return_deadline IS NULL OR r.host_return_deadline > NOW()) LIMIT 1", [roomId, req.user.role === "blogger" ? req.user.sub : req.user.accountId]);
    if (!room.rowCount) return res.status(404).json({ success: false, message: "اتاق فعال پیدا نشد." });
    const isOwner = req.user.role === "blogger" && String(room.rows[0].creator_user_id) === String(req.user.sub);
    const isAssistant = req.user.role === "guest" && room.rows[0].assistant_allowed;
    if (!isOwner && !isAssistant) return res.status(403).json({ success: false, message: "اجازه مدیریت درخواست‌های صحبت را نداری." });
    const result = await pool.query("SELECT s.id, s.user_id AS \"userId\", s.status, s.requested_at AS \"requestedAt\", u.display_name AS \"displayName\", u.username FROM creator_live_stage_requests s JOIN users u ON u.id = s.user_id WHERE s.room_id = $1 AND s.status = 'pending' ORDER BY s.requested_at ASC LIMIT 50", [roomId]);
    res.json({ success: true, requests: result.rows });
  } catch (error) {
    console.error("Stage request queue failed:", error.message);
    res.status(503).json({ success: false, message: "صف درخواست‌های صحبت دریافت نشد." });
  }
});
app.post("/api/creator/rooms/:roomId/stage-requests/:requestId/decision", authenticate, creatorRoomWriteLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const requestId = String(req.params.requestId || "");
  const decision = String(req.body && req.body.decision || "");
  if (!validRoomId(roomId) || !validRoomId(requestId)) return res.status(400).json({ success: false, message: "شناسه اتاق یا درخواست معتبر نیست." });
  if (!["accepted", "rejected"].includes(decision)) return res.status(400).json({ success: false, message: "تصمیم درخواست معتبر نیست." });
  try {
    const room = await pool.query("SELECT r.creator_user_id, r.room_type, r.host_return_deadline, EXISTS (SELECT 1 FROM creator_live_room_assistants a WHERE a.room_id = r.id AND a.assistant_user_id = $2 AND a.can_manage_speech_requests = TRUE AND (r.host_return_deadline IS NULL OR a.can_manage_during_host_absence = TRUE)) AS assistant_allowed FROM creator_live_rooms r WHERE r.id = $1 AND r.status = 'live' AND (r.host_return_deadline IS NULL OR r.host_return_deadline > NOW()) LIMIT 1", [roomId, req.user.role === "blogger" ? req.user.sub : req.user.accountId]);
    if (!room.rowCount) return res.status(404).json({ success: false, message: "اتاق فعال پیدا نشد." });
    const isOwner = req.user.role === "blogger" && String(room.rows[0].creator_user_id) === String(req.user.sub);
    const isAssistant = req.user.role === "guest" && room.rows[0].assistant_allowed;
    if (!isOwner && !isAssistant) return res.status(403).json({ success: false, message: "اجازه مدیریت درخواست‌های صحبت را نداری." });
    const request = await pool.query("UPDATE creator_live_stage_requests SET status = $3, handled_at = NOW(), handled_by = $4 WHERE id = $1 AND room_id = $2 AND status = 'pending' RETURNING user_id", [requestId, roomId, decision, req.user.role === "blogger" ? req.user.sub : req.user.accountId]);
    if (!request.rowCount) return res.status(404).json({ success: false, message: "درخواست در انتظار بررسی پیدا نشد." });
    const guest = await pool.query("SELECT gp.guest_id, COALESCE(rp.camera_allowed, FALSE) AS camera_allowed FROM creator_live_guest_participants gp LEFT JOIN creator_live_room_participants rp ON rp.room_id = gp.room_id AND rp.user_id = gp.account_id WHERE gp.room_id = $1 AND gp.account_id = $2 AND gp.left_at IS NULL AND gp.last_seen_at > NOW() - INTERVAL '60 seconds' ORDER BY gp.last_seen_at DESC", [roomId, request.rows[0].user_id]);
    if (decision === "accepted") {
      await pool.query("UPDATE creator_live_room_participants SET stage_status = 'invited', microphone_allowed = TRUE WHERE room_id = $1 AND user_id = $2", [roomId, request.rows[0].user_id]);
      if (guest.rowCount) {
        const { RoomServiceClient, TrackSource } = await import("livekit-server-sdk");
        const service = new RoomServiceClient(liveKitHttpUrl(), String(process.env.LIVEKIT_API_KEY), String(process.env.LIVEKIT_API_SECRET));
        const sources = [
          TrackSource.MICROPHONE,
          ...(room.rows[0].room_type !== "audio" && guest.rows[0].camera_allowed ? [TrackSource.CAMERA] : [])
        ];
        for (const session of guest.rows) {
          await service.updateParticipant("vy_" + roomId.replace(/-/g, ""), "guest_" + session.guest_id, { permission: { canPublish: true, canSubscribe: true, canPublishData: true, canPublishSources: sources } }).catch(error => {
            console.warn("Could not update guest speaker permission:", error.message);
          });
        }
      }
    } else {
      await pool.query("UPDATE creator_live_room_participants SET stage_status = 'declined', microphone_allowed = FALSE, microphone_enabled = FALSE WHERE room_id = $1 AND user_id = $2", [roomId, request.rows[0].user_id]);
    }
    await pool.query("INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, 'stage_request_handled', $3::jsonb)", [roomId, req.user.role === "blogger" ? req.user.sub : req.user.accountId, JSON.stringify({ requestId, decision, guestUserId: request.rows[0].user_id })]);
    res.json({ success: true, message: decision === "accepted" ? "درخواست پذیرفته شد و اجازه صحبت فعال شد." : "درخواست رد شد." });
  } catch (error) {
    console.error("Stage request decision failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت تصمیم درخواست ممکن نشد." });
  }
});

app.get("/api/rooms/:roomId/status", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const result = await pool.query(
      "SELECT r.id, r.status, r.title, r.room_type AS \"roomType\", r.host_return_deadline AS \"hostReturnDeadline\", (r.host_return_deadline IS NOT NULL AND r.host_return_deadline > NOW()) AS \"hostAway\", CASE WHEN r.host_return_deadline > NOW() THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (r.host_return_deadline - NOW()))))::int ELSE 0 END AS \"hostReturnSeconds\" FROM creator_live_rooms r JOIN creator_live_guest_participants p ON p.room_id = r.id WHERE r.id = $1 AND p.guest_id = $2 AND p.left_at IS NULL AND p.last_seen_at > NOW() - INTERVAL '60 seconds' LIMIT 1",
      [roomId, req.user.sub]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, message: "عضویت فعال این دستگاه در اتاق پیدا نشد." });
    res.json({ success: true, room: result.rows[0] });
  } catch (error) {
    console.error("Guest room status failed:", error.message);
    res.status(503).json({ success: false, message: "وضعیت اتاق دریافت نشد." });
  }
});


app.get("/api/creator/rooms/:roomId/polls", authenticate, requireBlogger, creatorRoomReadLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const room = await pool.query("SELECT id FROM creator_live_rooms WHERE id = $1 AND creator_user_id = $2 AND status = 'live' LIMIT 1", [roomId, req.user.sub]);
    if (!room.rowCount) return res.status(404).json({ success: false, message: "اتاق زنده متعلق به این حساب پیدا نشد." });
    const result = await pool.query(
      "SELECT p.id, p.question, p.options, p.results_visible_to_guests AS \"resultsVisibleToGuests\", p.status, p.created_at AS \"createdAt\", p.closed_at AS \"closedAt\", COUNT(v.id)::int AS \"voteCount\", COALESCE(jsonb_agg(jsonb_build_object('optionIndex', v.option_index, 'votes', 1)) FILTER (WHERE v.id IS NOT NULL), '[]'::jsonb) AS votes FROM creator_live_room_polls p LEFT JOIN creator_live_poll_votes v ON v.poll_id = p.id WHERE p.room_id = $1 GROUP BY p.id ORDER BY p.created_at DESC LIMIT 20",
      [roomId]
    );
    res.json({ success: true, polls: result.rows });
  } catch (error) {
    console.error("Creator polls list failed:", error.message);
    res.status(503).json({ success: false, message: "فهرست نظرسنجی‌ها دریافت نشد." });
  }
});
app.post("/api/creator/rooms/:roomId/polls", authenticate, requireBlogger, creatorRoomWriteLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const question = String(req.body && req.body.question || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 300);
  const options = Array.isArray(req.body && req.body.options) ? req.body.options.map(value => String(value || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 100)).filter(Boolean) : [];
  const resultsVisible = req.body && req.body.resultsVisibleToGuests !== false;
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  if (question.length < 5 || options.length < 2 || options.length > 10 || options.some(value => value.length < 1) || new Set(options.map(value => value.toLocaleLowerCase("fa"))).size !== options.length) {
    return res.status(400).json({ success: false, message: "سؤال باید حداقل ۵ نویسه و بین ۲ تا ۱۰ گزینه متفاوت داشته باشد." });
  }
  try {
    const room = await pool.query("SELECT id FROM creator_live_rooms WHERE id = $1 AND creator_user_id = $2 AND status = 'live' LIMIT 1", [roomId, req.user.sub]);
    if (!room.rowCount) return res.status(404).json({ success: false, message: "اتاق زنده متعلق به این حساب پیدا نشد." });
    const result = await pool.query("INSERT INTO creator_live_room_polls (room_id, created_by_user_id, question, options, results_visible_to_guests) VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING id, question, options, results_visible_to_guests AS \"resultsVisibleToGuests\", status, created_at AS \"createdAt\"", [roomId, req.user.sub, question, JSON.stringify(options), resultsVisible]);
    await pool.query("INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, 'poll_created', $3::jsonb)", [roomId, req.user.sub, JSON.stringify({ pollId: result.rows[0].id })]);
    res.status(201).json({ success: true, poll: result.rows[0], message: "نظرسنجی برای مهمان‌ها منتشر شد." });
  } catch (error) {
    console.error("Creator poll create failed:", error.message);
    res.status(503).json({ success: false, message: "ساخت نظرسنجی ممکن نشد." });
  }
});
app.post("/api/creator/rooms/:roomId/polls/:pollId/close", authenticate, requireBlogger, creatorRoomWriteLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const pollId = String(req.params.pollId || "");
  if (!validRoomId(roomId) || !validRoomId(pollId)) return res.status(400).json({ success: false, message: "شناسه اتاق یا نظرسنجی معتبر نیست." });
  try {
    const result = await pool.query("UPDATE creator_live_room_polls p SET status = 'closed', closed_at = NOW() FROM creator_live_rooms r WHERE p.room_id = r.id AND p.id = $1 AND p.room_id = $2 AND r.creator_user_id = $3 AND p.status = 'open' RETURNING p.id", [pollId, roomId, req.user.sub]);
    if (!result.rowCount) return res.status(404).json({ success: false, message: "نظرسنجی بازی برای بستن پیدا نشد." });
    res.json({ success: true, message: "نظرسنجی بسته شد." });
  } catch (error) {
    console.error("Creator poll close failed:", error.message);
    res.status(503).json({ success: false, message: "بستن نظرسنجی ممکن نشد." });
  }
});
app.get("/api/rooms/:roomId/polls", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const access = await pool.query("SELECT r.id FROM creator_live_rooms r JOIN creator_live_guest_participants gp ON gp.room_id = r.id WHERE r.id = $1 AND r.status = 'live' AND gp.guest_id = $2 AND gp.left_at IS NULL AND gp.last_seen_at > NOW() - INTERVAL '60 seconds' LIMIT 1", [roomId, req.user.sub]);
    if (!access.rowCount) return res.status(403).json({ success: false, message: "برای دیدن نظرسنجی باید داخل اتاق باشی." });
    const result = await pool.query(
      "SELECT p.id, p.question, p.options, p.status, p.results_visible_to_guests AS \"resultsVisibleToGuests\", p.created_at AS \"createdAt\", EXISTS (SELECT 1 FROM creator_live_poll_votes mine WHERE mine.poll_id = p.id AND mine.user_id = $2) AS \"hasVoted\", (SELECT v.option_index FROM creator_live_poll_votes v WHERE v.poll_id = p.id AND v.user_id = $2 LIMIT 1) AS \"myVote\", CASE WHEN p.results_visible_to_guests = TRUE OR p.status = 'closed' THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('optionIndex', idx.option_index, 'votes', idx.vote_count) ORDER BY idx.option_index) FROM (SELECT v.option_index, COUNT(*)::int AS vote_count FROM creator_live_poll_votes v WHERE v.poll_id = p.id GROUP BY v.option_index) idx), '[]'::jsonb) ELSE '[]'::jsonb END AS results FROM creator_live_room_polls p WHERE p.room_id = $1 ORDER BY p.created_at DESC LIMIT 20",
      [roomId, req.user.accountId]
    );
    res.json({ success: true, polls: result.rows });
  } catch (error) {
    console.error("Guest polls list failed:", error.message);
    res.status(503).json({ success: false, message: "نظرسنجی‌های اتاق دریافت نشد." });
  }
});
app.post("/api/rooms/:roomId/polls/:pollId/vote", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const pollId = String(req.params.pollId || "");
  const optionIndex = Number(req.body && req.body.optionIndex);
  if (!validRoomId(roomId) || !validRoomId(pollId) || !Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex > 9) return res.status(400).json({ success: false, message: "شناسه نظرسنجی یا گزینه معتبر نیست." });
  try {
    const access = await pool.query("SELECT p.id FROM creator_live_room_polls p JOIN creator_live_rooms r ON r.id = p.room_id JOIN creator_live_guest_participants gp ON gp.room_id = r.id WHERE p.id = $1 AND p.room_id = $2 AND p.status = 'open' AND r.status = 'live' AND gp.guest_id = $3 AND gp.left_at IS NULL AND gp.last_seen_at > NOW() - INTERVAL '60 seconds' AND jsonb_array_length(p.options) > $4 LIMIT 1", [pollId, roomId, req.user.sub, optionIndex]);
    if (!access.rowCount) return res.status(404).json({ success: false, message: "نظرسنجی فعال یا گزینه انتخابی پیدا نشد." });
    const saved = await pool.query("INSERT INTO creator_live_poll_votes (poll_id, user_id, option_index) VALUES ($1, $2, $3) ON CONFLICT (poll_id, user_id) DO NOTHING RETURNING id", [pollId, req.user.accountId, optionIndex]);
    if (!saved.rowCount) return res.status(409).json({ success: false, message: "قبلاً در این نظرسنجی رأی داده‌ای." });
    res.json({ success: true, message: "رأی تو ثبت شد." });
  } catch (error) {
    console.error("Guest poll vote failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت رأی ممکن نشد." });
  }
});

app.get("/api/creator/rooms/:roomId/participants", authenticate, requireBlogger, creatorRoomReadLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    const access = await pool.query("SELECT id FROM creator_live_rooms WHERE id = $1 AND creator_user_id = $2 AND status = 'live' LIMIT 1", [roomId, req.user.sub]);
    if (!access.rowCount) return res.status(404).json({ success: false, message: "اتاق زنده متعلق به این حساب پیدا نشد." });
    const result = await pool.query("SELECT DISTINCT ON (p.account_id) p.account_id AS \"accountId\", u.username, u.display_name AS \"displayName\", rp.microphone_allowed AS \"microphoneAllowed\", rp.camera_allowed AS \"cameraAllowed\", rp.stage_status AS \"stageStatus\" FROM creator_live_guest_participants p JOIN users u ON u.id = p.account_id LEFT JOIN creator_live_room_participants rp ON rp.room_id = p.room_id AND rp.user_id = p.account_id WHERE p.room_id = $1 AND p.account_id IS NOT NULL AND p.left_at IS NULL AND p.last_seen_at > NOW() - INTERVAL '60 seconds' ORDER BY p.account_id, p.last_seen_at DESC", [roomId]);
    res.json({ success: true, participants: result.rows });
  } catch (error) {
    console.error("Creator participant list failed:", error.message);
    res.status(503).json({ success: false, message: "فهرست مهمان‌ها دریافت نشد." });
  }
});
app.post("/api/creator/rooms/:roomId/participants/:accountId/camera-permission", authenticate, requireBlogger, creatorRoomWriteLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const targetId = String(req.params.accountId || "");
  const allowed = req.body && req.body.allowed;
  if (!validRoomId(roomId) || !/^\d+$/.test(targetId)) return res.status(400).json({ success: false, message: "شناسه اتاق یا مهمان معتبر نیست." });
  if (typeof allowed !== "boolean") return res.status(400).json({ success: false, message: "وضعیت اجازه دوربین معتبر نیست." });
  try {
    const room = await pool.query("SELECT room_type FROM creator_live_rooms WHERE id = $1 AND creator_user_id = $2 AND status = 'live' LIMIT 1", [roomId, req.user.sub]);
    if (!room.rowCount) return res.status(404).json({ success: false, message: "اتاق زنده متعلق به این حساب پیدا نشد." });
    if (room.rows[0].room_type === "audio" && allowed) return res.status(400).json({ success: false, message: "در اتاق صوتی دوربین قابل فعال‌سازی نیست." });
    const participant = await pool.query("UPDATE creator_live_room_participants SET camera_allowed = $3, camera_enabled = FALSE, last_seen_at = NOW() WHERE room_id = $1 AND user_id = $2 AND participant_role = 'guest' RETURNING microphone_allowed AS \"microphoneAllowed\", camera_allowed AS \"cameraAllowed\"", [roomId, targetId, allowed]);
    if (!participant.rowCount) return res.status(404).json({ success: false, message: "عضویت مهمان در این اتاق پیدا نشد." });
    const sessions = await pool.query("SELECT guest_id FROM creator_live_guest_participants WHERE room_id = $1 AND account_id = $2 AND left_at IS NULL AND last_seen_at > NOW() - INTERVAL '60 seconds'", [roomId, targetId]);
    if (sessions.rowCount && process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET) {
      const { RoomServiceClient, TrackSource } = await import("livekit-server-sdk");
      const service = new RoomServiceClient(liveKitHttpUrl(), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
      const sources = [
        ...(participant.rows[0].microphoneAllowed ? [TrackSource.MICROPHONE] : []),
        ...(allowed ? [TrackSource.CAMERA] : [])
      ];
      for (const session of sessions.rows) {
        await service.updateParticipant("vy_" + roomId.replace(/-/g, ""), "guest_" + session.guest_id, { permission: { canPublish: sources.length > 0, canSubscribe: true, canPublishData: true, canPublishSources: sources } });
      }
    }
    await pool.query("INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, $3, $4::jsonb)", [roomId, req.user.sub, allowed ? "guest_camera_allowed" : "guest_camera_blocked", JSON.stringify({ guestUserId: targetId })]);
    res.json({ success: true, ...participant.rows[0], message: allowed ? "اجازه فعال‌کردن دوربین برای مهمان صادر شد؛ دوربین خودکار روشن نمی‌شود." : "اجازه دوربین مهمان لغو شد." });
  } catch (error) {
    console.error("Guest camera permission update failed:", error.message);
    res.status(503).json({ success: false, message: "تغییر اجازه دوربین مهمان ممکن نشد." });
  }
});

app.post("/api/rooms/:roomId/heartbeat", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  try {
    const result = await pool.query(
      `UPDATE creator_live_guest_participants p
       SET last_seen_at = NOW()
       FROM creator_live_rooms r
       WHERE p.room_id = r.id AND p.room_id = $1 AND p.guest_id = $2
         AND p.left_at IS NULL AND r.status = 'live'
       RETURNING p.id`,
      [req.params.roomId, req.user.sub]
    );
    if (!result.rowCount) return res.status(404).json({ success: false, message: "حضور شما در این اتاق ثبت نشده است." });
    await pool.query("UPDATE creator_live_room_participants SET last_seen_at = NOW() WHERE room_id = $1 AND user_id = $2 AND left_at IS NULL", [req.params.roomId, req.user.accountId]);
    res.json({ success: true });
  } catch (error) {
    console.error("Guest room heartbeat failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت وضعیت حضور ممکن نشد." });
  }
});
app.post("/api/rooms/:roomId/feedback", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const rating = Number(req.body && req.body.rating);
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ success: false, message: "امتیاز باید بین ۱ تا ۵ باشد." });
  try {
    const room = await pool.query("SELECT r.id, r.creator_user_id AS creator_user_id FROM creator_live_rooms r JOIN creator_live_guest_participants p ON p.room_id = r.id WHERE r.id = $1 AND r.status IN ('ended', 'cancelled') AND p.account_id = $2 LIMIT 1", [roomId, req.user.accountId]);
    if (!room.rowCount) return res.status(404).json({ success: false, message: "این اتاق بسته‌شده در سابقه حضور تو پیدا نشد." });
    const saved = await pool.query("INSERT INTO creator_live_room_feedback (room_id, guest_user_id, creator_user_id, rating) VALUES ($1, $2, $3, $4) ON CONFLICT (room_id, guest_user_id) DO NOTHING RETURNING id", [roomId, req.user.accountId, room.rows[0].creator_user_id, rating]);
    if (!saved.rowCount) return res.status(409).json({ success: false, message: "قبلاً برای این اتاق امتیاز ثبت کرده‌ای." });
    await pool.query("INSERT INTO app_notifications (user_id, category, title, body, action_url) VALUES ($1, 'room_feedback', 'امتیاز جدید برای اتاقت', $2, 'creator-dashboard.html')", [room.rows[0].creator_user_id, req.user.displayName + " به اتاقت امتیاز داد."]);
    res.json({ success: true, message: "امتیازت ثبت شد. ممنون از بازخوردت!" });
  } catch (error) {
    console.error("Room feedback failed:", error.message);
    res.status(503).json({ success: false, message: "ثبت امتیاز ممکن نشد." });
  }
});

app.post("/api/rooms/:roomId/leave", authenticate, requireGuest, guestRoomLimit, async (req, res) => {
  try {
    await pool.query(
      "UPDATE creator_live_guest_participants SET left_at = NOW(), last_seen_at = NOW(), seat_reserved_until = NOW() + INTERVAL '60 seconds' WHERE room_id = $1 AND guest_id = $2 AND left_at IS NULL",
      [req.params.roomId, req.user.sub]
    );
    await pool.query("UPDATE creator_live_room_participants SET left_at = CASE WHEN EXISTS (SELECT 1 FROM creator_live_guest_participants gp WHERE gp.room_id = $1 AND gp.account_id = $2 AND gp.left_at IS NULL AND gp.last_seen_at > NOW() - INTERVAL '60 seconds') THEN NULL ELSE NOW() END, microphone_enabled = FALSE, camera_enabled = FALSE, last_seen_at = NOW() WHERE room_id = $1 AND user_id = $2", [req.params.roomId, req.user.accountId]);
    res.json({ success: true, message: "از اتاق خارج شدی." });
  } catch (error) {
    console.error("Guest room leave failed:", error.message);
    res.status(503).json({ success: false, message: "خروج از اتاق ثبت نشد." });
  }
});


const roomChatReadLimit = rateLimit({ windowMs: 60 * 1000, limit: 90, standardHeaders: "draft-7", legacyHeaders: false });
const roomChatWriteLimit = rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false });
function validRoomId(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || ""));
}
app.get("/api/rooms/:roomId/chat", authenticate, roomChatReadLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  try {
    let roomResult;
    if (req.user.role === "blogger" && /^\d+$/.test(String(req.user.sub || ""))) {
      roomResult = await pool.query(
        `SELECT id, chat_enabled AS "chatEnabled", paused_message AS "pausedMessage"
         FROM creator_live_rooms WHERE id = $1 AND creator_user_id = $2 AND status = 'live' LIMIT 1`,
        [roomId, req.user.sub]
      );
    } else if (req.user.role === "guest" && validRoomId(req.user.sub)) {
      roomResult = await pool.query(
        `SELECT r.id, r.chat_enabled AS "chatEnabled", r.paused_message AS "pausedMessage"
         FROM creator_live_rooms r
         JOIN creator_live_guest_participants p ON p.room_id = r.id
         WHERE r.id = $1 AND r.status = 'live' AND p.guest_id = $2
           AND p.left_at IS NULL AND p.last_seen_at > NOW() - INTERVAL '60 seconds'
         LIMIT 1`,
        [roomId, req.user.sub]
      );
    } else {
      return res.status(403).json({ success: false, message: "دسترسی به گفت‌وگوی این اتاق مجاز نیست." });
    }
    const room = roomResult.rows[0];
    if (!room) return res.status(403).json({ success: false, message: "برای دیدن گفت‌وگوی اتاق باید عضو فعال آن باشی." });
    const messages = await pool.query(
      `SELECT id, "messageText", "createdAt", "displayName" FROM (
         SELECT m.id, m.message_text AS "messageText", m.created_at AS "createdAt",
                u.display_name AS "displayName"
         FROM creator_live_chat_messages m
         JOIN users u ON u.id = m.user_id
         WHERE m.room_id = $1 AND m.is_hidden = FALSE
         ORDER BY m.created_at DESC, m.id DESC LIMIT 50
       ) recent ORDER BY "createdAt" ASC, id ASC`,
      [roomId]
    );
    res.json({ success: true, chatEnabled: room.chatEnabled, pausedMessage: room.pausedMessage, messages: messages.rows });
  } catch (error) {
    console.error("Room chat read failed:", error.message);
    res.status(503).json({ success: false, message: "گفت‌وگوی اتاق فعلاً در دسترس نیست." });
  }
});
app.post("/api/rooms/:roomId/chat", authenticate, roomChatWriteLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  let userId = "";
  let displayName = cleanDisplayName(req.user.displayName);
  if (req.user.role === "blogger" && /^\d+$/.test(String(req.user.sub || ""))) {
    userId = String(req.user.sub);
  } else if (req.user.role === "guest" && validRoomId(req.user.sub)) {
    userId = String(req.user.accountId || "");
  } else {
    return res.status(403).json({ success: false, message: "دسترسی به گفت‌وگوی اتاق مجاز نیست." });
  }
  const messageText = String(req.body && req.body.messageText || "")
    .normalize("NFKC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/g, "")
    .trim()
    .slice(0, 2000);
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای ارسال پیام در اتاق باید با حساب مهمان ثبت‌نام‌شده وارد شوی." });
  if (messageText.length < 1) return res.status(400).json({ success: false, message: "متن پیام خالی است." });
  try {
    let membership;
    if (req.user.role === "blogger") {
      membership = await pool.query(
        "SELECT id FROM creator_live_rooms WHERE id = $1 AND creator_user_id = $2 AND status = 'live' AND chat_enabled = TRUE LIMIT 1",
        [roomId, userId]
      );
    } else {
      membership = await pool.query(
        `SELECT r.id
         FROM creator_live_rooms r
         JOIN creator_live_guest_participants p ON p.room_id = r.id
         WHERE r.id = $1 AND r.status = 'live' AND r.chat_enabled = TRUE
           AND p.guest_id = $2 AND p.left_at IS NULL
           AND p.last_seen_at > NOW() - INTERVAL '60 seconds'
         LIMIT 1`,
        [roomId, req.user.sub]
      );
    }
    if (!membership.rowCount) return res.status(403).json({ success: false, message: "چت اتاق بسته است یا عضویت فعالی در اتاق نداری." });
    if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای ارسال پیام باید با حساب ثبت‌نام‌شده وارد شوی." });
    const inserted = await pool.query(
      `INSERT INTO creator_live_chat_messages (room_id, user_id, message_text)
       VALUES ($1, $2, $3)
       RETURNING id, message_text AS "messageText", created_at AS "createdAt"`,
      [roomId, userId, messageText]
    );
    res.status(201).json({
      success: true,
      message: { ...inserted.rows[0], displayName }
    });
  } catch (error) {
    console.error("Room chat send failed:", error.message);
    res.status(503).json({ success: false, message: "ارسال پیام در اتاق ممکن نشد." });
  }
});
app.post("/api/creator/rooms/:roomId/chat-settings", authenticate, creatorRoomWriteLimit, async (req, res) => {
  const roomId = String(req.params.roomId || "");
  const enabled = req.body && req.body.enabled;
  const notice = String(req.body && req.body.notice || "").normalize("NFKC").replace(/[\u0000-\u001F\u007F<>]/g, "").trim().slice(0, 500);
  if (!validRoomId(roomId)) return res.status(400).json({ success: false, message: "شناسه اتاق معتبر نیست." });
  if (typeof enabled !== "boolean") return res.status(400).json({ success: false, message: "وضعیت چت معتبر نیست." });
  if (!enabled && notice.length < 5) return res.status(400).json({ success: false, message: "برای بستن چت، پیام اطلاع‌رسانی به مهمان‌ها را بنویس." });
  const actorId = String(req.user.role === "blogger" ? req.user.sub : req.user.accountId || "");
  if (!/^\d+$/.test(actorId)) return res.status(403).json({ success: false, message: "دسترسی مدیریت چت اتاق مجاز نیست." });
  try {
    const access = await pool.query("SELECT r.creator_user_id, EXISTS (SELECT 1 FROM creator_live_room_assistants a WHERE a.room_id = r.id AND a.assistant_user_id = $2 AND a.can_restrict_chat = TRUE AND (r.host_return_deadline IS NULL OR a.can_manage_during_host_absence = TRUE)) AS assistant_allowed FROM creator_live_rooms r WHERE r.id = $1 AND r.status = 'live' AND (r.host_return_deadline IS NULL OR r.host_return_deadline > NOW()) LIMIT 1", [roomId, actorId]);
    if (!access.rowCount) return res.status(404).json({ success: false, message: "اتاق زنده پیدا نشد." });
    const isOwner = req.user.role === "blogger" && String(access.rows[0].creator_user_id) === actorId;
    const isAssistant = req.user.role === "guest" && access.rows[0].assistant_allowed;
    if (!isOwner && !isAssistant) return res.status(403).json({ success: false, message: "برای تغییر چت این اتاق دسترسی لازم را نداری." });
    const result = await pool.query("UPDATE creator_live_rooms SET chat_enabled = $2, paused_message = CASE WHEN $2 THEN NULL ELSE $3 END, updated_at = NOW() WHERE id = $1 AND status = 'live' RETURNING chat_enabled AS \"chatEnabled\", paused_message AS \"pausedMessage\"", [roomId, enabled, notice || null]);
    if (!result.rowCount) return res.status(404).json({ success: false, message: "اتاق زنده پیدا نشد." });
    await pool.query("INSERT INTO creator_live_room_events (room_id, actor_user_id, event_type, event_data) VALUES ($1, $2, $3, $4::jsonb)", [roomId, actorId, enabled ? "room_chat_enabled" : "room_chat_paused", JSON.stringify({ notice: notice || null, actorRole: req.user.role })]);
    res.json({ success: true, ...result.rows[0] });
  } catch (error) {
    console.error("Room chat settings update failed:", error.message);
    res.status(503).json({ success: false, message: "تغییر وضعیت چت اتاق ممکن نشد." });
  }
});

const gameResultLimit = rateLimit({ windowMs: 60 * 60 * 1000, limit: 40, standardHeaders: "draft-7", legacyHeaders: false });
const validMiniGameKeys = new Set(["quiz", "riddle", "memory", "word", "truth", "sequence"]);
const miniGameMaxScores = {
  quiz: { easy: 5, medium: 10, hard: 30 },
  riddle: { easy: 5, medium: 10, hard: 12 },
  memory: { easy: 200, medium: 200, hard: 200 },
  word: { easy: 4, medium: 8, hard: 9 },
  truth: { easy: 4, medium: 10, hard: 15 },
  sequence: { easy: 3, medium: 8, hard: 15 }
};
app.post("/api/games/results", authenticate, gameResultLimit, async (req, res) => {
  const userId = String(req.user.accountId || (req.user.role === "blogger" ? req.user.sub : ""));
  const gameKey = String(req.body && req.body.gameKey || "");
  const difficulty = String(req.body && req.body.difficulty || "");
  const score = Number(req.body && req.body.score);
  const duration = Number(req.body && req.body.durationSeconds);
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای ذخیره رکورد باید با حساب ثبت‌نام‌شده وارد شوی." });
  if (!validMiniGameKeys.has(gameKey) || !["easy", "medium", "hard"].includes(difficulty)) return res.status(400).json({ success: false, message: "نوع بازی یا سطح دشواری معتبر نیست." });
  if (!Number.isFinite(score) || score < 0 || score > miniGameMaxScores[gameKey][difficulty]) return res.status(400).json({ success: false, message: "امتیاز خارج از محدوده مجاز این بازی است." });
  if (!Number.isInteger(duration) || duration < 0 || duration > 3600) return res.status(400).json({ success: false, message: "مدت بازی معتبر نیست." });
  try {
    const saved = await pool.query(
      "INSERT INTO mini_game_user_history (user_id, game_key, difficulty, score, duration_seconds) VALUES ($1, $2, $3, $4, $5) RETURNING id, score, completed_at AS completed_at",
      [userId, gameKey, difficulty, score, duration]
    );
    res.status(201).json({ success: true, record: saved.rows[0] });
  } catch (error) {
    console.error("Game result save failed:", error.message);
    res.status(503).json({ success: false, message: "ذخیره رکورد بازی ممکن نشد." });
  }
});
app.get("/api/games/my-results", authenticate, gameResultLimit, async (req, res) => {
  const userId = String(req.user && req.user.accountId || "");
  if (!/^\d+$/.test(userId)) return res.status(403).json({ success: false, message: "برای دیدن رکوردها باید با حساب ثبت‌نام‌شده وارد شوی." });
  try {
    const [recent, summary] = await Promise.all([
      pool.query(
        `SELECT game_key AS "gameKey", difficulty, score,
                duration_seconds AS "durationSeconds", completed_at AS "completedAt"
         FROM mini_game_user_history
         WHERE user_id = $1
         ORDER BY completed_at DESC
         LIMIT 50`,
        [userId]
      ),
      pool.query(
        `SELECT game_key AS "gameKey", difficulty, MAX(score) AS "bestScore",
                COUNT(*)::int AS "gamesPlayed"
         FROM mini_game_user_history
         WHERE user_id = $1
         GROUP BY game_key, difficulty
         ORDER BY game_key, difficulty`,
        [userId]
      )
    ]);
    res.json({ success: true, recent: recent.rows, summary: summary.rows });
  } catch (error) {
    console.error("My game results read failed:", error.message);
    res.status(503).json({ success: false, message: "دریافت رکوردهای بازی ممکن نشد." });
  }
});

app.get("/api/games/leaderboard", authenticate, gameResultLimit, async (req, res) => {
  const gameKey = String(req.query.gameKey || "");
  const difficulty = String(req.query.difficulty || "");
  if (!validMiniGameKeys.has(gameKey) || !["easy", "medium", "hard"].includes(difficulty)) return res.status(400).json({ success: false, message: "نوع بازی یا سطح دشواری معتبر نیست." });
  try {
    const result = await pool.query(
      "SELECT u.display_name AS \"displayName\", MAX(h.score) AS \"bestScore\", COUNT(*)::int AS \"gamesPlayed\" FROM mini_game_user_history h JOIN users u ON u.id = h.user_id WHERE h.game_key = $1 AND h.difficulty = $2 GROUP BY u.id, u.display_name ORDER BY MAX(h.score) DESC, COUNT(*) ASC LIMIT 20",
      [gameKey, difficulty]
    );
    res.json({ success: true, leaderboard: result.rows });
  } catch (error) {
    console.error("Game leaderboard read failed:", error.message);
    res.status(503).json({ success: false, message: "جدول رتبه‌بندی دریافت نشد." });
  }
});

const chatReadLimit = rateLimit({ windowMs: 60 * 1000, limit: 90, standardHeaders: "draft-7", legacyHeaders: false });
const chatWriteLimit = rateLimit({ windowMs: 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false });

app.get("/api/chat/messages", authenticate, chatReadLimit, async (req, res) => {
  const afterIdText = String(req.query.afterId || "");
  if (afterIdText && (!/^\d+$/.test(afterIdText) || !Number.isSafeInteger(Number(afterIdText)) || Number(afterIdText) < 1)) {
    return res.status(400).json({ success: false, message: "نشانگر پیام معتبر نیست." });
  }
  try {
    let result;
    if (afterIdText) {
      result = await pool.query(
        `SELECT m.id, m.display_name AS "displayName", m.message_text AS "messageText",
                m.created_at AS "createdAt", u.username
         FROM virtual_yalda.guest_chat_messages m
         LEFT JOIN users u ON u.id = m.account_id
         WHERE m.status = 'visible' AND m.id > $1
         ORDER BY m.id ASC
         LIMIT 100`,
        [afterIdText]
      );
    } else {
      result = await pool.query(
        `SELECT m.id, m.display_name AS "displayName", m.message_text AS "messageText",
                m.created_at AS "createdAt", u.username
         FROM virtual_yalda.guest_chat_messages m
         LEFT JOIN users u ON u.id = m.account_id
         WHERE m.status = 'visible'
         ORDER BY m.id DESC
         LIMIT 50`
      );
      result.rows.reverse();
    }
    res.json({ success: true, messages: result.rows });
  } catch (error) {
    console.error("Chat history failed:", error.message);
    res.status(503).json({ success: false, message: "گرفتن پیام‌ها فعلاً ممکن نیست. احتمالاً جدول چت هنوز ایجاد نشده است." });
  }
});

app.post("/api/chat/messages", authenticate, chatWriteLimit, async (req, res) => {
  const guestId = String(req.user && req.user.sub || "");
  const displayName = cleanDisplayName(req.user && req.user.displayName);
  const messageText = String(req.body && req.body.messageText || "")
    .normalize("NFKC")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim();

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(guestId)) {
    return res.status(401).json({ success: false, message: "شناسه نشست معتبر نیست؛ دوباره وارد شو." });
  }
  if (messageText.length < 1 || messageText.length > 1000) {
    return res.status(400).json({ success: false, message: "پیام باید بین ۱ تا ۱۰۰۰ نویسه باشد." });
  }

  try {
    const recent = await pool.query(
      `SELECT created_at FROM virtual_yalda.guest_chat_messages
       WHERE guest_id = $1 ORDER BY id DESC LIMIT 1`,
      [guestId]
    );
    if (recent.rows[0] && Date.now() - new Date(recent.rows[0].created_at).getTime() < 2000) {
      return res.status(429).json({ success: false, message: "برای ارسال پیام بعدی کمی صبر کن." });
    }

    const accountId = String(req.user && req.user.accountId || "");
    if (!/^\\d+$/.test(accountId)) {
      return res.status(403).json({ success: false, message: "برای ارسال پیام باید با حساب مهمان ثبت‌نام‌شده وارد شوی." });
    }
    const result = await pool.query(
      `INSERT INTO virtual_yalda.guest_chat_messages (guest_id, account_id, display_name, message_text)
       VALUES ($1, $2, $3, $4)
       RETURNING id, display_name AS "displayName", message_text AS "messageText", created_at AS "createdAt"`,
      [guestId, accountId, displayName, messageText]
    );
    const profile = await pool.query("SELECT username FROM users WHERE id = $1 LIMIT 1", [accountId]);
    if (profile.rowCount) result.rows[0].username = profile.rows[0].username;
    res.status(201).json({ success: true, message: result.rows[0] });
  } catch (error) {
    console.error("Chat message insert failed:", error.message);
    res.status(503).json({ success: false, message: "ارسال پیام ممکن نشد. بررسی کن که مهاجرت دیتابیس چت اجرا شده باشد." });
  }
});

const frontendPath = __dirname;
app.use(express.static(frontendPath));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ success: false, message: "API route not found." });
  return res.sendFile(path.join(frontendPath, "index.html"), error => { if (error) next(error); });
});

app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ success: false, message: "خطای داخلی سرور رخ داد." });
});


async function processCreatorRoomDeadlines() {
  try {
    const expired = await pool.query(
      `UPDATE creator_live_rooms
       SET status = 'ended', ended_at = COALESCE(ended_at, NOW()),
           guest_entry_open = FALSE, updated_at = NOW()
       WHERE status = 'live' AND host_return_deadline IS NOT NULL
         AND host_return_deadline <= NOW()
       RETURNING id`
    );
    if (expired.rowCount && process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET) {
      const { RoomServiceClient } = await import("livekit-server-sdk");
      const service = new RoomServiceClient(liveKitHttpUrl(), process.env.LIVEKIT_API_KEY, process.env.LIVEKIT_API_SECRET);
      for (const row of expired.rows) {
        await service.deleteRoom("vy_" + String(row.id).replace(/-/g, "")).catch(error => {
          console.error("Expired LiveKit room cleanup failed:", row.id, error.message);
        });
      }
    }
    await pool.query(
      `UPDATE creator_live_rooms
       SET host_disconnected_at = NOW(),
           host_return_deadline = NOW() + INTERVAL '5 minutes',
           updated_at = NOW()
       WHERE status = 'live' AND host_return_deadline IS NULL
         AND host_last_seen_at IS NOT NULL
         AND host_last_seen_at < NOW() - INTERVAL '45 seconds'`
    );
  } catch (error) {
    console.error("Creator room deadline processing failed:", error.message);
  }
}
const creatorRoomDeadlineTimer = setInterval(processCreatorRoomDeadlines, 15000);
creatorRoomDeadlineTimer.unref();

const presenceCleanupTimer = setInterval(() => {
  pool.query("DELETE FROM virtual_yalda.presence_sessions WHERE last_seen < NOW() - INTERVAL '1 day'")
    .catch(error => console.error("Presence cleanup failed:", error.message));
}, 6 * 60 * 60 * 1000);
presenceCleanupTimer.unref();

const server = app.listen(PORT, () => console.log(`Virtual Yalda is running on port ${PORT}`));
async function shutdown() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
