// Sarge app UI. Plain JS, no build step. All email-derived text goes through esc().

// Proposed recovery fee from the business plan. Shown as "proposed" everywhere until pricing is final.
const FEE_RATE = 0.25;

const S = {
  data: null,
  householdId: safeGet("sarge.household"),
  view: safeGet("sarge.view") || "home",
  dialog: null, // { kind: "claim" | "email" | "import" | "new-household" | "household" | "fees", id }
  understood: false,
  pollTimer: null,
};

function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } }

const $ = (sel, root = document) => root.querySelector(sel);
// Phones and tablets: no drag and drop, and Return should start a new line, not send.
const TOUCH = window.matchMedia?.("(pointer: coarse)").matches ?? false;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ---------------- icons (Lucide style, ISC license) ---------------- */

const ICONS = {
  chevronsUp: '<path d="m17 11-5-5-5 5"/><path d="m17 18-5-5-5 5"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  package: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="m7.5 4.27 9 5.15"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r="1"/>',
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  trend: '<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>',
  timer: '<path d="M10 2h4"/><path d="m12 14 3-3"/><circle cx="12" cy="14" r="8"/>',
  arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  lock: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  send: '<path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z"/><path d="m21.854 2.147-10.94 10.939"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M14 8H8"/><path d="M16 12H8"/><path d="M13 16H8"/>',
  mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
  percent: '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m15 9-6 6"/><path d="M9 9h.01"/><path d="M15 15h.01"/>',
  house: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  layers: '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  sliders: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  key: '<path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4"/><path d="m21 2-9.6 9.6"/><circle cx="7.5" cy="15.5" r="5.5"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5"/><path d="M12 3v12"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/>',
};
Object.assign(ICONS, {
  paperclip: '<path d="m16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551"/>',
  arrowUp: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
});

// The Sarge logo: three stacked chevrons in the brand greens.
const LOGO = `<svg class="logo" viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="11"><path d="M14 33 50 12l36 21" stroke="#487f5a"/><path d="M14 60 50 39l36 21" stroke="#82a07f"/><path d="M14 87 50 66l36 21" stroke="#bacdb8"/></g></svg>`;

const icon = (name) =>`<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ""}</svg>`;

/* ---------------- formatting ---------------- */

