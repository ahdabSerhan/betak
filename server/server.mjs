// Production server: serves the built site and the AI designer endpoint (Gemini on Vertex AI).
// On Cloud Run it signs in as the service account, so there is no API key to manage.
// Local run: npm run build && GOOGLE_CLOUD_PROJECT=<project> GOOGLE_ACCESS_TOKEN=$(gcloud auth print-access-token) npm start
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createGzip, gzipSync } from "node:zlib";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { adminConfig, checkAdmin, passwordSignIn } from "./admin-auth.mjs";
import { cleanEdit, cleanImport, cleanOrder, createOrderStore, linePrice, firestoreLocation } from "./orders.mjs";
import { cleanMessage, createMessageStore } from "./messages.mjs";
import { cleanOffer, createOfferStore, newOfferId, publicOffer, validOfferId } from "./offers.mjs";
import { cleanCheckout, createCheckoutStore, validCheckoutId } from "./checkouts.mjs";
import { cleanVisit, createVisitStore, ROBOT } from "./visits.mjs";
import { alertsEnabled, messageAlert, sendAlert } from "./mail.mjs";
import { orderMails, orderSheet } from "./order-sheet.mjs";
import { cleanPhoto, cleanProduct, createCatalogStore, MAX_PHOTO_BYTES, nextProductId } from "./catalog.mjs";
import { conversationOf, createConversationStore } from "./conversations.mjs";
import * as dataApi from "./data-api.mjs";
import { askEsentrix, esentrixOn } from "./esentrix.mjs";
import * as invoice4u from "./invoice4u.mjs";
import { cleanDraft, cleanNotes, MAX_DRAFT_PHOTOS, writerPrompt } from "./product-writer.mjs";
import { shoppingFeed } from "./shopping-feed.mjs";
import { BRAND, breadcrumbs, clip, escapeHtml, headTags, itemList, productData, sitemapEntry } from "./seo.mjs";
import * as upay from "./upay.mjs";

const PORT = Number(process.env.PORT ?? 8080);
const MODEL = process.env.GEMINI_MODEL ?? "gemini-3.8-flash";
const LOCATION = process.env.VERTEX_LOCATION ?? "global";
const SITE_ROOT = resolve(fileURLToPath(new URL("../dist", import.meta.url)));
const METADATA_URL = "http://metadata.google.internal/computeMetadata/v1";
const MAX_BODY_BYTES = 200_000;
const TOKEN_MARGIN_MS = 60_000;
const SITE_DOMAIN = process.env.SITE_DOMAIN ?? "betak.co.il";

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webp": "image/webp",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".glb": "model/gltf-binary",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

let cachedToken = { value: "", expiresAt: 0 };

function sendJson(response, status, payload) {
  // Orders hold personal details, so no API answer is ever cached.
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  response.end(JSON.stringify(payload));
}

async function readBody(request, limit = MAX_BODY_BYTES) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (body.length > limit) throw new Error("Request too large");
  }
  return body;
}

const readJson = async (request) => JSON.parse(await readBody(request));

// Google Cloud's metadata server knows the project and hands out access tokens.
async function metadata(path) {
  const response = await fetch(`${METADATA_URL}/${path}`, { headers: { "Metadata-Flavor": "Google" } });
  if (!response.ok) throw new Error(`Metadata server answered ${response.status} for ${path}`);
  return response.text();
}

async function accessToken() {
  if (process.env.GOOGLE_ACCESS_TOKEN) return process.env.GOOGLE_ACCESS_TOKEN;
  if (Date.now() < cachedToken.expiresAt) return cachedToken.value;
  const token = JSON.parse(await metadata("instance/service-accounts/default/token"));
  cachedToken = { value: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 - TOKEN_MARGIN_MS };
  return cachedToken.value;
}

let cachedProject = process.env.GOOGLE_CLOUD_PROJECT ?? "";
const projectId = async () => (cachedProject ||= await metadata("project/project-id"));
const orders = createOrderStore({ getToken: accessToken, getProject: projectId });
const messages = createMessageStore({ getToken: accessToken, getProject: projectId });
const checkouts = createCheckoutStore({ getToken: accessToken, getProject: projectId });
const catalogStore = createCatalogStore({ getToken: accessToken, getProject: projectId });
const visits = createVisitStore({ getToken: accessToken, getProject: projectId });
const offers = createOfferStore({ getToken: accessToken, getProject: projectId });
const conversations = createConversationStore({ getToken: accessToken, getProject: projectId });

// The store's ready-made cart an order or draft comes from, or null for an ordinary cart (or an id that is not one).
const offerOf = async (id) => (validOfferId(id) ? offers.get(id) : null);

// A check that says when one visitor sent more than perHour forms in the last hour; more is a script filling the form.
function hourlyLimit(perHour) {
  const recent = new Map();
  return (request) => {
    const visitor = String(request.headers["x-forwarded-for"] ?? request.socket.remoteAddress).split(",")[0].trim();
    const hourAgo = Date.now() - 3_600_000;
    const times = (recent.get(visitor) ?? []).filter((time) => time > hourAgo);
    if (recent.size > 5000) recent.clear();
    recent.set(visitor, [...times, Date.now()]);
    return times.length >= perHour;
  };
}

const tooManyOrders = hourlyLimit(10);
const tooManyMessages = hourlyLimit(5);
// A draft is saved a couple of seconds after the customer stops typing, so a real checkout sends a few dozen at most.
const tooManyDrafts = hourlyLimit(120);
// Nobody reads 600 pages in an hour; past that it is a script.
const tooManyViews = hourlyLimit(600);

// A page view from the site's own script: answered at once, then added to the day's counts.
async function handleVisit(request, response) {
  const view = await readJson(request).then((input) => cleanVisit(input, request.headers["user-agent"]), () => null);
  response.writeHead(204, { "cache-control": "no-store" });
  response.end();
  if (!view || tooManyViews(request)) return;
  visits.add(view).catch((error) => console.error("Visit not counted:", error.message));
}

