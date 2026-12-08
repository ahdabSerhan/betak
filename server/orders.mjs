// Customer orders: checked here, kept in Firestore (or in memory for a local run with ORDERS_STORE=memory).
// Firestore is reached over its REST API with the Cloud Run service account, so there are no dependencies.

import { promoDiscount } from "./promo.mjs";
import { deliveryLine } from "./offers.mjs";

const FIRST_ORDER_NUMBER = Number(process.env.FIRST_ORDER_NUMBER ?? 5001);
const LIST_LIMIT = 1000;
const COMMIT_ATTEMPTS = 4;

// The catalog price plus what the chosen sizes add; undefined for an unknown product or a size that cannot be made.
// A line without a size is priced at the listed size.
export function linePrice(price, extras, size) {
  if (price === undefined || !extras || !size) return price;
  let total = price;
  for (const [measure, table] of Object.entries(extras)) {
    if (size[measure] === undefined) continue;
    const extra = table[size[measure]];
    if (extra === undefined) return undefined;
    total += extra;
  }
  return total;
}

// --- Checking what the visitor sent --------------------------------------------------------------

const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

// The labelled rows of a design (sizes, fabric, firmness), each [label, value]; anything else is dropped.
const specRows = (value) => (Array.isArray(value) ? value : []).slice(0, 15)
  .map((row) => (Array.isArray(row) ? [text(row[0], 60), text(row[1], 120)] : null))
  .filter((row) => row && row[0] && row[1]);

const ADDRESS_FIELDS = { city: 60, street: 80, house: 10, entrance: 10, floor: 10, apartment: 10, entryCode: 20, zip: 10 };

// The order as the store keeps it, or an error message when something required is missing.
// priceOf gives the catalog price of a product, so prices never come from the browser.
// A ready-made cart from the store (offer) brings its own agreed prices instead, and no sale discount on top.
export function cleanOrder(input, priceOf, offer = null) {
  const firstName = text(input?.firstName, 40);
  const lastName = text(input?.lastName, 40);
  const phone = text(input?.phone, 30);
  const phone2 = text(input?.phone2, 30);
  const email = text(input?.email, 120);
  const note = text(input?.note, 1000);
  const address = Object.fromEntries(Object.entries(ADDRESS_FIELDS).map(([key, max]) => [key, text(input?.address?.[key], max)]));
  const elevator = ["yes", "no"].includes(input?.elevator) ? input.elevator : "";
  const payWith = input?.payWith === "card" ? "card" : "phone";
  // A ready-made cart that charges delivery now carries it as its own line.
  const offerLines = offer && [...offer.lines, ...(offer.delivery ? [deliveryLine(offer.delivery)] : [])];
  const lines = (offer ? offerLines : Array.isArray(input?.lines) ? input.lines : []).slice(0, 50).map((line) => {
    const productId = Number.isInteger(line?.productId) ? line.productId : 0;
    return {
      productId,
      name: text(line?.name, 200),
      sku: text(line?.sku, 40),
      design: text(line?.design, 500),
      specs: specRows(line?.specs),
      quantity: Math.min(99, Math.max(1, Math.trunc(Number(line?.quantity) || 1))),
      price: offer ? line.price : priceOf ? priceOf(productId, line?.size) : Math.max(0, Number(line?.price) || 0),
    };
  });

  if (firstName.length < 2 || lastName.length < 2) return { error: "name" };
  if (phone.replace(/\D/g, "").length < 9) return { error: "phone" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "email" };
  if (address.city.length < 2 || address.street.length < 2) return { error: "address" };
  if (!elevator) return { error: "elevator" };
  if (lines.length === 0 || lines.some((line) => !line.name || line.price === undefined)) return { error: "lines" };

  // The total is worked out here from the catalog prices, less the year-end sale discount when the cart reaches it.
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const discount = offer ? 0 : promoDiscount(subtotal);
  const total = subtotal - discount;
  const name = `${firstName} ${lastName}`;
  return {
    order: { name, firstName, lastName, phone, phone2, email, address, elevator, payWith, note, lines, discount, total, lang: input?.lang === "en" ? "en" : "he", source: "site", read: false, ...(offer && { offerId: offer.id }), ...(offer?.delivery && { deliveryPaid: true }) },
  };
}

// What the store may change in an order from the admin page; the total is worked out again from the lines.
const EDIT_FIELDS = ["name", "phone", "phone2", "email", "note", "address", "lines", "discount", "total"];
export function cleanEdit(input) {
  const name = text(input?.name, 80);
  const phone = text(input?.phone, 30);
  const lines = (Array.isArray(input?.lines) ? input.lines : []).slice(0, 50).map((line) => ({
    productId: Number.isInteger(line?.productId) ? line.productId : 0,
    name: text(line?.name, 200),
    sku: text(line?.sku, 40),
    design: text(line?.design, 500),
    specs: specRows(line?.specs),
    quantity: Math.min(99, Math.max(1, Math.trunc(Number(line?.quantity) || 1))),
    price: Math.max(0, Math.round(Number(line?.price) || 0)),
  })).filter((line) => line.name);
  if (name.length < 2 || phone.replace(/\D/g, "").length < 9 || lines.length === 0) return null;
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  // The store may keep, change or remove the order's discount; it never goes below zero or above the items.
  const discount = Math.min(subtotal, Math.max(0, Math.round(Number(input?.discount) || 0)));
  return {
    name, phone, lines,
    phone2: text(input?.phone2, 30),
    email: text(input?.email, 120),
    note: text(input?.note, 1000),
    address: Object.fromEntries(Object.entries(ADDRESS_FIELDS).map(([key, max]) => [key, text(input?.address?.[key], max)])),
    discount,
    total: subtotal - discount,
  };
}

