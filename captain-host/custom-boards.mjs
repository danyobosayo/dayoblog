import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join, isAbsolute } from "node:path";
import { limits, makeBoard } from "../static/jeopardy/custom-board.mjs";
import { serveMedia } from "./media.mjs";

const idPattern = /^[a-f0-9]{24}$/;
const allowedTypes = new Map([
  ["image/jpeg", ".jpg"], ["image/png", ".png"], ["image/webp", ".webp"], ["audio/mpeg", ".mp3"],
]);
const maxBoards = 100;
const maxBody = Math.ceil(limits.total * 4 / 3) + 1024 ** 2;

class BoardError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function decodeMedia({ type, base64 }) {
  const bytes = Buffer.from(base64, "base64");
  const signature = bytes.subarray(0, 12);
  const valid = type === "image/jpeg" ? signature[0] === 255 && signature[1] === 216 && signature[2] === 255
    : type === "image/png" ? signature.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    : type === "image/webp" ? signature.toString("ascii", 0, 4) === "RIFF" && signature.toString("ascii", 8, 12) === "WEBP"
    : signature.toString("ascii", 0, 3) === "ID3" || (signature[0] === 255 && (signature[1] & 0xe0) === 0xe0);
  if (!valid) throw new BoardError("An attachment does not match its image or MP3 format.");
  return bytes;
}

async function readDraft(req) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json") {
    throw new BoardError("Send a board as JSON.", 415);
  }
  if (Number(req.headers["content-length"]) > maxBody) throw new BoardError("This board is too large.", 413);
  const chunks = [];
  let length = 0;
  // Keep the HTTP connection open long enough to return an error on an oversized upload.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    length += chunk.length;
    if (length > maxBody) throw new BoardError("This board is too large.", 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw new BoardError("The board is not valid JSON."); }
}

export function customBoards(directory) {
  if (directory && !isAbsolute(directory)) throw new Error("Set CAPTAIN_CUSTOM_BOARD_DIR to an absolute directory.");
  let publishing = false;
  const listIds = async () => (await readdir(directory).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  })).filter(id => idPattern.test(id));
  const manifest = (id) => readFile(join(directory, id, "board.json"), "utf8").then(JSON.parse).catch(error => {
    if (error.code === "ENOENT") return null;
    throw error;
  });

  async function publish(req) {
    if (publishing) throw new BoardError("Another board is being published. Try again shortly.", 429);
    publishing = true;
    try {
      const draft = await readDraft(req);
      const id = createHash("sha256").update(JSON.stringify(draft)).digest("hex").slice(0, 24);
      const entries = [];
      let board;
      try {
        board = makeBoard(draft, asset => {
          const index = entries.length;
          const file = String(index) + allowedTypes.get(asset.type);
          entries.push({ file, type: asset.type, data: decodeMedia(asset) });
          return "boards/" + id + "/media/" + index;
        });
      } catch (error) {
        throw new BoardError(error.message);
      }
      if (await manifest(id)) return id;
      if ((await listIds()).length >= maxBoards) throw new BoardError("The public board library is full.", 507);
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const temp = await mkdtemp(join(directory, ".board-"));
      try {
        const metadata = {
          id, publishedAt: new Date().toISOString(), title: board.title,
          files: entries.map(({ file, type }) => ({ file, type })),
        };
        await Promise.all(entries.map(entry => writeFile(join(temp, entry.file), entry.data, { mode: 0o600 })));
        await writeFile(join(temp, "board.json"), JSON.stringify({ ...metadata, board: {
          ...board, revision: "public-" + id,
        } }), { mode: 0o600 });
        await rename(temp, join(directory, id));
        return id;
      } finally {
        await rm(temp, { recursive: true, force: true });
      }
    } finally {
      publishing = false;
    }
  }

  return async (req, res, url, send) => {
    if (!directory) return send(503, { error: "Public boards are unavailable on this preview." });
    const path = url.pathname.split("/").slice(3);
    try {
      if (!path.length && req.method === "POST") return send(201, { id: await publish(req) });
      if (!path.length && req.method === "GET") {
        const boards = (await Promise.all((await listIds()).map(manifest))).filter(Boolean)
          .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
          .map(({ id, title, publishedAt }) => ({ id, title, publishedAt }));
        return send(200, boards);
      }
      if (!idPattern.test(path[0] || "") || !["GET", "HEAD"].includes(req.method)) {
        return send(404, { error: "Board not found." });
      }
      const entry = await manifest(path[0]);
      if (!entry) return send(404, { error: "Board not found." });
      if (path.length === 1 && req.method === "GET") return send(200, entry.board);
      if (path.length === 3 && path[1] === "media" && /^\d{1,3}$/.test(path[2])) {
        const file = entry.files[Number(path[2])];
        if (file && await serveMedia(req, res, join(directory, path[0], file.file), file.type, "public, max-age=86400, immutable")) return;
      }
      return send(404, { error: "Board not found." });
    } catch (error) {
      if (!(error instanceof BoardError)) throw error;
      return send(error.status, { error: error.message });
    }
  };
}
