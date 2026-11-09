// The claim finder. Claude only extracts facts from emails; every eligibility
// decision and every dollar amount is computed here, in plain code you can test.
//
// Input: records (one per parsed email). Output: candidate claims, orders, subscriptions.

import { addDays, daysBetween, isISO, maxISO } from "./dates.js";
import { findPolicy, merchantKey } from "./policies.js";
import { airport, distanceKm, EU261_COUNTRIES, EU_CARRIERS, UK_CARRIERS } from "./airports.js";

const ORDER_KINDS = new Set(["order", "shipping_update", "delivery", "refund"]);
const SUB_KINDS = new Set(["subscription_charge", "trial_notice", "price_increase"]);
// Return windows show up only in their last two weeks, so long windows don't clutter the list.
export const RETURN_REMIND_DAYS = 14;

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const money = (v) => Math.round(v * 100) / 100;
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const fmt = (amount, currency = "USD") =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);

export function findClaims(records, { today }) {
  const orders = groupOrders(records);
  const flights = groupFlights(records);
  const subs = groupSubscriptions(records);

  const claims = [
    ...orders.flatMap((o) => orderClaims(o, today)),
    ...flights.flatMap((f) => flightClaims(f)),
    ...subs.flatMap((s) => subscriptionClaims(s, today)),
  ];
  return { claims, orders, subscriptions: subs.map(subscriptionSummary).filter(Boolean) };
}

/* ---------------- Orders ---------------- */

