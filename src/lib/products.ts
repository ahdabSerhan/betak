// The store's own changes to the catalog: read once when the site opens, and saved from the admin page.
import { applyCatalog, type CategoryId, type Localized, type ProductRecord, type ProductType } from "../data/catalog";
import { applyDetails } from "../data/details";
import { adminFetch } from "./orders";

// How long the site waits for the store's changes before opening with the built-in catalog.
const LOAD_TIMEOUT_MS = 2500;
// The longest side of an uploaded product photo, and how hard it is compressed.
const PHOTO_SIDE = 1400;
const PHOTO_QUALITY = 0.82;

// Puts the store's changes over the built-in catalog. It must finish before the pages load.
export async function loadLiveCatalog() {
  try {
    const response = await fetch("/api/catalog", { signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
    if (!response.ok) return;
    const records: ProductRecord[] = (await response.json()).products ?? [];
    applyCatalog(records);
    applyDetails(records);
  } catch {
    // No server (local preview) or a slow answer: the built-in catalog is shown.
  }
}

// A product on the admin page: its saved fields and its full name.
export interface AdminProduct extends ProductRecord {
  name: Localized;
}

export interface AdminCatalog {
  products: AdminProduct[];
  categories: { id: CategoryId; he: string; en: string }[];
  types: Record<ProductType, [he: string, en: string]>;
  // How many products are stored in the database; the rest still come from the site's built-in copy.
  inDatabase: number;
}

// What the admin page sends for a product; a new product has no id yet.
export type ProductDraft = Omit<ProductRecord, "id"> & { id?: number };

export type SaveError = "type" | "price" | "photo" | "server";

export async function listProducts(token: string): Promise<AdminCatalog | null> {
  const { data } = await adminFetch("/api/admin/products", token).catch(() => ({ data: null }));
  return data;
}

// Saves a product; a draft without an id becomes a new product.
export async function saveProduct(token: string, draft: ProductDraft): Promise<{ product?: AdminProduct; error?: SaveError }> {
  const address = draft.id ? `/api/admin/products/${draft.id}` : "/api/admin/products";
  const response = await fetch(address, {
    method: draft.id ? "PUT" : "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(draft),
  }).catch(() => null);
  if (!response) return { error: "server" };
  const answer = await response.json().catch(() => ({}));
  return response.ok ? { product: answer.product } : { error: ["type", "price", "photo"].includes(answer.error) ? answer.error : "server" };
}

// Shrinks a photo the store picked to a compact WebP and uploads it; returns its address on the site.
export async function uploadPhoto(token: string, file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, PHOTO_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const data = canvas.toDataURL("image/webp", PHOTO_QUALITY).split(",")[1];
    const { data: answer } = await adminFetch("/api/admin/photos", token, { method: "POST", body: JSON.stringify({ data }) });
    return answer?.path ?? null;
  } catch {
    return null;
  }
}

// What the AI suggests for a product; empty fields are ones it could not tell.
export type ProductSuggestion = Pick<ProductRecord, "he" | "en" | "description" | "specs"> & { category: CategoryId | ""; type: ProductType | "" };

// Asks the site's AI for a first draft of a product from the store's notes and photos.
export async function draftProduct(token: string, notes: string, photos: string[]): Promise<ProductSuggestion | null> {
  const { data } = await adminFetch("/api/admin/products/draft", token, { method: "POST", body: JSON.stringify({ notes, photos }) }).catch(() => ({ data: null }));
  return data?.draft ?? null;
}

// Copies every product that is still only in the site's built-in copy into the database.
export async function importProducts(token: string): Promise<{ added: number; inDatabase: number } | null> {
  const { data } = await adminFetch("/api/admin/products/import", token, { method: "POST", body: "{}" }).catch(() => ({ data: null }));
  return data;
}
