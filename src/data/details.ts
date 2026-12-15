// Descriptions, specs and gallery photos collected from the product pages of betak.co.il.
import type { Lang } from "../i18n/text";
import type { Product, ProductRecord } from "./catalog";
import rawDetails from "./details.json";
import rawGalleries from "./galleries.json";
import rawCatalogPhotos from "./catalogPhotos.json";
import rawPolicies from "./policies.json";
import { asset } from "../lib/asset";

// One product's text in both languages. `source` is the betak.co.il page it was read from.
interface RawDetails {
  source?: string;
  description: Record<Lang, string[]>;
  specs: Record<Lang, string[]>;
  gallery?: string[];
}

export interface ProductDetails {
  paragraphs: string[];
  // Size, foam and fabric lines such as "Length: 200 cm", shown as a spec list.
  specs: string[];
  photos: string[];
}

const DETAILS: Record<string, RawDetails | undefined> = rawDetails;
// Extra photos of each product, by their image number on the store's image server.
const GALLERIES: Record<string, number[] | undefined> = rawGalleries;
// Extra product photos, copied from betak.co.il into public/img/g and named by their number there.
const storePhoto = (imageId: number) => asset(`img/g/${imageId}.webp`);

// The fabric catalog photo each gallery image number shows, and the order the store wants them in.
const CATALOG_PHOTOS: Record<string, string | undefined> = rawCatalogPhotos;
const CATALOG_ORDER = ["flamingo", "rado", "dream", "reef", "dallas"];
const catalogOf = (photo: string) => CATALOG_PHOTOS[/img\/g\/(\d+)\.webp$/.exec(photo)?.[1] ?? ""];

// Puts the fabric catalog photos in the store's order, in the places they already hold; other photos stay put.
function orderCatalogs(photos: string[]): string[] {
  const slots = photos.flatMap((photo, index) => (catalogOf(photo) ? [index] : []));
  const sorted = slots.map((index) => photos[index]).sort((a, b) => CATALOG_ORDER.indexOf(catalogOf(a)!) - CATALOG_ORDER.indexOf(catalogOf(b)!));
  const result = [...photos];
  slots.forEach((index, i) => (result[index] = sorted[i]));
  return result;
}

// What the store saved on the admin page for a product: its texts and photos replace the built-in ones.
const SAVED = new Map<number, ProductRecord>();

export function applyDetails(records: ProductRecord[]) {
  for (const record of records) SAVED.set(record.id, record);
}

export function detailsOf(product: Product, lang: Lang = "he"): ProductDetails {
  const saved = SAVED.get(product.id);
  if (saved) return { paragraphs: saved.description[lang], specs: saved.specs[lang], photos: orderCatalogs(saved.photos).map((path) => asset(path.replace(/^\//, ""))) };
  const raw = DETAILS[product.id];
  const paragraphs = raw?.description[lang] ?? [];
  const specs = raw?.specs[lang] ?? [];
  const gallery = GALLERIES[product.id]?.map(storePhoto) ?? raw?.gallery ?? [];
  return { paragraphs, specs, photos: [product.image, ...gallery] };
}

export interface Policies {
  delivery: string[];
  questions: string[][];
}

// Delivery notes and common questions, the same for every product.
export const POLICIES: Record<Lang, Policies> = rawPolicies;
