// Dev web server. The desktop app (main.js) does not use this; it talks to lib/api.js over IPC.
// Run: npm start  (reads ANTHROPIC_API_KEY from .env), then open http://localhost:8080

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Store } from "./lib/store.js";
import { createApi, httpError } from "./lib/api.js";
import { hasKey, MODEL } from "./lib/extract.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");
const PORT = Number(process.env.PORT) || 8080;
const IMPORT_LIMIT = 30 * 1024 * 1024;
const JSON_LIMIT = 200 * 1024;

const store = new Store(path.join(here, "data", "sarge.json"));
const api = createApi(store);

function readJSON(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(httpError(413, `Upload too large. Limit is ${Math.round(limit / 1024 / 1024)} MB per import.`));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch {
        reject(httpError(400, "Body must be JSON"));
      }
    });
    req.on("error", reject);
  });
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon" };

function serveStatic(url, res) {
  const rel = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const file = path.resolve(PUBLIC, "." + rel);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: "Forbidden" });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: "Not found" });
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(data);
  });
}

function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (!url.pathname.startsWith("/api/")) return serveStatic(url, res);
  // Basic CSRF guard: browsers send Origin on cross-site requests.
  const origin = req.headers.origin;
  if (req.method !== "GET" && origin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return send(res, 403, { error: "Cross-origin request blocked" });
  }
  try {
    const isImport = /\/import$/.test(url.pathname);
    const body = req.method === "GET" ? {} : await readJSON(req, isImport ? IMPORT_LIMIT : JSON_LIMIT);
    const result = await api.handle(req.method, url.pathname, { query: Object.fromEntries(url.searchParams), body });
    send(res, 200, result);
  } catch (err) {
    if (!err.status) console.error(err);
    send(res, err.status || 500, { error: err.status ? err.message : "Something went wrong on the server." });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Sarge running at http://localhost:${PORT}`);
  console.log(hasKey() ? `Reading emails with ${MODEL}.` : "No ANTHROPIC_API_KEY found. The demo works, real imports will wait for a key.");
  api.pump();
});