function groupOrders(records) {
  const groups = new Map();
  for (const r of records) {
    if (!ORDER_KINDS.has(r.kind)) continue;
    const mk = merchantKey(r.merchant, r.senderDomain);
    const key = `${mk}|${r.orderId ? norm(r.orderId) : "email:" + r.emailId}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key, merchant: r.merchant, senderDomain: r.senderDomain, orderId: r.orderId || null,
        orderDate: null, total: null, currency: r.currency || "USD", shippingCost: null,
        items: [], returnByDate: null, promisedDeliveryDate: null, deliveredDate: null,
        refunds: [], emailIds: [],
      });
    }
    const g = groups.get(key);
    g.emailIds.push(r.emailId);
    g.merchant = g.merchant || r.merchant;
    g.senderDomain = g.senderDomain || r.senderDomain;

    if (r.kind === "refund") {
      if (num(r.total)) g.refunds.push({ amount: r.total, date: r.eventDate, emailId: r.emailId });
      continue;
    }
    if (r.kind === "order") {
      g.orderDate = g.orderDate || r.eventDate || r.emailDate;
      if (num(r.total)) g.total = r.total;
      if (num(r.shippingCost) !== null) g.shippingCost = r.shippingCost;
      if (r.currency) g.currency = r.currency;
    }
    if (Array.isArray(r.items) && r.items.length > g.items.length) g.items = r.items;
    if (isISO(r.returnByDate)) g.returnByDate = r.returnByDate;
    if (isISO(r.promisedDeliveryDate)) g.promisedDeliveryDate = g.promisedDeliveryDate || r.promisedDeliveryDate;
    const delivered = r.deliveredDate || (r.kind === "delivery" ? r.eventDate : null);
    if (isISO(delivered)) g.deliveredDate = maxISO(g.deliveredDate, delivered);
  }
  // A delivery email we can't tie to an order has nothing to claim on.
  return [...groups.values()].filter((g) => g.orderDate || num(g.total));
}

function itemsValue(o) {
  const sum = o.items.reduce((s, i) => s + (num(i.price) ?? 0) * (num(i.quantity) ?? 1), 0);
  return sum > 0 ? money(sum) : num(o.total);
}

function orderClaims(o, today) {
  const out = [];
  const policy = findPolicy(o.merchant, o.senderDomain);
  const name = policy?.name || o.merchant || o.senderDomain || "Retailer";
  const refunded = money(o.refunds.reduce((s, r) => s + r.amount, 0));
  const value = itemsValue(o);
  const label = o.items[0]?.name || `Order ${o.orderId || ""}`.trim();
  const base = { merchant: name, currency: o.currency, emailIds: o.emailIds, orderId: o.orderId };
  const refundNote = refunded > 0 ? [`A refund of ${fmt(refunded, o.currency)} on this order is already in the inbox.`] : [];

  // Return window. Skipped once most of the order has been refunded (already returned).
  if (!(value && refunded >= value * 0.5)) {
    let deadline = null;
    const reasons = [];
    let confidence = "high";
    if (isISO(o.returnByDate)) {
      deadline = o.returnByDate;
      reasons.push(`The email says returns are accepted until ${deadline}.`);
    } else if (policy) {
      const fromDelivery = policy.returnFrom === "delivery";
      const start = fromDelivery ? o.deliveredDate || o.orderDate : o.orderDate;
      deadline = addDays(start, policy.returnDays);
      confidence = "check";
      reasons.push(`${name} usually allows ${policy.returnDays} days from ${fromDelivery ? "delivery" : "purchase"}. Confirm on their site, this is not from your email.`);
      if (fromDelivery && !o.deliveredDate) reasons.push("No delivery email found, so this counts from the order date (the earliest it could be).");
    }
    const left = deadline ? daysBetween(today, deadline) : null;
    if (deadline && left >= 0 && left <= RETURN_REMIND_DAYS) {
      out.push({
        ...base, key: `${o.key}|return`, type: "return_window", valueKind: "return",
        title: "Return window closing", subtitle: label, amount: value, deadline,
        confidence, reasons: [...reasons, ...refundNote],
        facts: { orderDate: o.orderDate, deliveredDate: o.deliveredDate, items: o.items },
      });
    }
  }

  // Price drop. Only where the retailer has a price adjustment policy and the window is open.
  if (policy?.priceAdjustDays && isISO(o.orderDate)) {
    const deadline = addDays(o.orderDate, policy.priceAdjustDays);
    if (daysBetween(today, deadline) >= 0) {
      for (const item of o.items.filter((i) => num(i.price))) {
        out.push({
          ...base, key: `${o.key}|price|${norm(item.name)}`, type: "price_drop", valueKind: "recover",
          title: "Price drop check", subtitle: item.name, amount: null, deadline, confidence: "check",
          reasons: [
            `${name} usually refunds the difference if the price drops within ${policy.priceAdjustDays} days of purchase. Confirm on their site.`,
            `You paid ${fmt(item.price, o.currency)}. Enter today's price to see what you're owed.`,
          ],
          facts: { paid: item.price, quantity: num(item.quantity) ?? 1, orderDate: o.orderDate },
          needsInput: "currentPrice",
        });
      }
    }
  }

  // Late delivery with a paid shipping fee.
  const lateBy = daysBetween(o.promisedDeliveryDate, o.deliveredDate);
  if (lateBy > 0 && num(o.shippingCost) > 0) {
    out.push({
      ...base, key: `${o.key}|late`, type: "late_delivery", valueKind: "recover",
      title: "Late delivery", subtitle: label, amount: money(o.shippingCost), deadline: null,
      confidence: "high",
      reasons: [
        `Promised by ${o.promisedDeliveryDate}, delivered ${o.deliveredDate} (${lateBy} day${lateBy > 1 ? "s" : ""} late).`,
        `You paid ${fmt(o.shippingCost, o.currency)} for shipping. Retailers usually refund it when they miss the date they promised.`,
        ...refundNote,
      ],
      facts: { promised: o.promisedDeliveryDate, delivered: o.deliveredDate, shippingCost: o.shippingCost },
    });
  }
  return out;
}

/* ---------------- Flights ---------------- */

function groupFlights(records) {
  const groups = new Map();
  for (const r of records) {
    if (r.kind !== "flight" || !r.flight) continue;
    const f = r.flight;
    const code = String(f.airlineCode || String(f.flightNumber || "").slice(0, 2)).toUpperCase();
    const number = String(f.flightNumber || "").replace(/\s+/g, "").toUpperCase();
    const date = f.scheduledDate || r.eventDate;
    const key = `flight|${number || norm(f.airline)}|${date}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key, airline: f.airline, airlineCode: code, flightNumber: number, date,
        from: f.departureAirport, to: f.arrivalAirport, delayMinutes: 0, cancelled: false,
        noticeDate: null, farePaid: null, currency: r.currency || "USD", reasonGiven: null, emailIds: [],
      });
    }
    const g = groups.get(key);
    g.emailIds.push(r.emailId);
    g.from = g.from || f.departureAirport;
    g.to = g.to || f.arrivalAirport;
    g.delayMinutes = Math.max(g.delayMinutes, num(f.delayMinutes) ?? 0);
    if (f.cancelled) {
      g.cancelled = true;
      g.noticeDate = g.noticeDate || r.emailDate;
    }
    if (num(f.farePaid)) {
      g.farePaid = f.farePaid;
      g.currency = r.currency || g.currency;
    }
    g.reasonGiven = g.reasonGiven || f.reasonGiven || null;
  }
  return [...groups.values()];
}

