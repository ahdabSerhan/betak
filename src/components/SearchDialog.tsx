import { useEffect, useRef, useState, type FormEvent } from "react";
import { navigate } from "../hooks/useRoute";
import { askAgent, type AgentReply, type ChatMessage } from "../lib/agent";
import { href } from "../lib/routes";
import { canListen, listen } from "../lib/voice";
import { useShop } from "../state/ShopContext";
import { pageLabel, Suggestions } from "./AgentWidget";
import { Dialog } from "./Dialog";

// One search: what the visitor asked and what the assistant answered.
interface Turn {
  question: string;
  reply: AgentReply;
}

// The room the AI assumes when the visitor gives no measurements or budget.
const DEFAULT_CONTEXT = { budget: 9000, dimensions: { wall: 4.5, depth: 3.8 } };

// Site search in AI mode: the box sits at the top of the page, and the assistant answers in its own chat right under it.
export function SearchDialog({ route, onClose }: { route: string; onClose: () => void }) {
  const { t, lang, openAgent } = useShop();
  const [query, setQuery] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const stopListening = useRef<() => void>(() => undefined);

  useEffect(() => input.current?.focus(), []);
  useEffect(() => () => stopListening.current(), []);
  // The newest answer is always in view.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [turns, thinking]);

  // Asks the AI, with the earlier searches of this dialog as the conversation so far.
  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || thinking) return;
    setThinking(true);
    setQuery("");
    const history: ChatMessage[] = turns.flatMap((turn) => [{ role: "user", content: turn.question }, { role: "assistant", content: turn.reply.message }]);
    const reply = await askAgent([...history, { role: "user", content: question }], { pieces: [], ...DEFAULT_CONTEXT, lang, route, search: true });
    setTurns([...turns, { question, reply }]);
    setThinking(false);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void ask(query);
  };

  // Speaking fills the box and searches when the sentence ends.
  const toggleMic = () => {
    if (listening) return stopListening.current();
    setListening(true);
    stopListening.current = listen(lang, (text, final) => {
      setQuery(text);
      if (final) void ask(text);
    }, () => setListening(false));
  };

  const go = (page: string) => {
    onClose();
    navigate(page);
  };

  const latest = turns[turns.length - 1];
  const started = turns.length > 0 || thinking;

  return (
    <Dialog label={t.search.label} onClose={onClose} top>
      <div className="search">
        <p className="search-mode"><span aria-hidden="true">✦</span> {t.search.ai}</p>
        <form className="search-bar" onSubmit={onSubmit} role="search">
          <label className="sr-only" htmlFor="site-search">{t.search.label}</label>
          <input id="site-search" ref={input} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={listening ? t.agentListening : t.search.aiPlaceholder} autoComplete="off" />
          {canListen() && (
            <button type="button" className={`search-mic${listening ? " on" : ""}`} onClick={toggleMic} aria-pressed={listening} aria-label={listening ? t.agentMicStop : t.agentMic}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1a7 7 0 0 0 6-6.9h-2Z" /></svg>
            </button>
          )}
          <button className="btn gold" disabled={thinking || !query.trim()}>{t.search.go}</button>
        </form>

        {!started && (
          <div className="chips">
            {t.search.suggestions.map((suggestion) => <button className="chip" onClick={() => void ask(suggestion)} key={suggestion}>{suggestion}</button>)}
          </div>
        )}

        {/* The answers open in the assistant's own chat, under the search box. */}
        {started && (
          <section className="agent search-agent" aria-label={t.agentTitle}>
            <div className="agent-log" ref={log} aria-live="polite" data-lenis-prevent>
              {turns.map((turn, index) => (
                <div className="agent-turn" key={index}>
                  <p className="bubble user">{turn.question}</p>
                  <p className="bubble assistant">{turn.reply.message}</p>
                  {turn.reply.pieces && <Suggestions pieces={turn.reply.pieces} onLeave={onClose} />}
                  {turn === latest && turn.reply.page && turn.reply.page !== route && (
                    <a className="agent-go" href={href(turn.reply.page)} onClick={(event) => { event.preventDefault(); go(turn.reply.page!); }}>
                      {t.agentGo}: {pageLabel(turn.reply.page, t, lang)} <span aria-hidden="true">{lang === "he" ? "←" : "→"}</span>
                    </a>
                  )}
                </div>
              ))}
              {thinking && <p className="bubble assistant thinking">{t.search.thinking}<i /><i /><i /></p>}
            </div>
            {latest?.reply.source === "rules" && <small className="agent-note">{t.agentOffline}</small>}
            <button className="agent-design" onClick={() => { onClose(); openAgent(); }}>{t.search.continue}</button>
          </section>
        )}
      </div>
    </Dialog>
  );
}
