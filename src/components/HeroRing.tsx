import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { CATEGORIES, isOnSale, PRODUCTS, type CategoryId, type Product } from "../data/catalog";
import rawFocus from "../data/popouts.json";
import { money } from "../lib/format";
import { calm } from "../lib/motion";
import { productHref } from "../lib/routes";
import { useShop } from "../state/ShopContext";
import { discountPercent } from "./ProductCard";
import { thumb } from "../lib/thumb";

// How many products one ring holds; more would make the cards too narrow to read.
const PER_RING = 12;
// Degrees per second the ring turns on its own.
const SPIN = 5;
// Degrees the ring turns for each pixel of dragging.
const DRAG = 0.25;
// A press that moves less than this many pixels is a click, not a drag.
const CLICK_SLOP = 6;
// Space between neighbouring cards, as a share of the card's width.
const GAP = 1.14;

// How far the ring is turned away when a collection opens, before it spins into place.
const ENTRY_TURN = 70;

// Where the furniture sits in each product photo, as [left, top, width, height] shares of the photo.
const FOCUS: Record<string, number[] | undefined> = rawFocus;

// The point a photo zooms in on: the middle of its furniture, or just below centre when that is unknown.
function focusOf(product: Product): CSSProperties {
  const [left, top, width, height] = FOCUS[product.id] ?? [0, 0.2, 1, 0.8];
  return { "--focus-x": `${(left + width / 2) * 100}%`, "--focus-y": `${(top + height / 2) * 100}%` } as CSSProperties;
}

const mod = (value: number, size: number) => ((value % size) + size) % size;

// A clicked card's photo, enlarged in front of the visitor with its price and add to cart.
// It is drawn at the end of <body>, so nothing on the page can sit on top of it.
function RingZoom({ product, onClose }: { product: Product; onClose: () => void }) {
  const { t, nameOf, addToCart, openCart } = useShop();
  const close = useRef<HTMLButtonElement>(null);

  // Focus moves into the enlarged view, Escape closes it, and focus returns to the card that opened it.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (event: globalThis.KeyboardEvent) => event.key === "Escape" && onClose();
    close.current?.focus();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [onClose]);

  const addAndShowCart = () => {
    addToCart(product.id);
    onClose();
    openCart();
  };

  return createPortal(
    <>
      <div className="scrim" />
      <div className="modal" onClick={(event) => event.target === event.currentTarget && onClose()}>
        <div className="ring-zoom" role="dialog" aria-modal="true" aria-label={nameOf(product)}>
          <button className="close" ref={close} onClick={onClose} aria-label={t.close}>✕</button>
          <div className="ring-zoom-photo" style={focusOf(product)}><img src={product.image} alt={nameOf(product)} /></div>
          <div className="ring-zoom-bar">
            <div>
              <b>{nameOf(product)}</b>
              <div className="row price">
                <span className="now">{money(product.price)}</span>
                {isOnSale(product) && <span className="was">{money(product.listPrice)}</span>}
              </div>
            </div>
            <button className="btn gold" onClick={addAndShowCart}>{t.add}</button>
            <a className="btn ghost" href={productHref(product)} onClick={onClose}>{t.ringView}</a>
          </div>
        </div>
      </div>
    </>,
    document.body,
  );
}

