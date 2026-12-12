import { useEffect, useMemo, useState } from "react";
import { listConversations, type Conversation } from "../lib/conversations";
import type { AdminStatus } from "../lib/orders";
import { pathOf } from "../lib/routes";
import { useShop } from "../state/ShopContext";

const RANGES = [7, 30, 90];

// What shoppers asked the site assistant: one row per conversation, the whole talk on click.
export function AdminConversations({ token }: { token: string }) {
  const { t, lang } = useShop();
  const c = t.admin.conversations;
  const [days, setDays] = useState(7);
  const [status, setStatus] = useState<AdminStatus | "loading">("loading");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState("");

  const load = () => {
    setStatus("loading");
    listConversations(token, days).then((result) => { setStatus(result.status); setConversations(result.conversations); });
  };
  useEffect(load, [token, days]);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return conversations;
    return conversations.filter((talk) => talk.turns.some((turn) => turn.text.toLowerCase().includes(query) || turn.products.some((p) => p.name.toLowerCase().includes(query))));
  }, [conversations, search]);

  const when = new Intl.DateTimeFormat(lang, { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="talks">
      <p className="muted">{c.intro}</p>
      <div className="admin-tools">
        <div className="dash-ranges" role="group" aria-label={t.admin.dash.range}>
          {RANGES.map((range) => <button type="button" aria-pressed={days === range} onClick={() => setDays(range)} key={range}>{t.admin.dash.lastDays(range)}</button>)}
        </div>
        <label className="admin-search">
          <span className="sr-only">{c.search}</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={c.search} />
        </label>
        <button className="btn ghost small" onClick={load}>{t.admin.refresh}</button>
      </div>
      <p role="status" className="muted">
        {status === "loading" ? c.loading : status === "not-allowed" ? t.admin.notAllowed : status === "ok" ? c.count(shown.length) : c.failed}
      </p>
      {status === "ok" && shown.length === 0 && <p className="empty">{c.none}</p>}
      <ul className="talk-list">
        {shown.map((talk) => {
          const first = talk.turns.find((turn) => turn.role === "user")?.text ?? "";
          const isOpen = open === talk.id;
          return (
            <li key={talk.id} className="talk">
              <button type="button" className="talk-head" aria-expanded={isOpen} aria-label={isOpen ? c.close : c.open} onClick={() => setOpen(isOpen ? "" : talk.id)}>
                <span className="talk-first" dir="auto">{first}</span>
                <span className="talk-meta muted">
                  {when.format(new Date(talk.updated || talk.started))} · {talk.kind === "search" ? c.search_ : c.chat} · {talk.lang.toUpperCase()} · {c.messages(talk.turns.length)}
                  {talk.product ? ` · ${c.onProduct(talk.product.name)}` : ""}
                </span>
              </button>
              {isOpen && (
                <ol className="talk-turns">
                  {talk.turns.map((turn, index) => (
                    <li key={index} className={`talk-turn ${turn.role}`}>
                      <span className="sr-only">{turn.role === "user" ? c.customer : c.assistant}: </span>
                      <p dir="auto">{turn.text}</p>
                      {turn.products.length > 0 && (
                        <p className="talk-products muted">
                          {c.showed}{" "}
                          {turn.products.map((product, i) => <span key={product.id}>{i > 0 && ", "}<a href={pathOf(`product-${product.id}`)} target="_blank" rel="noreferrer">{product.name}</a></span>)}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
