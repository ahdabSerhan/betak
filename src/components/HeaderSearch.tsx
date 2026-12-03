import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CATEGORIES, isOnSale, PRODUCTS, type Product } from "../data/catalog";
import { navigate } from "../hooks/useRoute";
import { askAgent, type ChatMessage } from "../lib/agent";
import { roomTotal, type Piece } from "../lib/designer";
import { money } from "../lib/format";
import { href, productHref } from "../lib/routes";
import { canListen, listen } from "../lib/voice";
import { useShop, type AgentTurn } from "../state/ShopContext";
import { pageLabel } from "./AgentWidget";

// The room the AI assumes when the visitor gives no measurements or budget.
const DEFAULT_CONTEXT = { budget: 9000, dimensions: { wall: 4.5, depth: 3.8 } };
const QUICK_RESULTS = 6;
// Words too short to tell products apart ("עד", "של", "a").
const MIN_WORD = 2;

// Products whose name, collection or SKU contain every word typed so far; shown at once, before any AI answer.
function quickMatches(query: string, nameOf: (product: Product) => string): Product[] {
  const words = query.toLowerCase().split(/\s+/).filter((word) => word.length >= MIN_WORD);
  if (words.length === 0) return [];
  return PRODUCTS.filter((product) => {
    const category = CATEGORIES.find((item) => item.id === product.category);
    const text = [nameOf(product), product.name.he, product.name.en, category?.he, category?.en, product.sku].join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  }).slice(0, QUICK_RESULTS);
}

// One product in the results: its photo, name and price, leading to its page.
function ProductTile({ product, onPick }: { product: Product; onPick: () => void }) {
  const { nameOf } = useShop();
  return (
    <a className="find-tile" href={productHref(product)} onClick={onPick}>
      <img src={product.image} alt="" loading="lazy" />
      <span>{nameOf(product)}</span>
      <b className="price">{money(product.price)}{isOnSale(product) && <s>{money(product.listPrice)}</s>}</b>
    </a>
  );
}

// The products of one AI answer as a grid, with the two things to do with all of them.
function AnswerProducts({ pieces, onLeave }: { pieces: Piece[]; onLeave: () => void }) {
  const { t, addToCart, openCart, showInRoom } = useShop();
  const addAll = () => {
    pieces.forEach((piece) => addToCart(piece.product.id, piece.quantity));
    onLeave();
    openCart();
  };
  return (
    <>
      <div className="find-grid">
        {pieces.map(({ product }) => <ProductTile product={product} onPick={onLeave} key={product.id} />)}
      </div>
      <div className="find-actions">
        <button type="button" className="btn gold small" onClick={addAll}>{t.agentAddAll} · {money(roomTotal(pieces))}</button>
        {pieces.length > 1 && <button type="button" className="btn ghost small" onClick={() => { onLeave(); showInRoom(pieces); }}>✦ {t.agentSeeRoom}</button>}
      </div>
    </>
  );
}

