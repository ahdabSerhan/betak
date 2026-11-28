import { useMemo, useState } from "react";
import { money } from "../lib/format";
import type { Message } from "../lib/messages";
import type { Order } from "../lib/orders";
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

interface Bucket {
  label: string;
  total: number;
  count: number;
}

// Revenue over time, in days, weeks or months so the bars stay readable.
function bucketsOf(orders: Order[], from: number, to: number, lang: string): Bucket[] {
  const days = Math.round((to - from) / DAY_MS);
  const step = days <= 31 ? 1 : days <= 120 ? 7 : 30;
  const format = new Intl.DateTimeFormat(lang, step === 30 ? { month: "short", year: "2-digit" } : { day: "numeric", month: "numeric" });
  const buckets: Bucket[] = [];
  for (let start = from; start < to; start += step * DAY_MS) {
    const inside = orders.filter((order) => Date.parse(order.createdAt) >= start && Date.parse(order.createdAt) < start + step * DAY_MS);
    buckets.push({ label: format.format(start), total: sum(inside.map((order) => order.total)), count: inside.length });
  }
  return buckets;
}

// Revenue per period as thin bars; pointing at a bar shows its numbers, and a table holds the same data.
function RevenueChart({ buckets }: { buckets: Bucket[] }) {
  const { t } = useShop();
  const d = t.admin.dash;
  const [hovered, setHovered] = useState<number | null>(null);
  const peak = Math.max(...buckets.map((bucket) => bucket.total), 1);
  const slot = CHART.width / buckets.length;
  const bar = Math.min(slot - CHART.gap, CHART.maxBar);
  const plot = CHART.height - CHART.top - CHART.bottom;
  const shown = hovered === null ? null : buckets[hovered];
  // A label under every nth bar, so they never collide.
  const every = Math.ceil(buckets.length / 8);

  return (
    <section className="dash-panel dash-wide">
      <header className="dash-panel-head">
        <h2>{d.revenue}</h2>
        <span className="muted" aria-live="polite">{shown ? `${shown.label}: ${money(shown.total)} · ${d.ordersCount(shown.count)}` : d.peak(money(peak))}</span>
      </header>
      <svg className="dash-chart" viewBox={`0 0 ${CHART.width} ${CHART.height}`} role="img" aria-label={d.revenue} onPointerLeave={() => setHovered(null)}>
        <line className="dash-axis" x1="0" x2={CHART.width} y1={CHART.height - CHART.bottom} y2={CHART.height - CHART.bottom} />
        {buckets.map((bucket, index) => {
          const height = bucket.total === 0 ? 0 : Math.max((bucket.total / peak) * plot, 3);
          const x = index * slot + (slot - bar) / 2;
          const y = CHART.height - CHART.bottom - height;
          return (
            <g key={index} onPointerEnter={() => setHovered(index)}>
              {/* The whole column takes the pointer, so thin and empty bars are easy to hit. */}
              <rect className="dash-hit" x={index * slot} y="0" width={slot} height={CHART.height} />
              {height > 0 && <path className={`dash-bar${hovered === index ? " on" : ""}`} d={`M${x},${y + height} V${y + CHART.radius} Q${x},${y} ${x + CHART.radius},${y} H${x + bar - CHART.radius} Q${x + bar},${y} ${x + bar},${y + CHART.radius} V${y + height} Z`} />}
              {index % every === 0 && <text className="dash-tick" x={index * slot + slot / 2} y={CHART.height - 8} textAnchor="middle">{bucket.label}</text>}
            </g>
          );
        })}
      </svg>
      <details className="dash-table">
        <summary>{d.asTable}</summary>
        <table>
          <thead><tr><th>{d.period}</th><th>{d.orders}</th><th>{d.total}</th></tr></thead>
          <tbody>{buckets.map((bucket, index) => <tr key={index}><td>{bucket.label}</td><td>{bucket.count}</td><td>{money(bucket.total)}</td></tr>)}</tbody>
        </table>
      </details>
    </section>
  );
}

// A ranked list with a bar behind each row's value, e.g. the best-selling products.
function Ranking({ title, rows, empty }: { title: string; rows: { name: string; value: number; label: string }[]; empty: string }) {
  const peak = Math.max(...rows.map((row) => row.value), 1);
  return (
    <section className="dash-panel">
      <header className="dash-panel-head"><h2>{title}</h2></header>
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

// The business at a glance: what came in, how it compares, what sells, and what is waiting for an answer.
export function AdminDashboard({ orders, messages, started }: DashboardProps) {
  const { t, lang } = useShop();
  const d = t.admin.dash;
  const [days, setDays] = useState(30);

  const view = useMemo(() => {
    const to = startOfDay(Date.now()) + DAY_MS;
    const first = Math.min(...orders.map((order) => Date.parse(order.createdAt)), to - DAY_MS);
    const from = days === 0 ? startOfDay(first) : to - days * DAY_MS;
    const within = (time: string, start: number, end: number) => Date.parse(time) >= start && Date.parse(time) < end;
    const now = orders.filter((order) => within(order.createdAt, from, to));
    // "Everything" has no period before it to compare with.
    const before = days === 0 ? [] : orders.filter((order) => within(order.createdAt, from - days * DAY_MS, from));
    const total = sum(now.map((order) => order.total));
    const totalBefore = sum(before.map((order) => order.total));
    const begun = started.filter((item) => within(item.time, from, to));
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
      buckets: bucketsOf(now, from, to, lang),
      products: topOf(now.flatMap((order) => order.lines), (line) => line.name, (line) => line.price * line.quantity),
      cities: topOf(now, (order) => order.address?.city.trim() ?? "", () => 1),
    };
  }, [orders, messages, started, days, lang]);

  const waiting = [
    { label: d.unreadOrders, count: orders.filter((order) => !order.read).length, href: "/admin/orders" },
    { label: d.unreadMessages, count: messages.filter((message) => !message.read).length, href: "/admin/orders" },
    { label: d.unfinished, count: started.filter((item) => !item.done && !item.handled).length, href: "/admin/checkouts" },
  ];
  const latest = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, LATEST_COUNT);
  const dateTime = new Intl.DateTimeFormat(lang, { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="dash">
      <div className="dash-ranges" role="group" aria-label={d.range}>
        {RANGES.map((range) => <button type="button" aria-pressed={days === range} onClick={() => setDays(range)} key={range}>{range === 0 ? d.all : d.lastDays(range)}</button>)}
      </div>

      <dl className="dash-tiles">
        <Tile label={d.total} value={money(view.total)} delta={view.deltas.total} />
        <Tile label={d.orders} value={String(view.now.length)} delta={view.deltas.orders} />
        <Tile label={d.average} value={money(view.average)} delta={view.deltas.average} />
        <Tile label={d.finished} value={view.finished === null ? "–" : `${view.finished}%`} note={d.ofStarted(view.begun)} />
        <Tile label={d.messages} value={String(view.messages)} />
      </dl>

      <div className="dash-grid">
        <RevenueChart buckets={view.buckets} />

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
