import { test } from "node:test";
import assert from "node:assert/strict";
import { findClaims, compensationAmount } from "../lib/rules.js";
import { demoEmails, fullSampleEmails } from "../lib/samples.js";
import { parseEmail, fingerprint } from "../lib/mime.js";
import { addDays } from "../lib/dates.js";

const today = "2026-11-07";
const d = (n) => addDays(today, n);

function toRecords(samples) {
  return samples
    .filter((s) => s.extracted)
    .map((s, i) => {
      const e = parseEmail(s.raw);
      return { ...s.extracted, emailId: `e${i}`, emailDate: e.date.slice(0, 10), senderDomain: e.senderDomain };
    });
}
// The full sample set covers every claim type. The demo household uses a small subset.
const demoRecords = () => toRecords(fullSampleEmails(today));

const byType = (claims, type) => claims.filter((c) => c.type === type);

test("simple demo: only the pitch deck's three claims", () => {
  const { claims } = findClaims(toRecords(demoEmails(today)), { today });
  assert.deepEqual(claims.map((c) => c.type).sort(), ["flight_refund", "price_drop", "return_window"]);
  assert.equal(claims.find((c) => c.type === "return_window").deadline, d(2));
  assert.equal(claims.find((c) => c.type === "flight_refund").amount, 189);
});

test("demo: Nike return window has 2 days left, counted from delivery", () => {
  const { claims } = findClaims(demoRecords(), { today });
  const nike = byType(claims, "return_window").find((c) => c.merchant === "Nike");
  assert.equal(nike.deadline, d(2));
  assert.equal(nike.amount, 89.99);
  assert.equal(nike.confidence, "check"); // from the policy table, not the email
});

test("demo: refunded Walmart order gets no return reminder", () => {
  const { claims } = findClaims(demoRecords(), { today });
  assert.equal(claims.filter((c) => c.merchant === "Walmart").length, 0);
});

test("demo: Target price adjustment window (14 days) has closed after 30 days", () => {
  const { claims } = findClaims(demoRecords(), { today });
  assert.equal(byType(claims, "price_drop").filter((c) => c.merchant === "Target").length, 0);
  // 60 days left, so no reminder yet. Return windows show only in their last 14 days.
  assert.equal(byType(claims, "return_window").find((c) => c.merchant === "Target"), undefined);
});

test("demo: Best Buy price drop is open and needs today's price", () => {
  const { claims } = findClaims(demoRecords(), { today });
  const pd = byType(claims, "price_drop");
  assert.equal(pd.length, 1);
  assert.equal(pd[0].merchant, "Best Buy");
  assert.equal(pd[0].amount, null);
  assert.equal(pd[0].deadline, d(9));
});

test("demo: Amazon late delivery refunds the shipping fee", () => {
  const { claims } = findClaims(demoRecords(), { today });
  const late = byType(claims, "late_delivery");
  assert.equal(late.length, 1);
  assert.equal(late[0].amount, 5.99);
});

test("demo: Lufthansa MUC to BOS, 4h10m late, owes EUR 600 under EU261", () => {
  const { claims } = findClaims(demoRecords(), { today });
  const comp = byType(claims, "flight_comp")[0];
  assert.equal(comp.facts.regime, "EU261");
  assert.equal(comp.amount, 600);
  assert.equal(comp.currency, "EUR");
  assert.equal(comp.confidence, "high");
  // Delay under 6h on an international flight is not a DOT refund case.
  assert.equal(byType(claims, "flight_refund").length, 0);
});

test("demo: subscriptions (duplicate, price hike, trial)", () => {
  const { claims, subscriptions } = findClaims(demoRecords(), { today });
  assert.equal(byType(claims, "sub_duplicate")[0].amount, 2.99);
  assert.equal(byType(claims, "sub_price_increase")[0].amount, 30); // (17.99 - 15.49) * 12
  assert.equal(byType(claims, "sub_trial_ending")[0].deadline, d(3));
  assert.ok(subscriptions.some((s) => s.service === "CloudVault 200 GB"));
});

test("EU261 bands", () => {
  assert.equal(compensationAmount("EU261", 1200, 200, true, false), 250);
  assert.equal(compensationAmount("EU261", 2500, 200, false, false), 400);
  assert.equal(compensationAmount("EU261", 4000, 200, true, false), 400); // intra-EU caps at 400
  assert.equal(compensationAmount("EU261", 6000, 200, false, false), 300); // 3 to 4h on long haul: 50%
  assert.equal(compensationAmount("EU261", 6000, 250, false, false), 600);
  assert.equal(compensationAmount("UK261", 6000, 250, false, false), 520);
});