// Catalog prices by product id, written by the build, so an order's total never trusts the browser.
const PRICES = existsSync(join(SITE_ROOT, "prices.json")) ? JSON.parse(readFileSync(join(SITE_ROOT, "prices.json"), "utf8")) : {};
// What each chosen size adds, by product id and measure, e.g. { "1686": { "width": { "310": 100 } } }.
const SIZE_PRICES = existsSync(join(SITE_ROOT, "size-prices.json")) ? JSON.parse(readFileSync(join(SITE_ROOT, "size-prices.json"), "utf8")) : {};
// What a matching ottoman adds to a sofa, by its size, and which product types offer one.
const OTTOMAN_PRICES = existsSync(join(SITE_ROOT, "ottoman-prices.json")) ? JSON.parse(readFileSync(join(SITE_ROOT, "ottoman-prices.json"), "utf8")) : { types: [], prices: {} };
// What a bedding box adds to a bed, which bed types offer one, and the beds built with one.
const STORAGE_PRICES = existsSync(join(SITE_ROOT, "storage-prices.json")) ? JSON.parse(readFileSync(join(SITE_ROOT, "storage-prices.json"), "utf8")) : { types: [], included: [], prices: {} };

// --- The live catalog: the built-in products with the store's own changes over them ----------------

const BUILT_IN = existsSync(join(SITE_ROOT, "catalog.json")) ? JSON.parse(readFileSync(join(SITE_ROOT, "catalog.json"), "utf8")) : { categories: [], types: {}, products: [] };
const PAGE_TEMPLATE = existsSync(join(SITE_ROOT, "template.html")) ? readFileSync(join(SITE_ROOT, "template.html"), "utf8") : "";
// The address the store's pages are published at, for links in the Google feed and in page headers.
const PUBLIC_URL = (process.env.SITE_URL ?? "https://betak.co.il").replace(/\/$/, "");
// How long the store's changes are remembered before the database is read again.
const CATALOG_FRESH_MS = 30_000;
// How many products are written to the database at a time when the whole catalog is copied in.
const IMPORT_BATCH = 10;
const KNOWN = { categories: BUILT_IN.categories.map((category) => category.id), types: Object.keys(BUILT_IN.types) };

let saved = { products: [], readAt: 0 };

// The products the store saved on the admin page. A failed read keeps the last good answer.
async function savedProducts(fresh = false) {
  if (!fresh && Date.now() - saved.readAt < CATALOG_FRESH_MS) return saved.products;
  try {
    saved = { products: await catalogStore.list(), readAt: Date.now() };
  } catch (error) {
    console.error("Catalog not read:", error.message);
    saved.readAt = Date.now();
  }
  return saved.products;
}

// Sale prices are off: orders, pages and the Google feed use the regular price. Keep in step with SALES_ON in src/data/catalog.ts.
const SALES_ON = false;
const storePrice = (record) => (SALES_ON && record.salePrice) || record.listPrice;

const slugify = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// A product with everything the server's pages and feed need: its full names, price and address.
function described(record) {
  const [typeHe, typeEn] = BUILT_IN.types[record.type];
  const name = { he: record.he ? `${typeHe} דגם ${record.he}` : typeHe, en: record.en ? `${record.en} ${typeEn}` : typeEn };
  return {
    ...record, name, typeName: typeHe,
    price: storePrice(record),
    categoryName: BUILT_IN.categories.find((category) => category.id === record.category).he,
    path: `/product/${record.id}-${slugify(name.en)}`,
  };
}

const BUILT_IN_BY_ID = new Map(BUILT_IN.products.map((record) => [record.id, record]));

// Whether the store's saved product differs from the one built into the site (a new product always does).
// Only changed products need pages written by the server; the rest keep their richer pre-built pages.
function differsFromBuiltIn(record) {
  const builtIn = BUILT_IN_BY_ID.get(record.id);
  return !builtIn || Object.keys(builtIn).some((key) => JSON.stringify(builtIn[key]) !== JSON.stringify(record[key]));
}

// Every product the site sells right now, hidden ones included (marked hidden).
async function liveCatalog(fresh = false) {
  const changed = new Map((await savedProducts(fresh)).map((record) => [record.id, record]));
  const builtIn = BUILT_IN.products.map((record) => changed.get(record.id) ?? record);
  const added = [...changed.values()].filter((record) => !BUILT_IN.products.some((item) => item.id === record.id));
  return [...builtIn, ...added].map(described);
}

// The price of a product right now: the store's own price when it changed one, and none for a hidden product.
function currentPrice(productId) {
  const record = saved.products.find((item) => item.id === Number(productId));
  if (record) return record.hidden ? undefined : storePrice(record);
  return PRICES[productId];
}
// The product's type right now (the store may have changed it or added the product).
const currentType = (productId) => (saved.products.find((item) => item.id === Number(productId)) ?? BUILT_IN_BY_ID.get(Number(productId)))?.type;
// What each chosen size adds; sofas sold with an ottoman also price the one added to them, and beds a bedding box.
function sizePricesOf(productId) {
  const type = currentType(productId);
  const ottoman = OTTOMAN_PRICES.types.includes(type) || OTTOMAN_PRICES.products?.includes(Number(productId));
  const storage = STORAGE_PRICES.types.includes(type) && !STORAGE_PRICES.included.includes(Number(productId));
  if (!ottoman && !storage) return SIZE_PRICES[productId];
  return { ...SIZE_PRICES[productId], ...(ottoman && { ottoman: OTTOMAN_PRICES.prices }), ...(storage && { storage: STORAGE_PRICES.prices }) };
}
const priceOf = (productId, size) => linePrice(currentPrice(productId), sizePricesOf(productId), size);


