// Builds dist/google-shopping.xml, the product feed for Google Merchant Center, from the catalog.
// Runs after scripts/prerender.mjs, so prices, photos and links always match the pages of the site.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIES, PRODUCTS, detailsOf, pathOf, productRoute, typeNameHe } from "../seo-build/entry.js";

const SITE_URL = (process.env.SITE_URL ?? "https://betak.co.il").replace(/\/$/, "");
const DIST = join(dirname(fileURLToPath(import.meta.url)), "../dist");
const BRAND = "רהיטי ביתאק";
// Google accepts up to 10 extra photos per product.
const MAX_EXTRA_PHOTOS = 10;
// Delivery prices and times, as written in the delivery notes of src/data/policies.json.
const DELIVERY = { price: 450, coffeeTables: 170, minDays: 8, maxDays: 21 };

const SOFA = "Furniture > Sofas";
const ARMCHAIR = "Furniture > Chairs > Arm Chairs, Recliners & Sleeper Chairs";
const LIVING_SET = "Furniture > Furniture Sets > Living Room Furniture Sets";
const DINING_SET = "Furniture > Furniture Sets > Kitchen & Dining Furniture Sets";
const DINING_CHAIR = "Furniture > Chairs > Kitchen & Dining Room Chairs";
const CONSOLE = "Furniture > Tables > Accent Tables > Sofa Tables";
const BED = "Furniture > Beds & Accessories > Beds & Bed Frames";

// Google's own category for each product type.
const GOOGLE_CATEGORY = {
  corner: SOFA, cornerlux: SOFA, three: SOFA, two: SOFA, lounge: SOFA, sofa: SOFA, sofaotto: SOFA, twobed: SOFA, sofabed: SOFA,
  set32: LIVING_SET, sbtable: LIVING_SET,
  chairbed: ARMCHAIR, armchair: ARMCHAIR, tv: ARMCHAIR, tantra: ARMCHAIR,
  consolewall: CONSOLE, console: CONSOLE,
  dresser: "Furniture > Cabinets & Storage > Dressers",
  sideboard: "Furniture > Cabinets & Storage > Buffets & Sideboards",
  tables: "Furniture > Tables > Accent Tables > Coffee Tables",
  diningset: DINING_SET, set6: DINING_SET,
  table: "Furniture > Tables > Kitchen & Dining Room Tables",
  dchair: DINING_CHAIR, chair: DINING_CHAIR,
  dbed: BED, bed: BED,
  bench: "Furniture > Benches",
  ottoman: "Furniture > Ottomans",
  mattress: "Furniture > Beds & Accessories > Mattresses",
  rug: "Home & Garden > Decor > Rugs",
};

const escape = (text) => String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]);
const absolute = (path) => `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path}`;
const shekels = (price) => `${price.toFixed(2)} ILS`;
const tag = (name, value) => `      <g:${name}>${escape(value)}</g:${name}>`;

// The product's own text from the site. Spec lines that quote a price are left out: Google wants prices
// only in the price fields.
function description(product) {
  const { paragraphs, specs } = detailsOf(product);
  const facts = specs.filter((spec) => !spec.includes("₪"));
  if (!paragraphs.length && !facts.length) return `${product.name.he} מבית ${BRAND}.`;
  return [...paragraphs, facts.join(" · ")].filter(Boolean).join(" ");
}

function item(product) {
  const category = CATEGORIES.find((entry) => entry.id === product.category);
  const [mainPhoto, ...morePhotos] = detailsOf(product).photos;
  const onSale = product.listPrice > product.price;
  const deliveryPrice = product.type === "tables" ? DELIVERY.coffeeTables : DELIVERY.price;

  return [
    "    <item>",
    tag("id", product.id),
    tag("title", product.name.he),
    tag("description", description(product)),
    tag("link", absolute(pathOf(productRoute(product)))),
    tag("image_link", absolute(mainPhoto)),
    ...morePhotos.slice(0, MAX_EXTRA_PHOTOS).map((photo) => tag("additional_image_link", absolute(photo))),
    tag("availability", "in_stock"),
    tag("price", shekels(product.listPrice)),
    onSale ? tag("sale_price", shekels(product.price)) : "",
    tag("brand", BRAND),
    tag("identifier_exists", "no"),
    tag("condition", "new"),
    tag("google_product_category", GOOGLE_CATEGORY[product.type]),
    tag("product_type", `${category.he} > ${typeNameHe(product.type)}`),
    "      <g:shipping>",
    "        <g:country>IL</g:country>",
    `        <g:price>${shekels(deliveryPrice)}</g:price>`,
    // Every piece is made to order, so the whole delivery time is time until it leaves the factory.
    `        <g:min_handling_time>${DELIVERY.minDays}</g:min_handling_time>`,
    `        <g:max_handling_time>${DELIVERY.maxDays}</g:max_handling_time>`,
    "        <g:min_transit_time>0</g:min_transit_time>",
    "        <g:max_transit_time>0</g:max_transit_time>",
    "      </g:shipping>",
    "    </item>",
  ].filter(Boolean).join("\n");
}

const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${BRAND}</title>
    <link>${SITE_URL}/</link>
    <description>${BRAND}: ${CATEGORIES.map((category) => category.he).join(", ")}</description>
${PRODUCTS.map(item).join("\n")}
  </channel>
</rss>
`;

writeFileSync(join(DIST, "google-shopping.xml"), feed);
console.log(`Wrote the Google Shopping feed: ${PRODUCTS.length} products for ${SITE_URL}`);