const flight = (f, extra = {}) => ({
  kind: "flight", emailId: "f1", emailDate: f.emailDate || d(-3), senderDomain: "airline.com", currency: "USD", eventDate: f.scheduledDate,
  flight: { airline: "Test Air", airlineCode: "XX", flightNumber: "XX1", departureAirport: "BOS", arrivalAirport: "JFK", scheduledDate: d(-3), delayMinutes: 0, cancelled: false, farePaid: null, reasonGiven: null, ...f },
  ...extra,
});

test("US flight into the EU on a US carrier: no EU261", () => {
  const { claims } = findClaims([flight({ airlineCode: "AA", departureAirport: "BOS", arrivalAirport: "CDG", delayMinutes: 300 })], { today });
  assert.equal(byType(claims, "flight_comp").length, 0);
});

test("EU carrier flying into the EU: EU261 applies", () => {
  const { claims } = findClaims([flight({ airlineCode: "AF", departureAirport: "BOS", arrivalAirport: "CDG", delayMinutes: 300 })], { today });
  assert.equal(byType(claims, "flight_comp")[0].amount, 600);
});

test("Domestic US cancellation: DOT refund with fare, flagged for review", () => {
  const { claims } = findClaims([flight({ cancelled: true, farePaid: 189 })], { today });
  const r = byType(claims, "flight_refund")[0];
  assert.equal(r.amount, 189);
  assert.equal(r.confidence, "check");
});

test("Cancellation with 20 days notice gets no EU261 compensation", () => {
  const { claims } = findClaims([flight({ airlineCode: "LH", departureAirport: "FRA", arrivalAirport: "JFK", cancelled: true, scheduledDate: d(10) }, { emailDate: d(-10) })], { today });
  assert.equal(byType(claims, "flight_comp").length, 0);
});

test("Weather delay is flagged for review, not auto-approved", () => {
  const { claims } = findClaims([flight({ airlineCode: "LH", departureAirport: "FRA", arrivalAirport: "MAD", delayMinutes: 200, reasonGiven: "severe weather at Frankfurt" })], { today });
  const c = byType(claims, "flight_comp")[0];
  assert.equal(c.confidence, "check");
  assert.equal(c.amount, 250); // about 1,420 km
});

test("Unknown airport is never guessed", () => {
  const { claims } = findClaims([flight({ departureAirport: "ZZZ", arrivalAirport: "BOS", delayMinutes: 300 })], { today });
  const c = byType(claims, "flight_comp")[0];
  assert.equal(c.amount, null);
});

test("Stated return-by date beats the policy table", () => {
  const recs = [{ kind: "order", emailId: "o1", emailDate: d(-5), senderDomain: "amazon.com", merchant: "Amazon", orderId: "1", eventDate: d(-5), currency: "USD", total: 50, shippingCost: 0, items: [{ name: "Lamp", price: 50, quantity: 1 }], returnByDate: d(4) }];
  const c = findClaims(recs, { today }).claims.find((x) => x.type === "return_window");
  assert.equal(c.deadline, d(4));
  assert.equal(c.confidence, "high");
});

test("Expired return window is not shown", () => {
  const recs = [{ kind: "order", emailId: "o1", emailDate: d(-100), senderDomain: "target.com", merchant: "Target", orderId: "2", eventDate: d(-100), currency: "USD", total: 20, items: [{ name: "Mug", price: 20, quantity: 1 }] }];
  assert.equal(findClaims(recs, { today }).claims.length, 0);
});

test("mime: parses multipart quoted-printable HTML with encoded subject", () => {
  const raw = [
    "From: =?utf-8?Q?Best_Buy?= <BestBuyInfo@emailinfo.bestbuy.com>",
    "Subject: =?utf-8?B?VGhhbmtzIGZvciB5b3VyIG9yZGVy?=",
    "Date: Sat, 01 Nov 2026 10:00:00 +0000",
    "Message-ID: <abc@x>",
    'Content-Type: multipart/alternative; boundary="b1"',
    "",
    "--b1",
    "Content-Type: text/plain; charset=utf-8",
    "",
    "View in browser",
    "--b1",
    "Content-Type: text/html; charset=utf-8",
    "Content-Transfer-Encoding: quoted-printable",
    "",
    "<html><body><p>Order BBY01-1</p><table><tr><td>Headphones</td><td>$279.=",
    "99</td></tr></table><p>Caf=C3=A9 &amp; more</p></body></html>",
    "--b1--",
  ].join("\r\n");
  const e = parseEmail(raw);
  assert.equal(e.subject, "Thanks for your order");
  assert.equal(e.from, "Best Buy <BestBuyInfo@emailinfo.bestbuy.com>");
  assert.equal(e.senderDomain, "bestbuy.com");
  assert.match(e.text, /Headphones/);
  assert.match(e.text, /\$279\.99/);
  assert.match(e.text, /Café & more/);
  assert.equal(fingerprint(e), fingerprint(parseEmail(raw)));
});