// The page of a product the store changed or added, written from the live catalog so search engines
// read its current name, price and text. The app then starts on top of it as on every page.
function productPage(product) {
  const url = `${PUBLIC_URL}${product.path}`;
  const summary = product.description.he[0] ?? `${product.name.he} מבית ${BRAND}.`;
  const photos = product.photos.map((photo) => `${PUBLIC_URL}${photo}`);
  const head = headTags({
    title: `${product.name.he} | ${BRAND}`,
    description: clip(`${summary} משלוחים מהירים לכל הארץ.`),
    url,
    image: photos[0],
    data: [
      productData({ name: product.name.he, description: summary, photos, sku: product.sku || String(product.id), price: product.price, url, category: product.categoryName }),
      breadcrumbs([[`${PUBLIC_URL}/`, BRAND], [`${PUBLIC_URL}/${product.category}`, product.categoryName], [url, product.name.he]]),
    ],
  });
  const body = [
    `<p><a href="/">דף הבית</a> / <a href="/${product.category}">${escapeHtml(product.categoryName)}</a></p>`,
    `<h1>${escapeHtml(product.name.he)}</h1>`,
    `<p>מחיר: ${product.price.toLocaleString("en-US")} ₪</p>`,
    ...product.description.he.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`),
    product.specs.he.length ? `<ul>${product.specs.he.map((spec) => `<li>${escapeHtml(spec)}</li>`).join("")}</ul>` : "",
    product.photos.map((photo, index) => `<img src="${photo}" alt="${escapeHtml(product.name.he)}${index ? ` ${index + 1}` : ""}" width="600" height="600" />`).join(""),
  ].join("");
  return onTemplate(head, body);
}

// A product photo as base64: an uploaded one from the database, a built-in one from the site's files.
async function photoData(path) {
  const uploaded = String(path).match(/^\/img\/u\/([a-f0-9]{24})\.webp$/);
  if (uploaded) return catalogStore.photo(uploaded[1]);
  const file = /^\/img\/(p\d+|g\/\d+)\.webp$/.test(String(path)) ? join(SITE_ROOT, path) : "";
  return file && existsSync(file) ? readFileSync(file).toString("base64") : null;
}

const sendText = (response, type, text, cache = "public, max-age=300") => {
  response.writeHead(200, { "content-type": type, "cache-control": cache });
  response.end(text);
};

// The parts of the site that follow the live catalog: the store's changes, uploaded photos, the Google
// feed, the sitemap and the pages of changed products. Returns false when the address is none of them.
// The menu every page carries, so search engines can follow links to all categories.
const MENU = `<nav><a href="/">רהיטי ביתאק</a> · ${BUILT_IN.categories.map((category) => `<a href="/${category.id}">${escapeHtml(category.he)}</a>`).join(" · ")} · <a href="/designer">עצבו חדר</a></nav>`;

// A page with its own head and body, on the site's page template.
const onTemplate = (head, body) => PAGE_TEMPLATE.replace(/<title>[^<]*<\/title>/, head).replace('<div id="root"></div>', `<div id="root">${MENU}<main>${body}</main></div>`);

// A category page written from the live catalog, so search engines read the current products and prices.
function categoryPage(category, products) {
  const url = `${PUBLIC_URL}/${category.id}`;
  const cheapest = Math.min(...products.map((product) => product.price));
  const head = headTags({
    title: `${category.h1} | ${BRAND}`,
    description: clip(`${category.h1} מבית ${BRAND}: ${products.length} דגמים, החל מ-${cheapest.toLocaleString("en-US")} ₪. משלוחים מהירים לכל הארץ.`),
    url,
    image: products[0] && `${PUBLIC_URL}${products[0].photos[0]}`,
    data: [
      breadcrumbs([[`${PUBLIC_URL}/`, BRAND], [url, category.he]]),
      itemList(products.map((product) => `${PUBLIC_URL}${product.path}`)),
    ],
  });
  const list = products.map((product) => `<li><a href="${product.path}">${escapeHtml(product.name.he)}</a> – ${product.price.toLocaleString("en-US")} ₪</li>`).join("");
  return onTemplate(head, `<h1>${escapeHtml(category.h1)}</h1><ul>${list}</ul>`);
}

let packed = { readAt: -1, body: Buffer.alloc(0) };

async function serveLiveCatalog(pathname, request, response) {
  if (pathname === "/api/catalog") {
    const products = await savedProducts();
    // With every product in the database this answer is large, so it is compressed once per read of the database.
    if (packed.readAt !== saved.readAt) packed = { readAt: saved.readAt, body: gzipSync(JSON.stringify({ products })) };
    const gzip = String(request.headers["accept-encoding"] ?? "").includes("gzip");
    response.writeHead(200, { "content-type": "application/json", "cache-control": "public, max-age=30", ...(gzip ? { "content-encoding": "gzip" } : {}) });
    response.end(gzip ? packed.body : JSON.stringify({ products }));
    return true;
  }
  const photo = pathname.match(/^\/img\/u\/([a-f0-9]{24})\.webp$/);
  if (photo) {
    const data = await catalogStore.photo(photo[1]);
    if (!data) return false;
    // A photo never changes once uploaded, so browsers may keep it for a year.
    response.writeHead(200, { "content-type": "image/webp", "cache-control": "public, max-age=31536000, immutable" });
    response.end(Buffer.from(data, "base64"));
    return true;
  }
  if (pathname === "/google-shopping.xml") {
    const products = (await liveCatalog()).filter((product) => !product.hidden);
    sendText(response, CONTENT_TYPES[".xml"], shoppingFeed(products, BUILT_IN.categories.map((category) => category.he), PUBLIC_URL));
    return true;
  }
  const changed = await savedProducts();
  if (changed.length === 0) return false;
  if (pathname === "/sitemap.xml") {
    // The built sitemap, without hidden products and with the products the store added.
    const hidden = changed.filter((record) => record.hidden).map((record) => `/product/${record.id}-`);
    const built = readFileSync(join(SITE_ROOT, "sitemap.xml"), "utf8").split("\n").filter((line) => !hidden.some((start) => line.includes(start)));
    const added = (await liveCatalog()).filter((product) => !product.hidden && !PRICES[product.id]).map((product) => sitemapEntry(`${PUBLIC_URL}${product.path}`, product.photos.map((photo) => `${PUBLIC_URL}${photo}`)));
    sendText(response, CONTENT_TYPES[".xml"], built.join("\n").replace("</urlset>", `${added.join("\n")}\n</urlset>`));
    return true;
  }
  if (!PAGE_TEMPLATE) return false;
  // A category whose products the store changed, added or hid gets its page written from the live catalog.
  const category = BUILT_IN.categories.find((item) => pathname === `/${item.id}`);
  if (category) {
    if (!changed.some((record) => record.category === category.id && differsFromBuiltIn(record))) return false;
    const products = (await liveCatalog()).filter((product) => product.category === category.id && !product.hidden);
    sendText(response, CONTENT_TYPES[".html"], categoryPage(category, products), "no-cache");
    return true;
  }
  const page = pathname.match(/^\/product\/(\d+)/);
  const record = page && changed.find((item) => item.id === Number(page[1]));
  if (!record || !differsFromBuiltIn(record)) return false;
  const product = (await liveCatalog()).find((item) => item.id === record.id);
  // A hidden product answers 404 for search engines; visitors get the site, which shows the home page.
  response.writeHead(product.hidden ? 404 : 200, { "content-type": CONTENT_TYPES[".html"], "cache-control": "no-cache" });
  response.end(product.hidden ? PAGE_TEMPLATE : productPage(product));
  return true;
}

// Card payments go through Invoice4U when its key is set, and through UPay otherwise.
const cashier = invoice4u.paymentsEnabled() ? invoice4u : upay;

// This site's own address, for the links UPay sends the customer and its report back to.
function siteUrl(request) {
  if (process.env.PUBLIC_SITE_URL) return process.env.PUBLIC_SITE_URL.replace(/\/$/, "");
  const protocol = String(request.headers["x-forwarded-proto"] ?? "http").split(",")[0];
  return `${protocol}://${request.headers.host}`;
}

// Where the store reads its new orders.
const ORDER_EMAIL_TO = process.env.ORDER_EMAIL_TO ?? "betakfurniture23@gmail.com";

// Emails the order sheet to the store and to the customer. The order is already saved, so a failed email is only logged.
async function mailOrder(order, request) {
  if (!alertsEnabled()) return;
  for (const mail of orderMails(order, siteUrl(request), ORDER_EMAIL_TO)) {
    await sendAlert(mail).catch((error) => console.error("Order email failed:", error.message));
  }
}

// The address of the payment page for a saved card order, or "" when the cashier could not open one.
// The order stays saved either way, so the store can still call the customer.
async function payPage(order, input, request) {
  if (cashier === upay) return upay.paymentUrl(order, siteUrl(request));
  return invoice4u.paymentUrl(order, siteUrl(request), invoice4u.cleanChoice(input?.pay)).catch(async (error) => {
    console.error(error.message);
    // The reason is kept on the order, so the store sees it on the orders page.
    await orders.setPayment(order.id, { ...order.payment, error: error.message.slice(0, 300) }).catch(() => {});
    return "";
  });
}

// A visitor sends an order from the cart; the answer carries its order number,
// and for a card payment the address of UPay's payment page.
async function handleNewOrder(request, response) {
  try {
    if (tooManyOrders(request)) return sendJson(response, 429, { error: "Too many orders" });
    const input = await readJson(request);
    // The order is priced from the catalog as it is now, including prices the store just changed.
    await savedProducts();
    // An order from the store's ready-made cart takes the cart's agreed lines and prices, not the browser's.
    const offer = await offerOf(input?.offer);
    // A removed cart's link no longer orders anything.
    if (input?.offer && !offer) return sendJson(response, 410, { error: "offer" });
    const { order, error } = cleanOrder(input, priceOf, offer);
    if (error) return sendJson(response, 400, { error });
    if (order.payWith === "card" && !cashier.paymentsEnabled()) return sendJson(response, 409, { error: "payments-off" });
    if (order.payWith === "card") order.payment = cashier.newPayment();
    // The secret part of the address where the customer sees their own order on the site.
    order.viewKey = randomBytes(16).toString("hex");
    const saved = await orders.add(order);
    // The checkout became an order; its draft is kept, marked with the order number. The order is saved either way.
    if (validCheckoutId(input?.checkoutId)) await checkouts.markOrdered(input.checkoutId, saved.number).catch((error) => console.error("Draft not marked:", error.message));
    // The emails go out before answering, since Cloud Run slows the CPU once a response is sent.
    await mailOrder(saved, request);
    // The total is the server's own, so the customer sees what the store will charge.
    const answer = { number: saved.number, total: saved.total, viewKey: saved.viewKey };
    if (saved.payment) return sendJson(response, 201, { ...answer, payUrl: await payPage(saved, input, request) });
    sendJson(response, 201, answer);
  } catch (error) {
    // The cart still sends the order on WhatsApp when this fails.
    console.error(error);
    sendJson(response, 502, { error: "Orders are unavailable right now." });
  }
}

// The customer opens a ready-made cart from the store's link.
async function handleOffer(response, id) {
  try {
    const offer = await offers.get(id);
    if (!offer) return sendJson(response, 404, { error: "Not found" });
    sendJson(response, 200, publicOffer(offer));
  } catch (error) {
    console.error(error);
    sendJson(response, 502, { error: "Unavailable right now." });
  }
}

// A visitor sends a question from the contact form; it waits on the store's admin page.
async function handleNewMessage(request, response) {
  try {
    const input = await readJson(request);
    // The hidden "website" field is left empty by people and filled by bots: answer as if saved.
    if (input?.website) return sendJson(response, 201, { ok: true });
    if (tooManyMessages(request)) return sendJson(response, 429, { error: "Too many messages" });
    const { message, error } = cleanMessage(input);
    if (error) return sendJson(response, 400, { error });
    await messages.add(message);
    // The email alert goes out before answering, since Cloud Run slows the CPU once a response is sent.
    // The message is already saved, so a failed alert is only logged.
    if (alertsEnabled()) await sendAlert(messageAlert(message, siteUrl(request))).catch((error) => console.error("Email alert failed:", error.message));
    sendJson(response, 201, { ok: true });
  } catch (error) {
    // The contact page offers WhatsApp instead when this fails.
    console.error(error);
    sendJson(response, 502, { error: "Messages are unavailable right now." });
  }
}

// The cart form saves a draft of a checkout in progress, so the store can see checkouts that were never finished.
async function handleCheckoutDraft(request, response, id) {
  try {
    if (tooManyDrafts(request)) return sendJson(response, 429, { error: "Too many drafts" });
    const input = await readJson(request);
    const offer = await offerOf(input?.offer);
    const checkout = cleanCheckout(offer ? { ...input, lines: offer.lines } : input, offer ? null : priceOf);
    // Without a phone or email there is nobody to call back, so nothing is kept.
    if (checkout) await checkouts.save(id, checkout);
    sendJson(response, 200, { ok: true });
  } catch (error) {
    // Drafts are only a help for the store; the customer never sees this fail.
    console.error(error);
    sendJson(response, 502, { error: "Drafts are unavailable right now." });
  }
}

// UPay reports a payment to the address the order gave it; the token in that address must match the order's.
async function handlePaymentReport(request, response, url) {
  try {
    const body = request.method === "POST" ? await readBody(request) : "";
    const fields = Object.fromEntries(url.searchParams);
    // UPay's format is not published, so both a form and JSON body are read.
    const bodyFields = body.trim().startsWith("{") ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(body));
    Object.assign(fields, typeof bodyFields === "object" && bodyFields ? bodyFields : {});
    const token = String(fields.token ?? "");
    delete fields.token;
    const order = /^\d+$/.test(String(fields.order)) ? await orders.get(String(fields.order)) : null;
    const expected = Buffer.from(order?.payment?.token ?? "");
    if (!order || expected.length === 0 || expected.length !== token.length || !timingSafeEqual(expected, Buffer.from(token))) {
      return sendJson(response, 404, { error: "Unknown order" });
    }
    await orders.setPayment(order.id, { ...order.payment, ...upay.readReport(fields, order) });
    response.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" });
    response.end("OK");
  } catch (error) {
    console.error(error);
    sendJson(response, 500, { error: "Could not record the payment." });
  }
}

