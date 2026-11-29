import { useEffect, useRef, useState, type FormEvent } from "react";
import { navigate } from "../hooks/useRoute";
import { askAgent, type ChatMessage } from "../lib/agent";
import { href } from "../lib/routes";
import { canListen, listen } from "../lib/voice";
import { useShop, type AgentTurn } from "../state/ShopContext";
import { pageLabel, Suggestions } from "./AgentWidget";
import { Dialog } from "./Dialog";

// The room the AI assumes when the visitor gives no measurements or budget.
const DEFAULT_CONTEXT = { budget: 9000, dimensions: { wall: 4.5, depth: 3.8 } };

// Site search in AI mode: the box sits at the top of the page, and the assistant answers in its own chat right under it.
// It is the same conversation as the assistant's chat, so whatever was asked here is there when the chat opens, and the other way round.
export function SearchDialog({ route, onClose }: { route: string; onClose: () => void }) {
  const { t, lang, agentTurns: turns, setAgentTurns: setTurns } = useShop();
  const [query, setQuery] = useState("");
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [offline, setOffline] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const stopListening = useRef<() => void>(() => undefined);

  useEffect(() => input.current?.focus(), []);
  useEffect(() => () => stopListening.current(), []);
  // The newest answer is always in view.
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [turns, thinking]);

  // Asks the AI with the whole conversation so far, and adds the question and the answer to it.
  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || thinking) return;
    const history: AgentTurn[] = [...turns, { role: "user", content: question }];
    setTurns(history);
    setThinking(true);
    setQuery("");
    const messages: ChatMessage[] = history.map(({ role, content }) => ({ role, content }));
    const reply = await askAgent(messages, { pieces: [], ...DEFAULT_CONTEXT, lang, route, search: true });
    setTurns([...history, { role: "assistant", content: reply.message, pieces: reply.pieces ?? undefined, page: reply.page && reply.page !== route ? reply.page : undefined }]);
    setOffline(reply.source === "rules");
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
                  <p className={`bubble ${turn.role}`}>{turn.content}</p>
                  {turn.pieces && <Suggestions pieces={turn.pieces} onLeave={onClose} />}
                  {turn.page && (
                    <a className="agent-go" href={href(turn.page)} onClick={(event) => { event.preventDefault(); go(turn.page!); }}>
                      {t.agentGo}: {pageLabel(turn.page, t, lang)} <span aria-hidden="true">{lang === "he" ? "←" : "→"}</span>
                    </a>
                  )}
                </div>
              ))}
              {thinking && <p className="bubble assistant thinking">{t.search.thinking}<i /><i /><i /></p>}
            </div>
            {offline && <small className="agent-note">{t.agentOffline}</small>}
          </section>
        )}
      </div>
    </Dialog>
  );
}
