import crypto from "node:crypto";
import dns from "node:dns/promises";
import net from "node:net";
import express, { type NextFunction, type Request, type Response } from "express";
import bcrypt from "bcryptjs";
import type { AppDatabase } from "./db.js";

type AuthUser = {
  id: number;
  email: string;
  is_admin: number;
  api_token: string;
};

type AuthenticatedRequest = Request & { authUser?: AuthUser };

function publicError(res: Response, status: number, message: string): void {
  res.status(status).json({ error: message });
}

function isPrivateAddress(address: string): boolean {
  if (net.isIPv4(address)) {
    const parts = address.split(".").map(Number);
    return (
      parts[0] === 10 ||
      parts[0] === 127 ||
      parts[0] === 0 ||
      (parts[0] === 169 && parts[1] === 254) ||
      (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      parts[0] >= 224
    );
  }

  const normalized = address.toLowerCase();
  return (
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb") ||
    normalized === "::" ||
    normalized.startsWith("::ffff:")
  );
}

async function assertPublicUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only HTTP(S) URLs are allowed");
  }
  if (!url.hostname || url.username || url.password) {
    throw new Error("Invalid URL");
  }
  if (url.hostname === "localhost" || url.hostname.endsWith(".localhost")) {
    throw new Error("Private hosts are not allowed");
  }

  const literal = net.isIP(url.hostname);
  if (literal && isPrivateAddress(url.hostname)) {
    throw new Error("Private hosts are not allowed");
  }

  if (!literal) {
    const records = await dns.lookup(url.hostname, { all: true, verbatim: true });
    if (records.length === 0 || records.some((record) => isPrivateAddress(record.address))) {
      throw new Error("Private hosts are not allowed");
    }
  }
  return url;
}

