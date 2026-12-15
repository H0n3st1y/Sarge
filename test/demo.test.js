import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs";
import { Store } from "../lib/store.js";
import { createApi } from "../lib/api.js";
import { addDays, todayISO } from "../lib/dates.js";

function tempApi() {
  const file = path.join(os.tmpdir(), `sarge-demo-test-${process.pid}-${Date.now()}.json`);
  const store = new Store(file);
  return { store, api: createApi(store), cleanup: () => fs.rmSync(file, { force: true }) };
}

test("demo household shows the deck's three claims", async () => {
  const { api, cleanup } = tempApi();
  try {
    const { household } = await api.handle("POST", "/api/demo");
    const s = await api.handle("GET", "/api/state", { query: { household: household.id } });
    assert.deepEqual(s.claims.map((c) => c.type).sort(), ["flight_refund", "price_drop", "return_window"]);
    assert.equal(s.claims.find((c) => c.type === "price_drop").amount, 30);
  } finally {
    cleanup();
  }
});

test("a month-old demo is rebuilt with today's dates instead of showing expired claims", async () => {
  const { store, api, cleanup } = tempApi();
  try {
    const { household } = await api.handle("POST", "/api/demo");
    // Pretend the demo was created 30 days ago: shift every date back and mark it stale.
    const h = store.household(household.id);
    h.demoDate = addDays(todayISO(), -30);
    for (const c of store.claimsFor(h.id)) c.status = "dismissed";
    store.save();

    const s = await api.handle("GET", "/api/state", { query: { household: household.id } });
    assert.equal(store.household(household.id).demoDate, todayISO());
    assert.equal(s.claims.length, 3);
    assert.ok(s.claims.every((c) => c.status === "found"));
    assert.equal(s.claims.find((c) => c.type === "return_window").deadline, addDays(todayISO(), 2));
    assert.equal(s.emails.length, 4);
  } finally {
    cleanup();
  }
});