// Invoice4U reports a payment to the address the order gave it; the token in that address must match the order's.
async function handleInvoice4uCallback(request, response, url) {
  try {
    const body = request.method === "POST" ? await readBody(request) : "";
    const token = url.searchParams.get("token") ?? "";
    const number = url.searchParams.get("order") ?? "";
    const order = /^\d+$/.test(number) ? await orders.get(number) : null;
    const expected = Buffer.from(order?.payment?.token ?? "");
    if (!order || expected.length === 0 || expected.length !== token.length || !timingSafeEqual(expected, Buffer.from(token))) {
      return sendJson(response, 404, { error: "Unknown order" });
    }
    await orders.setPayment(order.id, { ...order.payment, ...invoice4u.readCallback(body, order) });
    response.writeHead(200, { "content-type": "text/plain", "cache-control": "no-store" });
    response.end("OK");
  } catch (error) {
    console.error(error);
    sendJson(response, 500, { error: "Could not record the payment." });
  }
}

// The customer's own order, as the order email shows it, for the thank-you page; the key in the address must match the order's.
async function handleOrderView(response, number, key) {
  try {
    const order = await orders.get(number);
    const expected = Buffer.from(order?.viewKey ?? "");
    if (!order || expected.length === 0 || expected.length !== key.length || !timingSafeEqual(expected, Buffer.from(key))) {
      return sendJson(response, 404, { error: "Unknown order" });
    }
    sendJson(response, 200, { number: order.number, total: order.total, payWith: order.payWith ?? "phone", html: orderSheet(order, "", { customer: true }) });
  } catch (error) {
    console.error(error);
    sendJson(response, 502, { error: "Orders are unavailable right now." });
  }
}

