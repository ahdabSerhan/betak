// The site's own numbers for the store's back office (commerceOS): visits per day and orders, read-only.
// Set DATA_API_KEY (a long random secret) on the server to turn it on; the caller sends it as
// "Authorization: Bearer <key>". Orders go out with no customer details. The shapes are commerceOS's
// (its docs/backoffice.md, "Let commerceOS read the site's numbers").
import { timingSafeEqual } from "node:crypto";
import { israelDay } from "./visits.mjs";

const KEY = process.env.DATA_API_KEY ?? "";
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 400;
// A page named "product-1686" is the page of product 1686.
const PRODUCT_PAGE = /^product-(\d+)$/;

// Whether the request carries the key; without a key on the server nobody gets in.
export function allowed(request) {
  const sent = Buffer.from(String(request.headers.authorization ?? "").replace(/^Bearer /, ""));
  const key = Buffer.from(KEY);
  return key.length > 0 && sent.length === key.length && timingSafeEqual(sent, key);
}

// How many days a request asks for, 30 when it does not say.
export const dayCount = (days) => Math.min(MAX_DAYS, Math.max(1, Number.parseInt(days, 10) || 30));
// The first day that counts, as 2026-12-02, for a number of days ending today.
const firstDay = (days, now) => israelDay(new Date(now.getTime() - (dayCount(days) - 1) * DAY_MS));

// Each day's totals, with the views of product pages pulled out by product id.
// `catalog` gives every product's name and page, so the back office can meet its own items.
export function visitsReport(visitDays, catalog, siteUrl, days, now = new Date()) {
  const since = firstDay(days, now);
  const report = visitDays.filter((day) => day.day >= since).map(({ day, visits, views, sources, devices, steps, pages }) => ({
    day, visits, views, sources, devices, steps, pages,
    products: Object.fromEntries(Object.entries(pages).filter(([page]) => PRODUCT_PAGE.test(page)).map(([page, count]) => [page.match(PRODUCT_PAGE)[1], count])),
  }));
  const products = Object.fromEntries(catalog.map((product) => [product.id, { name: product.name.he, url: `${siteUrl}${product.path}` }]));
  return { days: report, products };
}

// The orders of the last days: number, day, total, whether a card payment was reported, and the lines.
export function ordersReport(orders, days, now = new Date()) {
  const since = firstDay(days, now);
  return {
    orders: orders.map((order) => ({ order, day: israelDay(new Date(order.createdAt)) })).filter(({ day }) => day >= since).map(({ order, day }) => ({
      number: order.number, day, total: order.total, paid: order.payment?.status === "reported",
      lines: (order.lines ?? []).map((line) => ({ product: String(line.productId || ""), name: line.name, quantity: line.quantity ?? 1, price: line.price ?? 0 })),
    })),
  };
}

// The conversations with the site's assistant, newest first, each product named so the back office can show it.
export function conversationsReport(conversations, catalog) {
  const names = new Map(catalog.map((product) => [product.id, product.name.he]));
  const product = (id) => ({ id: String(id), name: names.get(id) ?? String(id) });
  return {
    conversations: conversations.map((item) => ({
      id: item.id, kind: item.kind, lang: item.lang, page: item.page,
      product: item.product ? product(item.product) : null,
      started: item.startedAt, updated: item.updatedAt,
      turns: item.turns.map((turn) => ({ role: turn.role, text: turn.text, products: (turn.products ?? []).map(product) })),
    })),
  };
}
