import { useEffect, useRef, useState, type FormEvent } from "react";
import { CATEGORIES, type Product } from "../data/catalog";
import { askAgent, type AgentReply } from "../lib/agent";
import { buildRoom, NO_TASTE, pieceAlone, roomTotal, type Piece } from "../lib/designer";
import { navigate } from "../hooks/useRoute";
import { pageKind } from "../lib/agentPages";
import { smallScreen } from "../lib/motion";
import { money, quantitySuffix } from "../lib/format";
import { useShop, type AgentTurn } from "../state/ShopContext";
import { AgentBuddy } from "./AgentBuddy";
import { PhotoButton } from "./PhotoButton";
import { productHref } from "../lib/routes";
import { usePersistentState } from "../hooks/usePersistentState";
import { canListen, canSpeak, listen, speak, stopSpeaking } from "../lib/voice";

const DEFAULT_BUDGET = 9000;
const DEFAULT_ROOM = { wall: 4.5, depth: 3.8 };

// The name of a page the agent links to, e.g. "מיטות והדומים" or "מדיניות משלוחים".
export function pageLabel(route: string, t: ReturnType<typeof useShop>["t"], lang: "he" | "en"): string {
  const category = CATEGORIES.find((item) => item.id === route);
  if (category) return category[lang];
  if (route === "home") return t.home;
  const label = (t as unknown as Record<string, unknown>)[route];
  return typeof label === "string" ? label : route;
}

// The products of one answer, with actions to buy them or see them together in 3D.
function Suggestions({ pieces }: { pieces: Piece[] }) {
  const { t, nameOf, addToCart, openCart, showInRoom } = useShop();

  const addAll = () => {
    pieces.forEach((piece) => addToCart(piece.product.id, piece.quantity));
    openCart();
  };

  return (
    <div className="agent-cards">
      {pieces.map(({ product, quantity }) => (
        <a className="agent-card" href={productHref(product)} key={product.id}>
          <img src={product.image} alt="" />
          <span>{nameOf(product)}{quantitySuffix(quantity)}</span>
          <b className="price">{money(product.price * quantity)}</b>
        </a>
      ))}
      <div className="agent-actions">
        <button className="btn gold small" onClick={addAll}>{t.agentAddAll} · {money(roomTotal(pieces))}</button>
        <button className="btn ghost small" onClick={() => showInRoom(pieces)}>✦ {t.agentSeeRoom}</button>
      </div>
    </div>
  );
}

// What the agent did for the visitor: puts what they asked for in the cart and opens the cart to pay.
export function useAgentActions() {
  const { addToCart, openCart, cartLines } = useShop();
  const act = (reply: AgentReply) => {
    reply.addToCart?.forEach((piece) => addToCart(piece.product.id, piece.quantity));
    if (reply.addToCart || reply.checkout) openCart();
  };
  return { act, cart: cartLines };
}

// The answer as one turn of the conversation.
export const turnOf = (reply: AgentReply, route: string): AgentTurn => ({
  role: "assistant",
  content: reply.message,
  pieces: reply.pieces ?? undefined,
  page: reply.page && reply.page !== route ? reply.page : undefined,
  suggestions: reply.suggestions.length > 0 ? reply.suggestions : undefined,
});

interface AgentChatProps {
  route: string;
  // The product the visitor is looking at, or the one the buddy was talking about.
  viewing?: Product;
  focus?: Product;
  onClose: () => void;
}