// The most old orders one import may bring in.
const MAX_IMPORT = 500;
// The most orders or checkouts one delete may move.
const MAX_CLEAR = 1000;

// The payment token is only for UPay's report and the view key only for the customer, so the orders page sees neither.
const withoutToken = ({ viewKey, ...order }) => (order.payment ? { ...order, payment: { ...order.payment, token: undefined } } : order);

// The site's visits and orders for the store's back office, read-only.
async function handleData(request, response, url) {
  if (request.method !== "GET" || !dataApi.allowed(request)) return sendJson(response, 401, { error: "A data key is needed." });
  try {
    const days = url.searchParams.get("days");
    if (url.pathname === "/api/data/visits") return sendJson(response, 200, dataApi.visitsReport(await visits.list(), await liveCatalog(), siteUrl(request), days));
    if (url.pathname === "/api/data/conversations") return sendJson(response, 200, dataApi.conversationsReport(await conversations.list(dataApi.dayCount(days)), await liveCatalog()));
    if (url.pathname === "/api/data/orders") return sendJson(response, 200, dataApi.ordersReport(await orders.list(), days));
    sendJson(response, 404, { error: "Not found" });
  } catch (error) {
    console.error(error);
    sendJson(response, 502, { error: "The data is unavailable right now." });
  }
}

