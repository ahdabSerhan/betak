import { useEffect, useRef, useState, type FormEvent } from "react";
import { canListen, listen } from "../lib/voice";
import { useShop } from "../state/ShopContext";
import { AgentChat } from "./AgentWidget";
import { Dialog } from "./Dialog";

// Site search in AI mode. The box sits at the top of the page; once the visitor searches, the assistant's own
// chat opens right under the heading with the answer, and the visitor carries on talking to it there.
// It is the same conversation as the floating chat, so each shows what was said in the other.
export function SearchDialog({ route, onClose }: { route: string; onClose: () => void }) {
  const { t, lang, agentTurns, closeAgent } = useShop();
  const [query, setQuery] = useState("");
  // What the visitor searched for; the chat opens with it.
  const [asked, setAsked] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const stopListening = useRef<() => void>(() => undefined);
  // A conversation already under way is shown straight away.
  const chatting = asked !== null || agentTurns.length > 0;

  useEffect(() => input.current?.focus(), []);
  useEffect(() => () => stopListening.current(), []);
  // One chat at a time: the floating one steps aside while the search is open.
  useEffect(() => closeAgent(), [closeAgent]);

  const search = (text: string) => text.trim() && setAsked(text.trim());

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    search(query);
  };

  // Speaking fills the box and searches when the sentence ends.
  const toggleMic = () => {
    if (listening) return stopListening.current();
    setListening(true);
    stopListening.current = listen(lang, (text, final) => {
      setQuery(text);
      if (final) search(text);
    }, () => setListening(false));
  };

  return (
    <Dialog label={t.search.label} onClose={onClose} top>
      <div className="search">
        <p className="search-mode"><span aria-hidden="true">✦</span> {t.search.ai}</p>
        {chatting ? <AgentChat route={route} search firstQuestion={asked ?? undefined} onClose={onClose} onLeave={onClose} /> : (
          <>
            <form className="search-bar" onSubmit={onSubmit} role="search">
              <label className="sr-only" htmlFor="site-search">{t.search.label}</label>
              <input id="site-search" ref={input} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={listening ? t.agentListening : t.search.aiPlaceholder} autoComplete="off" />
              {canListen() && (
                <button type="button" className={`search-mic${listening ? " on" : ""}`} onClick={toggleMic} aria-pressed={listening} aria-label={listening ? t.agentMicStop : t.agentMic}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1a7 7 0 0 0 6-6.9h-2Z" /></svg>
                </button>
              )}
              <button className="btn gold" disabled={!query.trim()}>{t.search.go}</button>
            </form>
            <div className="chips">
              {t.search.suggestions.map((suggestion) => <button className="chip" onClick={() => search(suggestion)} key={suggestion}>{suggestion}</button>)}
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
