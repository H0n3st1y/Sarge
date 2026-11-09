// Typical retailer policies used when an email does not state its own return-by date.
//
// NOT VERIFIED. Policies change, vary by item and by membership tier. Before launch,
// check each one against the retailer's site and fill in `checked`. Until then the app
// always tells the user when a deadline came from this table instead of their email.
//
// returnFrom: "delivery" or "purchase" (what the return window counts from).
// priceAdjustDays: days after purchase the retailer refunds a price drop. null = no policy.

export const POLICIES = [
  { name: "Amazon", domains: ["amazon.com"], returnDays: 30, returnFrom: "delivery", priceAdjustDays: null, checked: null },
  { name: "Walmart", domains: ["walmart.com"], returnDays: 90, returnFrom: "purchase", priceAdjustDays: null, checked: null },
  { name: "Target", domains: ["target.com"], returnDays: 90, returnFrom: "purchase", priceAdjustDays: 14, checked: null },
  { name: "Best Buy", domains: ["bestbuy.com"], returnDays: 15, returnFrom: "purchase", priceAdjustDays: 15, checked: null },
  { name: "Nike", domains: ["nike.com"], returnDays: 60, returnFrom: "delivery", priceAdjustDays: null, checked: null },
  { name: "Apple", domains: ["apple.com"], returnDays: 14, returnFrom: "delivery", priceAdjustDays: null, checked: null },
  { name: "Home Depot", domains: ["homedepot.com"], returnDays: 90, returnFrom: "purchase", priceAdjustDays: null, checked: null },
  { name: "Lowe's", domains: ["lowes.com"], returnDays: 90, returnFrom: "purchase", priceAdjustDays: 30, checked: null },
  { name: "Wayfair", domains: ["wayfair.com"], returnDays: 30, returnFrom: "delivery", priceAdjustDays: null, checked: null },
  { name: "Zara", domains: ["zara.com"], returnDays: 30, returnFrom: "purchase", priceAdjustDays: null, checked: null },
  { name: "H&M", domains: ["hm.com"], returnDays: 30, returnFrom: "purchase", priceAdjustDays: null, checked: null },
  { name: "Sephora", domains: ["sephora.com"], returnDays: 30, returnFrom: "purchase", priceAdjustDays: null, checked: null },
];

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

export function findPolicy(merchant, senderDomain) {
  const domain = String(senderDomain || "").toLowerCase();
  const name = norm(merchant);
  return (
    POLICIES.find((p) => p.domains.some((d) => domain === d || domain.endsWith("." + d))) ||
    POLICIES.find((p) => name && (name === norm(p.name) || name.startsWith(norm(p.name)))) ||
    null
  );
}

// Stable key for grouping a merchant's emails together.
export function merchantKey(merchant, senderDomain) {
  const p = findPolicy(merchant, senderDomain);
  if (p) return norm(p.name);
  return norm(merchant) || String(senderDomain || "unknown").toLowerCase();
}
