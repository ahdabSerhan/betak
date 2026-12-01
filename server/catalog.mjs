// The store's own changes to the catalog, made on the admin page: edited products, new products,
// hidden products and uploaded photos. The catalog built into the site is the base; every product
// saved here replaces the built-in product with the same id, or adds a new one.
import { randomBytes } from "node:crypto";
import { firestore, fromFields, toFields } from "./orders.mjs";

// New products get ids from here up, clear of the ids that came from the old site.
const FIRST_NEW_ID = 5000;
const LIST_LIMIT = 1000;
const MAX_PHOTOS = 11;
const MAX_LINES = 20;
const MAX_LINE_LENGTH = 400;
const MAX_PRICE = 1_000_000;
// A photo is stored as text inside one database record, which holds up to about 1 MB.
export const MAX_PHOTO_BYTES = 600_000;
const PHOTO_PATH = /^\/img\/(u\/[a-f0-9]{24}|p\d+|g\/\d+)\.webp$/;
const WEBP_START = "UklGR";

const text = (value, length = 120) => String(value ?? "").trim().slice(0, length);
const lines = (value) => (Array.isArray(value) ? value : []).map((line) => text(line, MAX_LINE_LENGTH)).filter(Boolean).slice(0, MAX_LINES);
const price = (value) => Math.min(MAX_PRICE, Math.max(0, Math.round(Number(value) || 0)));
const bothLanguages = (value) => ({ he: lines(value?.he), en: lines(value?.en) });

// Checks a product the admin page sent and keeps only what a product may hold.
// `known` lists the categories and product types the site has.
export function cleanProduct(input, known) {
  const category = known.categories.includes(input?.category) ? input.category : "";
  const type = known.types.includes(input?.type) ? input.type : "";
  const listPrice = price(input?.listPrice);
  const salePrice = price(input?.salePrice);
  const photos = (Array.isArray(input?.photos) ? input.photos : []).map(String).filter((path) => PHOTO_PATH.test(path)).slice(0, MAX_PHOTOS);
  if (!category || !type) return { error: "type" };
  if (listPrice <= 0 || salePrice >= listPrice) return { error: "price" };
  if (photos.length === 0) return { error: "photo" };
  return {
    product: {
      category, type, listPrice, salePrice, photos,
      // A product may have no model name; it is then called by its type alone.
      he: text(input.he), en: text(input.en), sku: text(input.sku, 40),
      featured: Boolean(input.featured), hidden: Boolean(input.hidden),
      description: bothLanguages(input.description), specs: bothLanguages(input.specs),
    },
  };
}

// A photo the admin page sent, as base64 text of a WebP file; null when it is not one or is too large.
export function cleanPhoto(input) {
  const data = String(input?.data ?? "");
  const fits = data.length <= Math.ceil(MAX_PHOTO_BYTES / 3) * 4;
  return fits && data.startsWith(WEBP_START) && /^[A-Za-z0-9+/]+=*$/.test(data) ? data : null;
}

const photoId = () => randomBytes(12).toString("hex");

function firestoreStore(cloud) {
  const { call } = firestore(cloud);
  return {
    async list() {
      const rows = await call(":runQuery", { method: "POST", body: { structuredQuery: { from: [{ collectionId: "products" }], limit: LIST_LIMIT } } });
      return rows.filter((row) => row.document).map(({ document }) => fromFields(document.fields));
    },
    async put(product) {
      await call(`/products/${product.id}`, { method: "PATCH", body: { fields: toFields({ ...product, updatedAt: new Date() }) } });
    },
    async addPhoto(data) {
      const id = photoId();
      await call(`/photos/${id}`, { method: "PATCH", body: { fields: toFields({ data, createdAt: new Date() }) } });
      return id;
    },
    async photo(id) {
      const document = await call(`/photos/${id}`);
      return document ? fromFields(document.fields).data : null;
    },
  };
}

// In-memory store for local runs; everything is gone when the server stops.
function memoryStore() {
  const products = new Map();
  const photos = new Map();
  return {
    async list() {
      return [...products.values()];
    },
    async put(product) {
      products.set(product.id, { ...product, updatedAt: new Date().toISOString() });
    },
    async addPhoto(data) {
      const id = photoId();
      photos.set(id, data);
      return id;
    },
    async photo(id) {
      return photos.get(id) ?? null;
    },
  };
}

// The id for a new product: one more than the highest id in use.
export const nextProductId = (ids) => Math.max(FIRST_NEW_ID - 1, ...ids) + 1;

export const createCatalogStore = (cloud) => (process.env.ORDERS_STORE === "memory" ? memoryStore() : firestoreStore(cloud));
