// Builds one HTML file per page, so search engines get each page's own title, description and content
// without running the app. The app then starts on top of it as usual.
// Runs after `vite build`; reads the catalog from the bundle that `vite build --ssr src/seo/entry.ts` made.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ACCESSIBILITY, CATEGORIES, OTTOMAN_PRODUCTS, OTTOMAN_TYPES, PRIVACY, STORAGE_INCLUDED, STORAGE_TYPES, SHIPPING, STORE, TERMS, TEXT, PRODUCTS, TYPE_NAMES, categoryText, detailsOf, ottomanTable, pathOf, productRoute, productsIn, sizeExtraTable, storageTable } from "../seo-build/entry.js";
import { BRAND, BRAND_EN, SITEMAP_OPEN, aboutCategory, breadcrumbs as crumbs, clip, escapeHtml as escape, headTags, itemList, productData, sitemapEntry } from "../server/seo.mjs";

const SITE_URL = (process.env.SITE_URL ?? "https://betak.co.il").replace(/\/$/, "");
const DIST = join(dirname(fileURLToPath(import.meta.url)), "../dist");
const HOME_TITLE = "עולם שלם של רהיטים במחירים משתלמים - רהיטי ביתאק";
const DELIVERY = "משלוחים מהירים לכל הארץ.";

const template = readFileSync(join(DIST, "index.html"), "utf8");

const absolute = (path) => (path.startsWith("http") ? path : `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path}`);
const shekels = (price) => `${price.toLocaleString("en-US")} ₪`;
const link = (route, text) => `<a href="${pathOf(route)}">${escape(text)}</a>`;

// The menu every page carries, so search engines can follow links to all categories.
const menu = `<nav>${link("home", BRAND)} · ${CATEGORIES.map((category) => link(category.id, category.he)).join(" · ")} · ${link("designer", "עצבו חדר")}</nav>`;

const breadcrumbs = (items) => crumbs(items.map(([route, name]) => [absolute(pathOf(route)), name]));

