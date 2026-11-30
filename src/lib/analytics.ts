// Google Analytics 4 with its shop events: product views, add to cart, checkout started, and each order
// with its number and value. It starts only when the server has a measurement ID and the visitor has
// accepted the cookie notice; until then events wait in a short queue.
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

let gtag: Gtag | null = null;
let starting = false;
const queue: unknown[][] = [];

const consented = () => {
  try {
    return localStorage.getItem(CONSENT_KEY) === "true";
  } catch {
    return false;
  }
};

// The measurement ID (e.g. "G-ABC123") the server was given, or "" when analytics is off.
async function measurementId(): Promise<string> {
  try {
    const response = await fetch("/api/site-config");
    return response.ok ? String((await response.json()).analyticsId ?? "") : "";
  } catch {
    return "";
  }
}

// Loads Google Analytics once. Called when the app opens and again when the cookie notice is accepted.
export async function startAnalytics() {
  if (gtag || starting || !consented()) return;
  starting = true;
  const id = await measurementId();
  starting = false;
  if (!/^G-[A-Z0-9]+$/.test(id)) return;

  const layer = ((window as unknown as { dataLayer?: unknown[] }).dataLayer ??= []);
  // Google's own snippet pushes the arguments object itself, so this does the same.
  gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    layer.push(arguments);
  } as Gtag;
  gtag("js", new Date());
  gtag("config", id);
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.appendChild(script);
  queue.splice(0).forEach((event) => gtag!(...event));
}

function track(name: string, params: Record<string, unknown>) {
  const event = ["event", name, params];
  if (gtag) gtag(...event);
  else if (queue.length < MAX_QUEUE) queue.push(event);
}

const valueOf = (items: AnalyticsItem[]) => items.reduce((sum, item) => sum + item.price * item.quantity, 0);

export const trackViewItem = (item: AnalyticsItem) => track("view_item", { currency: CURRENCY, value: item.price, items: [item] });
export const trackAddToCart = (item: AnalyticsItem) => track("add_to_cart", { currency: CURRENCY, value: item.price * item.quantity, items: [item] });
export const trackBeginCheckout = (items: AnalyticsItem[]) => track("begin_checkout", { currency: CURRENCY, value: valueOf(items), items });

// An order: its number, its value and what was in it. `payment` tells phone orders from card payments.
export const trackPurchase = (number: number, total: number, items: AnalyticsItem[], payment: "phone" | "card") =>
  track("purchase", { transaction_id: String(number), currency: CURRENCY, value: total, payment_type: payment, items });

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
