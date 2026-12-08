// Site visit counts: each page shown adds one to the day's totals on the server; the store's dashboard reads them back.
// Nothing identifies the visitor: no cookie, no address, only the page name and, once per visit, where it came from.
import { adminFetch, type AdminStatus } from "./orders";

const VISIT_KEY = "betak.visit";
// For this visit: its first page, whether it went on to another page, the steps counted, and the page reported as its exit.
const LANDING_KEY = "betak.landing";
const CONTINUED_KEY = "betak.continued";
const STEPS_KEY = "betak.steps";
const EXIT_KEY = "betak.exit";
// Set on the store's own browsers once they sign in to the admin, so the owner's visits are not counted.
const OWNER_KEY = "betak.owner";

export interface VisitDay {
  day: string;
  visits: number;
  views: number;
  pages: Record<string, number>;
  sources: Record<string, number>;
  devices: Record<string, number>;
  // Visits that reached each step toward an order (see STEPS).
  steps: Record<string, number>;
  // The page each visit was on when the visitor left.
  exits: Record<string, number>;
  // The first page of each visit, and how many of those visits went on to a second page.
  landings: Record<string, number>;
  continued: Record<string, number>;
}

// Steps toward an order, each counted once per visit, in the order the dashboard shows them.
export const STEPS = [
  "product", "fabric", "fabric-missing", "cart", "cart-open", "details", "order-blocked", "order",
  "designer", "designer-ask", "designer-offline", "search-ask", "whatsapp", "call", "contact",
] as const;
export type Step = (typeof STEPS)[number];

// Where the visit came from, by the ad click or the site that linked here.
function sourceOf(): string {
  const query = new URLSearchParams(window.location.search);
  if (query.has("gclid") || query.has("gbraid") || query.has("wbraid")) return "google-ads";
  const named = (query.get("utm_source") ?? "").toLowerCase();
  let referrer = "";
  try {
    referrer = document.referrer ? new URL(document.referrer).hostname : "";
  } catch {
    // An unreadable referrer counts as a direct visit.
  }
  const from = named || referrer;
  if (!from || referrer === window.location.hostname) return "direct";
  const known: [string, RegExp][] = [
    ["google", /google/], ["facebook", /facebook|fb\b|fb\.|messenger/], ["instagram", /instagram|ig\b/], ["whatsapp", /whatsapp|wa\.me/],
    ["tiktok", /tiktok/], ["youtube", /youtube|youtu\.be/], ["bing", /bing/],
  ];
  return known.find(([, pattern]) => pattern.test(from))?.[0] ?? "other";
}

const deviceOf = () => (window.matchMedia("(pointer: coarse)").matches ? (Math.min(screen.width, screen.height) >= 600 ? "tablet" : "phone") : "computer");

// Storage can be blocked; then each page load counts as its own visit.
function readFlag(storage: () => Storage, key: string) {
  try {
    return storage().getItem(key) === "1";
  } catch {
    return false;
  }
}

function setFlag(storage: () => Storage, key: string) {
  try {
    storage().setItem(key, "1");
  } catch {
    // Nothing to remember it in.
  }
}

function readText(key: string) {
  try {
    return sessionStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeText(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Nothing to remember it in.
  }
}

const post = (body: object) =>
  void fetch("/api/visits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => {});

const isOwner = () => readFlag(() => localStorage, OWNER_KEY);

let countedInThisLoad = false;
// The page on screen now, reported as the exit page when the visitor leaves.
let currentPage = "";

// Counts one page view; the first one of a browser session is also a new visit.
export function countView(page: string) {
  if (page === "admin" || isOwner()) return;
  currentPage = page;
  const first = !countedInThisLoad && !readFlag(() => sessionStorage, VISIT_KEY);
  countedInThisLoad = true;
  setFlag(() => sessionStorage, VISIT_KEY);
  if (first) {
    writeText(LANDING_KEY, page);
    return post({ page, first, source: sourceOf(), device: deviceOf() });
  }
  // The second page of a visit marks its first page as one that kept the visitor on the site.
  const landing = readText(LANDING_KEY);
  if (landing && landing !== page && !readFlag(() => sessionStorage, CONTINUED_KEY)) {
    setFlag(() => sessionStorage, CONTINUED_KEY);
    return post({ page, first, landing });
  }
  post({ page, first });
}

// Counts a step toward an order, once per visit.
export function countStep(step: Step) {
  if (isOwner() || !currentPage) return;
  const done = readText(STEPS_KEY).split(",");
  if (done.includes(step)) return;
  writeText(STEPS_KEY, [...done.filter(Boolean), step].join(","));
  post({ step });
}

// When the visitor leaves (closes the tab, switches app), the page on screen becomes this visit's exit page.
// If they come back and leave again from another page, the exit moves there, so each visit has one exit.
function countExit() {
  if (document.visibilityState !== "hidden" || !currentPage || isOwner()) return;
  const previous = readText(EXIT_KEY);
  if (previous === currentPage) return;
  writeText(EXIT_KEY, currentPage);
  post(previous ? { exit: currentPage, previous } : { exit: currentPage });
}

if (typeof document !== "undefined") document.addEventListener("visibilitychange", countExit);

// The store's browser is left out of the counts from now on.
export const skipOwnVisits = () => setFlag(() => localStorage, OWNER_KEY);

export async function listVisits(token: string): Promise<{ status: AdminStatus; days: VisitDay[] }> {
  const { status, data } = await adminFetch("/api/admin/visits", token).catch(() => ({ status: "error" as const, data: null }));
  return { status, days: data?.days ?? [] };
}