// An order from the old 2all site, as the admin's import sends it; null when it cannot be kept.
// Old numbers are below the new site's first number, so the two never meet.
const OLD_ITEM_NAME = "הזמנה מהאתר הישן";
export function cleanImport(input) {
  const number = Number(input?.number);
  const createdAt = new Date(input?.createdAt);
  const name = text(input?.name, 80);
  const total = Math.max(0, Math.round(Number(input?.total) || 0));
  if (!Number.isInteger(number) || number < 1 || number >= FIRST_ORDER_NUMBER || Number.isNaN(createdAt.getTime()) || name.length < 2) return null;
  const address = { ...Object.fromEntries(Object.keys(ADDRESS_FIELDS).map((key) => [key, ""])), street: text(input?.street, 80), house: text(input?.house, 10), city: text(input?.city, 60) };
  return {
    number, createdAt, name, address, total,
    phone: text(input?.phone, 30),
    email: text(input?.email, 120),
    note: text(input?.note, 1000),
    payWith: input?.payWith === "card" ? "card" : "phone",
    oldStatus: text(input?.oldStatus, 80),
    // The old export has no item list, so one line carries the whole amount.
    lines: [{ productId: 0, name: OLD_ITEM_NAME, sku: "", design: "", quantity: 1, price: total }],
    lang: "he", source: "2all", read: true,
  };
}

// --- Firestore values <-> plain values ----------------------------------------------------------

function toValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toValue) } };
  return { mapValue: { fields: toFields(value) } };
}

export const toFields = (object) => Object.fromEntries(Object.entries(object).map(([key, value]) => [key, toValue(value)]));

function fromValue(value) {
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("stringValue" in value) return value.stringValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("arrayValue" in value) return (value.arrayValue.values ?? []).map(fromValue);
  if ("mapValue" in value) return fromFields(value.mapValue.fields ?? {});
  return null;
}

export const fromFields = (fields) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, fromValue(value)]));

// --- Stores ---------------------------------------------------------------------------------------

// Where the store's data lives. FIRESTORE_DATABASE picks the database in the project ("(default)" when unset);
// FIRESTORE_PREFIX puts every collection under one document, e.g. "businesses/betak", so several businesses
// can share a database. Standalone Betak uses its own database "betak" with no prefix; inside CommerceOS it
// uses the platform's database with its business path.
const DATABASE = process.env.FIRESTORE_DATABASE || "(default)";
const PREFIX = (process.env.FIRESTORE_PREFIX ?? "").replace(/^\/+|\/+$/g, "");
// Transactions belong to the database itself, never to a path inside it.
const DATABASE_ACTIONS = [":beginTransaction", ":commit", ":rollback"];

if (PREFIX && PREFIX.split("/").length % 2 !== 0) throw new Error(`FIRESTORE_PREFIX must name a document (collection/document), got "${PREFIX}"`);

export const firestoreLocation = () => ({ database: DATABASE, prefix: PREFIX });

// A small Firestore REST client; getToken and getProject come from the server (metadata server on Cloud Run).
// Paths are relative to the store's place: "/orders/5001", or ":runQuery" for a query over its collections.
export function firestore({ getToken, getProject }, { database = DATABASE, prefix = PREFIX } = {}) {
  const documents = async () => `projects/${await getProject()}/databases/${database}/documents`;
  async function call(path, { method = "GET", body } = {}) {
    const root = await documents();
    const base = DATABASE_ACTIONS.some((action) => path.startsWith(action)) || !prefix ? root : `${root}/${prefix}`;
    const response = await fetch(`https://firestore.googleapis.com/v1/${base}${path}`, {
      method,
      headers: { "content-type": "application/json", authorization: `Bearer ${await getToken()}` },
      body: body && JSON.stringify(body),
    });
    if (response.status === 404 && method === "GET") return null;
    if (!response.ok) throw Object.assign(new Error(`Firestore answered ${response.status}: ${await response.text()}`), { status: response.status });
    return response.json();
  }
  // The full name of a document, as transactions need it.
  const docName = async (path) => `${await documents()}/${prefix ? `${prefix}/` : ""}${path}`;
  return { call, docName };
}

// How many writes go in one commit (Firestore takes up to 500); even, so a copy and its delete stay together.
const MOVE_BATCH = 400;

