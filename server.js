// Dev web server. The desktop app (main.js) does not use this; it talks to lib/api.js over IPC.
// Run: npm start  (reads ANTHROPIC_API_KEY from .env), then open http://localhost:8080
//
// Phone mode: npm run phone
// Serves Sarge to phones on the same Wi-Fi. It prints a link with a 6-digit access code;
// without that code, other devices on the network can load the page but not your data.

import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomInt, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Store } from "./lib/store.js";
import { createApi, httpError } from "./lib/api.js";
import { hasKey, MODEL } from "./lib/extract.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");
const PORT = Number(process.env.PORT) || 8080;
const IMPORT_LIMIT = 30 * 1024 * 1024;
const JSON_LIMIT = 200 * 1024;

const LAN = process.argv.includes("--lan");
// A new code every time phone mode starts. Old links stop working when you restart.
const CODE = LAN ? String(randomInt(100000, 1000000)) : null;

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

function serveStatic(url, res, extraHeaders = {}) {
  const rel = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const file = path.resolve(PUBLIC, "." + rel);
  if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, { error: "Forbidden" });
  fs.readFile(file, (err, data) => {
    if (err) return send(res, 404, { error: "Not found" });
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache", ...extraHeaders });
    res.end(data);
  });
}

function send(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(obj));
}

/* ---------------- phone mode access ---------------- */

const isLoopback = (req) => /^(::1|127\.|::ffff:127\.)/.test(req.socket.remoteAddress || "");
const sameCode = (given) => {
  const a = Buffer.from(String(given || ""));
  const b = Buffer.from(CODE);
  return a.length === b.length && timingSafeEqual(a, b);
};
const cookieCode = (req) => /(?:^|;\s*)sarge_code=(\d+)/.exec(req.headers.cookie || "")?.[1];

// The computer itself never needs the code. Other devices need it once per browser.
function allowed(req) {
  return !LAN || isLoopback(req) || sameCode(cookieCode(req));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (!url.pathname.startsWith("/api/")) {
    // Opening the printed link (…/?code=123456) remembers the code in a cookie for 30 days.
    const codeCookie = LAN && sameCode(url.searchParams.get("code"))
      ? { "Set-Cookie": `sarge_code=${CODE}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Strict` }
      : {};
    return serveStatic(url, res, codeCookie);
  }
  if (!allowed(req) && !(LAN && sameCode(new URL(req.headers.referer || "http://x/").searchParams.get("code")))) {
    return send(res, 401, { error: "This device isn't connected. Open the link Sarge printed on your computer, including the code." });
  }
  // Basic CSRF guard: a browser sends Origin on cross-site requests. Same-origin is fine.
  const origin = req.headers.origin;
  const sameOrigin = origin === `http://${req.headers.host}`;
  if (req.method !== "GET" && origin && !sameOrigin && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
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

// Addresses a phone on the same Wi-Fi can reach. VPNs (like Cloudflare WARP) and virtual
// adapters (WSL, Hyper-V, Docker, VirtualBox) are skipped: a phone can't reach those.
const VIRTUAL = /vEthernet|WSL|Hyper-V|WARP|VPN|VirtualBox|VMware|Docker|Tailscale|ZeroTier|Loopback|Bluetooth/i;
function lanAddresses() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
    (list || []).filter((a) => a.family === "IPv4" && !a.internal && !a.address.startsWith("169.254.")).map((a) => ({ name, ip: a.address, mask: a.netmask })));
  const real = all.filter((a) => !VIRTUAL.test(a.name) && a.mask !== "255.255.255.255");
  return real.length ? real : all;
}

server.listen(PORT, LAN ? "0.0.0.0" : "127.0.0.1", () => {
  console.log(`Sarge running at http://localhost:${PORT}`);
  console.log(hasKey() ? `Reading emails with ${MODEL}.` : "No ANTHROPIC_API_KEY found. The demo works, real imports will wait for a key.");
  if (LAN) {
    const ips = lanAddresses();
    console.log("\nPhone mode is on. On your iPhone (same Wi-Fi or hotspot), open:");
    for (const { name, ip } of ips) console.log(`   http://${ip}:${PORT}/?code=${CODE}    (${name})`);
    if (!ips.length) console.log("   (No network found. Connect this computer to Wi-Fi or your iPhone's hotspot, then restart.)");
    console.log(`\nAccess code: ${CODE}. It changes every time you restart phone mode.`);
    console.log("If Windows asks whether Node.js can use the network, allow it on Private networks.\n");
  }
  api.pump();
});
