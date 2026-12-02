// Site visit counts for the store's dashboard: one Firestore document per day with totals, no visitor is ever stored.
// A "visit" is one browser session on the site; a "view" is one page shown. Local runs with ORDERS_STORE=memory keep them in memory.

import { firestore, fromFields } from "./orders.mjs";

// Where a visit came from and what it was seen on; anything else is "other".
export const SOURCES = ["direct", "google", "google-ads", "facebook", "instagram", "whatsapp", "tiktok", "youtube", "bing", "other"];
export const DEVICES = ["phone", "tablet", "computer"];
// The most days the dashboard reads back, a little over a year.
const LIST_DAYS = 400;
// Search engines, link previews and test browsers are not visitors.
const ROBOT = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|whatsapp|python|curl|wget/i;

// Today in Israel, as 2026-12-02, so a day starts at midnight for the store.
export const israelDay = (date = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(date);

// The view as the store counts it, or null for a robot or a page name that is not one of the site's.
export function cleanVisit(input, userAgent = "") {
  if (!userAgent || ROBOT.test(userAgent)) return null;
  const page = typeof input?.page === "string" ? input.page : "";
  // Page names are the app's own route names, e.g. "home", "sofas", "product-1686".
  if (!/^[a-z0-9-]{1,40}$/.test(page) || page === "admin") return null;
  const first = input?.first === true;
  return {
    page,
    first,
    source: first ? (SOURCES.includes(input?.source) ? input.source : "other") : "",
    device: first ? (DEVICES.includes(input?.device) ? input.device : "computer") : "",
  };
}

// The counters one view adds to its day.
function countersOf(view) {
  const counters = { views: 1, [`pages.${view.page}`]: 1 };
  if (view.first) Object.assign(counters, { visits: 1, [`sources.${view.source}`]: 1, [`devices.${view.device}`]: 1 });
  return counters;
}

// Firestore store: "visits/2026-12-02" holds the day's totals; each view adds to them in one atomic write.
function firestoreStore(cloud) {
  const { call, docName } = firestore(cloud);
  // Map keys such as "product-1686" need back-quotes in a field path.
  const fieldPath = (path) => path.split(".").map((part) => `\`${part}\``).join(".");
  return {
    async add(view) {
      const day = israelDay();
      await call(":commit", {
        method: "POST",
        body: {
          writes: [{
            update: { name: await docName(`visits/${day}`), fields: { day: { stringValue: day } } },
            updateMask: { fieldPaths: ["day"] },
            updateTransforms: Object.entries(countersOf(view)).map(([path, by]) => ({ fieldPath: fieldPath(path), increment: { integerValue: String(by) } })),
          }],
        },
      });
    },
    async list() {
      const rows = await call(":runQuery", {
        method: "POST",
        body: { structuredQuery: { from: [{ collectionId: "visits" }], orderBy: [{ field: { fieldPath: "day" }, direction: "DESCENDING" }], limit: LIST_DAYS } },
      });
      return rows.filter((row) => row.document).map(({ document }) => dayOf(fromFields(document.fields)));
    },
  };
}

// A day with every counter present, so the dashboard never meets a missing one.
const dayOf = (day) => ({ day: day.day, visits: day.visits ?? 0, views: day.views ?? 0, pages: day.pages ?? {}, sources: day.sources ?? {}, devices: day.devices ?? {} });

// In-memory store for local runs; everything is gone when the server stops.
function memoryStore() {
  const days = new Map();
  return {
    async add(view) {
      const day = days.get(israelDay()) ?? dayOf({ day: israelDay() });
      for (const [path, by] of Object.entries(countersOf(view))) {
        const [group, key] = path.split(".");
        if (key) day[group][key] = (day[group][key] ?? 0) + by;
        else day[group] += by;
      }
      days.set(day.day, day);
    },
    async list() {
      return [...days.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, LIST_DAYS);
    },
  };
}

export const createVisitStore = (cloud) => (process.env.ORDERS_STORE === "memory" ? memoryStore() : firestoreStore(cloud));