function writePage({ route, title, description, image, body, data = [], index = true, photos = [] }) {
  const url = absolute(pathOf(route));
  const head = headTags({ title, description, url, image: image && absolute(image), index, data });

  const html = template
    .replace(/<title>[^<]*<\/title>/, head)
    .replace('<div id="root"></div>', `<div id="root">${menu}<main>${body}</main></div>`);
  const file = route === "home" ? join(DIST, "index.html") : join(DIST, pathOf(route), "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html);
  return { url, index, photos: photos.map(absolute) };
}

const productLine = (product) => `<li>${link(productRoute(product), product.name.he)} – ${shekels(product.price)}</li>`;

function productPage(product) {
  const category = CATEGORIES.find((item) => item.id === product.category);
  const details = detailsOf(product);
  const route = productRoute(product);
  const summary = details.paragraphs[0] ?? `${product.name.he} מבית ${BRAND}, ${shekels(product.price)}. כל הדגמים זמינים להזמנה, עם אפשרות למידה, בד וצבע לבחירה.`;

  return writePage({
    route,
    title: `${product.name.he} | ${BRAND}`,
    description: clip(`${summary} ${DELIVERY}`),
    image: product.image,
    body: [
      `<p>${link("home", "דף הבית")} / ${link(category.id, category.he)}</p>`,
      `<h1>${escape(product.name.he)}</h1>`,
      `<p>מחיר: ${shekels(product.price)}${product.listPrice > product.price ? ` (במקום ${shekels(product.listPrice)})` : ""}${product.sku ? ` · מק"ט: ${escape(product.sku)}` : ""}</p>`,
      ...details.paragraphs.map((paragraph) => `<p>${escape(paragraph)}</p>`),
      details.specs.length ? `<ul>${details.specs.map((spec) => `<li>${escape(spec)}</li>`).join("")}</ul>` : "",
      details.photos.map((photo, index) => `<img src="${photo}" alt="${escape(product.name.he)}${index ? ` ${index + 1}` : ""}" width="600" height="600" />`).join(""),
    ].join(""),
    photos: details.photos,
    data: [
      productData({
        name: product.name.he,
        description: summary,
        photos: details.photos.map(absolute),
        sku: product.sku || String(product.id),
        price: product.price,
        url: absolute(pathOf(route)),
        category: category.he,
      }),
      breadcrumbs([["home", BRAND], [category.id, category.he], [route, product.name.he]]),
    ],
  });
}

function categoryPage(category) {
  const products = productsIn(category.id);
  const cheapest = Math.min(...products.map((product) => product.price));
  return writePage({
    route: category.id,
    title: `${category.h1.he} | ${BRAND}`,
    description: clip(`${category.h1.he} מבית ${BRAND}: ${products.length} דגמים, החל מ-${shekels(cheapest)}. ${DELIVERY}`),
    image: products[0]?.image,
    body: `<h1>${escape(category.h1.he)}</h1><ul>${products.map(productLine).join("")}</ul>${aboutCategory(categoryText(category.id, "he"))}`,
    data: [breadcrumbs([["home", BRAND], [category.id, category.he]]), itemList(products.map((product) => absolute(pathOf(productRoute(product)))))],
  });
}

// A pre-built page of legal text (terms, privacy policy).
function statementPage(route, description, statement) {
  return writePage({
    route,
    title: `${statement.title} | ${BRAND}`,
    description: clip(description),
    body: `<h1>${escape(statement.title)}</h1><p>${escape(statement.updated)}</p>${statement.sections.map((section) => `<h2>${escape(section.title)}</h2>${(section.paragraphs ?? []).map((text) => `<p>${escape(text)}</p>`).join("")}${section.items ? `<ul>${section.items.map((item) => `<li>${escape(item)}</li>`).join("")}</ul>` : ""}`).join("")}`,
  });
}

// Who the store is, for Google's knowledge panel and the site name shown in results. An online store:
// the old site lists no shop address (only a P.O. box), and a local business without an address is not valid.
function storeData() {
  // "054-6938334" in international form: +972-54-6938334.
  const digits = STORE.phone.replace(/\D/g, "");
  const phone = `+972-${digits.slice(1, 3)}-${digits.slice(3)}`;
  return [
    {
      "@context": "https://schema.org",
      "@type": "OnlineStore",
      "@id": `${SITE_URL}/#store`,
      name: BRAND,
      alternateName: BRAND_EN,
      url: `${SITE_URL}/`,
      logo: absolute("/img/logo.webp"),
      image: absolute("/img/hero1.webp"),
      telephone: phone,
      email: STORE.email,
      areaServed: { "@type": "Country", name: "Israel" },
      sameAs: [STORE.instagram, STORE.facebook],
      contactPoint: { "@type": "ContactPoint", contactType: "customer service", telephone: phone, email: STORE.email, availableLanguage: ["he", "en"] },
    },
    { "@context": "https://schema.org", "@type": "WebSite", name: BRAND, alternateName: [BRAND_EN, "ביתאק"], url: `${SITE_URL}/`, inLanguage: "he", publisher: { "@id": `${SITE_URL}/#store` } },
  ];
}

const contactBody = () => [
  "<h1>צור קשר</h1>",
  `<p>טלפון: <a href="tel:${STORE.phone}">${STORE.phone}</a></p>`,
  `<p>וואטסאפ: <a href="https://wa.me/${STORE.whatsapp}">${STORE.phone}</a></p>`,
  `<p>מייל: <a href="mailto:${STORE.email}">${STORE.email}</a></p>`,
].join("");

const pages = [
  writePage({
    route: "home",
    title: HOME_TITLE,
    description: clip(`${BRAND}: ${CATEGORIES.map((category) => category.he).join(", ")} במחירים משתלמים, ועיצוב חדר שלם אונליין. ${DELIVERY}`),
    image: "/img/hero1.webp",
    body: `<h1>${escape(HOME_TITLE)}</h1><ul>${PRODUCTS.filter((product) => product.featured).map(productLine).join("")}</ul>`,
    data: storeData(),
  }),
  ...CATEGORIES.map(categoryPage),
  ...PRODUCTS.map(productPage),
  writePage({ route: "designer", title: `עצבו חדר | ${BRAND}`, description: clip(`עצבו את החדר שלכם עם רהיטי ${BRAND}: בחרו חדר, מידות, תקציב וסגנון, או העלו תמונה של החדר.`), body: "<h1>עצבו חדר</h1>" }),
  writePage({ route: "about", title: `אודות | ${BRAND}`, description: clip(TEXT.he.aboutText[0]), body: `<h1>${escape(TEXT.he.aboutTitle)}</h1>${TEXT.he.aboutText.map((paragraph) => `<p>${escape(paragraph)}</p>`).join("")}` }),
  writePage({ route: "contact", title: `צור קשר | ${BRAND}`, description: clip(`צרו קשר עם ${BRAND}: טלפון 054-6938334, וואטסאפ ומייל support@betak.co.il.`), body: contactBody() }),
  statementPage("accessibility", `${ACCESSIBILITY.he.title} של אתר ${BRAND}: רמת הנגישות, ההתאמות שבוצעו ופרטי רכז/ת הנגישות.`, ACCESSIBILITY.he),
  statementPage("terms", `${TERMS.he.title} ${BRAND}: הזמנות, תשלום, ביטול עסקאות, אחריות ושירות.`, TERMS.he),
  statementPage("shipping", `${SHIPPING.he.title} של ${BRAND}: עלויות הובלה, תוספות לקומות, לאזורים מרוחקים ולמוצרים נוספים.`, SHIPPING.he),
  statementPage("privacy", `${PRIVACY.he.title} של ${BRAND}: איזה מידע נאסף, עוגיות (Cookies), שיתוף מידע וזכויות המשתמש.`, PRIVACY.he),
  writePage({ route: "saved", title: `הרשימה שלי | ${BRAND}`, description: `הרהיטים ששמרתם ב${BRAND}.`, body: "<h1>הרשימה שלי</h1>", index: false }),
];

const indexed = pages.filter((page) => page.index);
writeFileSync(join(DIST, "sitemap.xml"), `${SITEMAP_OPEN}\n${indexed.map((page) => sitemapEntry(page.url, page.photos)).join("\n")}\n</urlset>\n`);
writeFileSync(join(DIST, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /paid\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
// The server uses this to send the old site's product addresses to the new ones.
// Catalog prices for the server, which works out each order's total from them.
writeFileSync(join(DIST, "prices.json"), JSON.stringify(Object.fromEntries(PRODUCTS.map((product) => [product.id, product.price]))));
// What each size adds to a corner sofa's price, so the server prices custom sizes too.
writeFileSync(join(DIST, "size-prices.json"), JSON.stringify(Object.fromEntries(PRODUCTS.flatMap((product) => {
  const table = sizeExtraTable(product);
  return table ? [[product.id, table]] : [];
}))));
// What an ottoman adds to a sofa; the server adds it by the product's live type (so new sofas get it too) or by id.
writeFileSync(join(DIST, "ottoman-prices.json"), JSON.stringify({ types: OTTOMAN_TYPES, products: OTTOMAN_PRODUCTS, prices: ottomanTable() }));
// What a bedding box adds to a bed, by the bed's live type, except the beds built with one.
writeFileSync(join(DIST, "storage-prices.json"), JSON.stringify({ types: STORAGE_TYPES, included: STORAGE_INCLUDED, prices: storageTable() }));
// The whole catalog for the server: it puts the store's own changes over it and writes the Google feed
// and the pages of changed products from it.
writeFileSync(join(DIST, "catalog.json"), JSON.stringify({
  categories: CATEGORIES.map(({ id, he, en, h1 }) => ({ id, he, en, h1: h1.he, about: categoryText(id, "he") ?? null })),
  types: TYPE_NAMES,
  products: PRODUCTS.map((product) => {
    const he = detailsOf(product, "he");
    const en = detailsOf(product, "en");
    // The Hebrew name is the type and the model ("ספה פינתית דגם קאמילה"); the model alone is what the store edits.
    const modelHe = product.name.he.split(" דגם ")[1] ?? "";
    return {
      id: product.id, category: product.category, type: product.type, he: modelHe, en: product.model,
      listPrice: product.listPrice, salePrice: product.listPrice > product.price ? product.price : 0,
      sku: product.sku, featured: product.featured, hidden: false,
      photos: he.photos, description: { he: he.paragraphs, en: en.paragraphs }, specs: { he: he.specs, en: en.specs },
    };
  }),
}));
// The page without any content, for the pages the server writes itself.
writeFileSync(join(DIST, "template.html"), template);
writeFileSync(join(DIST, "routes.json"), JSON.stringify(Object.fromEntries(PRODUCTS.map((product) => [product.id, pathOf(productRoute(product))]))));

console.log(`Pre-built ${pages.length} pages (${indexed.length} in the sitemap) for ${SITE_URL}`);
