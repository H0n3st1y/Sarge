// Sarge's API, independent of transport. The desktop app calls it over IPC,
// the dev web server calls it over HTTP. Same logic either way.

import { summarize, STATUSES, autoApprovable } from "./store.js";
import { parseEmail, parsePasted, splitMbox, looksLikeMbox, looksLikeEml, fingerprint } from "./mime.js";
import { extractEmail, hasKey, looksRelevant, MODEL, resetClient } from "./extract.js";
import { demoEmails, DEMO_INPUTS } from "./samples.js";
import { todayISO } from "./dates.js";

const SKIP_NOTE = "Doesn't look like a receipt, order, flight or subscription email. Not sent to the AI.";
const NO_KEY = "No API key yet. Add it in Settings, then press Retry.";

export function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// keyStore: { save(key), clear(), source() } or null when keys come only from the environment.
export function createApi(store, { keyStore = null } = {}) {
  /* ---------------- email processing queue ---------------- */
  const CONCURRENCY = 3;
  let running = 0;
  const dirty = new Set();

  function pump() {
    while (running < CONCURRENCY) {
      const email = store.db.emails.find((e) => e.status === "queued");
      if (!email) break;
      if (!hasKey()) {
        for (const e of store.db.emails.filter((x) => x.status === "queued")) {
          e.status = "needs_key";
          e.error = NO_KEY;
        }
        store.save();
        break;
      }
      email.status = "processing";
      running++;
      extractEmail(email)
        .then(({ extracted, truncated, model }) => {
          email.extracted = extracted;
          email.status = "parsed";
          email.error = null;
          email.model = model;
          email.warning = truncated ? "Very long email. Only the first 60,000 characters were read." : null;
        })
        .catch((err) => {
          email.status = "failed";
          email.error = err.message || "Unknown error";
        })
        .finally(() => {
          running--;
          dirty.add(email.householdId);
          if (running === 0) flush();
          else store.save();
          pump();
        });
    }
  }

  function flush() {
    for (const id of dirty) if (store.household(id)) store.rebuild(id);
    dirty.clear();
    store.save();
  }

  /* ---------------- import ---------------- */

  function ingest(householdId, files = [], pasted = "") {
    const existing = new Set(store.emailsFor(householdId).map((e) => e.fingerprint));
    const result = { added: 0, duplicates: 0, skipped: 0, unreadable: [] };
    const parsed = [];
    for (const f of files) {
      const content = String(f.content || "");
      const name = String(f.name || "file").slice(0, 200);
      try {
        if (looksLikeMbox(content)) parsed.push(...splitMbox(content).map((raw) => ({ email: parseEmail(raw), source: name })));
        else if (looksLikeEml(content)) parsed.push({ email: parseEmail(content), source: name });
        else if (content.trim()) parsed.push({ email: parsePasted(content), source: name });
      } catch {
        result.unreadable.push(name);
      }
    }
    if (pasted.trim()) parsed.push({ email: parsePasted(pasted), source: "Pasted text" });

    for (const { email, source } of parsed) {
      if (!email.text) {
        result.unreadable.push(source);
        continue;
      }
      const fp = fingerprint(email);
      if (existing.has(fp)) {
        result.duplicates++;
        continue;
      }
      existing.add(fp);
      const relevant = looksRelevant(email);
      if (!relevant) result.skipped++;
      store.db.emails.push({
        id: store.id(), householdId, fingerprint: fp, source, ...email,
        status: relevant ? "queued" : "skipped", error: relevant ? null : SKIP_NOTE,
        extracted: null, importedAt: new Date().toISOString(),
      });
      result.added++;
    }
    store.save();
    pump();
    return result;
  }

  function loadDemo() {
    const h = store.addHousehold({ name: "Demo household", ownerName: "Alex Rivera", demo: true });
    seedDemo(h);
    return h;
  }

  // Fill a demo household with sample emails dated relative to today. Called again on any
  // later day, so the demo always shows the same three claims instead of expiring.
  function seedDemo(h) {
    store.db.emails = store.db.emails.filter((e) => e.householdId !== h.id);
    store.db.claims = store.db.claims.filter((c) => c.householdId !== h.id);
    for (const s of demoEmails()) {
      const email = parseEmail(s.raw);
      store.db.emails.push({
        id: store.id(), householdId: h.id, fingerprint: fingerprint(email), source: s.name, ...email,
        status: s.extracted ? "parsed" : "skipped", error: s.extracted ? null : SKIP_NOTE,
        extracted: s.extracted, model: s.extracted ? "demo data" : null, importedAt: new Date().toISOString(),
      });
    }
    h.demoDate = todayISO();
    store.rebuild(h.id);
    for (const c of store.claimsFor(h.id)) {
      if (c.type === "price_drop" && DEMO_INPUTS[c.subtitle] != null) store.updateClaim(c.id, { input: { currentPrice: DEMO_INPUTS[c.subtitle] } });
    }
  }

  /* ---------------- state ---------------- */

  function state(householdId) {
    const households = store.db.households.map(({ id, name, demo }) => ({ id, name, demo }));
    const h = store.household(householdId) || store.db.households[0] || null;
    // A demo made on an earlier day would show expired deadlines. Start it over with today's dates.
    if (h?.demo && h.demoDate !== todayISO()) seedDemo(h);
    if (h && h.rebuiltOn !== todayISO()) {
      store.rebuild(h.id);
      h.rebuiltOn = todayISO();
      store.save();
    }
    const emails = h
      ? store.emailsFor(h.id)
          .map(({ id, source, from, subject, date, status, error, warning, extracted }) => ({
            id, source, from, subject, date, status, error, warning, kind: extracted?.kind || null,
          }))
          .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      : [];
    const claims = h ? store.claimsFor(h.id) : [];
    return {
      config: settings(),
      households,
      household: h,
      emails,
      claims,
      summary: summarize(claims),
      processing: emails.some((e) => e.status === "queued" || e.status === "processing"),
    };
  }

  function settings() {
    return { hasKey: hasKey(), model: MODEL, today: todayISO(), canSaveKey: Boolean(keyStore), keySource: keyStore?.source() || (hasKey() ? "environment" : null) };
  }

  function mustHousehold(id) {
    const h = store.household(id);
    if (!h) throw httpError(404, "Household not found");
    return h;
  }

  function findEmail(id) {
    const e = store.db.emails.find((x) => x.id === id);
    if (!e) throw httpError(404, "Email not found");
    return e;
  }

  /* ---------------- routes ---------------- */

  const routes = [
    ["GET", /^\/api\/state$/, ({ query }) => state(query.household)],
    ["GET", /^\/api\/settings$/, () => settings()],
    ["POST", /^\/api\/settings\/key$/, ({ body }) => {
      if (!keyStore) throw httpError(400, "This build reads the key from .env. Set ANTHROPIC_API_KEY there and restart.");
      const key = String(body.apiKey || "").trim();
      if (!/^sk-ant-[\w-]{20,}$/.test(key)) throw httpError(400, "That doesn't look like an Anthropic API key. It should start with sk-ant-.");
      keyStore.save(key);
      resetClient();
      return settings();
    }],
    ["DELETE", /^\/api\/settings\/key$/, () => {
      if (!keyStore) throw httpError(400, "This build reads the key from .env.");
      keyStore.clear();
      resetClient();
      return settings();
    }],
    ["POST", /^\/api\/households$/, ({ body }) => ({ household: store.addHousehold({ name: body.name, ownerName: body.ownerName }) })],
    ["PATCH", /^\/api\/households\/([\w-]+)$/, ({ params: [id], body }) => {
      const h = mustHousehold(id);
      if (body.name !== undefined) h.name = String(body.name).slice(0, 80);
      if (body.ownerName !== undefined) h.ownerName = String(body.ownerName).slice(0, 80);
      if (body.autoApprove !== undefined) {
        h.autoApprove = body.autoApprove === true;
        // Turning it on also approves what's already waiting and qualifies.
        if (h.autoApprove) for (const c of store.claimsFor(id)) if (c.status === "found" && autoApprovable(c)) c.status = "approved";
      }
      store.rebuild(id);
      return { household: h };
    }],
    ["DELETE", /^\/api\/households\/([\w-]+)$/, ({ params: [id] }) => {
      mustHousehold(id);
      store.deleteHousehold(id);
      return { ok: true };
    }],
    ["POST", /^\/api\/households\/([\w-]+)\/import$/, ({ params: [id], body }) => {
      mustHousehold(id);
      return ingest(id, Array.isArray(body.files) ? body.files.slice(0, 500) : [], String(body.pasted || ""));
    }],
    ["POST", /^\/api\/households\/([\w-]+)\/retry$/, ({ params: [id] }) => {
      mustHousehold(id);
      for (const e of store.emailsFor(id)) {
        if (e.status === "failed" || e.status === "needs_key") {
          e.status = "queued";
          e.error = null;
        }
      }
      store.save();
      pump();
      return { ok: true };
    }],
    ["POST", /^\/api\/households\/([\w-]+)\/approve-all$/, ({ params: [id] }) => {
      mustHousehold(id);
      let n = 0;
      for (const c of store.claimsFor(id)) {
        // Returns are the user's call, and a price check needs today's price first.
        if (c.status === "found" && c.valueKind !== "return" && c.amount > 0) {
          c.status = "approved";
          n++;
        }
      }
      store.save();
      return { approved: n };
    }],
    ["POST", /^\/api\/demo$/, () => ({ household: loadDemo() })],
    ["GET", /^\/api\/emails\/([\w-]+)$/, ({ params: [id] }) => ({ email: findEmail(id) })],
    ["POST", /^\/api\/emails\/([\w-]+)\/read$/, ({ params: [id] }) => {
      const e = findEmail(id);
      e.status = "queued";
      e.error = null;
      store.save();
      pump();
      return { ok: true };
    }],
    ["PATCH", /^\/api\/claims\/([\w-]+)$/, ({ params: [id], body }) => {
      if (body.status && !STATUSES.includes(body.status)) throw httpError(400, "Unknown status");
      const c = store.updateClaim(id, body);
      if (!c) throw httpError(404, "Claim not found");
      return { claim: c };
    }],
  ];

  async function handle(method, pathname, { query = {}, body = {} } = {}) {
    for (const [m, re, fn] of routes) {
      const match = pathname.match(re);
      if (match && m === method) return fn({ params: match.slice(1), query, body: body || {} });
    }
    throw httpError(404, "Not found");
  }

  // Emails left mid-flight by a restart go back in the queue.
  for (const e of store.db.emails) if (e.status === "processing") e.status = "queued";
  store.save();

  return { handle, pump };
}
