// Site visit counts: each page shown adds one to the day's totals on the server; the store's dashboard reads them back.
// Nothing identifies the visitor: no cookie, no address, only the page name and, once per visit, where it came from.
import { adminFetch, type AdminStatus } from "./orders";

const VISIT_KEY = "betak.visit";
// Set on the store's own browsers once they sign in to the admin, so the owner's visits are not counted.
const OWNER_KEY = "betak.owner";

export interface VisitDay {
  day: string;
  visits: number;
  views: number;
  pages: Record<string, number>;
  sources: Record<string, number>;
  devices: Record<string, number>;
}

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

let countedInThisLoad = false;

// Counts one page view; the first one of a browser session is also a new visit.
export function countView(page: string) {
  if (page === "admin" || readFlag(() => localStorage, OWNER_KEY)) return;
  const first = !countedInThisLoad && !readFlag(() => sessionStorage, VISIT_KEY);
  countedInThisLoad = true;
  setFlag(() => sessionStorage, VISIT_KEY);
  const body = JSON.stringify(first ? { page, first, source: sourceOf(), device: deviceOf() } : { page, first });
  fetch("/api/visits", { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
}

// The store's browser is left out of the counts from now on.
export const skipOwnVisits = () => setFlag(() => localStorage, OWNER_KEY);

export async function listVisits(token: string): Promise<{ status: AdminStatus; days: VisitDay[] }> {
  const { status, data } = await adminFetch("/api/admin/visits", token).catch(() => ({ status: "error" as const, data: null }));
  return { status, days: data?.days ?? [] };
}