// The store's own admin page: list the orders, unfinished checkouts and contact messages, and mark them.
async function handleAdmin(request, response, pathname) {
  if (pathname === "/api/admin/config") return sendJson(response, 200, adminConfig());
  if (pathname === "/api/admin/login" && request.method === "POST") {
    // Cloud Run puts the visitor's address first in x-forwarded-for.
    const address = String(request.headers["x-forwarded-for"] ?? request.socket.remoteAddress ?? "").split(",")[0].trim();
    const { username, password } = await readJson(request).catch(() => ({}));
    const result = passwordSignIn(address, username, password);
    return sendJson(response, result.token ? 200 : result.error === "locked" ? 429 : 401, result);
  }
  const access = await checkAdmin(request);
  if (access !== "ok") return sendJson(response, access === "signed-out" ? 401 : 403, { error: access });
  try {
    if (pathname === "/api/admin/orders" && request.method === "GET") return sendJson(response, 200, { orders: (await orders.list()).map(withoutToken) });
    if (pathname === "/api/admin/orders/import" && request.method === "POST") {
      const incoming = ((await readJson(request)).orders ?? []).slice(0, MAX_IMPORT).map(cleanImport).filter(Boolean);
      let added = 0;
      for (const order of incoming) if (await orders.addNumbered(order)) added++;
      return sendJson(response, 200, { added, existing: incoming.length - added });
    }
    // Deletes orders and checkouts the store chose (test orders, cancelled, never finished): they move out of
    // the admin, kept aside as deletedOrders/deletedCheckouts in Firestore. Order numbers carry on, never reused.
    if (pathname === "/api/admin/orders/delete" && request.method === "POST") {
      const input = await readJson(request);
      const ids = (list, pattern) => (Array.isArray(list) ? list : []).map(String).filter((id) => pattern.test(id)).slice(0, MAX_CLEAR);
      const removed = await orders.archive(ids(input.orders, /^\d+$/));
      const removedCheckouts = await checkouts.archive(ids(input.checkouts, /^[a-f0-9]{32}$/));
      return sendJson(response, 200, { orders: removed, checkouts: removedCheckouts });
    }
    // The order sheet, as the emails show it.
    const sheet = pathname.match(/^\/api\/admin\/orders\/(\d+)\/sheet$/);
    if (sheet && request.method === "GET") {
      const order = await orders.get(sheet[1]);
      return order ? sendJson(response, 200, { html: orderSheet(order, siteUrl(request)) }) : sendJson(response, 404, { error: "Not found" });
    }
    const match = pathname.match(/^\/api\/admin\/orders\/(\d+)$/);
    if (match && request.method === "PATCH") {
      const input = await readJson(request);
      // { read } marks the order; { edit } changes its details and items.
      if (!input.edit) await orders.setRead(match[1], Boolean(input.read));
      else {
        const changes = cleanEdit(input.edit);
        if (!changes) return sendJson(response, 400, { error: "edit" });
        await orders.update(match[1], changes);
        return sendJson(response, 200, { ok: true, order: changes });
      }
      return sendJson(response, 200, { ok: true });
    }
    // Ready-made carts: the list, a new one (its link id comes back), and removing one (its link stops working).
    if (pathname === "/api/admin/offers" && request.method === "GET") return sendJson(response, 200, { offers: await offers.list() });
    if (pathname === "/api/admin/offers" && request.method === "POST") {
      const offer = cleanOffer(await readJson(request));
      if (!offer) return sendJson(response, 400, { error: "lines" });
      return sendJson(response, 201, { offer: await offers.add(newOfferId(), offer) });
    }
    const offerMatch = pathname.match(/^\/api\/admin\/offers\/([a-f0-9]{32})$/);
    if (offerMatch && request.method === "DELETE") return sendJson(response, 200, { removed: await offers.archive(offerMatch[1]) });
    // The catalog page: every product as it is now, and what the store may choose from.
    if (pathname === "/api/admin/products" && request.method === "GET") {
      const products = await liveCatalog(true);
      return sendJson(response, 200, { products, categories: BUILT_IN.categories, types: BUILT_IN.types, inDatabase: saved.products.length });
    }
    // Copies every built-in product that is not in the database yet into it, so the database holds the
    // whole catalog. Products the store already saved are never overwritten.
    if (pathname === "/api/admin/products/import" && request.method === "POST") {
      const have = new Set((await savedProducts(true)).map((record) => record.id));
      const missing = BUILT_IN.products.filter((record) => !have.has(record.id));
      for (let start = 0; start < missing.length; start += IMPORT_BATCH) {
        await Promise.all(missing.slice(start, start + IMPORT_BATCH).map((record) => catalogStore.put(record)));
      }
      return sendJson(response, 200, { added: missing.length, inDatabase: (await savedProducts(true)).length });
    }
    // A new product gets the next free id; an existing one is replaced by what the store sent.
    const productMatch = pathname.match(/^\/api\/admin\/products(?:\/(\d+))?$/);
    if (productMatch && (request.method === "POST" || request.method === "PUT")) {
      const { product, error } = cleanProduct(await readJson(request), KNOWN);
      if (error) return sendJson(response, 400, { error });
      const all = await liveCatalog(true);
      const id = request.method === "PUT" ? Number(productMatch[1]) : nextProductId(all.map((item) => item.id));
      if (request.method === "PUT" && !all.some((item) => item.id === id)) return sendJson(response, 404, { error: "Not found" });
      await catalogStore.put({ ...product, id });
      await savedProducts(true);
      return sendJson(response, 200, { product: (await liveCatalog()).find((item) => item.id === id) });
    }
    // A first draft of a product, written by the AI from the store's notes and photos.
    if (pathname === "/api/admin/products/draft" && request.method === "POST") {
      const input = await readJson(request);
      const notes = cleanNotes(input.notes);
      const images = (await Promise.all((Array.isArray(input.photos) ? input.photos : []).slice(0, MAX_DRAFT_PHOTOS).map(photoData))).filter(Boolean);
      if (!notes && images.length === 0) return sendJson(response, 400, { error: "empty" });
      const text = await askGemini({ system: writerPrompt(BUILT_IN), messages: [{ role: "user", content: notes || "(no notes; describe only what the photos show)" }], images });
      return sendJson(response, 200, { draft: cleanDraft(text, BUILT_IN) });
    }
    if (pathname === "/api/admin/photos" && request.method === "POST") {
      const data = cleanPhoto(JSON.parse(await readBody(request, MAX_PHOTO_BYTES * 2)));
      if (!data) return sendJson(response, 400, { error: "photo" });
      return sendJson(response, 200, { path: `/img/u/${await catalogStore.addPhoto(data)}.webp` });
    }
    if (pathname === "/api/admin/messages" && request.method === "GET") return sendJson(response, 200, { messages: await messages.list() });
    const messageMatch = pathname.match(/^\/api\/admin\/messages\/([A-Za-z0-9]+)$/);
    if (messageMatch && request.method === "PATCH") {
      await messages.setRead(messageMatch[1], Boolean((await readJson(request)).read));
      return sendJson(response, 200, { ok: true });
    }
    if (pathname === "/api/admin/visits" && request.method === "GET") return sendJson(response, 200, { days: await visits.list() });
    if (pathname === "/api/admin/conversations" && request.method === "GET") {
      const days = new URL(request.url, "http://local").searchParams.get("days");
      return sendJson(response, 200, dataApi.conversationsReport(await conversations.list(dataApi.dayCount(days)), await liveCatalog()));
    }
    if (pathname === "/api/admin/checkouts" && request.method === "GET") return sendJson(response, 200, { checkouts: await checkouts.list() });
    const checkoutMatch = pathname.match(/^\/api\/admin\/checkouts\/([a-f0-9]{32})$/);
    if (checkoutMatch && request.method === "PATCH") {
      await checkouts.setHandled(checkoutMatch[1], Boolean((await readJson(request)).handled));
      return sendJson(response, 200, { ok: true });
    }
    sendJson(response, 404, { error: "Not found" });
  } catch (error) {
    console.error(error);
    sendJson(response, 502, { error: "Orders are unavailable right now." });
  }
}

