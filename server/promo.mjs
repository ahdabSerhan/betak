// The year-end sale: a fixed discount off the whole cart, by how much is in it, until the end date.
// One place for the site (cart, popup) and the server (order totals, payment amount, emails).
export const PROMO = {
  // Each step: from this cart total (before the discount), this many shekels off. Add or change a line to change the sale.
  tiers: [
    { minimum: 2500, amount: 250 },
    { minimum: 4000, amount: 500 },
  ],
  // The year-end sale is over: the owner took it off on the evening of December 31, 2026. A later end date turns it back on.
  endsAt: "2026-12-31T23:00:00+02:00",
};

// The steps from the highest minimum down, so the best one the cart reaches is found first.
const TIERS = [...PROMO.tiers].sort((a, b) => b.minimum - a.minimum);
// The biggest discount and its minimum, for the sale window.
export const TOP_TIER = TIERS[0];
// The smallest minimum, from which any discount applies.
export const FIRST_TIER = TIERS[TIERS.length - 1];

// True while the sale is on.
export const promoActive = (now = new Date()) => now.getTime() < Date.parse(PROMO.endsAt);

// The discount a cart of this total gets now, or 0.
export const promoDiscount = (subtotal, now = new Date()) => (promoActive(now) ? TIERS.find((tier) => subtotal >= tier.minimum)?.amount ?? 0 : 0);

// The next step this cart has not reached yet, or undefined at the top or after the sale.
export const nextTier = (subtotal, now = new Date()) => (promoActive(now) ? TIERS.filter((tier) => subtotal < tier.minimum).at(-1) : undefined);
