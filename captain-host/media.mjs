import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";

export async function serveMedia(req, res, file, type, cacheControl = "no-store") {
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return false;
  const size = info.size;
  let start = 0, end = size - 1;
  const headers = {
    "Accept-Ranges": "bytes", "Cache-Control": cacheControl,
    "Content-Type": type, "X-Content-Type-Options": "nosniff",
  };
  const range = req.headers.range;
  if (range) {
    const parts = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (parts) {
      if (parts[1]) {
        start = Number(parts[1]);
        if (parts[2]) end = Math.min(end, Number(parts[2]));
      } else if (parts[2] && Number(parts[2]) > 0) {
        start = Math.max(0, size - Number(parts[2]));
      } else start = size;
    }
    if (!parts || start >= size || end < start) {
      res.writeHead(416, { ...headers, "Content-Range": "bytes */" + size }).end();
      return true;
    }
    headers["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
  }
  headers["Content-Length"] = Math.max(0, end - start + 1);
  res.writeHead(range ? 206 : 200, headers);
  if (req.method === "HEAD" || size === 0) res.end();
  else await pipeline(createReadStream(file, { start, end }), res);
  return true;
}
