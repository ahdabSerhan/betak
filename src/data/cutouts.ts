// Furniture cut out of its photo (transparent background), for placing inside the designer's room.
import type { Product } from "./catalog";
import rawCutouts from "./cutouts.json";
import { asset } from "../lib/asset";

// Product id → width / height of its cutout. Products missing here have no usable cutout.
const CUTOUTS: Record<string, number | undefined> = rawCutouts;

// Width / height of a product's cutout (1 when it has none).
export const cutoutAspect = (product: Product) => CUTOUTS[product.id] ?? 1;

// Cutouts redrawn under the same file name: a new number here makes browsers fetch the new picture.
const VERSION: Record<string, number | undefined> = { "1850": 2, "1715": 4, "1859": 2, "1873": 2, "1876": 2, "1890": 2, "1895": 2, "1903": 2, "1923": 2, "1926": 2, "1991": 4, "2002": 3, "2004": 4, "2007": 3, "2020": 5, "2061": 2, "2065": 3 };

export const cutoutOf = (product: Product) => {
  if (!CUTOUTS[product.id]) return null;
  const version = VERSION[product.id];
  return asset(`img/cut/c${product.id}.webp${version ? `?v=${version}` : ""}`);
};