function money(amount, currency = "USD") {
  if (amount == null) return "";
  return new Intl.NumberFormat("en-US", { style: "currency", currency, minimumFractionDigits: 2 }).format(amount);
}
function daysLeft(deadline) {
  if (!deadline) return null;
  return Math.round((new Date(deadline + "T00:00:00Z") - new Date(S.data.config.today + "T00:00:00Z")) / 86400000);
}
function niceDate(iso) {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
const WORDS = ["Nothing", "One thing", "Two things", "Three things", "Four things", "Five things", "Six things", "Seven things", "Eight things", "Nine things", "Ten things"];

// Sum amounts by currency for a list of claims. Returns [[cur, amount], ...] with USD first.
function totals(list, pick = (c) => c.amount) {
  const by = {};
  for (const c of list) {
    const v = pick(c);
    if (v > 0) by[c.currency || "USD"] = (by[c.currency || "USD"] || 0) + v;
  }
  return Object.entries(by).sort(([a], [b]) => (a === "USD" ? -1 : b === "USD" ? 1 : a.localeCompare(b)));
}
function totalHtml(list, pick) {
  const t = totals(list, pick);
  if (!t.length) return money(0);
  const [first, ...rest] = t;
  return `${money(first[1], first[0])}${rest.map(([c, v]) => `<small>+ ${money(v, c)}</small>`).join("")}`;
}

/* ---------------- claim wording ---------------- */

const KIND = {
  return_window: { icon: "package", noun: "return", label: "item value", desc: "Check the return terms. You may need to send the item back." },
  price_drop: { icon: "tag", noun: "price drop", label: "potential refund", desc: "Check today's price. The store may refund the difference." },
  late_delivery: { icon: "truck", noun: "shipping refund", label: "potential refund", desc: "It arrived late and you paid for shipping." },
  flight_comp: { icon: "plane", noun: "flight claim", label: "potential compensation", desc: "Your flight was disrupted. The airline may owe you cash." },
  flight_refund: { icon: "plane", noun: "flight refund", label: "potential refund", desc: "If you didn't fly, the airline owes you a refund." },
  sub_duplicate: { icon: "copy", noun: "double charge", label: "potential refund", desc: "You were charged twice for the same thing." },
  sub_price_increase: { icon: "trend", noun: "price hike", label: "more per year", desc: "Your price went up. Ask for the old rate, or cancel." },
  sub_trial_ending: { icon: "timer", noun: "free trial", label: "charge you can stop", desc: "Cancel before it turns into a paid plan." },
};
function shortTitle(c) {
  const m = c.merchant || "";
  return {
    return_window: `${m} return`,
    price_drop: `${m} price drop`,
    late_delivery: `${m} late delivery`,
    flight_comp: `${m} flight ${c.facts?.cancelled ? "cancellation" : "delay"}`,
    flight_refund: `${m} flight refund`,
    sub_duplicate: `${m} double charge`,
    sub_price_increase: `${m} price hike`,
    sub_trial_ending: `${m} free trial`,
  }[c.type] || c.title;
}
function statusText(c) {
  const avoid = { approved: "Approved, cancel it next", filed: "Cancel request sent", paid: "Saved", denied: "Didn't work", dismissed: "Dismissed" };
  const ret = { approved: "Returning", filed: "Return sent", paid: "Refunded", dismissed: "Kept" };
  const base = { found: "Not filed", approved: "Approved, ready to send", filed: "Filed, waiting to hear back", paid: "Paid", denied: "Denied", dismissed: "Dismissed" };
  return (c.valueKind === "avoid" ? avoid : c.valueKind === "return" ? ret : {})[c.status] || base[c.status];
}
function deadlineBadge(c) {
  const d = daysLeft(c.deadline);
  if (d == null || ["paid", "denied", "dismissed"].includes(c.status)) return "";
  if (d < 0) return `<span class="badge bad">Expired</span>`;
  return `<span class="badge">${icon("clock")}${d === 0 ? "Last day" : d === 1 ? "1 day left" : `${d} days left`}</span>`;
}
function moneyLine(c) {
  if (c.type === "price_drop" && c.amount == null) return `<div class="money none">Enter today's price to check</div>`;
  if (c.type === "price_drop" && c.amount === 0) return `<div class="money none">No price drop yet</div>`;
  if (c.amount == null) return `<div class="money none">Amount needs review</div>`;
  return `<div class="money">${money(c.amount, c.currency)} <span>${KIND[c.type]?.label || ""}</span></div>`;
}
// The proposed fee applies only to money owed. Returns and cancelled charges are the user's own money.
const feeApplies = (c) => c.valueKind === "recover" && c.amount > 0;

function sortClaims(list) {
  return list.slice().sort((a, b) => {
    const da = daysLeft(a.deadline) ?? 9999;
    const db = daysLeft(b.deadline) ?? 9999;
    return da !== db ? da - db : (b.amount ?? -1) - (a.amount ?? -1);
  });
}

/* ---------------- data ---------------- */

// Desktop app: calls go over the IPC bridge. Browser dev server: plain fetch.
async function api(method, path, body) {
  if (window.sarge?.request) {
    const r = await window.sarge.request(method, path, body);
    if (!r.ok) throw new Error(r.error || "Request failed");
    return r.data;
  }
  const res = await fetch(path, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove("show"), 2600);
}

async function load() {
  try {
    const q = S.householdId ? `?household=${encodeURIComponent(S.householdId)}` : "";
    S.data = await api("GET", `/api/state${q}`);
    if (S.data.household) {
      S.householdId = S.data.household.id;
      safeSet("sarge.household", S.householdId);
    }
    render();
    clearTimeout(S.pollTimer);
    if (S.data.processing) S.pollTimer = setTimeout(load, 2000);
  } catch (err) {
    $("#app").innerHTML = `<main class="main"><section class="view"><header class="intro"><div><h1>Can't reach Sarge</h1><p>${esc(err.message)}</p></div></header></section></main>`;
  }
}

/* ---------------- render ---------------- */

function render() {
  const d = S.data;
  const h = d.household;
  const review = d.claims.filter((c) => c.status === "found");
  const views = { home: homeView, claims: claimsView, receipts: receiptsView, settings: settingsView, claim: claimPage };
  if (!views[S.view] || (S.view === "claim" && !d.claims.some((c) => c.id === S.claimId))) S.view = "home";

  if (!h) {
    $("#app").innerHTML = `<div class="content"><main class="main"><section class="view">${welcomeView()}</section></main></div>`;
    return renderDialog();
  }
  const initial = esc((h.ownerName || h.name || "S").trim().charAt(0).toUpperCase());
  const active = sortClaims(d.claims.filter((c) => c.status === "approved" || c.status === "filed"));
  const brand = `<div class="brand">${LOGO}<span>Sarge</span></div>`;

  $("#app").innerHTML = `<div class="shell ${S.sideOpen ? "side-open" : ""}">
    <div class="side-scrim" data-act="toggle-side"></div>
    <aside class="sidebar" aria-label="Sarge navigation">
      <div class="side-head">${brand}<button class="icon-btn side-close" data-act="toggle-side" aria-label="Close menu">${icon("x")}</button></div>
      <button class="new-btn" data-dialog="import">${icon("plus")}Add emails</button>
      ${navItem("home", "house", "Home", review.length)}
      ${navItem("claims", "layers", "My claims")}
      ${navItem("receipts", "receipt", "Receipts")}
      <div class="side-scroll">
        ${review.length ? `<div class="side-label">To review</div>${sortClaims(review).map(sideClaim).join("")}` : ""}
        ${active.length ? `<div class="side-label">In progress</div>${active.map(sideClaim).join("")}` : ""}
      </div>
      <div class="side-foot"><button class="account ${S.view === "settings" ? "active" : ""}" data-nav="settings"><span class="person">${initial}</span><span class="grow"><strong>${esc(h.name)}</strong><small>Settings</small></span></button></div>
    </aside>
    <div class="content">
      <header class="mobile-bar"><button class="icon-btn" data-act="toggle-side" aria-label="Open menu">${icon("menu")}</button>${brand}</header>
      <main class="main"><section class="view">${notices()}${views[S.view]()}</section></main>
      ${S.view === "home" ? composer() : ""}
    </div>
  </div>`;
  if (S.view === "home") wireComposer();
  renderDialog();
}

function navItem(view, ic, label, count) {
  return `<button type="button" class="side-item ${S.view === view ? "active" : ""}" data-nav="${view}">${icon(ic)}<span class="grow">${label}</span>${count ? `<span class="side-count">${count}</span>` : ""}</button>`;
}

function sideClaim(c) {
  const d = daysLeft(c.deadline);
  const meta = c.status === "found" && d != null && d >= 0 && d <= 3 ? `<span class="side-meta urgent">${d === 0 ? "Today" : `${d}d left`}</span>`
    : c.amount ? `<span class="side-meta">${money(c.amount, c.currency)}</span>` : "";
  return `<button type="button" class="side-item ${S.view === "claim" && S.claimId === c.id ? "active" : ""}" data-claim="${esc(c.id)}"><span class="grow">${esc(shortTitle(c))}</span>${meta}</button>`;
}

function composer() {
  return `<div class="composer-wrap"><form class="composer" id="composer">
      <textarea id="composer-text" rows="1" placeholder="Paste an order, flight or subscription email..." aria-label="Paste an email"></textarea>
      <div class="composer-row">
        <label class="icon-btn" title="Attach .eml or .mbox files">${icon("paperclip")}<input type="file" id="composer-files" multiple accept=".eml,.mbox,.txt,message/rfc822" hidden></label>
        <span class="composer-hint" id="import-status">${TOUCH ? "Tap the clip to attach .eml files" : "Or drop .eml / .mbox files here"}</span>
        <button class="send" type="submit" id="composer-send" aria-label="Add this email" disabled>${icon("arrowUp")}</button>
      </div>
    </form><p class="composer-note">Only receipt-like emails are read. Everything stays on your computer.</p></div>`;
}

function wireComposer() {
  const form = $("#composer");
  const text = $("#composer-text");
  const send = $("#composer-send");
  const grow = () => {
    text.style.height = "auto";
    text.style.height = Math.min(text.scrollHeight, 200) + "px";
    send.disabled = !text.value.trim();
  };
  text.addEventListener("input", grow);
  text.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !TOUCH) {
      e.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (text.value.trim()) doImport([], text.value);
  });
  $("#composer-files").addEventListener("change", (e) => readFiles(e.target.files));
  form.addEventListener("dragover", (e) => {
    e.preventDefault();
    form.classList.add("over");
  });
  form.addEventListener("dragleave", () => form.classList.remove("over"));
  form.addEventListener("drop", (e) => {
    e.preventDefault();
    form.classList.remove("over");
    readFiles(e.dataTransfer.files);
  });
}