function regimeFor(fromCountry, toCountry, carrier) {
  if (EU261_COUNTRIES.has(fromCountry)) return "EU261";
  if (fromCountry === "GB") return "UK261";
  if (EU261_COUNTRIES.has(toCountry) && EU_CARRIERS.has(carrier)) return "EU261";
  if (toCountry === "GB" && (UK_CARRIERS.has(carrier) || EU_CARRIERS.has(carrier))) return "UK261";
  return null;
}

// EU261 Art. 7 bands, with the 50% reduction for 3 to 4 hour delays on long flights.
export function compensationAmount(regime, distance, delayMinutes, intraEU, cancelled) {
  const bands = regime === "UK261" ? [220, 350, 520] : [250, 400, 600];
  let amount;
  let long = false;
  if (distance <= 1500) amount = bands[0];
  else if (distance <= 3500 || intraEU) amount = bands[1];
  else {
    amount = bands[2];
    long = true;
  }
  if (long && !cancelled && delayMinutes < 240) amount = amount / 2;
  return amount;
}

const EXTRAORDINARY = /weather|storm|snow|fog|hurricane|air traffic|atc|security|bird|volcan|political/i;

function flightClaims(f) {
  const out = [];
  const dep = airport(f.from);
  const arr = airport(f.to);
  // "B61043" reads better as "B6 1043".
  const fnum = (f.flightNumber || "").replace(/^([A-Z0-9]{2})(\d{1,4})$/, "$1 $2") || f.airline || "Flight";
  const route = `${f.from || "?"} to ${f.to || "?"}`;
  const disrupted = f.cancelled || f.delayMinutes >= 180;
  if (!disrupted) return out;
  const hours = Math.floor(f.delayMinutes / 60);
  const mins = f.delayMinutes % 60;
  const what = f.cancelled ? "Flight cancelled" : `Flight delayed ${hours}h${mins ? ` ${mins}m` : ""}`;
  const base = { merchant: f.airline || f.airlineCode, emailIds: f.emailIds, deadline: null };
  const facts = { flightNumber: f.flightNumber, date: f.date, from: f.from, to: f.to, delayMinutes: f.delayMinutes, cancelled: f.cancelled };

  // EU261 / UK261 cash compensation.
  if (!dep || !arr) {
    out.push({
      ...base, key: `${f.key}|comp`, type: "flight_comp", valueKind: "recover", title: what,
      subtitle: `${fnum} ${route}`, amount: null, currency: "EUR", confidence: "check",
      reasons: ["Sarge does not know one of these airports yet, so it can't tell if EU or UK rules apply. Review by hand."],
      facts,
    });
  } else {
    const regime = regimeFor(dep.country, arr.country, f.airlineCode);
    const notice = f.cancelled && f.noticeDate ? daysBetween(f.noticeDate, f.date) : null;
    const lateNotice = !f.cancelled || notice === null || notice < 14;
    if (regime && lateNotice) {
      const distance = distanceKm(f.from, f.to);
      const intraEU = EU261_COUNTRIES.has(dep.country) && EU261_COUNTRIES.has(arr.country);
      const amount = compensationAmount(regime, distance, f.delayMinutes, intraEU, f.cancelled);
      const currency = regime === "UK261" ? "GBP" : "EUR";
      const reasons = [
        f.cancelled
          ? `Cancelled${notice !== null ? ` ${notice} day${notice === 1 ? "" : "s"} before departure` : ""}. Under ${regime}, cancellations with less than 14 days notice qualify.`
          : `Arrived about ${hours}h${mins ? ` ${mins}m` : ""} late. Under ${regime}, 3 hours or more at arrival qualifies.`,
        `${distance.toLocaleString("en-US")} km flight, so the fixed amount is ${fmt(amount, currency)} per passenger.`,
      ];
      let confidence = "high";
      if (f.reasonGiven && EXTRAORDINARY.test(f.reasonGiven)) {
        confidence = "check";
        reasons.push(`The airline said: "${f.reasonGiven}". Airlines can refuse for extraordinary circumstances like weather, so expect pushback.`);
      }
      if (f.delayMinutes > 0 && !f.cancelled) reasons.push("Delay length comes from the airline's email. It's arrival delay that counts, so check your actual arrival time.");
      out.push({
        ...base, key: `${f.key}|comp`, type: "flight_comp", valueKind: "recover", title: what,
        subtitle: `${fnum} ${route}`, amount, currency, confidence, reasons,
        facts: { ...facts, regime, distance },
      });
    }
  }

  // U.S. DOT refund rule: ticket refund if you did not travel.
  const touchesUS = dep?.country === "US" || arr?.country === "US";
  const domestic = dep?.country === "US" && arr?.country === "US";
  const significant = f.cancelled || f.delayMinutes >= (domestic ? 180 : 360);
  if (touchesUS && significant) {
    out.push({
      ...base, key: `${f.key}|refund`, type: "flight_refund", valueKind: "recover",
      title: f.cancelled ? "Cancelled flight refund" : "Delayed flight refund",
      subtitle: `${fnum} ${route}`, amount: num(f.farePaid), currency: f.currency, confidence: "check",
      reasons: [
        `U.S. DOT rules require a cash refund when a flight is cancelled or ${domestic ? "delayed 3+ hours" : "delayed 6+ hours"} and you chose not to fly.`,
        "Only file this if you did not take the flight or the rebooking. If you flew, dismiss it.",
        ...(num(f.farePaid) ? [] : ["Fare not found in your emails. Add it when you file."]),
      ],
      facts: { ...facts, farePaid: f.farePaid },
    });
  }
  return out;
}

