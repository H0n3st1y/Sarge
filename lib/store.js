// JSON file storage. Fine for the hand-run validation phase (20 households on one machine).
// Swap for a real database before anyone else's data touches a server.

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { findClaims } from "./rules.js";
import { draftFor } from "./drafts.js";
import { daysBetween, todayISO } from "./dates.js";

const EMPTY = { households: [], emails: [], claims: [] };

export class Store {
  constructor(file) {
    this.file = file;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = fs.existsSync(file) ? { ...EMPTY, ...JSON.parse(fs.readFileSync(file, "utf8")) } : structuredClone(EMPTY);
  }

  save() {
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2));
    fs.renameSync(tmp, this.file);
  }

  id() {
    return randomUUID();
  }

  household(id) {
    return this.db.households.find((h) => h.id === id) || null;
  }

  addHousehold({ name, ownerName, demo = false }) {
    const h = { id: this.id(), name: String(name || "My household").slice(0, 80), ownerName: String(ownerName || "").slice(0, 80), demo, createdAt: new Date().toISOString() };
    this.db.households.push(h);
    this.save();
    return h;
  }

  deleteHousehold(id) {
    this.db.households = this.db.households.filter((h) => h.id !== id);
    this.db.emails = this.db.emails.filter((e) => e.householdId !== id);
    this.db.claims = this.db.claims.filter((c) => c.householdId !== id);
    this.save();
  }

  emailsFor(householdId) {
    return this.db.emails.filter((e) => e.householdId === householdId);
  }

  claimsFor(householdId) {
    return this.db.claims.filter((c) => c.householdId === householdId);
  }

  // Re-run the rules over every parsed email and merge with saved claims.
  // Saved status, notes, inputs and edited drafts always survive a rebuild.
  rebuild(householdId, today = todayISO()) {
    const household = this.household(householdId);
    const records = this.emailsFor(householdId)
      .filter((e) => e.status === "parsed" && e.extracted)
      .map((e) => ({ ...e.extracted, emailId: e.id, emailDate: e.date ? e.date.slice(0, 10) : null, senderDomain: e.senderDomain }));
    const { claims: candidates, subscriptions } = findClaims(records, { today });

    const existing = new Map(this.claimsFor(householdId).map((c) => [c.key, c]));
    const keep = new Set();
    for (const cand of candidates) {
      keep.add(cand.key);
      const prev = existing.get(cand.key);
      const claim = prev
        ? { ...prev, ...cand, id: prev.id, status: prev.status, input: prev.input, notes: prev.notes, paidAmount: prev.paidAmount, createdAt: prev.createdAt }
        : { ...cand, id: this.id(), householdId, status: household?.autoApprove && autoApprovable(cand) ? "approved" : "found", input: null, notes: "", paidAmount: null, createdAt: new Date().toISOString() };
      applyInput(claim);
      if (!claim.draftEdited) claim.draft = draftFor(claim, household);
      claim.updatedAt = new Date().toISOString();
      if (prev) Object.assign(prev, claim);
      else this.db.claims.push(claim);
    }
    // Drop untouched claims that no longer apply (deadline passed, email removed).
    this.db.claims = this.db.claims.filter((c) => c.householdId !== householdId || keep.has(c.key) || c.status !== "found");
    for (const c of this.claimsFor(householdId)) {
      c.expired = !keep.has(c.key) && c.deadline ? daysBetween(today, c.deadline) < 0 : false;
    }
    const meta = this.household(householdId);
    if (meta) meta.subscriptions = subscriptions;
    this.save();
  }

  updateClaim(id, patch) {
    const c = this.db.claims.find((x) => x.id === id);
    if (!c) return null;
    const household = this.household(c.householdId);
    if (patch.status && STATUSES.includes(patch.status)) c.status = patch.status;
    if (patch.paidAmount !== undefined) c.paidAmount = toMoney(patch.paidAmount);
    if (patch.status === "paid" && c.paidAmount == null) c.paidAmount = c.amount;
    if (patch.notes !== undefined) c.notes = String(patch.notes).slice(0, 2000);
    if (patch.input !== undefined) {
      c.input = { currentPrice: toMoney(patch.input?.currentPrice) };
      applyInput(c);
      if (!c.draftEdited) c.draft = draftFor(c, household);
    }
    if (patch.draftBody !== undefined) {
      c.draft = { ...c.draft, body: String(patch.draftBody).slice(0, 10000) };
      c.draftEdited = true;
    }
    c.updatedAt = new Date().toISOString();
    this.save();
    return c;
  }
}

export const STATUSES = ["found", "approved", "filed", "paid", "denied", "dismissed"];

// "Approve automatically" only covers clear-cut money owed. Returns, price checks and
// anything flagged "check" always wait for the user. Approving never sends anything.
export function autoApprovable(c) {
  return c.valueKind === "recover" && c.confidence === "high" && c.amount > 0;
}

function toMoney(v) {
  const n = typeof v === "string" ? Number(v.replace(/[^0-9.]/g, "")) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

// Price drop amounts depend on what the user typed in.
function applyInput(c) {
  if (c.type !== "price_drop") return;
  const current = c.input?.currentPrice;
  if (current == null) {
    c.amount = null;
    return;
  }
  const diff = (c.facts.paid - current) * (c.facts.quantity || 1);
  c.amount = diff > 0 ? Math.round(diff * 100) / 100 : 0;
}

export function summarize(claims) {
  const add = (bucket, cur, v) => {
    if (v == null) return;
    bucket[cur] = Math.round(((bucket[cur] || 0) + v) * 100) / 100;
  };
  // recovered: money owed and paid back (the number Sarge is judged on).
  // saved: charges avoided by cancelling. returned: refunds from returns the user chose to make.
  // Kept apart so returns and cancellations never inflate "recovered".
  const s = { recovered: {}, saved: {}, returned: {}, inProgress: {}, found: {}, canSave: {}, counts: {} };
  const paidBucket = { recover: s.recovered, avoid: s.saved, return: s.returned };
  for (const c of claims) {
    s.counts[c.status] = (s.counts[c.status] || 0) + 1;
    const cur = c.currency || "USD";
    if (c.status === "paid") add(paidBucket[c.valueKind] || s.recovered, cur, c.paidAmount ?? c.amount);
    else if (c.status === "approved" || c.status === "filed") {
      if (c.valueKind === "recover") add(s.inProgress, cur, c.amount);
    } else if (c.status === "found" && c.valueKind === "recover") add(s.found, cur, c.amount);
    else if (c.status === "found" && c.valueKind === "avoid") add(s.canSave, cur, c.amount);
  }
  return s;
}