function claimPage() {
  const built = claimDialog(S.claimId);
  if (!built) return "";
  return `<button class="link back" data-nav="claims">${icon("arrow")}My claims</button>
    <header class="intro"><div><h1>${esc(built.title)}</h1></div></header>
    <div class="panel">${built.body}</div>`;
}

function notices() {
  const d = S.data;
  const out = [];
  if (d.household.demo) out.push(`<div class="notice">${icon("info")}<span>Demo with sample emails. Nothing here is real.</span></div>`);
  if (!d.config.hasKey && !d.household.demo) out.push(`<div class="notice warn">${icon("key")}<span>Sarge needs your Anthropic API key before it can read new emails.</span><button class="button small" data-nav="settings">Add key</button></div>`);
  if (d.processing) out.push(`<div class="notice">${icon("clock")}<span>Reading your emails. This page updates when it's done.</span></div>`);
  const failed = d.emails.filter((e) => e.status === "failed" || e.status === "needs_key").length;
  if (failed && !d.processing) out.push(`<div class="notice warn">${icon("info")}<span>${failed} email${failed > 1 ? "s" : ""} couldn't be read. Nothing was assumed about them.</span><button class="button small" data-act="retry">Retry</button></div>`);
  return out.join("");
}

function homeView() {
  const d = S.data;
  const review = sortClaims(d.claims.filter((c) => c.status === "found"));
  const auto = d.household.autoApprove;
  if (!d.emails.length) {
    return `<header class="intro"><div><h1>Let's find your money.</h1><p>Add your order, flight and subscription emails. Sarge looks for refunds you're owed and deadlines about to pass.</p></div></header>
      <div class="empty">${icon("mail")}<div><h3>No emails yet</h3><p>Drop in .eml files, a Gmail export, or paste an email. Only receipt-like emails are read.</p><button class="button primary" data-dialog="import">${icon("upload")}Add emails</button></div></div>`;
  }
  // Headline counts only money owed. Returns and cancellable charges are mentioned separately.
  const refundish = review.filter((c) => c.valueKind === "recover");
  const stoppable = review.filter((c) => c.valueKind === "avoid");
  const returns = review.filter((c) => c.valueKind === "return");
  const usdKeep = totals(refundish.filter(feeApplies)).find(([c]) => c === "USD");
  const heading = review.length ? `${WORDS[review.length] || `${review.length} things`} to review.` : "You're all caught up.";
  const cards = review.slice(0, 4);
  return `<header class="intro"><div><h1>${heading}</h1><p>${review.length ? "A quick look from you. Sarge writes each claim for you to send." : "Sarge checks again every time you add emails."}</p></div></header>
    <div class="hero">
      <div><div class="label">Potential money back</div><div class="total">${totalHtml(refundish)}</div>
        <p class="total-note">${usdKeep ? `Estimated you keep <strong>${money(usdKeep[1] * (1 - FEE_RATE))}</strong> after the proposed ${FEE_RATE * 100}% fee.` : "Nothing waiting right now."}${stoppable.length ? ` Plus ${totals(stoppable).map(([c, v]) => money(v, c)).join(" + ")} in charges you can stop.` : ""}${returns.length ? ` ${returns.length} return window${returns.length > 1 ? "s" : ""} open.` : ""}</p></div>
      <div class="reassure">${icon("shield")}<span>${auto ? "Clear-cut claims are approved automatically. You still send each one." : "You approve every claim before it goes anywhere."}</span></div>
    </div>
    ${cards.length ? `<div class="section-title"><h2>Start here</h2><span>Soonest deadline first</span></div>
    <div class="cards">${cards.map((c, i) => homeCard(c, i === 0)).join("")}</div>
    ${review.length > cards.length ? `<p class="footnote"><button class="link" data-nav="claims">See all ${review.length} in My claims</button></p>` : ""}
    <p class="footnote">${icon("lock")}<span>Nothing is sent until you approve it and send it yourself.</span></p>` : ""}`;
}

function homeCard(c, first) {
  const k = KIND[c.type] || {};
  const top = deadlineBadge(c) || `<span class="label">${esc(capitalize(k.noun || ""))}</span>`;
  return `<article class="card">
    <div class="card-top"><span class="iconbox">${icon(k.icon)}</span>${top}</div>
    <div><h3>${esc(shortTitle(c))}</h3><p>${esc(c.subtitle && c.subtitle !== c.merchant ? c.subtitle + ". " : "")}${k.desc || ""}</p></div>
    ${moneyLine(c)}
    <button type="button" class="button ${first ? "primary" : ""}" data-claim="${esc(c.id)}">Review ${k.noun || "claim"}${icon("arrow")}</button>
  </article>`;
}
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function claimRow(c, buttonLabel = "Review") {
  const k = KIND[c.type] || {};
  const d = daysLeft(c.deadline);
  const when = c.status === "found" && d != null && d >= 0 ? `${d === 0 ? "Last day" : `${d} day${d === 1 ? "" : "s"} left`} · ` : "";
  const amount = c.status === "paid" && c.paidAmount != null ? c.paidAmount : c.amount;
  return `<article class="list-row">
    <span class="iconbox">${icon(k.icon)}</span>
    <div class="list-copy"><h3>${esc(shortTitle(c))}</h3><p>${when}${esc(statusText(c))}${c.confidence === "check" && c.status === "found" ? " · Needs checking" : ""}</p></div>
    ${amount != null ? `<strong class="money">${money(amount, c.currency)}</strong>` : ""}
    <button type="button" class="button" data-claim="${esc(c.id)}">${buttonLabel}</button>
  </article>`;
}