// The conversation with the store's AI agent: its answers, product suggestions and the box to write in.
// The AI search adds to the same conversation, so each shows what was asked in the other.
export function AgentChat({ route, viewing, focus, onClose }: AgentChatProps) {
  const { t, lang, nameOf, agentOpen, closeAgent, agentPrompt, clearAgentPrompt, agentTurns: turns, setAgentTurns: setTurns, agentRoom, setAgentRoom, agentBrief, setAgentBrief, showInRoom, setRoomPhoto } = useShop();
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [offline, setOffline] = useState(false);
  const about = viewing ?? focus;
  const { act, cart } = useAgentActions();
  const log = useRef<HTMLDivElement>(null);
  // Voice: the visitor can talk instead of typing, and hear the answers.
  const [readAloud, setReadAloud] = usePersistentState("betak.voice", false);
  const [listening, setListening] = useState(false);
  const stopListening = useRef<() => void>(() => undefined);
  // A question asked by voice is answered by voice too.
  const askedByVoice = useRef(false);

  // A request typed in the home page box ("Design my room") opens the designed room by itself.
  const send = async (text: string, openRoom = false) => {
    const question = text.trim();
    if (!question || thinking) return;
    const history: AgentTurn[] = [...turns, { role: "user", content: question }];
    setTurns(history);
    setDraft("");
    setThinking(true);

    const messages = history.map(({ role, content }) => ({ role, content }));
    const dimensions = { wall: agentBrief.wall ?? DEFAULT_ROOM.wall, depth: agentBrief.depth ?? DEFAULT_ROOM.depth };
    const reply = await askAgent(messages, { pieces: agentRoom ?? [], budget: agentBrief.budget ?? DEFAULT_BUDGET, dimensions, lang, viewing: about, route, cart });
    setTurns([...history, turnOf(reply, route)]);
    act(reply);
    setOffline(reply.source === "rules");
    if (readAloud || askedByVoice.current) speak(reply.message, lang);
    askedByVoice.current = false;
    setThinking(false);
    setAgentBrief({ ...agentBrief, ...reply.dimensions, ...(reply.budget ? { budget: reply.budget } : {}) });
    // The designer page shows the agent's latest room, with the same plan and fit check.
    if (reply.pieces && openRoom) showInRoom(reply.pieces);
    else if (reply.pieces) setAgentRoom(reply.pieces);
  };

  // A prompt typed elsewhere on the site (the home page box) is sent when the chat opens.
  useEffect(() => {
    if (!agentPrompt) return;
    clearAgentPrompt();
    void send(agentPrompt, true);
  });

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [turns, thinking, agentOpen]);

  // "Design my room" always starts the designer from its first step.
  const startDesigner = () => {
    setAgentRoom(null);
    closeAgent();
    navigate("designer");
  };

  // The visitor's photo becomes the room. On a product's page, or talking about one, only that product is placed in it;
  // otherwise the current design (or a first living room).
  const onPhoto = (photo: string) => {
    setRoomPhoto(photo);
    setTurns([...turns, { role: "user", content: `📷 ${t.photoSent}` }, { role: "assistant", content: t.photoReply }]);
    showInRoom(about ? pieceAlone(about) : agentRoom ?? buildRoom("living", "medium", agentBrief.budget ?? DEFAULT_BUDGET, NO_TASTE));
  };

  // Opens the page the agent pointed to; on a phone the chat steps aside so the page is visible.
  const goTo = (page: string) => {
    navigate(page);
    if (smallScreen()) closeAgent();
  };

  // Questions that fit the page the visitor is on.
  const page = pageKind(route, lang, nameOf);
  const chips = page.kind === "product" || about ? t.agentChips.product : page.kind === "category" ? t.agentChips.category(page.name) : page.kind === "designer" ? t.agentChips.designer : t.agentSuggestions;

  // The words appear in the box while the visitor talks; the finished sentence is sent.
  const toggleMic = () => {
    if (listening) return stopListening.current();
    stopSpeaking();
    setListening(true);
    stopListening.current = listen(lang, (text, final) => {
      setDraft(text);
      if (!final) return;
      askedByVoice.current = true;
      void send(text);
    }, () => setListening(false));
  };

  // Nothing keeps talking or listening once the chat is closed.
  useEffect(() => () => {
    stopListening.current();
    stopSpeaking();
  }, []);

  const toggleReadAloud = () => {
    if (readAloud) stopSpeaking();
    setReadAloud(!readAloud);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(draft);
  };

  return (
    <section className="agent agent-panel" aria-label={t.agentTitle}>
      <header className="agent-head">
        <span className="agent-dot" />
        <b>{t.agentTitle}</b>
        {canSpeak() && <button className="agent-voice" onClick={toggleReadAloud} aria-pressed={readAloud} aria-label={t.agentReadAloud} title={t.agentReadAloud}>{readAloud ? "🔊" : "🔈"}</button>}
        <button className="agent-close" onClick={onClose} aria-label={t.close}>✕</button>
      </header>
      <button className="agent-design" onClick={startDesigner}>✦ {t.agentDesign}</button>
      <div className="agent-log" ref={log} aria-live="polite">
        <p className="bubble assistant">{t.agentHello}</p>
        {focus && !viewing && <p className="agent-about">{t.agentAbout(nameOf(focus))}</p>}
        {turns.map((turn, index) => (
          <div className="agent-turn" key={index}>
            <p className={`bubble ${turn.role}`}>{turn.content}</p>
            {turn.pieces && <Suggestions pieces={turn.pieces} />}
            {turn.suggestions && index === turns.length - 1 && !thinking && (
              <div className="chips">
                {turn.suggestions.map((suggestion) => <button className="chip" onClick={() => void send(suggestion)} key={suggestion}>{suggestion}</button>)}
              </div>
            )}
            {turn.page && (
              <button className="agent-go" onClick={() => goTo(turn.page!)}>
                {t.agentGo}: {pageLabel(turn.page, t, lang)} <span aria-hidden="true">{lang === "he" ? "←" : "→"}</span>
              </button>
            )}
          </div>
        ))}
        {thinking && <p className="bubble assistant thinking">{t.agentThinking}<i /><i /><i /></p>}
        {turns.length === 0 && !thinking && (
          <div className="chips">
            {chips.map((suggestion) => <button className="chip" onClick={() => void send(suggestion)} key={suggestion}>{suggestion}</button>)}
          </div>
        )}
      </div>
      {offline && <small className="agent-note">{t.agentOffline}</small>}
      <form className="agent-form" onSubmit={onSubmit}>
        <PhotoButton className="agent-photo" label={t.photoUpload} onPhoto={onPhoto}>📷</PhotoButton>
        {canListen() && (
          <button type="button" className={`agent-photo agent-mic${listening ? " on" : ""}`} onClick={toggleMic} aria-pressed={listening} aria-label={listening ? t.agentMicStop : t.agentMic} title={listening ? t.agentMicStop : t.agentMic}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1a7 7 0 0 0 6-6.9h-2Z" /></svg>
          </button>
        )}
        <label className="sr-only" htmlFor="agent-input">{t.agentPlaceholder}</label>
        <input id="agent-input" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={listening ? t.agentListening : t.agentPlaceholder} autoComplete="off" />
        <button className="btn gold" disabled={thinking || !draft.trim()}>{t.agentSend}</button>
      </form>
    </section>
  );
}

// Floating chat with the store's AI agent. It stays open while the visitor moves between pages.
export function AgentWidget({ viewing, route }: { viewing?: Product; route: string }) {
  const { agentOpen, openAgent, closeAgent } = useShop();
  // The product the buddy was talking about when the visitor opened the chat.
  const [focus, setFocus] = useState<Product>();

  if (!agentOpen) {
    const open = (product?: Product) => {
      setFocus(product);
      openAgent();
    };
    return <AgentBuddy route={route} onOpen={open} />;
  }
  return <AgentChat route={route} viewing={viewing} focus={focus} onClose={closeAgent} />;
}