// `images` are WebP photos (base64) that go with the last message.
async function askGemini({ system, messages, images = [] }) {
  const project = await projectId();
  const host = LOCATION === "global" ? "aiplatform.googleapis.com" : `${LOCATION}-aiplatform.googleapis.com`;
  const url = `https://${host}/v1/projects/${project}/locations/${LOCATION}/publishers/google/models/${MODEL}:generateContent`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${await accessToken()}` },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      // Gemini calls the assistant's turns "model".
      contents: messages.map(({ role, content }, index) => ({
        role: role === "assistant" ? "model" : "user",
        parts: [{ text: content }, ...(index === messages.length - 1 ? images.map((data) => ({ inlineData: { mimeType: "image/webp", data } })) : [])],
      })),
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: 4096 },
    }),
  });
  if (!response.ok) throw new Error(`Vertex AI answered ${response.status}: ${await response.text()}`);
  const data = await response.json();
  return (data.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? "").join("");
}

// The eSentriX agent answers when it is switched on; Gemini answers when it is off or fails.
async function askDesigner(input) {
  if (esentrixOn() && input?.esentrix) {
    try {
      const catalog = (await liveCatalog()).filter((product) => !product.hidden);
      return await askEsentrix({ messages: input.messages, ...input.esentrix }, catalog);
    } catch (error) {
      console.error("eSentriX did not answer, Gemini answers instead:", error.message);
    }
  }
  return { text: await askGemini(input) };
}

async function handleDesigner(request, response) {
  try {
    const input = await readJson(request);
    const { text, session } = await askDesigner(input);
    sendJson(response, 200, { text, ...(session ? { esentrix: session } : {}) });
    // The exchange is kept for the store to read; a robot's or a failed save is skipped quietly.
    const conversation = ROBOT.test(request.headers["user-agent"] ?? "") ? null : conversationOf(input, text);
    if (conversation) conversations.put(conversation).catch((error) => console.error("Conversation not saved:", error.message));
  } catch (error) {
    // The site falls back to its rule-based designer when this fails.
    console.error(error);
    sendJson(response, 502, { error: "The designer is unavailable right now." });
  }
}

// The old betak.co.il addresses and where each now lives, so links and search rankings carry over (301).
const OLD_ADDRESSES = JSON.parse(readFileSync(new URL("./redirects.json", import.meta.url), "utf8"));
const OLD_STORE_SECTIONS = new Set(["חנות", "קטגוריות-מומלצות"]);
// Old single pages, e.g. /תקנון is now /terms.
const OLD_PAGES = { "תקנון": "/terms", "מדיניות-משלוחים": "/shipping" };
const productPaths = existsSync(join(SITE_ROOT, "routes.json")) ? JSON.parse(readFileSync(join(SITE_ROOT, "routes.json"), "utf8")) : {};

// The new address for an old one, or null when the address is not an old one.
function redirectFor(url) {
  const segments = decodeURIComponent(url.pathname).split("/").filter(Boolean);
  if (url.pathname.toLowerCase() === "/catalog.asp") {
    // Old product links look like /catalog.asp?page=newshowprod.asp&prodid=2935783.
    return productPaths[OLD_ADDRESSES.prodids[url.searchParams.get("prodid")]] ?? "/";
  }
  if (segments[0] === "product") {
    // A product link with a missing or old name part goes to the product's current address.
    const current = productPaths[Number.parseInt(segments[1], 10)];
    return current && current !== url.pathname ? current : null;
  }
  if (segments.length === 1 && OLD_PAGES[segments[0]]) return OLD_PAGES[segments[0]];
  if (!OLD_STORE_SECTIONS.has(segments[0])) return null;
  // /חנות/ספות/ספה-פינתית-דגם-קאמילה: the last part names the product, the middle part the section.
  const product = OLD_ADDRESSES.slugs[segments.at(-1)];
  if (product && productPaths[product]) return productPaths[product];
  const section = OLD_ADDRESSES.sections[segments[1]];
  return section ? `/${section}` : "/";
}

// The query an old address passes on to its new one, e.g. ?gclid=… from a Google ad or ?utm_source=…,
// so ad clicks are still counted after the redirect. The old site's own catalog.asp parameters are dropped.
function carriedQuery(url) {
  const params = new URLSearchParams(url.search);
  if (url.pathname.toLowerCase() === "/catalog.asp") ["page", "prodid"].forEach((name) => params.delete(name));
  const query = params.toString();
  return query ? `?${query}` : "";
}

function redirect(response, location) {
  response.writeHead(301, { location, "cache-control": "public, max-age=86400" });
  response.end();
}

function serveFile(urlPath, request, response) {
  // normalize() collapses "..", so a request can never leave the site folder.
  const requested = join(SITE_ROOT, normalize(decodeURIComponent(urlPath)));
  const inside = requested.startsWith(SITE_ROOT);
  const isFile = (path) => existsSync(path) && statSync(path).isFile();
  // A page is a folder with its own pre-built index.html (/sofas → dist/sofas/index.html).
  const file = !inside ? null : isFile(requested) ? requested : isFile(join(requested, "index.html")) ? join(requested, "index.html") : null;

  if (!file) {
    if (extname(urlPath)) return sendJson(response, 404, { error: "Not found" });
    // An unknown page answers 404 for search engines; visitors still get the site, which shows the home page.
    response.writeHead(404, { "content-type": CONTENT_TYPES[".html"], "cache-control": "no-cache" });
    return createReadStream(join(SITE_ROOT, "index.html")).pipe(response);
  }
  // Vite fingerprints everything in assets/, so those files can be cached for a year.
  const cache = urlPath.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=300";
  const type = CONTENT_TYPES[extname(file)] ?? "application/octet-stream";
  // Text files (the app's code, styles, pages, sitemap) are sent compressed: about a third of the size, so pages open faster.
  const gzip = COMPRESSIBLE.test(type) && String(request.headers["accept-encoding"] ?? "").includes("gzip");
  response.writeHead(200, { "content-type": type, "cache-control": cache, vary: "accept-encoding", ...(gzip ? { "content-encoding": "gzip" } : {}) });
  if (request.method === "HEAD") return response.end();
  const stream = createReadStream(file);
  (gzip ? stream.pipe(createGzip()) : stream).pipe(response);
}

const COMPRESSIBLE = /^(text\/|application\/(json|xml)|image\/svg)/;

createServer((request, response) => {
  const url = new URL(request.url, "http://localhost");
  const { pathname } = url;
  // Only secure pages: an http:// visit (old links, old bookmarks) moves to https://, and browsers remember to use https.
  const protocol = String(request.headers["x-forwarded-proto"] ?? "").split(",")[0].trim();
  if (protocol === "http" && (request.method === "GET" || request.method === "HEAD")) return redirect(response, `https://${request.headers.host}${request.url}`);
  if (protocol === "https") response.setHeader("strict-transport-security", "max-age=31536000");
  if (pathname === "/api/designer") return request.method === "POST" ? handleDesigner(request, response) : sendJson(response, 405, { error: "Use POST" });
  if (pathname === "/api/orders") return request.method === "POST" ? handleNewOrder(request, response) : sendJson(response, 405, { error: "Use POST" });
  const view = pathname.match(/^\/api\/orders\/(\d+)$/);
  if (view) return request.method === "GET" ? handleOrderView(response, view[1], url.searchParams.get("key") ?? "") : sendJson(response, 405, { error: "Use GET" });
  if (pathname === "/api/visits") return request.method === "POST" ? handleVisit(request, response) : sendJson(response, 405, { error: "Use POST" });
  if (pathname === "/api/messages") return request.method === "POST" ? handleNewMessage(request, response) : sendJson(response, 405, { error: "Use POST" });
  const draft = pathname.match(/^\/api\/checkouts\/([a-f0-9]{32})$/);
  if (draft) return request.method === "PUT" ? handleCheckoutDraft(request, response, draft[1]) : sendJson(response, 405, { error: "Use PUT" });
  // A ready-made cart the store sent as a link; its random id is the only way to read it.
  const offerPath = pathname.match(/^\/api\/offers\/([a-f0-9]{32})$/);
  if (offerPath) return request.method === "GET" ? handleOffer(response, offerPath[1]) : sendJson(response, 405, { error: "Use GET" });
  if (pathname.startsWith("/api/admin/")) return handleAdmin(request, response, pathname);
  // The Google Analytics measurement ID and Tag Manager container (public by nature): GA_MEASUREMENT_ID, GTM_CONTAINER_ID.
  if (pathname === "/api/site-config") {
    return sendJson(response, 200, { analyticsId: process.env.GA_MEASUREMENT_ID ?? "", gtmId: process.env.GTM_CONTAINER_ID ?? "" });
  }
  // The back office reads the site's numbers here; only a caller with the data key gets an answer.
  if (pathname.startsWith("/api/data/")) return handleData(request, response, url);
  if (pathname === "/api/payments/config") return sendJson(response, 200, cashier.paymentConfig());
  if (pathname === "/api/invoice4u/callback") return handleInvoice4uCallback(request, response, url);
  if (pathname === "/api/upay/ipn") return handlePaymentReport(request, response, url);
  if (request.method !== "GET" && request.method !== "HEAD") return sendJson(response, 405, { error: "Method not allowed" });
  return serveLiveCatalog(pathname, request, response).catch((error) => (console.error(error), false)).then((served) => served || servePage(request, response, url));
}).listen(PORT, () => {
  const { database, prefix } = firestoreLocation();
  console.log(`Betak site listening on port ${PORT}; AI designer uses ${MODEL} on Vertex AI (${LOCATION}); data in Firestore database ${database}${prefix ? ` under ${prefix}` : ""}`);
});