function claimsView() {
  const claims = S.data.claims;
  const review = sortClaims(claims.filter((c) => c.status === "found"));
  const active = sortClaims(claims.filter((c) => c.status === "approved" || c.status === "filed"));
  const done = claims.filter((c) => ["paid", "denied", "dismissed"].includes(c.status)).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  const recovered = claims.filter((c) => c.status === "paid" && c.valueKind === "recover");
  const inFlight = active.filter((c) => c.valueKind === "recover");
  return `<header class="intro"><div><h1>My claims</h1><p>See what needs you, and what happens next.</p></div></header>
    <div class="hero">
      <div><div class="label">Recovered so far</div><div class="total">${totalHtml(recovered, (c) => c.paidAmount ?? c.amount)}</div>
      <p class="total-note">${inFlight.length ? `${totalHtml(inFlight).replace(/<\/?small>/g, " ")} in progress across ${inFlight.length} claim${inFlight.length > 1 ? "s" : ""}.` : "Money owed to you and paid back. The number that matters."}</p></div>
      <div class="reassure">${icon("send")}<span>Mark a claim paid when the money lands, so this stays accurate.</span></div>
    </div>
    <div class="section-title"><h2>Waiting for your review</h2><span>${review.length} item${review.length === 1 ? "" : "s"}</span></div>
    ${review.length ? `<div class="list">${review.map((c) => claimRow(c)).join("")}</div>` : `<div class="empty">${icon("check")}<div><h3>Nothing waiting</h3><p>New claims show up here after you add emails.</p></div></div>`}
    <div class="section-title"><h2>In progress</h2><span>${active.length} item${active.length === 1 ? "" : "s"}</span></div>
    ${active.length ? `<div class="list">${active.map((c) => claimRow(c, "Open")).join("")}</div>` : `<div class="empty">${icon("send")}<div><h3>No claims filed yet</h3><p>After you approve a claim and send it, its updates appear here.</p></div></div>`}
    ${done.length ? `<div class="section-title"><h2>Done</h2><span>${done.length} item${done.length === 1 ? "" : "s"}</span></div><div class="list">${done.map((c) => claimRow(c, "Open")).join("")}</div>` : ""}`;
}

const RECEIPT_KINDS = new Set(["order", "refund", "flight", "subscription_charge", "trial_notice", "price_increase", "delivery", "shipping_update"]);
const KIND_LABEL = { order: "Order", shipping_update: "Shipped", delivery: "Delivered", refund: "Refund", flight: "Flight", subscription_charge: "Subscription", trial_notice: "Free trial", price_increase: "Price change" };
const EMAIL_STATUS = { skipped: "Skipped, not a receipt", queued: "Waiting to be read", processing: "Reading now", failed: "Couldn't read", needs_key: "Needs API key", parsed: "Read, nothing to claim" };