/* ---------------- Subscriptions ---------------- */

const PER_YEAR = { weekly: 52, monthly: 12, quarterly: 4, yearly: 1 };

function groupSubscriptions(records) {
  const groups = new Map();
  for (const r of records) {
    if (!SUB_KINDS.has(r.kind) || !r.subscription) continue;
    const s = r.subscription;
    const service = s.service || r.merchant || r.senderDomain;
    const key = `sub|${norm(service)}`;
    if (!groups.has(key)) groups.set(key, { key, service, currency: r.currency || "USD", charges: [], notices: [], emailIds: [] });
    const g = groups.get(key);
    g.emailIds.push(r.emailId);
    const entry = { ...s, date: r.eventDate || r.emailDate, emailId: r.emailId, kind: r.kind };
    if (r.kind === "subscription_charge" && num(s.amount)) g.charges.push(entry);
    else g.notices.push(entry);
  }
  for (const g of groups.values()) g.charges.sort((a, b) => (a.date < b.date ? -1 : 1));
  return [...groups.values()];
}

function subscriptionClaims(s, today) {
  const out = [];
  const base = { merchant: s.service, currency: s.currency };

  // Duplicate charge: same amount twice within 3 days.
  for (let i = 1; i < s.charges.length; i++) {
    const a = s.charges[i - 1];
    const b = s.charges[i];
    const gap = Math.abs(daysBetween(a.date, b.date) ?? 99);
    if (gap <= 3 && Math.abs(a.amount - b.amount) < 0.01) {
      out.push({
        ...base, key: `${s.key}|dup|${b.date}`, type: "sub_duplicate", valueKind: "recover",
        title: "Charged twice", subtitle: s.service, amount: b.amount, deadline: null, confidence: "high",
        reasons: [`Two charges of ${fmt(b.amount, s.currency)} on ${a.date} and ${b.date}.`],
        emailIds: [a.emailId, b.emailId], facts: { dates: [a.date, b.date] },
      });
    }
  }

  // Price increase, from a notice email or from two charges in a row.
  const notice = s.notices.find((n) => n.kind === "price_increase" && num(n.amount) && num(n.previousAmount));
  let inc = null;
  if (notice) inc = { from: notice.previousAmount, to: notice.amount, period: notice.period, when: notice.nextChargeDate, emailId: notice.emailId };
  else {
    const last = s.charges.at(-1);
    const prev = s.charges.at(-2);
    if (last && prev && last.amount - prev.amount > 0.009) inc = { from: prev.amount, to: last.amount, period: last.period, when: null, emailId: last.emailId };
  }
  if (inc && inc.to > inc.from) {
    const perYear = PER_YEAR[inc.period] ?? 12;
    const yearly = money((inc.to - inc.from) * perYear);
    out.push({
      ...base, key: `${s.key}|increase|${inc.to}`, type: "sub_price_increase", valueKind: "avoid",
      title: "Price went up", subtitle: s.service, amount: yearly,
      deadline: isISO(inc.when) && daysBetween(today, inc.when) >= 0 ? inc.when : null, confidence: "high",
      reasons: [
        `Went from ${fmt(inc.from, s.currency)} to ${fmt(inc.to, s.currency)} per ${(inc.period || "month").replace(/ly$/, "")}. That's ${fmt(yearly, s.currency)} more a year.`,
        "Ask for the old rate, switch to a cheaper plan, or cancel.",
      ],
      emailIds: [inc.emailId], facts: inc,
    });
  }

  // Free trial about to convert to paid.
  for (const n of s.notices.filter((x) => x.kind === "trial_notice" && isISO(x.trialEndsDate))) {
    const left = daysBetween(today, n.trialEndsDate);
    if (left < 0) continue;
    out.push({
      ...base, key: `${s.key}|trial|${n.trialEndsDate}`, type: "sub_trial_ending", valueKind: "avoid",
      title: "Free trial ending", subtitle: s.service, amount: num(n.amount), deadline: n.trialEndsDate,
      confidence: "high",
      reasons: [`Trial ends ${n.trialEndsDate}${num(n.amount) ? `, then ${fmt(n.amount, s.currency)} per ${(n.period || "month").replace(/ly$/, "")}` : ""}. Cancel before then if you don't want it.`],
      emailIds: [n.emailId], facts: { trialEndsDate: n.trialEndsDate },
    });
  }
  return out;
}

function subscriptionSummary(s) {
  const last = s.charges.at(-1);
  if (!last) return null;
  const perYear = PER_YEAR[last.period] ?? 12;
  return {
    service: s.service, currency: s.currency, amount: last.amount, period: last.period || "monthly",
    monthly: money((last.amount * perYear) / 12), lastCharge: last.date,
    nextCharge: last.nextChargeDate || null, charges: s.charges.length,
  };
}