// Moves documents to another collection, e.g. deleted orders to "deletedOrders": each is copied as it is, then
// removed from where it was. Nothing is lost, and the copies can be brought back by hand.
export async function moveDocuments({ call, docName }, from, to, ids) {
  const writes = [];
  for (const id of ids) {
    const document = await call(`/${from}/${encodeURIComponent(id)}`);
    if (!document) continue;
    writes.push({ update: { name: await docName(`${to}/${id}`), fields: document.fields ?? {} } }, { delete: document.name });
  }
  const moved = writes.length / 2;
  for (let start = 0; start < writes.length; start += MOVE_BATCH) {
    await call(":commit", { method: "POST", body: { writes: writes.slice(start, start + MOVE_BATCH) } });
  }
  return moved;
}

// Firestore store for orders.
function firestoreStore(cloud) {
  const { call, docName } = firestore(cloud);
  return {
    // The next order number and the order are written together, so two orders never share a number.
    async add(order) {
      for (let attempt = 1; ; attempt++) {
        const { transaction } = await call(":beginTransaction", { method: "POST", body: {} });
        const counter = await call(`/counters/orders?transaction=${encodeURIComponent(transaction)}`);
        const number = counter ? Number(counter.fields.last.integerValue) + 1 : FIRST_ORDER_NUMBER;
        const saved = { ...order, number, createdAt: new Date() };
        try {
          await call(":commit", {
            method: "POST",
            body: {
              transaction,
              writes: [
                { update: { name: await docName("counters/orders"), fields: toFields({ last: number }) } },
                { update: { name: await docName(`orders/${number}`), fields: toFields(saved) }, currentDocument: { exists: false } },
              ],
            },
          });
          return { ...saved, id: String(number), createdAt: saved.createdAt.toISOString() };
        } catch (error) {
          // Another order took the number at the same moment: try again.
          if (attempt >= COMMIT_ATTEMPTS || ![409, 400].includes(error.status)) throw error;
        }
      }
    },

    // Writes an order under its own number; false when that number is already taken.
    async addNumbered(order) {
      try {
        await call(`/orders/${order.number}?currentDocument.exists=false`, { method: "PATCH", body: { fields: toFields(order) } });
        return true;
      } catch (error) {
        if (error.status === 409) return false;
        throw error;
      }
    },

    async list() {
      const rows = await call(":runQuery", {
        method: "POST",
        body: { structuredQuery: { from: [{ collectionId: "orders" }], orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }], limit: LIST_LIMIT } },
      });
      return rows.filter((row) => row.document).map(({ document }) => ({ ...fromFields(document.fields), id: document.name.split("/").pop() }));
    },

    async get(id) {
      const document = await call(`/orders/${encodeURIComponent(id)}`);
      return document && { ...fromFields(document.fields), id };
    },

    // Only the payment part changes, so the rest of the order is never overwritten.
    async setPayment(id, payment) {
      await call(`/orders/${encodeURIComponent(id)}?updateMask.fieldPaths=payment&currentDocument.exists=true`, { method: "PATCH", body: { fields: toFields({ payment }) } });
    },

    async setRead(id, read) {
      await call(`/orders/${encodeURIComponent(id)}?updateMask.fieldPaths=read&currentDocument.exists=true`, { method: "PATCH", body: { fields: toFields({ read }) } });
    },

    // Moves deleted orders out of the list, to "deletedOrders". The order counter is left as it is.
    async archive(ids) {
      return moveDocuments({ call, docName }, "orders", "deletedOrders", ids);
    },

    // Only the edited fields are written, so the payment and the dates stay as they were.
    async update(id, changes) {
      const mask = EDIT_FIELDS.map((field) => `updateMask.fieldPaths=${field}`).join("&");
      await call(`/orders/${encodeURIComponent(id)}?${mask}&currentDocument.exists=true`, { method: "PATCH", body: { fields: toFields(changes) } });
    },
  };
}

// In-memory store for local runs; everything is gone when the server stops.
function memoryStore() {
  let orders = [];
  let last = FIRST_ORDER_NUMBER - 1;
  return {
    // Numbers carry on after test orders are cleared, as in Firestore.
    async add(order) {
      const saved = { ...order, number: ++last, createdAt: new Date().toISOString() };
      saved.id = String(saved.number);
      orders.unshift(saved);
      return saved;
    },
    async addNumbered(order) {
      if (orders.some((item) => item.number === order.number)) return false;
      orders.push({ ...order, id: String(order.number), createdAt: order.createdAt.toISOString() });
      orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return true;
    },
    async list() {
      return orders.slice(0, LIST_LIMIT);
    },
    async get(id) {
      return orders.find((item) => item.id === id) ?? null;
    },
    async setPayment(id, payment) {
      const order = orders.find((item) => item.id === id);
      if (order) order.payment = payment;
    },
    async setRead(id, read) {
      const order = orders.find((item) => item.id === id);
      if (order) order.read = read;
    },
    async update(id, changes) {
      const order = orders.find((item) => item.id === id);
      if (order) Object.assign(order, changes);
    },
    async archive(ids) {
      const before = orders.length;
      orders = orders.filter((item) => !ids.includes(item.id));
      return before - orders.length;
    },
  };
}

export const createOrderStore = (cloud) => (process.env.ORDERS_STORE === "memory" ? memoryStore() : firestoreStore(cloud));
