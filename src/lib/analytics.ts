// Google Analytics 4, Google Tag Manager and the Meta (Facebook/Instagram) pixel with the shop events: product
// views, add to cart, checkout started, and each order with its number and value. They start only when the server
// has their IDs and the visitor has accepted the cookie notice; until then events wait in a short queue.
import { countStep, type Step } from "./visits";

const CONSENT_KEY = "betak-cookies-accepted";
const PENDING_ORDER_KEY = "betak.pending-order";
const TRAFFIC_SOURCE_KEY = "betak.traffic-source";
const CURRENCY = "ILS";
// Events kept while analytics has not started yet (e.g. before the cookie notice is accepted).
const MAX_QUEUE = 30;

// One product in an event, in the shape Google Analytics asks for.
export interface AnalyticsItem {
  item_id: string;
  item_name: string;
  item_category?: string;
  price: number;
  quantity: number;
}

// An order waiting to be counted: a card order is counted only when the customer returns from paying.
interface PendingOrder {
  number: number;
  total: number;
  items: AnalyticsItem[];
}

type Gtag = (...args: unknown[]) => void;
type Params = Record<string, unknown>;

let gtag: Gtag | null = null;
// The Meta pixel's fbq function, once it is loaded.
let fbq: Gtag | null = null;
// Whether the Google Tag Manager container is loaded; it reads the same shop events from the dataLayer.
let tagManager = false;
let started = false;
let starting = false;
const queue: [string, Params][] = [];

const consented = () => {
  try {
    return localStorage.getItem(CONSENT_KEY) === "true";
  } catch {
    return false;
  }
};

// Where this visit came from, worked out on the page the visitor landed on: "google_ads" (a Google ad click,
// gclid or utm cpc), "google_organic" (Google search results) or "" (anything else). Kept for the whole visit,
// so it is known even when the cookie notice is accepted a few pages later.
function landingSource(): string {
  const params = new URLSearchParams(window.location.search);
  const utmSource = (params.get("utm_source") ?? "").toLowerCase();
  const utmMedium = (params.get("utm_medium") ?? "").toLowerCase();
  if (params.has("gclid") || params.has("gbraid") || params.has("wbraid")) return "google_ads";
  if (utmSource.includes("google")) return /cpc|ppc|paid/.test(utmMedium) ? "google_ads" : "google_organic";
  try {
    if (/(^|\.)google\./.test(new URL(document.referrer).hostname)) return "google_organic";
  } catch {
    // No referrer, or one that is not a URL.
  }
  return "";
}

function trafficSource(): string {
  try {
    let source = sessionStorage.getItem(TRAFFIC_SOURCE_KEY);
    if (source === null) {
      source = landingSource();
      sessionStorage.setItem(TRAFFIC_SOURCE_KEY, source);
    }
    return source;
  } catch {
    return landingSource();
  }
}

// Read at once when the app opens, before pushState changes the address and drops the gclid.
const source = typeof window !== "undefined" ? trafficSource() : "";

// The IDs the server was given: the Analytics measurement ID (G-…), the Tag Manager container (GTM-…)
// and the Meta pixel ID (digits).
async function siteConfig(): Promise<{ analyticsId: string; gtmId: string; metaPixelId: string }> {
  try {
    const response = await fetch("/api/site-config");
    const config = response.ok ? await response.json() : {};
    return { analyticsId: String(config.analyticsId ?? ""), gtmId: String(config.gtmId ?? ""), metaPixelId: String(config.metaPixelId ?? "") };
  } catch {
    return { analyticsId: "", gtmId: "", metaPixelId: "" };
  }
}

// Meta's standard pixel snippet: a queueing fbq until fbevents.js loads. The pixel counts the first PageView here
// and, by itself, each later page the app opens with pushState.
function startMetaPixel(id: string) {
  const host = window as unknown as { fbq?: Gtag; _fbq?: Gtag };
  if (!host.fbq) {
    const pixel = function () {
      // eslint-disable-next-line prefer-rest-params
      const args = arguments;
      const self = pixel as unknown as { callMethod?: (...a: unknown[]) => void; queue: unknown[] };
      if (self.callMethod) self.callMethod.apply(pixel, args as unknown as unknown[]);
      else self.queue.push(args);
    } as Gtag;
    Object.assign(pixel, { push: pixel, loaded: true, version: "2.0", queue: [] });
    host.fbq = host._fbq = pixel;
    loadScript("https://connect.facebook.net/en_US/fbevents.js");
  }
  fbq = host.fbq;
  fbq("init", id);
  fbq("track", "PageView");
  // Once a visit, a visitor who came from Google is marked, so Meta can build an audience of them.
  if (source.startsWith("google")) fbq("trackCustom", "GoogleVisitor", { traffic_source: source });
}

function loadScript(src: string) {
  const script = document.createElement("script");
  script.async = true;
  script.src = src;
  document.head.appendChild(script);
}

// Loads Google Analytics and the Tag Manager container once. Called when the app opens and again when the
// cookie notice is accepted.
export async function startAnalytics() {
  if (started || starting || !consented()) return;
  starting = true;
  const { analyticsId, gtmId, metaPixelId } = await siteConfig();
  starting = false;
  started = true;

  const layer = ((window as unknown as { dataLayer?: unknown[] }).dataLayer ??= []);
  if (/^G-[A-Z0-9]+$/.test(analyticsId)) {
    // Google's own snippet pushes the arguments object itself, so this does the same.
    gtag = function () {
      // eslint-disable-next-line prefer-rest-params
      layer.push(arguments);
    } as Gtag;
    gtag("js", new Date());
    gtag("config", analyticsId);
    loadScript(`https://www.googletagmanager.com/gtag/js?id=${analyticsId}`);
  }
  // The page header may already load a Tag Manager container; it then gets the shop events and is not loaded twice.
  const inHeader = Boolean(document.querySelector('script[src*="googletagmanager.com/gtm.js"]'));
  if (inHeader) tagManager = true;
  else if (/^GTM-[A-Z0-9]+$/.test(gtmId)) {
    // Google's standard Tag Manager snippet.
    layer.push({ "gtm.start": Date.now(), event: "gtm.js" });
    loadScript(`https://www.googletagmanager.com/gtm.js?id=${gtmId}`);
    tagManager = true;
  }
  if (/^\d{10,20}$/.test(metaPixelId)) startMetaPixel(metaPixelId);
  queue.splice(0).forEach(([name, params]) => send(name, params));
}

