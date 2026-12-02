import { createServer } from "node:http";
import { freshRoom, handleRoom, token } from "../supabase/functions/captain-api/room.mjs";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { resolve, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { customBoards } from "./custom-boards.mjs";
import { serveMedia } from "./media.mjs";

const bind = process.env.CAPTAIN_BIND || "0.0.0.0";
const allowedOrigin = process.env.CAPTAIN_ALLOWED_ORIGIN;
const databaseURL = process.env.CAPTAIN_DATABASE_URL;
const previewAudioDir = !allowedOrigin && bind === "127.0.0.1" ? process.env.CAPTAIN_PREVIEW_AUDIO_DIR : null;
const boardRoute = customBoards(process.env.CAPTAIN_CUSTOM_BOARD_DIR);
let database;
if (databaseURL) {
  let url;
  try { url = new URL(databaseURL); }
  catch { throw new Error("Invalid captain database configuration."); }
  if (
    bind !== "127.0.0.1" || url.hostname !== "127.0.0.1" ||
    !["postgres:", "postgresql:"].includes(url.protocol) ||
    url.username !== "captain_service" || !url.password || url.search || url.hash
  ) throw new Error("Persistent captain hosting requires loopback and the dedicated database role.");
  const { default: postgres } = await import("postgres");
  database = postgres(url.toString(), {
    ssl: false, max: 6, connect_timeout: 5, idle_timeout: 30,
    connection: { statement_timeout: 5000 },
  });
}
if (allowedOrigin) {
  const origin = new URL(allowedOrigin);
  if (origin.protocol !== "https:" || origin.origin !== allowedOrigin || bind !== "127.0.0.1") {
    throw new Error("Set a single HTTPS Pages origin and use loopback for the public API.");
  }
}

const root = fileURLToPath(new URL("../static/jeopardy", import.meta.url));
const rooms = new Map();
const types = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
  ".css": "text/css", ".mp3": "audio/mpeg", ".woff2": "font/woff2",
};

async function body(req) {
  let input = "";
  for await (const chunk of req) {
    input += chunk;
    if (input.length > 4096) throw new Error("Request too large");
  }
  return JSON.parse(input || "{}");
}

async function createRoom(count) {
  const room = freshRoom(count);
  if (database) {
    return database.begin(async sql => {
      // Serialize allocation so concurrent requests cannot exceed the room limit.
      await sql`select pg_advisory_xact_lock(hashtext('captain_rooms_create'))`;
      await sql`delete from public.captain_rooms where expires_at <= now()`;
      const [{ count: open }] = await sql`select count(*)::int as count from public.captain_rooms`;
      if (open >= 50) return undefined;
      for (let attempt = 0; attempt < 3; attempt++) {
        const code = token(4);
        const [created] = await sql`
          insert into public.captain_rooms (code, expires_at, state)
          values (${code}, ${new Date(room.expires)}, ${sql.json(room)})
          on conflict do nothing returning code
        `;
        if (created) return { code, host: room.host };
      }
      throw new Error("Could not allocate a room code");
    });
  }
  for (const [code, existing] of rooms) if (existing.expires <= Date.now()) rooms.delete(code);
  if (rooms.size >= 50) return undefined;
  let code = token(4);
  while (rooms.has(code)) code = token(4);
  rooms.set(code, room);
  return { code, host: room.host };
}

async function accessRoom(code, method, use) {
  if (!database) return use(rooms.get(code));
  if (method === "GET") {
    const [row] = await database`
      select state from public.captain_rooms where code = ${code} and expires_at > now()
    `;
    return use(row?.state);
  }
  return database.begin(async sql => {
    const [row] = await sql`
      select state from public.captain_rooms where code = ${code} and expires_at > now() for update
    `;
    const result = use(row?.state);
    if (result.status < 400) {
      await sql`update public.captain_rooms
        set state = ${sql.json(row.state)}, version = version + 1 where code = ${code}`;
    }
    return result;
  });
}

