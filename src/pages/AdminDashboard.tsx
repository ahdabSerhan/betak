import { useMemo, useState } from "react";
import { CATEGORIES } from "../data/catalog";
import { money } from "../lib/format";
import type { Message } from "../lib/messages";
import type { Order } from "../lib/orders";
import { productFromRoute } from "../lib/routes";
import { STEPS, type VisitDay } from "../lib/visits";
import { useShop } from "../state/ShopContext";

// A checkout a customer started, finished or not, as the dashboard needs it.
export interface Started {
  time: string;
  done: boolean;
  handled: boolean;
}

interface DashboardProps {
  orders: Order[];
  messages: Message[];
  started: Started[];
  visits: VisitDay[];
}

// The ranges the dashboard offers, in days; 0 is everything.
const RANGES = [7, 30, 90, 0];
const DAY_MS = 86_400_000;
const TOP_COUNT = 5;
const LATEST_COUNT = 6;
// The revenue chart, in SVG units.
const CHART = { width: 720, height: 220, top: 12, bottom: 26, gap: 2, radius: 4, maxBar: 28 };

const digits = (phone: string) => phone.replace(/\D/g, "");
const whatsappNumber = (phone: string) => (digits(phone).startsWith("0") ? `972${digits(phone).slice(1)}` : digits(phone));
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const startOfDay = (time: number) => new Date(time).setHours(0, 0, 0, 0);
// A counted day ("2026-12-02") as local midnight, like the other dates on the dashboard.
const dayTime = (day: string) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))).getTime();
const percent = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);

// The change from the previous period, in percent; null when there is nothing to compare with.
function change(now: number, before: number): number | null {
  if (before === 0) return null;
  return Math.round(((now - before) / before) * 100);
}

// One headline number, with how it changed from the period before.
function Tile({ label, value, delta, note }: { label: string; value: string; delta?: number | null; note?: string }) {
  const { t } = useShop();
  return (
    <div className="dash-tile">
      <dt>{label}</dt>
      <dd>{value}</dd>
      {delta != null && (
        <span className={`dash-delta ${delta >= 0 ? "up" : "down"}`}>
          <span aria-hidden="true">{delta >= 0 ? "▲" : "▼"}</span> {Math.abs(delta)}% <span className="muted">{t.admin.dash.versus}</span>
        </span>
      )}
      {note && <span className="muted dash-note">{note}</span>}
    </div>
  );
}

// One bar of a chart: its value, the words that describe it, and its row in the table under it.
interface Bar {
  label: string;
  value: number;
  text: string;
  cells: (string | number)[];
}

// Splits the range into days, weeks or months so the bars stay readable, and makes one bar of each.
function barsOf(from: number, to: number, lang: string, make: (start: number, end: number, label: string) => Bar): Bar[] {
  const days = Math.round((to - from) / DAY_MS);
  const step = days <= 31 ? 1 : days <= 120 ? 7 : 30;
  const format = new Intl.DateTimeFormat(lang, step === 30 ? { month: "short", year: "2-digit" } : { day: "numeric", month: "numeric" });
  const bars: Bar[] = [];
  for (let start = from; start < to; start += step * DAY_MS) bars.push(make(start, start + step * DAY_MS, format.format(start)));
  return bars;
}