// The Meta pixel's name for each shop event; events not listed here are not sent to Meta.
const META_EVENTS: Record<string, string> = {
  view_item: "ViewContent",
  add_to_cart: "AddToCart",
  begin_checkout: "InitiateCheckout",
  purchase: "Purchase",
  generate_lead: "Lead",
  click_call: "Contact",
  click_whatsapp: "Contact",
};

// One event to the Meta pixel, with the products in Meta's shape and where the visit came from.
function sendToMeta(name: string, params: Params) {
  const event = META_EVENTS[name];
  if (!fbq || !event) return;
  const items = (params.items as AnalyticsItem[] | undefined) ?? [];
  const data: Params = { traffic_source: source || "other" };
  if (params.value !== undefined) Object.assign(data, { value: params.value, currency: CURRENCY });
  if (items.length) {
    Object.assign(data, {
      content_type: "product",
      content_ids: items.map((item) => item.item_id),
      contents: items.map((item) => ({ id: item.item_id, quantity: item.quantity, item_price: item.price })),
      num_items: items.reduce((sum, item) => sum + item.quantity, 0),
    });
    if (items.length === 1) Object.assign(data, { content_name: items[0].item_name, content_category: items[0].item_category });
  }
  if (name.startsWith("click_")) data.method = name === "click_call" ? "phone" : "whatsapp";
  // The order number as the event ID, so Meta never counts the same order twice.
  const options = params.transaction_id ? { eventID: `order-${params.transaction_id}` } : undefined;
  fbq("track", event, data, options);
}

// One event to Analytics, Meta, and Tag Manager in its own dataLayer shape (shop events under "ecommerce").
function send(name: string, params: Params) {
  gtag?.("event", name, params);
  sendToMeta(name, params);
  if (!tagManager) return;
  const layer = (window as unknown as { dataLayer: unknown[] }).dataLayer;
  if (!params.items) return void layer.push({ event: name, ...params });
  // Google asks to clear the previous ecommerce object first, so one event's items never leak into the next.
  layer.push({ ecommerce: null });
  layer.push({ event: name, ecommerce: params });
}

// Shop events that are also steps on the store's own dashboard (no cookie, nothing about the visitor).
const STEP_OF: Record<string, Step> = {
  view_item: "product", add_to_cart: "cart", begin_checkout: "cart-open", purchase: "order",
  click_whatsapp: "whatsapp", click_call: "call", generate_lead: "contact",
};

function track(name: string, params: Params) {
  if (STEP_OF[name]) countStep(STEP_OF[name]);
  if (started) send(name, params);
  else if (queue.length < MAX_QUEUE) queue.push([name, params]);
}

const valueOf = (items: AnalyticsItem[]) => items.reduce((sum, item) => sum + item.price * item.quantity, 0);

export const trackViewItem = (item: AnalyticsItem) => track("view_item", { currency: CURRENCY, value: item.price, items: [item] });
export const trackAddToCart = (item: AnalyticsItem) => track("add_to_cart", { currency: CURRENCY, value: item.price * item.quantity, items: [item] });
export const trackBeginCheckout = (items: AnalyticsItem[]) => track("begin_checkout", { currency: CURRENCY, value: valueOf(items), items });

// An order: its number, its value and what was in it. `payment` tells phone orders from card payments.
export const trackPurchase = (number: number, total: number, items: AnalyticsItem[], payment: "phone" | "card") =>
  track("purchase", { transaction_id: String(number), currency: CURRENCY, value: total, payment_type: payment, items });

// A message sent from the contact form: a lead, the event Google Ads can count as a conversion.
export const trackLead = () => track("generate_lead", { currency: CURRENCY });

// A press on any phone link is counted as a call, and on any WhatsApp link as a WhatsApp contact.
// `place` is the page it happened on, so the store sees which pages bring calls.
function trackContactClicks() {
  document.addEventListener("click", (event) => {
    const link = (event.target as Element | null)?.closest?.("a[href]");
    const address = link?.getAttribute("href") ?? "";
    const place = window.location.pathname;
    if (address.startsWith("tel:")) track("click_call", { place });
    else if (/wa\.me|whatsapp\.com/.test(address)) track("click_whatsapp", { place });
  });
}

if (typeof document !== "undefined") trackContactClicks();

// A card order is remembered until the customer comes back from the payment page.
export function rememberPendingOrder(order: PendingOrder) {
  try {
    sessionStorage.setItem(PENDING_ORDER_KEY, JSON.stringify(order));
  } catch {
    // Storage is blocked: the order is simply not counted in analytics.
  }
}

// Counts the card order the customer just paid for, once.
export function trackPaidOrder(number: string) {
  try {
    const order = JSON.parse(sessionStorage.getItem(PENDING_ORDER_KEY) ?? "null") as PendingOrder | null;
    if (!order || String(order.number) !== number) return;
    sessionStorage.removeItem(PENDING_ORDER_KEY);
    trackPurchase(order.number, order.total, order.items, "card");
  } catch {
    // Nothing remembered, or storage is blocked.
  }
}