createServer(async (req, res) => {
  const send = (status, value) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(value));
  };
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/healthz" && req.method === "GET") {
      if (database) await database`select 1 from public.captain_rooms limit 1`;
      return send(200, { status: "ok" });
    }
    if (url.pathname === "/") { res.writeHead(302, { Location: "/jeopardy/" }); return res.end(); }
    if (url.pathname.startsWith("/jeopardy/preview-audio/")) {
      const name = url.pathname.slice("/jeopardy/preview-audio/".length);
      if (previewAudioDir && /^[a-z0-9-]+\.mp3$/.test(name) && ["GET", "HEAD"].includes(req.method) &&
          await serveMedia(req, res, resolve(previewAudioDir, name), "audio/mpeg")) return;
      return send(404, { error: "Recording unavailable in this preview" });
    }
    if (url.pathname.startsWith("/jeopardy/")) {
      const file = resolve(root, decodeURIComponent(url.pathname.slice(10)) || "index.html");
      if (!file.startsWith(root + "/") || !types[extname(file)]) return send(404, { error: "Not found" });
      if (extname(file) === ".mp3" && ["GET", "HEAD"].includes(req.method)) {
        if (await serveMedia(req, res, file, "audio/mpeg")) return;
        return send(404, { error: "Not found" });
      }
      const data = await readFile(file).catch(() => null);
      if (!data) return send(404, { error: "Not found" });
      res.writeHead(200, { "Content-Type": types[extname(file)], "Cache-Control": "no-store" });
      return res.end(data);
    }
    if (!url.pathname.startsWith("/captain-api/")) return send(404, { error: "Not found" });
    if (allowedOrigin) {
      res.setHeader("Vary", "Origin");
      if (req.headers.origin && req.headers.origin !== allowedOrigin) {
        return send(403, { error: "Origin not allowed" });
      }
      if (req.headers.origin === allowedOrigin) {
        res.setHeader("Access-Control-Allow-Origin", allowedOrigin);
        res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      }
      if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
    }
    if (url.pathname === "/captain-api/boards" || url.pathname.startsWith("/captain-api/boards/")) {
      return await boardRoute(req, res, url, send);
    }
    if (!["GET", "POST"].includes(req.method)) return send(405, { error: "Method not allowed" });
    const action = url.pathname.split("/").pop();
    if (action === "address" && req.method === "GET" && !allowedOrigin) {
      const lan = Object.values(networkInterfaces()).flat().filter(entry => entry.family === "IPv4" && !entry.internal);
      return send(200, { host: process.env.CAPTAIN_HOST || lan[0]?.address || "127.0.0.1" });
    }
    let data;
    try { data = req.method === "POST" ? await body(req) : {}; }
    catch { return send(400, { error: "Invalid request" }); }
    if (!data || typeof data !== "object" || Array.isArray(data)) return send(400, { error: "Invalid request" });
    if (action === "create" && req.method === "POST") {
      if (!Number.isInteger(data.count) || data.count < 2 || data.count > 10) return send(400, { error: "Choose two to ten teams" });
      const created = await createRoom(data.count);
      if (!created) return send(429, { error: "Too many open lobbies" });
      return send(200, created);
    }
    const code = url.searchParams.get("room") || "";
    if (!/^[a-f0-9]{8}$/.test(code)) return send(404, { error: "Lobby expired or unavailable" });
    const result = await accessRoom(code, req.method, room => {
      if (!room || room.expires <= Date.now()) return { status: 404, value: { error: "Lobby expired or unavailable" } };
      return handleRoom(room, action, req.method, data, req.headers.authorization,
        (status, value) => ({ status, value }));
    });
    return send(result.status, result.value);
  } catch {
    if (!res.headersSent) send(503, { error: "Lobby temporarily unavailable" });
    else res.end();
  }
}).listen(Number(process.env.PORT || 1314), bind);