// The header's search box handed to eSentriX's search connector (search.js), which finds it and answers in it.
export function EsentrixSearch() {
  const { t } = useShop();
  return (
    <div className="head-search">
      <form className="head-search-box" role="search" onSubmit={(event) => event.preventDefault()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 0 1 5.2 10.4l4.4 4.4-1.4 1.4-4.4-4.4A6.5 6.5 0 1 1 10.5 4Zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z" /></svg>
        <label className="sr-only" htmlFor="site-search">{t.search.label}</label>
        <input id="site-search" type="search" data-esx-search placeholder={t.search.aiPlaceholder} autoComplete="off" />
      </form>
    </div>
  );
}

// The search in the site header. Typing shows matching products at once; Enter asks the AI, which answers in a
// container under the box with a short reply and the products as a grid, and takes follow-up questions there.
// The questions and answers are the assistant's own conversation, so the floating chat shows them too.
export function HeaderSearch({ route }: { route: string }) {
  const { t, lang, nameOf, agentTurns: turns, setAgentTurns: setTurns, closeAgent } = useShop();
  const [query, setQuery] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [open, setOpen] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [offline, setOffline] = useState(false);
  const [listening, setListening] = useState(false);
  const stopListening = useRef<() => void>(() => undefined);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const thread = useRef<HTMLDivElement>(null);
  const matches = useMemo(() => quickMatches(query, nameOf), [query, nameOf]);

  const show = () => {
    // One conversation on screen at a time: the floating chat steps aside.
    closeAgent();
    setOpen(true);
  };
  const close = () => setOpen(false);

  // Asks the AI with the whole conversation so far, and adds the question and the answer to it.
  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || thinking) return;
    const history: AgentTurn[] = [...turns, { role: "user", content: question }];
    setTurns(history);
    setQuery("");
    setFollowUp("");
    setThinking(true);
    show();
    const messages: ChatMessage[] = history.map(({ role, content }) => ({ role, content }));
    const reply = await askAgent(messages, { pieces: [], ...DEFAULT_CONTEXT, lang, route, search: true });
    setTurns([...history, { role: "assistant", content: reply.message, pieces: reply.pieces ?? undefined, page: reply.page && reply.page !== route ? reply.page : undefined }]);
    setOffline(reply.source === "rules");
    setThinking(false);
  };

  // The words appear in the box while the visitor talks; the finished sentence is asked.
  const toggleMic = () => {
    if (listening) return stopListening.current();
    setListening(true);
    stopListening.current = listen(lang, (text, final) => {
      setQuery(text);
      show();
      if (final) void ask(text);
    }, () => setListening(false));
  };

  // The microphone is let go when the search leaves the page.
  useEffect(() => () => stopListening.current(), []);

  const onSubmit = (text: string) => (event: FormEvent) => {
    event.preventDefault();
    void ask(text);
  };

  const go = (page: string) => {
    close();
    navigate(page);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Ctrl+K or Cmd+K puts the cursor in the search box from anywhere; Escape closes the container.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
      } else if (event.key === "Escape") close();
    };
    // A click anywhere else on the page closes the container.
    const onPress = (event: PointerEvent) => !box.current?.contains(event.target as Node) && close();
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPress);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPress);
    };
  }, []);

  // The newest answer is always in view.
  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight, behavior: "smooth" });
  }, [turns, thinking, open]);

  const typing = query.trim() !== "";

  return (
    <div className="head-search" ref={box}>
      <form className="head-search-box" onSubmit={onSubmit(query)} role="search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 0 1 5.2 10.4l4.4 4.4-1.4 1.4-4.4-4.4A6.5 6.5 0 1 1 10.5 4Zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z" /></svg>
        <label className="sr-only" htmlFor="site-search">{t.search.label}</label>
        <input id="site-search" ref={input} type="search" value={query} onChange={(event) => { setQuery(event.target.value); show(); }} onFocus={show} placeholder={listening ? t.agentListening : t.search.aiPlaceholder} autoComplete="off" />
        {canListen() && (
          <button type="button" className={listening ? "search-mic on" : "search-mic"} onClick={toggleMic} aria-pressed={listening} aria-label={listening ? t.agentMicStop : t.search.mic} title={listening ? t.agentMicStop : t.search.mic}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1a7 7 0 0 0 6-6.9h-2Z" /></svg>
          </button>
        )}
        <button className="search-ai-tag" aria-label={`${t.search.ai}: ${t.search.go}`}><span aria-hidden="true">✦</span> {t.search.ai}</button>
      </form>

      {open && (
        <div className="find" role="region" aria-label={t.search.label}>
          {typing ? (
            // While typing: products that match the words, and the way to ask the AI the whole question.
            <div className="find-quick">
              {matches.length > 0 && (
                <>
                  <h3>{t.search.products}</h3>
                  <div className="find-grid">{matches.map((product) => <ProductTile product={product} onPick={close} key={product.id} />)}</div>
                </>
              )}
              <button type="button" className="find-ask" onClick={() => void ask(query)}><span aria-hidden="true">✦</span> {t.search.askAi(query.trim())}</button>
            </div>
          ) : turns.length === 0 && !thinking ? (
            // Before anything is asked: ideas for what to search.
            <div className="find-quick">
              <h3>{t.search.ideas}</h3>
              <div className="chips">
                {t.search.suggestions.map((suggestion) => <button type="button" className="chip" onClick={() => void ask(suggestion)} key={suggestion}>{suggestion}</button>)}
              </div>
            </div>
          ) : (
            <>
              <div className="find-thread" ref={thread} aria-live="polite" data-lenis-prevent>
                {turns.map((turn, index) => (turn.role === "user" ? <h3 className="find-question" key={index}>{turn.content}</h3> : (
                  <article className="find-answer" key={index}>
                    <p><span className="find-spark" aria-hidden="true">✦</span> {turn.content}</p>
                    {turn.pieces && <AnswerProducts pieces={turn.pieces} onLeave={close} />}
                    {turn.page && (
                      <a className="find-go" href={href(turn.page)} onClick={(event) => { event.preventDefault(); go(turn.page!); }}>
                        {t.agentGo}: {pageLabel(turn.page, t, lang)} <span aria-hidden="true">{lang === "he" ? "←" : "→"}</span>
                      </a>
                    )}
                  </article>
                )))}
                {thinking && <div className="find-loading" role="status"><span className="find-spark" aria-hidden="true">✦</span> {t.search.thinking}<i /><i /><i /></div>}
                {offline && !thinking && <small className="find-note">{t.agentOffline}</small>}
              </div>
              <form className="find-follow" onSubmit={onSubmit(followUp)}>
                <label className="sr-only" htmlFor="search-follow">{t.search.followUp}</label>
                <input id="search-follow" value={followUp} onChange={(event) => setFollowUp(event.target.value)} placeholder={t.search.followUp} autoComplete="off" />
                <button className="btn gold small" disabled={thinking || !followUp.trim()}>{t.agentSend}</button>
                <button type="button" className="btn ghost small" onClick={() => { setTurns([]); input.current?.focus(); }}>{t.search.fresh}</button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}