function receiptsView() {
  const emails = S.data.emails;
  const receipts = emails.filter((e) => e.status === "parsed" && RECEIPT_KINDS.has(e.kind));
  const other = emails.filter((e) => !receipts.includes(e));
  const subs = S.data.household.subscriptions || [];
  const monthly = {};
  for (const s of subs) monthly[s.currency] = (monthly[s.currency] || 0) + s.monthly;
  return `<header class="intro"><div><h1>Your receipts</h1><p>Every order, ready when you need it.</p></div><button class="button primary" data-dialog="import">${icon("upload")}Add emails</button></header>
    ${receipts.length ? `<div class="list">${receipts.map((e) => `<article class="list-row">
      <span class="iconbox">${icon(e.kind === "flight" ? "plane" : e.kind?.startsWith("sub") || e.kind === "trial_notice" || e.kind === "price_increase" ? "repeat" : "receipt")}</span>
      <div class="list-copy"><h3>${esc(senderName(e.from))}</h3><p>${esc(KIND_LABEL[e.kind] || "")} · ${esc(e.subject)} · ${niceDate(e.date)}</p></div>
      <button type="button" class="button" data-email="${esc(e.id)}">View receipt</button></article>`).join("")}</div>`
      : `<div class="empty">${icon("receipt")}<div><h3>No receipts yet</h3><p>Add order, flight and subscription emails to see them here.</p></div></div>`}
    ${subs.length ? `<div class="section-title"><h2>Subscriptions</h2><span>About ${Object.entries(monthly).map(([c, v]) => money(v, c)).join(" + ")} a month</span></div>
      <div class="list">${subs.map((s) => `<article class="list-row"><span class="iconbox">${icon("repeat")}</span>
        <div class="list-copy"><h3>${esc(s.service)}</h3><p>${money(s.amount, s.currency)} per ${esc((s.period || "monthly").replace(/ly$/, ""))} · Last charged ${niceDate(s.lastCharge)}${s.nextCharge ? ` · Next ${niceDate(s.nextCharge)}` : ""}</p></div>
        <strong class="money">${money(s.monthly * 12, s.currency)}<span>a year</span></strong></article>`).join("")}</div>` : ""}
    ${other.length ? `<div class="section-title"><h2>Other emails</h2><span>${other.length} not used for claims</span></div>
      <div class="list">${other.map((e) => `<article class="list-row"><span class="iconbox">${icon("mail")}</span>
        <div class="list-copy"><h3>${esc(e.subject || "(no subject)")}</h3><p>${esc(EMAIL_STATUS[e.status] || e.status)} · ${esc(senderName(e.from))}</p></div>
        <button type="button" class="button" data-email="${esc(e.id)}">View</button></article>`).join("")}</div>` : ""}
    <p class="note">Order details and claim updates stay together, so you can always see where an amount came from. Skipped emails were never sent to the AI.</p>`;
}
const senderName = (from) => String(from || "").replace(/<[^>]*>/g, "").replace(/"/g, "").trim() || from || "Unknown sender";

function settingsView() {
  const d = S.data;
  const h = d.household;
  const cfg = d.config;
  const keyStatus = cfg.hasKey
    ? `Connected. ${cfg.keySource === "saved" ? "Saved on this computer, encrypted with your Windows account." : "Read from the environment."}`
    : "Not added yet. The demo works without it. Real emails need it.";
  return `<header class="intro"><div><h1>Your settings</h1><p>Your data stays on this computer. Your choice what Sarge reads.</p></div></header>
    <div class="connection"><span class="iconbox">${icon("mail")}</span><div><h3>Your emails</h3><p>${d.emails.length} email${d.emails.length === 1 ? "" : "s"} added. Sarge reads only receipts, orders, flights and subscriptions.</p></div>
      <button type="button" class="button primary" data-dialog="import">${icon("upload")}Add emails</button></div>
    <p class="note">Sarge doesn't connect to your inbox yet. Add emails as files or paste them, and see everything it read under Receipts.</p>
    <div class="connection"><span class="iconbox">${icon("key")}</span><div><h3>Anthropic API key</h3><p>${keyStatus}</p></div>
      ${cfg.canSaveKey
        ? `<div class="row"><input class="input" id="api-key" type="password" autocomplete="off" spellcheck="false" placeholder="${cfg.hasKey ? "Paste a new key to replace it" : "sk-ant-..."}"><button class="button primary" data-act="save-key">Save</button>${cfg.keySource === "saved" ? `<button class="button danger" data-act="clear-key">Remove</button>` : ""}</div>`
        : `<p class="status" style="width:100%">This build reads the key from .env (ANTHROPIC_API_KEY). Restart after changing it.</p>`}
    </div>
    <div class="section-title"><h2>How claims are handled</h2></div>
    <div class="list">
      <label class="permission" for="auto-approve"><span class="permission-copy"><strong>Approve automatically</strong><span>Approve clear-cut claims as soon as they're found, like a double charge or a late delivery fee. Returns, price checks and anything that needs checking still wait for you.</span><span>Approving never sends anything. You still send each claim yourself.</span></span>
        <input type="checkbox" role="switch" class="switch" id="auto-approve" ${h.autoApprove ? "checked" : ""}></label>
      <p class="permission-state">${h.autoApprove ? "On · Clear-cut claims skip the review step. Turn off anytime." : "Off · You review each claim first."}</p>
      <div class="list-row"><span class="iconbox">${icon("percent")}</span><div class="list-copy"><h3>Proposed recovery fee: ${FEE_RATE * 100}%</h3><p>No fee unless money is recovered. Not charged in this version.</p></div><button type="button" class="button" data-dialog="fees">See an example</button></div>
      <div class="list-row"><span class="iconbox">${icon("users")}</span><div class="list-copy"><h3>${esc(h.name)}</h3><p>Claims are signed by ${esc(h.ownerName || "nobody yet")}</p></div><button type="button" class="button" data-dialog="household">Edit</button></div>
      <div class="list-row"><span class="iconbox">${icon("house")}</span><div class="list-copy"><h3>Switch household</h3><p>Each household keeps its own emails and claims.</p></div>
        <select class="input" id="household" style="width:auto;min-width:170px">${d.households.map((x) => `<option value="${esc(x.id)}" ${x.id === h.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}<option value="__new">+ New household</option>${d.households.some((x) => x.demo) ? "" : `<option value="__demo">+ Demo household</option>`}</select></div>
    </div>`;
}

function welcomeView() {
  return `<div class="welcome"><div class="brand" style="margin-bottom:28px">${LOGO}<span>Sarge</span></div><header class="intro"><div><h1>Find the money you're owed.</h1><p>Sarge reads your order, flight and subscription emails, spots refunds you're owed and deadlines about to pass, and writes the claim for you to send.</p></div></header>
    <div class="hero"><div><div class="label">Get started</div><div class="inline"><button class="button primary" data-act="demo">Try the demo household${icon("arrow")}</button><button class="button" data-dialog="new-household">Start with my own emails</button></div></div></div>
    <div class="cards three">
      <article class="card"><span class="iconbox">${icon("upload")}</span><span class="step">01</span><h3>Add your emails</h3><p>Drop in receipts or a Gmail export.</p></article>
      <article class="card"><span class="iconbox">${icon("layers")}</span><span class="step">02</span><h3>Sarge finds claims</h3><p>Returns, price drops, late deliveries, flight delays, double charges.</p></article>
      <article class="card"><span class="iconbox">${icon("shield")}</span><span class="step">03</span><h3>You approve and send</h3><p>Every claim comes with a ready-to-send message.</p></article>
    </div>
    <p class="footnote">${icon("lock")}<span>Everything stays on this computer.</span></p></div>`;
}

/* ---------------- dialogs ---------------- */

function renderDialog() {
  const root = $("#modal-root");
  const dlg = S.dialog;
  if (!dlg) {
    root.innerHTML = "";
    return;
  }
  const builders = { claim: claimDialog, import: importDialog, "new-household": newHouseholdDialog, household: householdDialog, fees: feesDialog };
  if (dlg.kind === "email") return emailDialog(dlg.id);
  const built = builders[dlg.kind]?.();
  if (!built) {
    S.dialog = null;
    root.innerHTML = "";
    return;
  }
  root.innerHTML = shell(built.title, built.body);
  if (dlg.kind === "import") wireImport();
  $("[data-autofocus]", root)?.focus();
}

function shell(title, body) {
  return `<div class="modal-layer" data-act="backdrop"><section class="dialog" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="dialog-head"><h2>${esc(title)}</h2><button type="button" class="close" data-act="close" aria-label="Close">${icon("x")}</button></div>${body}</section></div>`;
}

function claimDialog(id) {
  const c = S.data.claims.find((x) => x.id === id);
  if (!c) return null;
  const f = c.facts || {};
  const avoid = c.valueKind === "avoid";
  const ret = c.valueKind === "return";
  const fee = feeApplies(c) ? Math.round(c.amount * FEE_RATE * 100) / 100 : 0;
  const costs = c.amount == null || c.amount === 0 ? "" : !feeApplies(c)
    ? `<div class="costs"><div><strong>${esc(KIND[c.type]?.label ? capitalize(KIND[c.type].label) : "Amount")}</strong><strong>${money(c.amount, c.currency)}</strong></div></div>`
    : `<div class="costs"><div><span>Potential refund</span><strong>${money(c.amount, c.currency)}</strong></div><div><span>Proposed Sarge fee · ${FEE_RATE * 100}%</span><span>${money(fee, c.currency)}</span></div><div><strong>Estimated you keep</strong><strong>${money(c.amount - fee, c.currency)}</strong></div></div>`;
  const priceInput = c.type === "price_drop" ? `<div class="block"><div class="block-title">Today's price</div><div class="inline"><input class="input money-input" id="current-price" inputmode="decimal" value="${c.input?.currentPrice ?? ""}" placeholder="0.00"><button class="button" data-act="save-price">Check</button></div><p>You paid ${money(f.paid, c.currency)}. Look it up on ${esc(c.merchant)}'s site and enter the price you see now.</p></div>` : "";
  const details = [];
  if (c.deadline) details.push(["Deadline", `${niceDate(c.deadline)} ${deadlineBadge(c)}`]);
  if (c.orderId) details.push(["Order", esc(c.orderId)]);
  if (f.flightNumber) details.push(["Flight", `${esc(f.flightNumber)}, ${esc(f.from || "")} to ${esc(f.to || "")}, ${niceDate(f.date)}`]);
  if (f.regime) details.push(["Rule", `${esc(f.regime)}${f.distance ? `, ${f.distance.toLocaleString("en-US")} km` : ""}`]);
  const dr = c.draft || {};
  const draft = `<div class="block"><div class="block-title">Message to send</div>
      <div class="inline" style="margin-bottom:8px"><input class="input" readonly value="${esc(dr.subject || "")}" aria-label="Subject" style="flex:1"><button class="button small" data-copy="subject">Copy</button></div>
      <textarea class="input" id="draft">${esc(dr.body || "")}</textarea>
      <div class="inline" style="margin-top:8px"><button class="button small primary" data-copy="body">${icon("copy")}Copy message</button><button class="button small" data-act="save-draft">Save edits</button>${c.draftEdited ? `<span class="status">Edited by you</span>` : ""}</div>
      ${dr.steps?.length ? `<ol class="steps">${dr.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}</div>`;

  let actions;
  if (c.status === "found") {
    actions = ret
      ? `<div class="dialog-actions"><button class="button" data-status="dismissed">Keep it</button><button class="button primary" data-status="approved">I'll return it</button></div>`
      : `${feeApplies(c) ? `<label class="check"><input type="checkbox" id="understood" ${S.understood ? "checked" : ""}><span>I understand the proposed fee and what needs checking.</span></label>` : ""}
        <div class="dialog-actions"><button class="button" data-status="dismissed">Not for me</button><span class="spacer"></span><button class="button" data-nav="claims">Go back</button>
        <button class="button primary" data-status="approved" ${(feeApplies(c) && !S.understood) || c.amount === 0 ? "disabled" : ""}>${avoid ? "I'll cancel it" : "Approve"}</button></div>`;
  } else if (c.status === "approved") {
    actions = draft + `<div class="dialog-actions"><button class="button" data-status="found">Undo</button><button class="button primary" data-status="filed">${avoid ? "I sent the cancel request" : ret ? "I sent the return" : "I sent it"}</button></div>`;
  } else if (c.status === "filed") {
    actions = `<div class="block"><div class="block-title">${avoid ? "Did it work?" : "Did the money arrive?"}</div><div class="inline"><input class="input money-input" id="paid" inputmode="decimal" value="${c.amount ?? ""}" placeholder="0.00" aria-label="Amount"><button class="button primary" data-status="paid">${avoid ? "Saved" : "Got paid"}</button><button class="button" data-status="denied">${avoid ? "Didn't work" : "Denied"}</button></div></div>
      <details class="more"><summary>Message you sent</summary>${draft}</details>`;
  } else {
    actions = `<div class="dialog-actions"><span class="status" style="margin-right:auto">${esc(statusText(c))}${c.status === "paid" && c.paidAmount != null ? ` · ${money(c.paidAmount, c.currency)}` : ""}</span><button class="button" data-status="found">Reopen</button></div>`;
  }

  return {
    title: shortTitle(c),
    body: `<p><strong>${esc(c.merchant || "")}</strong>${c.subtitle && c.subtitle !== c.merchant ? ` · ${esc(c.subtitle)}` : ""}</p>
      ${costs}${priceInput}
      <div class="block"><div class="block-title">Why Sarge flagged this</div><ul class="reasons">${(c.reasons || []).map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>
      ${details.length ? `<div class="block"><dl class="kv">${details.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl></div>` : ""}
      ${c.status === "found" ? `<p class="status">Nothing is sent from here. After you approve, Sarge shows the message for you to send.</p>` : ""}
      ${actions}
      <details class="more"><summary>Notes and source emails</summary>
        <div class="block"><textarea class="input" id="notes" style="min-height:80px" placeholder="Case number, who you talked to, what they said">${esc(c.notes || "")}</textarea>
        <div class="inline" style="margin-top:8px"><button class="button small" data-act="save-notes">Save notes</button>${(c.emailIds || []).map((id, i) => `<button class="button small" data-email="${esc(id)}">Email ${i + 1}</button>`).join("")}</div></div>
      </details>`,
  };
}

async function emailDialog(id) {
  const root = $("#modal-root");
  root.innerHTML = shell("Loading", `<p>One moment.</p>`);
  try {
    const { email: e } = await api("GET", `/api/emails/${encodeURIComponent(id)}`);
    if (S.dialog?.id !== id) return;
    root.innerHTML = shell(e.subject || "(no subject)", `<p><strong>${esc(senderName(e.from))}</strong> · ${niceDate(e.date)}</p>
      ${e.error ? `<div class="notice warn">${icon("info")}<span>${esc(e.error)}</span>${e.status === "skipped" ? `<button class="button small" data-read="${esc(e.id)}">Read it anyway</button>` : ""}</div>` : ""}
      ${e.warning ? `<div class="notice warn">${icon("info")}<span>${esc(e.warning)}</span></div>` : ""}
      <pre class="email-body">${esc(e.text)}</pre>
      ${e.extracted ? `<details class="more"><summary>What Sarge read${e.model ? ` (${esc(e.model)})` : ""}</summary><pre class="email-body">${esc(JSON.stringify(e.extracted, null, 2))}</pre></details>` : ""}`);
  } catch (err) {
    root.innerHTML = shell("Couldn't open this email", `<p>${esc(err.message)}</p>`);
  }
}

function importDialog() {
  return {
    title: "Add emails",
    body: `<p>Order confirmations, delivery notices, refunds, flight emails and subscription receipts.</p>
      <label class="drop" id="drop"><strong>${TOUCH ? "Choose .eml or .mbox files" : "Drop .eml or .mbox files here"}</strong><span>${TOUCH ? "Tap to open Files" : "or click to choose files"}</span><input type="file" id="files" multiple accept=".eml,.mbox,.txt,message/rfc822" hidden></label>
      <div class="block"><textarea class="input" id="pasted" style="min-height:120px" placeholder="Or paste the text of an email. Include the sender's address and the date if you can."></textarea>
      <div class="inline" style="margin-top:8px"><button class="button primary" data-act="import-paste">Add pasted email</button><span class="status" id="import-status"></span></div></div>
      <details class="more"><summary>Getting emails out of Gmail</summary><ul class="steps">
        <li>One email: open it, use the three dot menu, then Download message. That saves a .eml file.</li>
        <li>Many at once: in Google Takeout, export Mail and pick only the labels you need (Purchases, Travel). Up to 30 MB per import.</li></ul></details>
      <p class="status" style="margin-top:14px">${icon("lock")} Stored only on this computer. Emails that look like receipts are sent to Claude to read the facts. Everything else is skipped and never leaves this machine.</p>`,
  };
}

function newHouseholdDialog() {
  return {
    title: "New household",
    body: `<form id="new-household-form"><p>Each household keeps its own emails and claims.</p>
      <div class="block"><label class="field">Household name<input class="input" id="nh-name" required maxlength="80" placeholder="The Smith family" data-autofocus></label></div>
      <div class="block"><label class="field">Name to sign claims with<input class="input" id="nh-owner" maxlength="80" placeholder="Jordan Smith"></label></div>
      <div class="dialog-actions"><button class="button" type="button" data-act="close">Cancel</button><button class="button primary" type="submit">Create household</button></div></form>`,
  };
}

function householdDialog() {
  const h = S.data.household;
  return {
    title: "Household",
    body: `<div class="block"><label class="field">Household name<input class="input" id="h-name" maxlength="80" value="${esc(h.name)}" data-autofocus></label></div>
      <div class="block"><label class="field">Name to sign claims with<input class="input" id="h-owner" maxlength="80" value="${esc(h.ownerName || "")}" placeholder="Your full name"></label></div>
      <div class="dialog-actions"><button class="button danger" data-act="delete-household">Delete household</button><span class="spacer"></span><button class="button" data-act="close">Cancel</button><button class="button primary" data-act="save-household">Save</button></div>
      <p class="status">Deleting removes this household's emails and claims from this computer. It can't be undone.</p>`,
  };
}

function feesDialog() {
  return {
    title: "How the fee would work",
    body: `<p>Sarge plans to charge only when it gets you money. Here's a $100 refund:</p>
      <div class="costs"><div><span>Refund recovered</span><strong>$100.00</strong></div><div><span>Proposed Sarge fee · ${FEE_RATE * 100}%</span><span>$${(100 * FEE_RATE).toFixed(2)}</span></div><div><strong>You keep</strong><strong>$${(100 * (1 - FEE_RATE)).toFixed(2)}</strong></div></div>
      <p>No refund, no fee. Cancelled charges and returns you choose to make are yours to keep. The fee is a proposal and isn't charged in this version.</p>
      <div class="dialog-actions"><button class="button primary" data-act="close">Got it</button></div>`,
  };
}

/* ---------------- events ---------------- */

function setView(v) {
  S.view = v;
  S.sideOpen = false;
  safeSet("sarge.view", v);
  S.dialog = null;
  render();
  window.scrollTo(0, 0);
}
function openDialog(d) {
  S.dialog = d;
  S.understood = false;
  renderDialog();
}
function closeDialog() {
  S.dialog = null;
  renderDialog();
}

document.addEventListener("click", async (ev) => {
  if (ev.target.matches?.('[data-act="backdrop"]')) return closeDialog();
  const t = ev.target.closest("[data-nav],[data-act],[data-claim],[data-email],[data-status],[data-copy],[data-read],[data-dialog]");
  if (!t || t.dataset.act === "backdrop") return;
  try {
    if (t.dataset.nav) return setView(t.dataset.nav);
    if (t.dataset.dialog) return openDialog({ kind: t.dataset.dialog });
    if (t.dataset.claim) {
      S.claimId = t.dataset.claim;
      S.understood = false;
      return setView("claim");
    }
    if (t.dataset.email) return openDialog({ kind: "email", id: t.dataset.email });
    if (t.dataset.read) {
      await api("POST", `/api/emails/${encodeURIComponent(t.dataset.read)}/read`);
      toast("Reading this email");
      closeDialog();
      return load();
    }
    if (t.dataset.status) return setStatus(t.dataset.status);
    if (t.dataset.copy) {
      const c = S.data.claims.find((x) => x.id === S.claimId);
      const text = t.dataset.copy === "subject" ? c?.draft?.subject : $("#draft")?.value;
      if (window.sarge?.copy) await window.sarge.copy(text || "");
      else await navigator.clipboard.writeText(text || "");
      return toast("Copied");
    }
    const act = t.dataset.act;
    if (act === "close") return closeDialog();
    if (act === "toggle-side") {
      S.sideOpen = !S.sideOpen;
      return render();
    }
    if (act === "demo") {
      const { household } = await api("POST", "/api/demo");
      S.householdId = household.id;
      S.view = "home";
      return load();
    }
    if (act === "retry") {
      await api("POST", `/api/households/${S.householdId}/retry`);
      toast("Trying again");
      return load();
    }
    if (act === "import-paste") {
      const text = $("#pasted").value;
      if (!text.trim()) return toast("Paste an email first");
      return doImport([], text);
    }
    if (act === "save-price") return patchClaim({ input: { currentPrice: $("#current-price").value } }, "Price checked");
    if (act === "save-draft") return patchClaim({ draftBody: $("#draft").value }, "Draft saved");
    if (act === "save-notes") return patchClaim({ notes: $("#notes").value }, "Notes saved");
    if (act === "save-key") {
      const key = $("#api-key").value.trim();
      if (!key) return toast("Paste your API key first");
      await api("POST", "/api/settings/key", { apiKey: key });
      toast("Key saved");
      return load();
    }
    if (act === "clear-key") {
      if (!confirm("Remove the saved API key from this computer?")) return;
      await api("DELETE", "/api/settings/key");
      toast("Key removed");
      return load();
    }
    if (act === "save-household") {
      await api("PATCH", `/api/households/${S.householdId}`, { name: $("#h-name").value, ownerName: $("#h-owner").value });
      toast("Saved. Drafts now use this name.");
      S.dialog = null;
      return load();
    }
    if (act === "delete-household") {
      if (!confirm(`Delete "${S.data.household.name}" and all its emails and claims from this computer? This can't be undone.`)) return;
      await api("DELETE", `/api/households/${S.householdId}`);
      S.householdId = null;
      S.dialog = null;
      safeSet("sarge.household", "");
      return load();
    }
  } catch (err) {
    toast(err.message);
  }
});

document.addEventListener("change", async (ev) => {
  const t = ev.target;
  try {
    if (t.id === "understood") {
      S.understood = t.checked;
      const btn = $('[data-status="approved"]');
      if (btn) btn.disabled = !t.checked;
    }
    if (t.id === "auto-approve") {
      await api("PATCH", `/api/households/${S.householdId}`, { autoApprove: t.checked });
      toast(t.checked ? "Clear-cut claims will be approved automatically" : "You'll review each claim first");
      return load();
    }
    if (t.id === "household") {
      if (t.value === "__new") {
        t.value = S.householdId;
        return openDialog({ kind: "new-household" });
      }
      if (t.value === "__demo") {
        const { household } = await api("POST", "/api/demo");
        S.householdId = household.id;
      } else S.householdId = t.value;
      S.view = "home";
      return load();
    }
  } catch (err) {
    toast(err.message);
  }
});

document.addEventListener("submit", async (ev) => {
  if (ev.target.id !== "new-household-form") return;
  ev.preventDefault();
  try {
    const { household } = await api("POST", "/api/households", { name: $("#nh-name").value.trim(), ownerName: $("#nh-owner").value.trim() });
    S.householdId = household.id;
    S.view = "home";
    S.dialog = { kind: "import" };
    await load();
  } catch (err) {
    toast(err.message);
  }
});

document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && S.dialog) closeDialog();
});

