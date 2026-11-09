// Minimal, dependency-free email parser for .eml files and Gmail Takeout .mbox exports.
// Returns { messageId, from, fromEmail, senderDomain, subject, date, text }.

import { createHash } from "node:crypto";

export function splitMbox(raw) {
  // mbox separates messages with lines starting "From " at column 0.
  const parts = String(raw).split(/\r?\n(?=From [^\r\n]*\r?\n)/);
  return parts
    .map((p) => p.replace(/^From [^\r\n]*\r?\n/, ""))
    .map((p) => p.replace(/^>(>*From )/gm, "$1")) // undo mboxrd quoting
    .filter((p) => /^[\w-]+:/m.test(p.slice(0, 2000)));
}

export function looksLikeMbox(raw) {
  return /^From [^\r\n]*\r?\n[\w-]+:/.test(String(raw).slice(0, 2000));
}

export function looksLikeEml(raw) {
  const head = String(raw).slice(0, 4000);
  return /^(from|subject|date|received|return-path|message-id|delivered-to|mime-version):/im.test(head) && /\r?\n\r?\n/.test(head + "\n\n");
}

export function parseEmail(raw) {
  const { headers, body } = splitHeaders(String(raw));
  const from = decodeWords(headers["from"] || "");
  const fromEmail = (from.match(/<([^>]+)>/)?.[1] || from.match(/[\w.+-]+@[\w.-]+/)?.[0] || "").toLowerCase();
  const domain = fromEmail.split("@")[1] || "";
  const date = headers["date"] ? new Date(headers["date"]) : null;
  const { plain, html } = collectText(headers, body);
  const text = chooseText(plain, html);
  return {
    messageId: (headers["message-id"] || "").trim() || null,
    from,
    fromEmail,
    senderDomain: rootDomain(domain),
    subject: decodeWords(headers["subject"] || "").trim(),
    date: date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
    text,
  };
}

// Pasted text with no headers: treat the whole thing as the body.
export function parsePasted(text) {
  const firstLine = text.trim().split(/\r?\n/)[0]?.slice(0, 120) || "Pasted email";
  const fromEmail = (text.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0] || "").toLowerCase();
  return {
    messageId: null,
    from: fromEmail,
    fromEmail,
    senderDomain: rootDomain(fromEmail.split("@")[1] || ""),
    subject: firstLine,
    date: null,
    text: cleanText(text),
  };
}

export function fingerprint(email) {
  const basis = email.messageId || `${email.fromEmail}|${email.subject}|${email.date}|${email.text.slice(0, 500)}`;
  return createHash("sha256").update(basis).digest("hex").slice(0, 24);
}

// "shipment-tracking.amazon.com" -> "amazon.com". Good enough for retailer matching.
export function rootDomain(domain) {
  const parts = String(domain).toLowerCase().split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const twoLevel = /^(co|com|org|net|ac|gov)$/.test(parts.at(-2)) && parts.at(-1).length === 2;
  return parts.slice(twoLevel ? -3 : -2).join(".");
}

/* ---------------- internals ---------------- */

function splitHeaders(raw) {
  const m = raw.match(/\r?\n\r?\n/);
  const headText = m ? raw.slice(0, m.index) : raw;
  const body = m ? raw.slice(m.index + m[0].length) : "";
  const headers = {};
  const unfolded = headText.replace(/\r?\n[ \t]+/g, " ");
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i <= 0) continue;
    const name = line.slice(0, i).trim().toLowerCase();
    if (!(name in headers)) headers[name] = line.slice(i + 1).trim();
  }
  return { headers, body };
}

function param(header, name) {
  const re = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, "i");
  const m = String(header || "").match(re);
  return m ? m[1] ?? m[2] : null;
}

function collectText(headers, body, acc = { plain: "", html: "" }, depth = 0) {
  const ctype = (headers["content-type"] || "text/plain").toLowerCase();
  if (depth > 8) return acc;
  if (ctype.startsWith("multipart/")) {
    const boundary = param(headers["content-type"], "boundary");
    if (!boundary) return acc;
    const esc = boundary.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const sections = body.split(new RegExp(`\\r?\\n?--${esc}(?:--)?[ \\t]*\\r?\\n?`));
    for (const section of sections) {
      if (!section.trim()) continue;
      const part = splitHeaders(section);
      collectText(part.headers, part.body, acc, depth + 1);
    }
    return acc;
  }
  if (/attachment/i.test(headers["content-disposition"] || "")) return acc;
  if (!ctype.startsWith("text/")) return acc;
  const charset = param(headers["content-type"], "charset") || "utf-8";
  const decoded = decodeBody(body, headers["content-transfer-encoding"], charset);
  if (ctype.startsWith("text/html")) acc.html += decoded + "\n";
  else acc.plain += decoded + "\n";
  return acc;
}

function decodeBody(body, encoding, charset) {
  const enc = String(encoding || "").toLowerCase().trim();
  let bytes;
  if (enc === "base64") bytes = Buffer.from(body.replace(/\s+/g, ""), "base64");
  else if (enc === "quoted-printable") bytes = qpToBytes(body);
  else bytes = Buffer.from(body, "latin1");
  return decodeBytes(bytes, charset);
}

function decodeBytes(bytes, charset) {
  try {
    return new TextDecoder(charset.toLowerCase(), { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function qpToBytes(s) {
  const clean = s.replace(/=\r?\n/g, "");
  const out = [];
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (c === "=" && /^[0-9A-Fa-f]{2}$/.test(clean.slice(i + 1, i + 3))) {
      out.push(parseInt(clean.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      out.push(clean.charCodeAt(i) & 0xff);
    }
  }
  return Buffer.from(out);
}

// RFC 2047 encoded words: =?utf-8?B?...?= and =?utf-8?Q?...?=
export function decodeWords(s) {
  return String(s)
    .replace(/(=\?[^?]+\?[bqBQ]\?[^?]*\?=)\s+(?==\?)/g, "$1")
    .replace(/=\?([^?]+)\?([bqBQ])\?([^?]*)\?=/g, (_, charset, enc, data) => {
      const bytes = enc.toUpperCase() === "B"
        ? Buffer.from(data, "base64")
        : qpToBytes(data.replace(/_/g, " "));
      return decodeBytes(bytes, charset);
    });
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", reg: "(R)", copy: "(C)", trade: "(TM)", mdash: "-", ndash: "-", hellip: "...", rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"', euro: "EUR ", pound: "GBP " };

export function htmlToText(html) {
  return String(html)
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6]|table|section)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, "\t")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

function cleanText(t) {
  return String(t)
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function chooseText(plain, html) {
  const p = cleanText(plain);
  const h = html ? cleanText(htmlToText(html)) : "";
  // Many retailers send a stub text/plain part. Prefer HTML when it carries much more.
  if (!p) return h;
  if (h.length > p.length * 1.5 && p.length < 400) return h;
  return p;
}