// Everything else: redirects, the app's own pages and the built files.
function servePage(request, response, url) {
  const { pathname } = url;
  const host = request.headers.host ?? "";
  // One domain: www.betak.co.il sends visitors to betak.co.il.
  if (host.startsWith("www.")) return redirect(response, `https://${host.slice(4)}${request.url}`);
  // Search engines index the site only on its real domain, never on the Cloud Run test address.
  if (!host.endsWith(SITE_DOMAIN)) response.setHeader("x-robots-tag", "noindex");
  const moved = redirectFor(url);
  if (moved) return redirect(response, moved + carriedQuery(url));
  // One address per page: /sofas/ and /sofas are the same page, so the slash is dropped.
  if (pathname.length > 1 && pathname.endsWith("/")) return redirect(response, pathname.slice(0, -1) + url.search);
  // The admin pages and the after-payment page are the site's own app, never indexed and never cached.
  if (pathname === "/admin" || pathname === "/admin/orders" || pathname === "/admin/checkouts" || pathname === "/admin/products" || pathname === "/admin/offers" || pathname === "/paid") {
    response.writeHead(200, { "content-type": CONTENT_TYPES[".html"], "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" });
    return createReadStream(join(SITE_ROOT, "index.html")).pipe(response);
  }
  serveFile(pathname, request, response);
}
