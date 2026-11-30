import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { CATEGORIES, isOnSale, PRODUCTS, type CategoryId, type Product } from "../data/catalog";
import { detailsOf } from "../data/details";
import rawFocus from "../data/popouts.json";
import { asset } from "../lib/asset";
import { money } from "../lib/format";
import { calm } from "../lib/motion";
import { productHref } from "../lib/routes";
import { useShop } from "../state/ShopContext";

// How long a page stays open before the next one turns by itself, and how long a turn takes.
const PAGE_MS = 6000;
const TURN_MS = 1150;
// Close-up photos shown under the main photo of a page.
const CLOSE_UPS = 3;

// Where the furniture sits in each product photo, as [left, top, width, height] shares of the photo.
const FOCUS: Record<string, number[] | undefined> = rawFocus;

// The point a page's main photo zooms in on: the middle of its furniture.
function focusOf(product: Product): CSSProperties {
  const [left, top, width, height] = FOCUS[product.id] ?? [0, 0.2, 1, 0.8];
  return { "--focus-x": `${(left + width / 2) * 100}%`, "--focus-y": `${(top + height / 2) * 100}%` } as CSSProperties;
}

// One turn of a page: forward shows the next product, back the one before.
interface Turn {
  from: number;
  to: number;
  back: boolean;
}

// One page of the magazine, laid out like a furniture catalogue: logo, name, a line of text,
// a large photo that zooms slowly in on the piece, close-ups with their details, and the price.
function Page({ product, hidden }: { product: Product; hidden?: boolean }) {
  const { lang, nameOf } = useShop();
  const details = detailsOf(product, lang);
  const collection = CATEGORIES.find((category) => category.id === product.category)!;
  const closeUps = details.photos.slice(1, 1 + CLOSE_UPS);

  return (
    <article className="mag-page" aria-hidden={hidden}>
      <header>
        <img className="mag-logo" src={asset("img/logo.webp")} alt="" />
        <span className="mag-collection">{collection[lang]}</span>
      </header>
      <h2>{nameOf(product)}</h2>
      {details.paragraphs[0] && <p className="mag-line">{details.paragraphs[0]}</p>}
      <a className="mag-photo" href={productHref(product)} style={focusOf(product)} tabIndex={hidden ? -1 : undefined}>
        <img src={product.image} alt={nameOf(product)} />
      </a>
      {closeUps.length > 0 && (
        <ul className="mag-closeups">
          {closeUps.map((photo, index) => (
            <li key={photo}>
              <img src={photo} alt="" loading="lazy" />
              {details.specs[index] && <span>{details.specs[index]}</span>}
            </li>
          ))}
        </ul>
      )}
      <footer className="row price">
        <span className="now">{money(product.price)}</span>
        {isOnSale(product) && <span className="was">{money(product.listPrice)}</span>}
      </footer>
    </article>
  );
}

// The home header as an open furniture magazine lying on a table. Each page presents one product,
// and the pages turn by themselves, with the paper lifting and folding over.
export function HeroMagazine() {
  const { t, lang, addToCart, openCart } = useShop();
  const [index, setIndex] = useState(0);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [playing, setPlaying] = useState(() => !calm());
  const [held, setHeld] = useState(false);
  const leaves = useRef<HTMLDivElement>(null);
  const product = PRODUCTS[index];

  const turnTo = (to: number) => {
    const next = (to + PRODUCTS.length) % PRODUCTS.length;
    if (turn || next === index) return;
    setTurn({ from: index, to: next, back: to < index });
  };

  const openCollection = (id: CategoryId) => turnTo(PRODUCTS.findIndex((item) => item.category === id));

  // Before each paint the fold is put where the turn starts, so a finished turn never flashes.
  useLayoutEffect(() => {
    leaves.current?.style.setProperty("--fold", turn?.back ? "1" : "0");
    leaves.current?.style.setProperty("--lift", "0");
  }, [turn]);

  // A turn: the fold line sweeps across the page while the paper lifts in the middle of the way.
  useEffect(() => {
    if (!turn) return;
    const finish = () => {
      setIndex(turn.to);
      setTurn(null);
    };
    if (calm()) return finish();
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const time = Math.min(1, (now - start) / TURN_MS);
      const eased = time < 0.5 ? 2 * time * time : 1 - (-2 * time + 2) ** 2 / 2;
      const fold = turn.back ? 1 - eased : eased;
      leaves.current?.style.setProperty("--fold", String(fold));
      leaves.current?.style.setProperty("--lift", String(Math.sin(fold * Math.PI)));
      if (time < 1) frame = requestAnimationFrame(tick);
      else finish();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [turn]);

  // The next page turns by itself, unless the visitor paused the magazine or is pointing at it.
  useEffect(() => {
    if (!playing || held || turn) return;
    const timer = window.setTimeout(() => turnTo(index + 1), PAGE_MS);
    return () => window.clearTimeout(timer);
  }, [index, playing, held, turn]);

  const addAndShowCart = () => {
    addToCart(product.id);
    openCart();
  };

  // While a page turns, the page being lifted lies on top and the other one waits under it.
  const top = turn ? PRODUCTS[turn.back ? turn.to : turn.from] : product;
  const under = turn ? PRODUCTS[turn.back ? turn.from : turn.to] : null;

  return (
    <section
      className="mag-hero"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <img className="mag-room" src={asset("img/hero1.webp")} alt="" />

      <div className="mag-copy">
        <h1>{t.ringTitle} <em>{t.ringAccent}</em></h1>
        <p>{t.ringHint}</p>
        <div className="mag-chips">
          {CATEGORIES.map((category) => (
            <button key={category.id} className="ring-chip" aria-pressed={category.id === product.category} onClick={() => openCollection(category.id)}>{category[lang]}</button>
          ))}
        </div>
      </div>

      <div className="mag-stage">
        <div className="mag-book">
          <div className="mag-leaves" ref={leaves}>
            {under && <Page product={under} hidden key={`under-${under.id}`} />}
            <div className="mag-top"><Page product={top} key={top.id} /></div>
            <div className="mag-flap" />
            <div className="mag-fold-shadow" />
          </div>
        </div>
        <div className="mag-bar">
          <button className="ring-arrow" onClick={() => turnTo(index - 1)} aria-label={t.ringPrev}>‹</button>
          <button className="ring-pause" onClick={() => setPlaying(!playing)} aria-label={playing ? t.reelPause : t.reelPlay}>{playing ? "❚❚" : "▶"}</button>
          <button className="ring-arrow" onClick={() => turnTo(index + 1)} aria-label={t.ringNext}>›</button>
          <button className="btn gold" onClick={addAndShowCart}>{t.add}</button>
          <a className="btn light" href={productHref(product)}>{t.ringView}</a>
        </div>
      </div>
    </section>
  );
}
