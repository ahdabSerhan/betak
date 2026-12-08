// Ready-made carts ("הזמנה מוכנה"): the store puts together products, sizes, fabric and an agreed price in the admin,
// and sends the customer a link that fills the cart with them. Only the admin can make one, the link's id is random
// (it cannot be guessed or listed), and an order placed from it is priced from the saved cart, never from the browser.
// Kept in Firestore, or in memory with ORDERS_STORE=memory.

import { randomBytes } from "node:crypto";
import { firestore, fromFields, moveDocuments, toFields } from "./orders.mjs";

const LIST_LIMIT = 500;
const MAX_LINES = 20;

export const newOfferId = () => randomBytes(16).toString("hex");
export const validOfferId = (id) => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);

const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

// The labelled design rows of a line, each [label, value].
const specRows = (value) => (Array.isArray(value) ? value : []).slice(0, 15)
  .map((row) => (Array.isArray(row) ? [text(row[0], 60), text(row[1], 120)] : null))
  .filter((row) => row && row[0] && row[1]);

// One line as the store set it: the product, its design in words and rows, and the agreed unit price.
function cleanLine(line) {
  return {
    productId: Number.isInteger(line?.productId) ? line.productId : 0,
    name: text(line?.name, 200),
    sku: text(line?.sku, 40),
    design: text(line?.design, 500),
    specs: specRows(line?.specs),
    // The design in both languages, so the cart shows it in the customer's language.
    designEn: text(line?.designEn, 500),
    nameEn: text(line?.nameEn, 200),
    quantity: Math.min(99, Math.max(1, Math.trunc(Number(line?.quantity) || 1))),
    price: Math.max(0, Math.round(Number(line?.price) || 0)),
    // What the catalog price was when the store made the cart, to show the saving.
    listPrice: Math.max(0, Math.round(Number(line?.listPrice) || 0)),
  };
}

// The ready-made cart as the store keeps it, or null when it has no products.
export function cleanOffer(input) {
  const lines = (Array.isArray(input?.lines) ? input.lines : []).slice(0, MAX_LINES).map(cleanLine).filter((line) => line.name && line.productId);
  if (lines.length === 0) return null;
  // Delivery and assembly the customer pays now with the order (0: paid to the carrier on the day, as usual).
  const delivery = Math.max(0, Math.round(Number(input?.delivery) || 0));
  return {
    label: text(input?.label, 80),
    note: text(input?.note, 500),
    lines,
    delivery,
    total: lines.reduce((sum, line) => sum + line.price * line.quantity, 0) + delivery,
  };
}

// The delivery a ready-made cart charges now, as an order line.
export const deliveryLine = (amount) => ({ productId: 0, name: "הובלה והרכבה", sku: "", design: "", specs: [], quantity: 1, price: amount });

// What the customer's browser gets: the lines and the total, without the store's own label or note.
export const publicOffer = (offer) => ({ id: offer.id, lines: offer.lines, delivery: offer.delivery ?? 0, total: offer.total });

function firestoreStore(cloud) {
  const cloudStore = firestore(cloud);
  const { call } = cloudStore;
  const path = (id) => `/offers/${encodeURIComponent(id)}`;
  return {
    async add(id, offer) {
      const saved = { ...offer, createdAt: new Date() };
      await call(`${path(id)}?currentDocument.exists=false`, { method: "PATCH", body: { fields: toFields(saved) } });
      return { ...saved, id, createdAt: saved.createdAt.toISOString() };
    },
    async get(id) {
      const document = await call(path(id));
      return document && { ...fromFields(document.fields), id };
    },
    // Newest first.
    async list() {
      const rows = await call(":runQuery", {
        method: "POST",
        body: { structuredQuery: { from: [{ collectionId: "offers" }], orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }], limit: LIST_LIMIT } },
      });
      return rows.filter((row) => row.document).map(({ document }) => ({ ...fromFields(document.fields), id: document.name.split("/").pop() }));
    },
    // A removed cart moves to "deletedOffers"; its link stops working.
    async archive(id) {
      return moveDocuments(cloudStore, "offers", "deletedOffers", [id]);
    },
  };
}

// In-memory store for local runs.
function memoryStore() {
  let offers = [];
  return {
    async add(id, offer) {
      const saved = { ...offer, id, createdAt: new Date().toISOString() };
      offers.unshift(saved);
      return saved;
    },
    async get(id) {
      return offers.find((offer) => offer.id === id) ?? null;
    },
    async list() {
      return offers.slice(0, LIST_LIMIT);
    },
    async archive(id) {
      const before = offers.length;
      offers = offers.filter((offer) => offer.id !== id);
      return before - offers.length;
    },
  };
}

export const createOfferStore = (cloud) => (process.env.ORDERS_STORE === "memory" ? memoryStore() : firestoreStore(cloud));