// Values over time as thin bars; pointing at a bar shows its numbers, and a table holds the same data.
function BarChart({ title, bars, columns, peak, note, wide = false }: { title: string; bars: Bar[]; columns: string[]; peak: string; note?: string; wide?: boolean }) {
  const d = useShop().t.admin.dash;
  const [hovered, setHovered] = useState<number | null>(null);
  const top = Math.max(...bars.map((bar) => bar.value), 1);
  const slot = CHART.width / bars.length;
  const width = Math.min(slot - CHART.gap, CHART.maxBar);
  const plot = CHART.height - CHART.top - CHART.bottom;
  const shown = hovered === null ? null : bars[hovered];
  // A label under every nth bar, so they never collide.
  const every = Math.ceil(bars.length / 8);

  return (
    <section className={wide ? "dash-panel dash-wide" : "dash-panel"}>
      <header className="dash-panel-head">
        <h2>{title}</h2>
        <span className="muted" aria-live="polite">{shown ? `${shown.label}: ${shown.text}` : peak}</span>
      </header>
      {note && <p className="muted dash-note">{note}</p>}
      <svg className="dash-chart" viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label={title} onPointerLeave={() => setHovered(null)}>
        <line className="dash-axis" x1="0" x2={CHART.width} y1={CHART.height - CHART.bottom} y2={CHART.height - CHART.bottom} />
        {bars.map((bar, index) => {
          const height = bar.value === 0 ? 0 : Math.max((bar.value / top) * plot, 3);
          const x = index * slot + (slot - width) / 2;
          const y = CHART.height - CHART.bottom - height;
          return (
            <g key={index} onPointerEnter={() => setHovered(index)}>
              {/* The whole column takes the pointer, so thin and empty bars are easy to hit. */}
              <rect className="dash-hit" x={index * slot} y="0" width={slot} height={CHART.height} />
              {height > 0 && <path className={`dash-bar${hovered === index ? " on" : ""}`} d={`M${x},${y + height} V${y + CHART.radius} Q${x},${y} ${x + CHART.radius},${y} H${x + width - CHART.radius} Q${x + width},${y} ${x + width},${y + CHART.radius} V${y + height} Z`} />}
              {index % every === 0 && <text className="dash-tick" x={index * slot + slot / 2} y={CHART.height - 8} textAnchor="middle">{bar.label}</text>}
            </g>
          );
        })}
      </svg>
      <details className="dash-table">
        <summary>{d.asTable}</summary>
        <table>
          <thead><tr><th>{d.period}</th>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
          <tbody>{bars.map((bar, index) => <tr key={index}><td>{bar.label}</td>{bar.cells.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
        </table>
      </details>
    </section>
  );
}

// A ranked list with a bar behind each row's value, e.g. the best-selling products.
function Ranking({ title, rows, empty, note }: { title: string; rows: { name: string; value: number; label: string }[]; empty: string; note?: string }) {
  const peak = Math.max(...rows.map((row) => row.value), 1);
  return (
    <section className="dash-panel">
      <header className="dash-panel-head"><h2>{title}</h2></header>
      {note && <p className="muted dash-note">{note}</p>}
      {rows.length === 0 ? <p className="muted">{empty}</p> : (
        <ol className="dash-rank">
          {rows.map((row) => (
            <li key={row.name}>
              <span className="dash-rank-name">{row.name}</span>
              <b>{row.label}</b>
              <span className="dash-rank-bar" style={{ inlineSize: `${(row.value / peak) * 100}%` }} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

// Adds up a value per name and returns the biggest few.
function topOf<T>(items: T[], nameOf: (item: T) => string, valueOf: (item: T) => number) {
  const totals = new Map<string, number>();
  for (const item of items) if (nameOf(item)) totals.set(nameOf(item), (totals.get(nameOf(item)) ?? 0) + valueOf(item));
  return [...totals].sort((a, b) => b[1] - a[1]).slice(0, TOP_COUNT);
}

// Adds up the counters of one kind (pages, sources, devices) over the days.
function totalsOf(days: VisitDay[], kind: "pages" | "sources" | "devices" | "steps" | "exits" | "landings" | "continued") {
  const totals = new Map<string, number>();
  for (const day of days) for (const [key, count] of Object.entries(day[kind])) totals.set(key, (totals.get(key) ?? 0) + count);
  return [...totals].sort((a, b) => b[1] - a[1]);
}

// The shop steps in the order a visitor goes through them; the rest are ways of talking to the store.
const SHOP_STEPS = STEPS.slice(0, STEPS.indexOf("order") + 1);
const TALK_STEPS = STEPS.slice(STEPS.indexOf("order") + 1);
// A landing page needs a few visits before its share of visitors who left means anything.
const MIN_LANDINGS = 3;

// The business at a glance: who came, what came in, how it compares, what sells, and what is waiting for an answer.
export function AdminDashboard({ orders, messages, started, visits }: DashboardProps) {
  const { t, lang, nameOf } = useShop();
  const d = t.admin.dash;
  const [days, setDays] = useState(30);

  // A page's name as the store knows it: the product, the category or the menu label.
  const pageName = (page: string) => {
    const product = productFromRoute(page);
    const category = CATEGORIES.find((item) => item.id === page);
    const named: Record<string, string> = { home: t.home, designer: t.designer, saved: t.saved, about: t.about, contact: t.contact, accessibility: t.accessibility, terms: t.terms, privacy: t.privacy, shipping: t.shipping, paid: t.paid.title };
    return product ? nameOf(product) : category ? category[lang] : named[page] ?? page;
  };

  const view = useMemo(() => {
    const to = startOfDay(Date.now()) + DAY_MS;
    const first = Math.min(...orders.map((order) => Date.parse(order.createdAt)), ...visits.map((day) => dayTime(day.day)), to - DAY_MS);
    const from = days === 0 ? startOfDay(first) : to - days * DAY_MS;
    const within = (time: string, start: number, end: number) => Date.parse(time) >= start && Date.parse(time) < end;
    const now = orders.filter((order) => within(order.createdAt, from, to));
    // "Everything" has no period before it to compare with.
    const before = days === 0 ? [] : orders.filter((order) => within(order.createdAt, from - days * DAY_MS, from));
    const total = sum(now.map((order) => order.total));
    const totalBefore = sum(before.map((order) => order.total));
    const begun = started.filter((item) => within(item.time, from, to));
    const visitsIn = (start: number, end: number) => visits.filter((day) => dayTime(day.day) >= start && dayTime(day.day) < end);
    const counted = visitsIn(from, to);
    const visitCount = sum(counted.map((day) => day.visits));
    const devices = totalsOf(counted, "devices");
    return {
      now, total,
      average: now.length ? Math.round(total / now.length) : 0,
      deltas: {
        orders: change(now.length, before.length),
        total: change(total, totalBefore),
        average: change(now.length ? total / now.length : 0, before.length ? totalBefore / before.length : 0),
      },
      messages: messages.filter((message) => within(message.createdAt, from, to)).length,
      finished: begun.length ? Math.round((begun.filter((item) => item.done).length / begun.length) * 100) : null,
      begun: begun.length,
      revenue: barsOf(from, to, lang, (start, end, label) => {
        const inside = now.filter((order) => within(order.createdAt, start, end));
        const total = sum(inside.map((order) => order.total));
        return { label, value: total, text: `${money(total)} · ${d.ordersCount(inside.length)}`, cells: [inside.length, money(total)] };
      }),
      visitBars: barsOf(from, to, lang, (start, end, label) => {
        const inside = visitsIn(start, end);
        const count = sum(inside.map((day) => day.visits));
        const views = sum(inside.map((day) => day.views));
        return { label, value: count, text: `${d.visitsCount(count)} · ${d.viewsCount(views)}`, cells: [count, views] };
      }),
      visits: visitCount,
      views: sum(counted.map((day) => day.views)),
      visitsDelta: days === 0 ? null : change(visitCount, sum(visitsIn(from - days * DAY_MS, from).map((day) => day.visits))),
      conversion: percent(now.length, visitCount),
      devices,
      pages: totalsOf(counted, "pages").slice(0, TOP_COUNT),
      sources: totalsOf(counted, "sources").slice(0, TOP_COUNT),
      steps: new Map(totalsOf(counted, "steps")),
      exits: totalsOf(counted, "exits").filter(([, count]) => count > 0).slice(0, TOP_COUNT),
      landings: (() => {
        const continued = new Map(totalsOf(counted, "continued"));
        return totalsOf(counted, "landings")
          .filter(([, count]) => count >= MIN_LANDINGS)
          .map(([page, count]) => [page, count, 100 - percent(continued.get(page) ?? 0, count)] as const)
          .slice(0, TOP_COUNT);
      })(),
      products: topOf(now.flatMap((order) => order.lines), (line) => line.name, (line) => line.price * line.quantity),
      cities: topOf(now, (order) => order.address?.city.trim() ?? "", () => 1),
    };
  }, [orders, messages, started, visits, days, lang, d]);

  // The first day counted, so the store knows the counts start there and not before.
  const countedSince = visits.length ? new Intl.DateTimeFormat(lang, { day: "numeric", month: "numeric", year: "numeric" }).format(dayTime(visits.at(-1)!.day)) : "";
  const today = visits.find((day) => dayTime(day.day) === startOfDay(Date.now()))?.visits ?? 0;

  const waiting = [
    { label: d.unreadOrders, count: orders.filter((order) => !order.read).length, href: "/admin/orders" },
    { label: d.unreadMessages, count: messages.filter((message) => !message.read).length, href: "/admin/orders" },
    { label: d.unfinished, count: started.filter((item) => !item.done && !item.handled).length, href: "/admin/checkouts" },
  ];
  // Each step with how many visits reached it and their share of all visits; empty until the first step is counted.
  const stepRows = (steps: readonly string[]) => view.steps.size === 0 ? [] : steps.map((step) => {
    const count = view.steps.get(step) ?? 0;
    return { name: d.stepNames[step] ?? step, value: count, label: d.stepCount(count, percent(count, view.visits)) };
  });
  const latest = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, LATEST_COUNT);
  const dateTime = new Intl.DateTimeFormat(lang, { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="dash">
      <div className="dash-ranges" role="group" aria-label={d.range}>
        {RANGES.map((range) => <button type="button" aria-pressed={days === range} onClick={() => setDays(range)} key={range}>{range === 0 ? d.all : d.lastDays(range)}</button>)}
      </div>

      <dl className="dash-tiles">
        <Tile label={d.visits} value={String(view.visits)} delta={view.visitsDelta} note={d.today(today)} />
        <Tile label={d.total} value={money(view.total)} delta={view.deltas.total} />
        <Tile label={d.orders} value={String(view.now.length)} delta={view.deltas.orders} note={view.visits ? d.conversion(view.conversion) : undefined} />
        <Tile label={d.average} value={money(view.average)} delta={view.deltas.average} />
        <Tile label={d.finished} value={view.finished === null ? "–" : `${view.finished}%`} note={d.ofStarted(view.begun)} />
        <Tile label={d.messages} value={String(view.messages)} />
      </dl>

      <div className="dash-grid">
        <BarChart wide title={d.revenue} bars={view.revenue} columns={[d.orders, d.total]} peak={d.peak(money(Math.max(...view.revenue.map((bar) => bar.value), 0)))} />

        <section className="dash-panel">
          <header className="dash-panel-head"><h2>{d.waiting}</h2></header>
          <ul className="dash-waiting">
            {waiting.map((item) => (
              <li key={item.label}>
                <a href={item.href}><b className={item.count > 0 ? "hot" : undefined}>{item.count}</b> {item.label}</a>
              </li>
            ))}
          </ul>
        </section>

        <Ranking title={d.topProducts} empty={d.none} rows={view.products.map(([name, value]) => ({ name, value, label: money(value) }))} />
        <Ranking title={d.topCities} empty={d.none} rows={view.cities.map(([name, value]) => ({ name, value, label: d.ordersCount(value) }))} />

        <BarChart
          title={d.visitsTitle} bars={view.visitBars} columns={[d.visits, d.views]}
          peak={`${d.visitsCount(view.visits)} · ${d.viewsCount(view.views)}`}
          note={countedSince ? d.countedSince(countedSince) : d.notCounted}
        />
        <Ranking title={d.topPages} empty={d.none} rows={view.pages.map(([page, value]) => ({ name: pageName(page), value, label: d.viewsCount(value) }))} />
        <Ranking title={d.sources} empty={d.none} rows={view.sources.map(([source, value]) => ({ name: d.sourceNames[source] ?? source, value, label: d.visitsCount(value) }))} />
        <Ranking title={d.devices} empty={d.none} rows={view.devices.map(([device, value]) => ({ name: d.deviceNames[device] ?? device, value, label: d.visitsCount(value) }))} />

        <Ranking title={d.funnel} note={d.funnelNote} empty={d.none} rows={stepRows(SHOP_STEPS)} />
        <Ranking title={d.talk} empty={d.none} rows={stepRows(TALK_STEPS)} />
        <Ranking title={d.exits} empty={d.none} rows={view.exits.map(([page, value]) => ({ name: pageName(page), value, label: d.visitsCount(value) }))} />
        <Ranking title={d.landings} empty={d.none} rows={view.landings.map(([page, count, left]) => ({ name: pageName(page), value: left, label: d.leftAfterOne(left, count) }))} />

        <section className="dash-panel dash-wide">
          <header className="dash-panel-head"><h2>{d.latest}</h2><a href="/admin/orders">{d.allOrders}</a></header>
          {latest.length === 0 ? <p className="muted">{d.none}</p> : (
            <table className="dash-latest">
              <tbody>
                {latest.map((order) => (
                  <tr key={order.id} className={order.read ? undefined : "unread"}>
                    <td>#{order.number}</td>
                    <td>{order.name}</td>
                    <td className="muted">{dateTime.format(Date.parse(order.createdAt))}</td>
                    <td><b>{money(order.total)}</b></td>
                    <td><a className="btn small wa" href={`https://wa.me/${whatsappNumber(order.phone)}`} target="_blank" rel="noopener">WhatsApp</a></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