// The home header as a ring of product photos turning in 3D. Dragging spins it, the card at the front shows
// its name, price and add to cart, and a click on any card enlarges it in front of the visitor. Chips swap the ring to another collection.
export function HeroRing() {
  const { t, lang, nameOf, addToCart, openCart } = useShop();
  const [category, setCategory] = useState<CategoryId>("sofas");
  const [front, setFront] = useState(0);
  const [playing, setPlaying] = useState(() => !calm());
  // The product whose photo is enlarged in front of the visitor, if any.
  const [zoomed, setZoomed] = useState<Product | null>(null);
  const closeZoom = useCallback(() => setZoomed(null), []);
  const ring = useRef<HTMLDivElement>(null);
  // The ring's turn lives outside React state, so a frame of spinning does not re-render the cards.
  const spin = useRef({ angle: calm() ? 0 : ENTRY_TURN, target: 0 as number | null, held: false, dragging: false, moved: false, startX: 0, startAngle: 0 });

  const products = useMemo(() => PRODUCTS.filter((product) => product.category === category).slice(0, PER_RING), [category]);
  const step = 360 / products.length;
  // The ring's radius in card widths, so neighbouring cards sit side by side with a small gap.
  const radius = (0.5 / Math.tan(Math.PI / products.length)) * GAP;
  const shown = products[Math.min(front, products.length - 1)];
  // The photo behind the ring: the front product's, blurred. The one before it stays underneath while the new one fades in.
  const [backdrop, setBackdrop] = useState({ under: shown.image, over: shown.image });
  useEffect(() => setBackdrop((last) => (last.over === shown.image ? last : { under: last.over, over: shown.image })), [shown.image]);

  // Turns the ring the short way round until the given card faces the visitor.
  const bringToFront = (index: number) => {
    const state = spin.current;
    const wanted = -index * step;
    state.target = wanted + 360 * Math.round((state.angle - wanted) / 360);
  };

  const openCategory = (id: CategoryId) => {
    // The new ring starts turned away and spins into place, unless the visitor asked for less motion.
    spin.current.angle = calm() ? 0 : ENTRY_TURN;
    spin.current.target = 0;
    setFront(0);
    setCategory(id);
  };

  // Each frame: glide to a chosen card, or drift slowly, then note which card is at the front.
  useEffect(() => {
    const state = spin.current;
    let last = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const seconds = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (state.target !== null) {
        state.angle += (state.target - state.angle) * Math.min(1, seconds * 7);
        if (Math.abs(state.target - state.angle) < 0.05) {
          state.angle = state.target;
          state.target = null;
        }
      } else if (playing && !zoomed && !state.held && !state.dragging) {
        state.angle -= SPIN * seconds;
      }
      ring.current?.style.setProperty("--angle", `${state.angle}deg`);
      setFront(mod(Math.round(-state.angle / step), products.length));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, zoomed, step, products.length]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    Object.assign(spin.current, { dragging: true, moved: false, startX: event.clientX, startAngle: spin.current.angle, target: null });
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = spin.current;
    if (!state.dragging) return;
    const distance = event.clientX - state.startX;
    if (!state.moved && Math.abs(distance) < CLICK_SLOP) return;
    // Capturing only once it is a real drag keeps plain clicks on the cards working.
    if (!state.moved) event.currentTarget.setPointerCapture(event.pointerId);
    state.moved = true;
    state.angle = state.startAngle + distance * DRAG;
  };

  // Letting go settles the ring on the nearest card.
  const onPointerUp = () => {
    const state = spin.current;
    if (state.dragging && state.moved) state.target = Math.round(state.angle / step) * step;
    state.dragging = false;
  };

  // A click (not the end of a drag) turns the card to the front and enlarges it.
  const enlarge = (index: number) => {
    if (spin.current.moved) return;
    bringToFront(index);
    setZoomed(products[index]);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowLeft") bringToFront(mod(front - 1, products.length));
    if (event.key === "ArrowRight") bringToFront(mod(front + 1, products.length));
  };

  const addAndShowCart = () => {
    addToCart(shown.id);
    openCart();
  };

  return (
    <section
      className="ring-hero"
      onPointerEnter={() => { spin.current.held = true; }}
      onPointerLeave={() => { spin.current.held = false; }}
      onFocus={() => { spin.current.held = true; }}
      onBlur={() => { spin.current.held = false; }}
    >
      <img className="ring-backdrop" src={thumb(backdrop.under)} alt="" />
      <img className="ring-backdrop over" key={backdrop.over} src={thumb(backdrop.over)} alt="" />
      <div className="ring-copy">
        <h1>{t.ringTitle} <em>{t.ringAccent}</em></h1>
        <p>{t.ringHint}</p>
      </div>

      <div className="ring-chips">
        {CATEGORIES.map((item) => (
          <button key={item.id} className="ring-chip" aria-pressed={item.id === category} onClick={() => openCategory(item.id)}>{item[lang]}</button>
        ))}
      </div>

      <div className="ring-stage" key={category} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onKeyDown={onKeyDown}>
        <div className="ring" ref={ring} style={{ "--radius": radius, "--step": `${step}deg` } as CSSProperties}>
          {products.map((product, index) => (
            <button
              key={product.id}
              className={index === front ? "ring-card front" : "ring-card"}
              style={{ "--i": index, ...focusOf(product) } as CSSProperties}
              onClick={() => enlarge(index)}
              onFocus={() => bringToFront(index)}
              aria-current={index === front}
            >
              {/* The photo's alt text names the button, together with the discount when there is one. */}
              <img src={thumb(product.image)} alt={nameOf(product)} draggable={false} />
              {isOnSale(product) && <span className="ring-sale">-{discountPercent(product)}%</span>}
            </button>
          ))}
        </div>
      </div>

      <div className="ring-info">
        <button className="ring-arrow" onClick={() => bringToFront(mod(front - 1, products.length))} aria-label={t.ringPrev}>‹</button>
        <div className="ring-product" aria-live="polite">
          <a className="ring-name" href={productHref(shown)}>{nameOf(shown)}</a>
          <div className="row price">
            <span className="now">{money(shown.price)}</span>
            {isOnSale(shown) && <span className="was">{money(shown.listPrice)}</span>}
          </div>
        </div>
        <button className="ring-arrow" onClick={() => bringToFront(mod(front + 1, products.length))} aria-label={t.ringNext}>›</button>
      </div>

      <div className="hero-actions">
        <button className="btn gold" onClick={addAndShowCart}>{t.add}</button>
        <a className="btn light" href={productHref(shown)}>{t.ringView}</a>
        <button className="ring-pause" onClick={() => setPlaying(!playing)} aria-label={playing ? t.ringPause : t.ringPlay}>{playing ? "❚❚" : "▶"}</button>
      </div>
      {zoomed && <RingZoom product={zoomed} onClose={closeZoom} />}
    </section>
  );
}