async function setStatus(status) {
  const body = { status };
  if (status === "paid") body.paidAmount = $("#paid")?.value;
  const msg = { approved: "Approved. Your message is ready to send.", filed: "Marked as sent", paid: "Nice. Added to your total.", dismissed: "Dismissed", found: "Moved back to review" }[status];
  await patchClaim(body, msg);
  if (status === "dismissed") setView("home");
}

async function patchClaim(body, msg) {
  await api("PATCH", `/api/claims/${encodeURIComponent(S.claimId)}`, body);
  if (msg) toast(msg);
  await load();
}

function wireImport() {
  const drop = $("#drop");
  const input = $("#files");
  drop.addEventListener("dragover", (e) => {
    e.preventDefault();
    drop.classList.add("over");
  });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    readFiles(e.dataTransfer.files);
  });
  input.addEventListener("change", () => readFiles(input.files));
}

async function readFiles(fileList) {
  const files = [...fileList];
  if (!files.length) return;
  if (files.reduce((s, f) => s + f.size, 0) > 30 * 1024 * 1024) return toast("That's over 30 MB. Export fewer labels or split the file.");
  $("#import-status").textContent = `Reading ${files.length} file${files.length > 1 ? "s" : ""}...`;
  const payload = await Promise.all(files.map(async (f) => ({ name: f.name, content: await f.text() })));
  return doImport(payload, "");
}

async function doImport(files, pasted) {
  try {
    const r = await api("POST", `/api/households/${S.householdId}/import`, { files, pasted });
    const parts = [`${r.added} email${r.added === 1 ? "" : "s"} added`];
    if (r.skipped) parts.push(`${r.skipped} skipped as not receipts`);
    if (r.duplicates) parts.push(`${r.duplicates} already here`);
    if (r.unreadable.length) parts.push(`${r.unreadable.length} unreadable`);
    toast(parts.join(", "));
    S.dialog = null;
    if (r.added && S.view !== "home") S.view = "receipts";
    await load();
  } catch (err) {
    toast(err.message);
    const st = $("#import-status");
    if (st) st.textContent = "";
  }
}

load();
