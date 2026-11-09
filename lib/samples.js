// Demo household for pitches and testing without an API key.
// Dates are relative to today so the demo never goes stale. The extracted facts are
// pre-written (what Claude would return), so the demo makes no API calls.
// Subscription brands use the reserved .example domain: they are made up.

import { addDays, todayISO } from "./dates.js";
import { validateExtraction } from "./extract.js";

function eml({ id, from, subject, date, body }) {
  return [
    `From: ${from}`,
    "To: you@example.com",
    `Subject: ${subject}`,
    `Date: ${new Date(date + "T14:00:00Z").toUTCString()}`,
    `Message-ID: <${id}@demo.sarge>`,
    "Content-Type: text/plain; charset=utf-8",
    "",
    body,
  ].join("\r\n");
}

const blank = { merchant: null, orderId: null, eventDate: null, currency: "USD", total: null, shippingCost: null, items: [], returnByDate: null, promisedDeliveryDate: null, deliveredDate: null, flight: null, subscription: null };

function sampleList(today) {
  const d = (n) => addDays(today, n);
  const list = [
    {
      id: "nike-order", from: "Nike <orders@nike.com>", subject: "Your Nike order C00123456 is confirmed", date: d(-61),
      body: `Thanks for your order.\n\nOrder number: C00123456\nOrder date: ${d(-61)}\n\nNike Pegasus Running Shoes, size 10, qty 1: $89.99\nShipping: Free\nTotal: $89.99`,
      x: { kind: "order", merchant: "Nike", orderId: "C00123456", eventDate: d(-61), total: 89.99, shippingCost: 0, items: [{ name: "Nike Pegasus Running Shoes", price: 89.99, quantity: 1 }] },
    },
    {
      id: "nike-delivered", from: "Nike <orders@nike.com>", subject: "Delivered: your Nike order C00123456", date: d(-58),
      body: `Good news. Your order C00123456 was delivered on ${d(-58)}.\nReturns are free for members.`,
      x: { kind: "delivery", merchant: "Nike", orderId: "C00123456", eventDate: d(-58), deliveredDate: d(-58) },
    },
    {
      id: "bestbuy-order", from: "Best Buy <BestBuyInfo@emailinfo.bestbuy.com>", subject: "Thanks for your order BBY01-806123", date: d(-6),
      body: `Order number BBY01-806123, placed ${d(-6)}.\n\nSony Wireless Noise Cancelling Headphones, qty 1: $279.99\nShipping: FREE\nTax: $0.00\nOrder total: $279.99`,
      x: { kind: "order", merchant: "Best Buy", orderId: "BBY01-806123", eventDate: d(-6), total: 279.99, shippingCost: 0, items: [{ name: "Sony Wireless Noise Cancelling Headphones", price: 279.99, quantity: 1 }] },
    },
    {
      id: "amazon-order", from: "Amazon.com <auto-confirm@amazon.com>", subject: "Your Amazon.com order #113-4417-2208", date: d(-24),
      body: `Order #113-4417-2208 placed ${d(-24)}.\n\nAnker USB-C Charger, 2 pack: $25.99\nShipping & Handling: $5.99\nOrder Total: $31.98\n\nGuaranteed delivery: ${d(-20)}`,
      x: { kind: "order", merchant: "Amazon", orderId: "113-4417-2208", eventDate: d(-24), total: 31.98, shippingCost: 5.99, promisedDeliveryDate: d(-20), items: [{ name: "Anker USB-C Charger, 2 pack", price: 25.99, quantity: 1 }] },
    },
    {
      id: "amazon-delivered", from: "Amazon.com <shipment-tracking@amazon.com>", subject: "Delivered: Anker USB-C Charger, 2 pack", date: d(-17),
      body: `Your package was delivered ${d(-17)}.\nOrder #113-4417-2208`,
      x: { kind: "delivery", merchant: "Amazon", orderId: "113-4417-2208", eventDate: d(-17), deliveredDate: d(-17) },
    },
    {
      id: "lh-delay", from: "Lufthansa <online@booking-lufthansa.com>", subject: "Flight LH 424 Munich to Boston: new departure time", date: d(-9),
      body: `Dear passenger,\n\nYour flight LH 424 from Munich (MUC) to Boston (BOS) on ${d(-9)} is delayed. New expected arrival is 4 hours 10 minutes later than planned. Reason: late arrival of the incoming aircraft.\n\nWe apologize for the inconvenience.`,
      x: { kind: "flight", merchant: "Lufthansa", eventDate: d(-9), currency: "EUR", flight: { airline: "Lufthansa", airlineCode: "LH", flightNumber: "LH424", departureAirport: "MUC", arrivalAirport: "BOS", scheduledDate: d(-9), delayMinutes: 250, cancelled: false, farePaid: null, reasonGiven: "late arrival of the incoming aircraft" } },
    },
    {
      id: "walmart-order", from: "Walmart <help@walmart.com>", subject: "Thanks for your order #2000123-45", date: d(-40),
      body: `Order #2000123-45 placed ${d(-40)}.\n\nPortable Bluetooth Speaker: $45.00\nTotal: $45.00`,
      x: { kind: "order", merchant: "Walmart", orderId: "2000123-45", eventDate: d(-40), total: 45, shippingCost: 0, items: [{ name: "Portable Bluetooth Speaker", price: 45, quantity: 1 }] },
    },
    {
      id: "walmart-refund", from: "Walmart <help@walmart.com>", subject: "Your refund for order #2000123-45", date: d(-25),
      body: `We've issued a refund of $45.00 for order #2000123-45. It can take 3 to 5 business days to appear.`,
      x: { kind: "refund", merchant: "Walmart", orderId: "2000123-45", eventDate: d(-25), total: 45 },
    },
    {
      id: "target-order", from: "Target <orders@oe.target.com>", subject: "Thanks for your order! #9021345", date: d(-30),
      body: `Order #9021345 placed ${d(-30)}.\n\nThreshold Throw Blanket: $34.99\nTotal: $34.99`,
      x: { kind: "order", merchant: "Target", orderId: "9021345", eventDate: d(-30), total: 34.99, shippingCost: 0, items: [{ name: "Threshold Throw Blanket", price: 34.99, quantity: 1 }] },
    },
    {
      id: "streamly-charge", from: "Streamly <billing@streamly.example>", subject: "Your Streamly Premium receipt", date: d(-35),
      body: `We charged $15.49 for Streamly Premium (monthly) on ${d(-35)}.`,
      x: { kind: "subscription_charge", merchant: "Streamly", eventDate: d(-35), total: 15.49, subscription: { service: "Streamly Premium", amount: 15.49, previousAmount: null, period: "monthly", nextChargeDate: d(-5), trialEndsDate: null } },
    },
    {
      id: "streamly-increase", from: "Streamly <billing@streamly.example>", subject: "Your Streamly Premium price is changing", date: d(-5),
      body: `Starting ${d(20)}, Streamly Premium will cost $17.99 per month (up from $15.49).`,
      x: { kind: "price_increase", merchant: "Streamly", eventDate: d(-5), subscription: { service: "Streamly Premium", amount: 17.99, previousAmount: 15.49, period: "monthly", nextChargeDate: d(20), trialEndsDate: null } },
    },
    {
      id: "fitpulse-trial", from: "FitPulse <hello@fitpulse.example>", subject: "Your free trial ends soon", date: d(-1),
      body: `Your FitPulse free trial ends on ${d(3)}. After that you'll be charged $14.99 per month.`,
      x: { kind: "trial_notice", merchant: "FitPulse", eventDate: d(-1), subscription: { service: "FitPulse", amount: 14.99, previousAmount: null, period: "monthly", nextChargeDate: d(3), trialEndsDate: d(3) } },
    },
    {
      id: "cloudvault-1", from: "CloudVault <receipts@cloudvault.example>", subject: "Receipt: CloudVault 200 GB", date: d(-12),
      body: `Payment of $2.99 received for CloudVault 200 GB (monthly) on ${d(-12)}.`,
      x: { kind: "subscription_charge", merchant: "CloudVault", eventDate: d(-12), total: 2.99, subscription: { service: "CloudVault 200 GB", amount: 2.99, previousAmount: null, period: "monthly", nextChargeDate: null, trialEndsDate: null } },
    },
    {
      id: "cloudvault-2", from: "CloudVault <receipts@cloudvault.example>", subject: "Receipt: CloudVault 200 GB", date: d(-11),
      body: `Payment of $2.99 received for CloudVault 200 GB (monthly) on ${d(-11)}.`,
      x: { kind: "subscription_charge", merchant: "CloudVault", eventDate: d(-11), total: 2.99, subscription: { service: "CloudVault 200 GB", amount: 2.99, previousAmount: null, period: "monthly", nextChargeDate: null, trialEndsDate: null } },
    },
    // Demo-only samples: the pitch deck's headphones and flight examples.
    {
      id: "target-headphones", demoOnly: true, from: "Target <orders@oe.target.com>", subject: "Thanks for your order! #9027781", date: d(-6),
      body: `Order #9027781 placed ${d(-6)}.\n\nWireless Noise Cancelling Headphones: $279.99\nShipping: Free\nTotal: $279.99`,
      x: { kind: "order", merchant: "Target", orderId: "9027781", eventDate: d(-6), total: 279.99, shippingCost: 0, items: [{ name: "Wireless Noise Cancelling Headphones", price: 279.99, quantity: 1 }] },
    },
    {
      id: "jetblue-delay", demoOnly: true, from: "JetBlue <jetblueairways@email.jetblue.com>", subject: "Your flight B6 1043 Boston to Orlando is delayed", date: d(-5),
      body: `Your flight B6 1043 from Boston (BOS) to Orlando (MCO) on ${d(-5)} is delayed about 4 hours.\nFare paid: $189.00\n\nIf you'd rather not travel, you can cancel your trip and request a refund.`,
      x: { kind: "flight", merchant: "JetBlue", eventDate: d(-5), currency: "USD", flight: { airline: "JetBlue", airlineCode: "B6", flightNumber: "B61043", departureAirport: "BOS", arrivalAirport: "MCO", scheduledDate: d(-5), delayMinutes: 240, cancelled: false, farePaid: 189, reasonGiven: "operational delay" } },
    },
    {
      id: "newsletter", from: "Neighborhood News <hello@nashua-news.example>", subject: "Your weekly digest", date: d(-2),
      body: "This week: the farmers market moves indoors, and the library has new hours.",
      x: null,
    },
  ];
  return list;
}

const toEmail = (m) => ({ name: `${m.id}.eml`, raw: eml(m), extracted: m.x ? validateExtraction({ ...blank, ...m.x }) : null });

// The demo household: the three examples from the pitch deck and nothing else
// (sneakers return with 2 days left, headphones price drop, flight delayed 4 hours).
const DEMO_IDS = ["nike-order", "nike-delivered", "target-headphones", "jetblue-delay"];
export function demoEmails(today = todayISO()) {
  const all = sampleList(today);
  return DEMO_IDS.map((id) => toEmail(all.find((m) => m.id === id)));
}

// Every other sample, used by the tests to cover all claim types.
export function fullSampleEmails(today = todayISO()) {
  return sampleList(today).filter((m) => !m.demoOnly).map(toEmail);
}

// Pre-filled price for the demo's price drop check.
export const DEMO_INPUTS = { "Wireless Noise Cancelling Headphones": 249.99 };
