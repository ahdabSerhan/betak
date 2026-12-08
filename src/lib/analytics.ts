// Google Analytics 4 and Google Tag Manager with the shop events: product views, add to cart, checkout started,
// and each order with its number and value. They start only when the server has their IDs and the visitor has
// accepted the cookie notice; until then events wait in a short queue.
import { countStep, type Step } from "./visits";

const CONSENT_KEY = "betak-cookies-accepted";
const PENDING_ORDER_KEY = "betak.pending-order";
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

// The IDs the server was given: the Analytics measurement ID (G-…) and the Tag Manager container (GTM-…).
async function siteConfig(): Promise<{ analyticsId: string; gtmId: string }> {
  try {
    const response = await fetch("/api/site-config");
    const config = response.ok ? await response.json() : {};
    return { analyticsId: String(config.analyticsId ?? ""), gtmId: String(config.gtmId ?? "") };
  } catch {
    return { analyticsId: "", gtmId: "" };
  }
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
  const { analyticsId, gtmId } = await siteConfig();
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
  queue.splice(0).forEach(([name, params]) => send(name, params));
}

// One event to Analytics, and to Tag Manager in its own dataLayer shape (shop events under "ecommerce").
function send(name: string, params: Params) {
  gtag?.("event", name, params);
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
