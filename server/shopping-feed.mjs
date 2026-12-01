// The product feed for Google Merchant Center, written from the catalog as it is right now,
// so a price or product changed on the admin page reaches Google without a deploy.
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
const shekels = (price) => `${price.toFixed(2)} ILS`;
const tag = (name, value) => `      <g:${name}>${escape(value)}</g:${name}>`;

// The product's own text. Spec lines that quote a price are left out: Google wants prices only in the price fields.
function description(product) {
  const facts = product.specs.he.filter((spec) => !spec.includes("₪"));
  if (!product.description.he.length && !facts.length) return `${product.name.he} מבית ${BRAND}.`;
  return [...product.description.he, facts.join(" · ")].filter(Boolean).join(" ");
}

function item(product, siteUrl) {
  const [mainPhoto, ...morePhotos] = product.photos;
  const deliveryPrice = product.type === "tables" ? DELIVERY.coffeeTables : DELIVERY.price;
  return [
    "    <item>",
    tag("id", product.id),
    tag("title", product.name.he),
    tag("description", description(product)),
    tag("link", `${siteUrl}${product.path}`),
    tag("image_link", `${siteUrl}${mainPhoto}`),
    ...morePhotos.slice(0, MAX_EXTRA_PHOTOS).map((photo) => tag("additional_image_link", `${siteUrl}${photo}`)),
    tag("availability", "in_stock"),
    tag("price", shekels(product.listPrice)),
    product.listPrice > product.price ? tag("sale_price", shekels(product.price)) : "",
    tag("brand", BRAND),
    tag("identifier_exists", "no"),
    tag("condition", "new"),
    tag("google_product_category", GOOGLE_CATEGORY[product.type]),
    tag("product_type", `${product.categoryName} > ${product.typeName}`),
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

export function shoppingFeed(products, categoryNames, siteUrl) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${BRAND}</title>
    <link>${siteUrl}/</link>
    <description>${BRAND}: ${categoryNames.join(", ")}</description>
${products.map((product) => item(product, siteUrl)).join("\n")}
  </channel>
</rss>
`;
}
