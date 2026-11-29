// Builds the Google Merchant Center product feed (RSS 2.0 with the g: namespace) from the catalog.
// Runs after `npm run build` (it reads seo-build/entry.js): node scripts/google-feed.mjs [output file]
// Spec: https://support.google.com/merchants/answer/7052112
import { existsSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIES, PRODUCTS, detailsOf, pathOf, productRoute } from "../seo-build/entry.js";

const SITE_URL = (process.env.SITE_URL ?? "https://betak.co.il").replace(/\/$/, "");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = process.argv[2] ?? join(ROOT, "dist/google-shopping.xml");
const BRAND = "רהיטי ביתאק";
const TITLE_LENGTH = 150;
const DESCRIPTION_LENGTH = 5000;
const EXTRA_IMAGES = 10;
// Delivery and assembly from the product page's delivery notes; coffee table sets have their own price.
const SHIPPING = { default: 450, tables: 170 };

// Google product category per product type, as taxonomy paths (Google accepts the path or its number).
const SOFAS = "Furniture > Sofas";
const ARMCHAIRS = "Furniture > Chairs > Arm Chairs, Recliners & Sleeper Chairs";
const LIVING_SETS = "Furniture > Furniture Sets > Living Room Furniture Sets";
const SIDEBOARDS = "Furniture > Cabinets & Storage > Buffets & Sideboards";
const DRESSERS = "Furniture > Cabinets & Storage > Dressers";
const COFFEE_TABLES = "Furniture > Tables > Accent Tables > Coffee Tables";
const SOFA_TABLES = "Furniture > Tables > Accent Tables > Sofa Tables";
const DINING_SETS = "Furniture > Furniture Sets > Kitchen & Dining Furniture Sets";
const DINING_TABLES = "Furniture > Tables > Kitchen & Dining Room Tables";
const DINING_CHAIRS = "Furniture > Chairs > Kitchen & Dining Room Chairs";
const BEDS = "Furniture > Beds & Accessories > Beds & Bed Frames";
const MATTRESSES = "Furniture > Beds & Accessories > Mattresses";
const BENCHES = "Furniture > Benches";
const OTTOMANS = "Furniture > Ottomans";
const RUGS = "Home & Garden > Decor > Rugs";
const GOOGLE_CATEGORY = {
  corner: SOFAS, cornerlux: SOFAS, three: SOFAS, two: SOFAS, lounge: SOFAS, sofa: SOFAS, sofaotto: SOFAS,
  set32: LIVING_SETS, chairbed: ARMCHAIRS, twobed: SOFAS, sofabed: SOFAS,
  consolewall: SOFA_TABLES, console: SOFA_TABLES, dresser: DRESSERS, sideboard: SIDEBOARDS, sbtable: LIVING_SETS, tables: COFFEE_TABLES,
  armchair: ARMCHAIRS, tv: ARMCHAIRS, tantra: ARMCHAIRS,
  diningset: DINING_SETS, set6: DINING_SETS, table: DINING_TABLES, dchair: DINING_CHAIRS, chair: DINING_CHAIRS,
  dbed: BEDS, bed: BEDS, bench: BENCHES, ottoman: OTTOMANS, mattress: MATTRESSES, rug: RUGS,
};

const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]);
const absolute = (path) => `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path}`;
const ils = (amount) => `${amount.toFixed(2)} ILS`;
const clip = (text, length) => (text.length <= length ? text : `${text.slice(0, length - 1).replace(/\s+\S*$/, "")}…`);
const tag = (name, value) => `      <g:${name}>${escape(value)}</g:${name}>`;
// A file in public/ that the product points to, so a missing photo is reported instead of shipped.
const photoExists = (path) => existsSync(join(ROOT, "public", path.replace(/^\//, "")));

const missing = [];

function item(product) {
  const details = detailsOf(product, "he");
  const category = CATEGORIES.find((entry) => entry.id === product.category);
  const photos = details.photos.filter(photoExists);
  if (!photos.length) missing.push(`${product.id} ${product.name.he}: no photo`);
  if (!details.paragraphs.length) missing.push(`${product.id} ${product.name.he}: no description`);
  const text = [...details.paragraphs, ...details.specs].join(" ") || `${product.name.he} מבית ${BRAND}. ניתן להזמין במידה, בד וצבע לבחירה.`;
  const onSale = product.listPrice > product.price;
  const shipping = SHIPPING[product.type] ?? SHIPPING.default;

  return [
    "    <item>",
    tag("id", product.id),
    tag("title", clip(product.name.he, TITLE_LENGTH)),
    tag("description", clip(text, DESCRIPTION_LENGTH)),
    tag("link", absolute(pathOf(productRoute(product)))),
    photos[0] ? tag("image_link", absolute(photos[0])) : "",
    ...photos.slice(1, 1 + EXTRA_IMAGES).map((photo) => tag("additional_image_link", absolute(photo))),
    tag("availability", "in_stock"),
    tag("price", ils(product.listPrice)),
    onSale ? tag("sale_price", ils(product.price)) : "",
    tag("brand", BRAND),
    // Made-to-order furniture has no barcode (GTIN); the store's own SKUs are not manufacturer part numbers.
    tag("identifier_exists", "no"),
    tag("condition", "new"),
    tag("google_product_category", GOOGLE_CATEGORY[product.type]),
    tag("product_type", `${category.he} > ${product.name.he.split(" דגם ")[0]}`),
    "      <g:shipping>",
    "        <g:country>IL</g:country>",
    `        <g:price>${ils(shipping)}</g:price>`,
    "      </g:shipping>",
    "    </item>",
  ].filter(Boolean).join("\n");
}

const items = PRODUCTS.map(item);
const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${escape(BRAND)}</title>
    <link>${SITE_URL}/</link>
    <description>${escape(`${BRAND}: ספות, כורסאות, מיטות, מזרונים, פינות אוכל ושטיחים`)}</description>
${items.join("\n")}
  </channel>
</rss>
`;

writeFileSync(OUTPUT, xml);
console.log(`Google Shopping feed: ${PRODUCTS.length} products → ${OUTPUT}`);
if (missing.length) console.log(`Gaps:\n  ${missing.join("\n  ")}`);
