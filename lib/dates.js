// Date helpers. Everything is a plain "YYYY-MM-DD" string so math stays timezone safe.

export const DAY_MS = 86400000;

const pad = (n) => String(n).padStart(2, "0");

export function parseISO(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(s + "T00:00:00Z");
  return Number.isNaN(d.getTime()) ? null : d;
}

export function isISO(s) {
  return parseISO(s) !== null;
}

export function toISO(d) {
  return d.toISOString().slice(0, 10);
}

// Local calendar date, so "today" matches the user's wall clock.
export function todayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function addDays(iso, n) {
  const d = parseISO(iso);
  return d ? toISO(new Date(d.getTime() + n * DAY_MS)) : null;
}

// Whole days from a to b (positive when b is later).
export function daysBetween(a, b) {
  const da = parseISO(a);
  const db = parseISO(b);
  if (!da || !db) return null;
  return Math.round((db - da) / DAY_MS);
}

export function maxISO(...dates) {
  return dates.filter(isISO).sort().at(-1) ?? null;
}