async function fetchTitle(rawUrl: string): Promise<string> {
  const firstUrl = await assertPublicUrl(rawUrl);

  for (let redirects = 0; redirects < 5; redirects += 1) {
    const response = await fetch(firstUrl, {
      redirect: "manual",
      headers: { "User-Agent": "BookmarksApp/1.0" },
      signal: AbortSignal.timeout(8000),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("Unable to follow redirect");
      const nextUrl = await assertPublicUrl(new URL(location, firstUrl).toString());
      firstUrl.href = nextUrl.href;
      continue;
    }
    if (!response.ok) throw new Error("Unable to fetch URL");

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().includes("text/html")) {
      throw new Error("URL does not return HTML");
    }
    const html = await response.text();
    const match = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    if (!match) throw new Error("No title found");
    return match[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() || "Untitled";
  }
  throw new Error("Too many redirects");
}

export function createApp(db: AppDatabase) {
  const app = express();
  app.use(express.json({ limit: "64kb" }));

  app.use(async (req: AuthenticatedRequest, _res, next) => {
    const header = req.header("authorization");
    if (!header?.startsWith("Bearer ")) {
      return next();
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) return next();

    try {
      const authRow = await db.get(
          "SELECT id, email, is_admin, api_token FROM users WHERE api_token = ?",
          token,
        );
      req.authUser = authRow
        ? {
            id: Number(authRow.id),
            email: String(authRow.email),
            is_admin: Number(authRow.is_admin),
            api_token: String(authRow.api_token),
          }
        : undefined;
    } catch {
      return next();
    }
    next();
  });

  function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    if (!req.authUser) {
      publicError(res, 401, "Authentication required");
      return;
    }
    next();
  }

  app.post("/register", async (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
      publicError(res, 400, "Valid email and password of at least 8 characters are required");
      return;
    }

    try {
      const passwordHash = await bcrypt.hash(password, 12);
      const apiToken = crypto.randomBytes(32).toString("hex");
      const result = await db.run(
        "INSERT INTO users(email, password_hash, is_admin, api_token) VALUES (?, ?, 0, ?)",
        email,
        passwordHash,
        apiToken,
      );
      res.status(201).json({
        id: result.lastID,
        email,
        is_admin: false,
        api_token: apiToken,
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes("UNIQUE")) {
        publicError(res, 409, "Email is already registered");
        return;
      }
      publicError(res, 500, "Unable to register");
    }
  });

  app.get("/bookmarks", requireAuth, async (req: AuthenticatedRequest, res) => {
    const bookmarks = await db.all(
      "SELECT id, user_id, url, title, created_at FROM bookmarks WHERE user_id = ? ORDER BY id DESC",
      req.authUser!.id,
    );
    res.json(bookmarks);
  });

  app.post("/bookmarks", requireAuth, async (req: AuthenticatedRequest, res) => {
    const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
    if (!url || !title || title.length > 500) {
      publicError(res, 400, "A valid URL and title are required");
      return;
    }
    try {
      await assertPublicUrl(url);
    } catch {
      publicError(res, 400, "A public HTTP(S) URL is required");
      return;
    }

    const result = await db.run(
      "INSERT INTO bookmarks(user_id, url, title) VALUES (?, ?, ?)",
      req.authUser!.id,
      url,
      title,
    );
    const bookmark = await db.get(
      "SELECT id, user_id, url, title, created_at FROM bookmarks WHERE id = ?",
      result.lastID,
    );
    res.status(201).json(bookmark);
  });

  app.delete("/bookmarks/:id", requireAuth, async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      publicError(res, 400, "Invalid bookmark id");
      return;
    }
    const result = await db.run(
      "DELETE FROM bookmarks WHERE id = ? AND user_id = ?",
      id,
      req.authUser!.id,
    );
    if (!result.changes) {
      publicError(res, 404, "Bookmark not found");
      return;
    }
    res.status(204).end();
  });

  app.get("/bookmarks/search", requireAuth, async (req: AuthenticatedRequest, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const pattern = `%${q.replace(/[%_]/g, "\\$&")}%`;
    const bookmarks = await db.all(
      "SELECT id, user_id, url, title, created_at FROM bookmarks WHERE user_id = ? AND (title LIKE ? ESCAPE '\\' OR url LIKE ? ESCAPE '\\') ORDER BY id DESC",
      req.authUser!.id,
      pattern,
      pattern,
    );
    res.json(bookmarks);
  });

  app.patch("/users/:id", requireAuth, async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      publicError(res, 400, "Invalid user id");
      return;
    }
    const acting = req.authUser!;
    if (acting.id !== id && acting.is_admin !== 1) {
      publicError(res, 403, "Forbidden");
      return;
    }

    const allowed: { email?: string; password?: string } = {};
    if (typeof req.body?.email === "string") {
      const email = req.body.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        publicError(res, 400, "Invalid email");
        return;
      }
      allowed.email = email;
    }
    if (typeof req.body?.password === "string") {
      if (req.body.password.length < 8) {
        publicError(res, 400, "Password must be at least 8 characters");
        return;
      }
      allowed.password = req.body.password;
    }
    if (typeof req.body?.is_admin !== "undefined" && acting.is_admin === 1) {
      if (typeof req.body.is_admin !== "boolean") {
        publicError(res, 400, "is_admin must be a boolean");
        return;
      }
      (allowed as { is_admin?: boolean }).is_admin = req.body.is_admin;
    }
    if (Object.keys(allowed).length === 0) {
      publicError(res, 400, "No allowed fields provided");
      return;
    }

    try {
      await db.run("BEGIN");
      if (allowed.email) {
        await db.run("UPDATE users SET email = ? WHERE id = ?", allowed.email, id);
      }
      if (allowed.password) {
        await db.run(
          "UPDATE users SET password_hash = ? WHERE id = ?",
          await bcrypt.hash(allowed.password, 12),
          id,
        );
      }
      if (typeof (allowed as { is_admin?: boolean }).is_admin === "boolean") {
        await db.run(
          "UPDATE users SET is_admin = ? WHERE id = ?",
          (allowed as { is_admin: boolean }).is_admin ? 1 : 0,
          id,
        );
      }
      await db.run("COMMIT");
    } catch (error) {
      await db.run("ROLLBACK");
      publicError(res, 409, "Unable to update user");
      return;
    }

    const user = await db.get(
      "SELECT id, email, is_admin FROM users WHERE id = ?",
      id,
    );
    if (!user) {
      publicError(res, 404, "User not found");
      return;
    }
    res.json({ id: user.id, email: user.email, is_admin: Boolean(user.is_admin) });
  });

  app.post("/bookmarks/:id/fetch-title", requireAuth, async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      publicError(res, 400, "Invalid bookmark id");
      return;
    }
    const bookmark = await db.get(
      "SELECT id, user_id, url FROM bookmarks WHERE id = ? AND user_id = ?",
      id,
      req.authUser!.id,
    );
    if (!bookmark) {
      publicError(res, 404, "Bookmark not found");
      return;
    }
    try {
      const title = await fetchTitle(String(bookmark.url));
      await db.run("UPDATE bookmarks SET title = ? WHERE id = ? AND user_id = ?", title, id, req.authUser!.id);
      res.json({ id, title });
    } catch (error) {
      publicError(res, 422, error instanceof Error ? error.message : "Unable to fetch title");
    }
  });

  app.get("/admin/users", requireAuth, async (req: AuthenticatedRequest, res) => {
    if (req.authUser!.is_admin !== 1) {
      publicError(res, 403, "Forbidden");
      return;
    }
    const users = await db.all(
      "SELECT id, email, is_admin FROM users ORDER BY id",
    );
    res.json(users.map((user) => ({ ...user, is_admin: Boolean(user.is_admin) })));
  });

  app.use((_req, res) => {
    publicError(res, 404, "Not found");
  });

  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    void error;
    publicError(res, 500, "Internal server error");
  });

  return app;
}
