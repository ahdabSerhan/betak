import { useEffect, useRef, useState, type FormEvent } from "react";
import { useShop } from "../state/ShopContext";
import { AgentChat } from "./AgentWidget";

// The search box in the site header, in AI mode. Searching opens the assistant's chat in a container right
// under the box, with the answer and matching products; the visitor carries on talking to it there.
// It is the same conversation as the floating chat, so each shows what was said in the other.
export function HeaderSearch({ route }: { route: string }) {
  const { t, agentTurns, closeAgent } = useShop();
  const [query, setQuery] = useState("");
  // The search the container opened with; a new search gets a new number, so the chat sends it too.
  const [asked, setAsked] = useState<{ text: string; id: number } | null>(null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  const show = () => {
    // One chat at a time: the floating one steps aside.
    closeAgent();
    setOpen(true);
  };
  // The search that opened the container has been sent; opening again only shows the conversation.
  const close = () => {
    setOpen(false);
    setAsked(null);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) return;
    setAsked({ text, id: Date.now() });
    setQuery("");
    show();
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

  return (
    <div className="head-search" ref={box}>
      <form className="head-search-box" onSubmit={onSubmit} role="search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.5 4a6.5 6.5 0 0 1 5.2 10.4l4.4 4.4-1.4 1.4-4.4-4.4A6.5 6.5 0 1 1 10.5 4Zm0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9Z" /></svg>
        <label className="sr-only" htmlFor="site-search">{t.search.label}</label>
        {/* A conversation already under way opens again when the box is clicked. */}
        <input id="site-search" ref={input} type="search" value={query} onChange={(event) => setQuery(event.target.value)} onFocus={() => agentTurns.length > 0 && show()} placeholder={t.search.aiPlaceholder} autoComplete="off" />
        <button className="search-ai-tag" aria-label={t.search.go}><span aria-hidden="true">✦</span> {t.search.ai}</button>
      </form>
      {open && (
        <div className="head-search-panel" role="region" aria-label={t.search.label}>
          <button type="button" className="head-search-close" onClick={close} aria-label={t.close}>✕</button>
          <AgentChat route={route} search firstQuestion={asked?.text} onClose={close} onLeave={close} key={asked?.id ?? 0} />
        </div>
      )}
    </div>
  );
}
