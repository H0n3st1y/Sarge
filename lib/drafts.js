// Ready-to-send claim messages. Deterministic templates filled with facts from the claim.
// Sarge does not send anything itself yet: the user copies the draft and files it.

const fmt = (amount, currency = "USD") =>
  amount == null ? "[amount]" : new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);

export function draftFor(claim, household) {
  const name = household?.ownerName?.trim() || "[Your name]";
  const f = claim.facts || {};
  const order = claim.orderId ? ` (order ${claim.orderId})` : "";
  const sign = `\n\nThank you,\n${name}`;

  switch (claim.type) {
    case "return_window":
      return {
        subject: `Return request${order}`,
        body: `Hi ${claim.merchant} team,\n\nI'd like to return ${claim.subtitle}${order}, ordered on ${f.orderDate || "[date]"}. Please send a return label and refund ${fmt(claim.amount, claim.currency)} to my original payment method.${sign}`,
        steps: [
          `Most retailers want returns started from the order page on their site. Open your ${claim.merchant} account, find the order, and choose Return.`,
          `Do it before ${claim.deadline}.`,
          "Keep the tracking number for the return shipment until the refund lands.",
        ],
      };
    case "price_drop": {
      const current = claim.input?.currentPrice;
      return {
        subject: `Price adjustment request${order}`,
        body: `Hi ${claim.merchant} team,\n\nI bought ${claim.subtitle} on ${f.orderDate || "[date]"}${order} for ${fmt(f.paid, claim.currency)}. It is now listed at ${current != null ? fmt(current, claim.currency) : "[current price]"} on your site. Your price adjustment policy covers this, so I'd like a refund of the ${fmt(claim.amount, claim.currency)} difference to my original payment method.${sign}`,
        steps: [
          "Take a screenshot of the lower price on the product page first.",
          `Send this through ${claim.merchant}'s chat or customer service before ${claim.deadline}.`,
        ],
      };
    }
    case "late_delivery":
      return {
        subject: `Shipping refund request${order}`,
        body: `Hi ${claim.merchant} team,\n\nMy order${order} was promised by ${f.promised} but arrived on ${f.delivered}. I paid ${fmt(f.shippingCost, claim.currency)} for shipping, so I'm asking for that shipping charge to be refunded.${sign}`,
        steps: [`Send this through ${claim.merchant}'s customer service chat or contact form.`],
      };
    case "flight_comp": {
      const regime = f.regime || "EU261";
      const law = regime === "UK261" ? "UK Regulation 261/2004 (as retained in UK law)" : "Regulation (EC) No 261/2004";
      const event = f.cancelled ? "was cancelled with less than 14 days notice" : `arrived more than 3 hours late`;
      return {
        subject: `${regime} compensation claim, flight ${f.flightNumber} on ${f.date}`,
        body: `Dear ${claim.merchant} customer relations,\n\nI was booked on flight ${f.flightNumber} from ${f.from} to ${f.to} on ${f.date}. The flight ${event}.\n\nUnder ${law}, I am entitled to compensation of ${fmt(claim.amount, claim.currency)} per passenger for a flight of ${f.distance ? f.distance.toLocaleString("en-US") + " km" : "this distance"}. Please pay this to me within 14 days. Booking reference: [booking reference].${sign}`,
        steps: [
          `Most airlines require their own online claim form. Search "${claim.merchant} EU261 claim form" and paste this text into it.`,
          "You will need the booking reference and the names of every passenger. Each passenger is owed the amount separately.",
          "If they refuse or don't answer in 6 to 8 weeks, you can escalate to the national enforcement body of the departure country.",
        ],
      };
    }
    case "flight_refund":
      return {
        subject: `Refund request, flight ${f.flightNumber} on ${f.date}`,
        body: `Dear ${claim.merchant} customer relations,\n\nMy flight ${f.flightNumber} from ${f.from} to ${f.to} on ${f.date} was ${f.cancelled ? "cancelled" : "significantly delayed"}, and I did not travel or accept an alternative. Under U.S. Department of Transportation rules, I am requesting a full refund of ${fmt(claim.amount, claim.currency)} to my original form of payment. Booking reference: [booking reference].${sign}`,
        steps: [
          `Request it on ${claim.merchant}'s refund page. Ask for money back, not a travel credit.`,
          "If they won't refund, you can file a complaint with the U.S. DOT at transportation.gov.",
        ],
      };
    case "sub_duplicate":
      return {
        subject: `Duplicate charge on my account`,
        body: `Hi ${claim.merchant} support,\n\nI was charged ${fmt(claim.amount, claim.currency)} twice, on ${f.dates?.[0]} and ${f.dates?.[1]}. Please refund the duplicate charge to my original payment method.${sign}`,
        steps: [`Send this through ${claim.merchant}'s help center. If they don't fix it, your card issuer can dispute the duplicate.`],
      };
    case "sub_price_increase":
      return {
        subject: `Keeping my current rate`,
        body: `Hi ${claim.merchant} support,\n\nI got notice that my plan is going from ${fmt(f.from, claim.currency)} to ${fmt(f.to, claim.currency)}. I'd like to keep my current rate. If that isn't possible, please tell me what cheaper plans or retention offers are available before I decide whether to cancel.${sign}`,
        steps: [
          "Retention offers usually show up when you start to cancel online. Try that first.",
          "If you don't use it much, cancelling saves the full amount.",
        ],
      };
    case "sub_trial_ending":
      return {
        subject: `Cancel my trial`,
        body: `Hi ${claim.merchant} support,\n\nPlease cancel my free trial before it converts to a paid plan on ${claim.deadline}, and confirm by email that I will not be charged.${sign}`,
        steps: [`Cancel in your ${claim.merchant} account settings before ${claim.deadline}. Save the confirmation email.`],
      };
    default:
      return { subject: "Claim", body: "", steps: [] };
  }
}
