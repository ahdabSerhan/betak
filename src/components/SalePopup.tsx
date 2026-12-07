import { useEffect, useRef, useState } from "react";
import { money, promoLastDay } from "../lib/format";
import { useShop } from "../state/ShopContext";
import { FIRST_TIER, promoActive, TOP_TIER } from "../../server/promo.mjs";
import { Dialog } from "./Dialog";

// How long a new visitor looks at the page before the sale window opens.
const OPEN_DELAY_MS = 2500;

// Remembered for this visit only (the browser tab), so the window opens again on every new visit.
const SEEN_KEY = "betak.sale-popup-seen";
const seenThisVisit = () => {
  try {
    return sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
};

// The year-end sale window: shown once per visit, never while the cart is open, and gone after the sale ends.
export function SalePopup({ paused }: { paused: boolean }) {
  const { t, lang } = useShop();
  const p = t.promo;
  const [seen, setSeen] = useState(seenThisVisit);
  const [open, setOpen] = useState(false);
  const shopButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (seen || paused || !promoActive()) return;
    const timer = window.setTimeout(() => {
      returnFocus.current = document.activeElement as HTMLElement | null;
      setOpen(true);
    }, OPEN_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [seen, paused]);

  // Keyboard and screen reader users land on the window's main button.
  useEffect(() => {
    if (open) shopButton.current?.focus();
  }, [open]);

  if (!open || seen) return null;

  // Closing in any way counts as seen, and focus goes back to where the visitor was.
  const close = () => {
    setSeen(true);
    try {
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      // Storage blocked: the window stays closed until the page reloads.
    }
    setOpen(false);
    returnFocus.current?.focus?.();
  };

  return (
    <Dialog label={p.label} onClose={close} narrow>
      <div className="body sale-popup">
        <span className="sale-badge">{p.badge}</span>
        <h2>{p.title(money(TOP_TIER.amount))}</h2>
        <p>{p.text(money(TOP_TIER.minimum))}</p>
        {/* A smaller step, when the sale has one, so buyers of cheaper pieces see they get something too. */}
        {FIRST_TIER !== TOP_TIER && <p>{p.alsoText(money(FIRST_TIER.amount), money(FIRST_TIER.minimum))}</p>}
        {/* The sale's terms, as consumer law asks: the end date and while stock lasts. */}
        <small className="sale-terms">{p.terms(promoLastDay(lang))}</small>
        <button ref={shopButton} type="button" className="btn" onClick={close}>{p.shop}</button>
        <button type="button" className="btn ghost" onClick={close}>{p.later}</button>
      </div>
    </Dialog>
  );
}
