import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CATEGORIES, isOnSale, productById, type Product } from "../data/catalog";
import { cutoutOf } from "../data/cutouts";
import { detailsOf } from "../data/details";
import rawPopouts from "../data/popouts.json";
import { asset } from "../lib/asset";
import { money } from "../lib/format";
import { calm } from "../lib/motion";
import { productHref } from "../lib/routes";
import { useShop } from "../state/ShopContext";

// Where each product's cut-out sits inside its photo: left, top, width and height as parts of the photo.
// Measured from the photos, so the cut-out lies exactly over the product before it rises.
const POPOUTS: Record<string, number[]> = rawPopouts;
// The catalogue shows the store's picks that can rise from the page, one product to a spread.
const SPREADS = Object.keys(POPOUTS).map((id) => productById(Number(id))).filter((product): product is Product => Boolean(product));
const SPREAD_MS = 5200;
// The product settles back into its photo for this long before the page turns.
const SINK_MS = 380;
// Close-up photos under the product's text, like the detail shots in a printed catalogue.
const DETAIL_SHOTS = 3;

// The text page of a spread: a few words about the product, its price, detail photos and a link to it.
function TextPage({ product }: { product: Product }) {
  const { t, lang } = useShop();
  const details = detailsOf(product, lang);
  return (
    <div className="book-text">
      <img className="book-logo" src={asset("img/logo.webp")} alt="" />
      {details.paragraphs[0] && <p className="book-about">{details.paragraphs[0]}</p>}
      <p className="book-price">
        <b className="price">{money(product.price)}</b>
        {isOnSale(product) && <span className="was">{money(product.listPrice)}</span>}
      </p>
      <div className="book-shots">
        {details.photos.slice(1, 1 + DETAIL_SHOTS).map((photo) => <img src={photo} alt="" loading="lazy" key={photo} />)}
      </div>
      <a className="book-open" href={productHref(product)}>{t.viewProduct} <span aria-hidden="true">{lang === "he" ? "←" : "→"}</span></a>
    </div>
  );
}

// The photo page of a spread: the collection and the product's name, over its photo to the edges of the paper.
function PhotoPage({ product }: { product: Product }) {
  const { lang, nameOf } = useShop();
  const collection = CATEGORIES.find((category) => category.id === product.category)![lang];
  return (
    <a className="book-photo" href={productHref(product)}>
      <span className="book-collection">{collection}</span>
      <h2>{nameOf(product)}</h2>
      <img src={product.image} alt="" />
    </a>
  );
}

// The product lifting off its photo: its cut-out starts exactly over the picture, then rises and tilts up from the page.
function PopOut({ product, sinking }: { product: Product; sinking: boolean }) {
  const cutout = cutoutOf(product);
  const [left, top, width, height] = POPOUTS[product.id];
  if (!cutout) return null;
  const place = { left: `${left * 100}%`, top: `${top * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` } as CSSProperties;
  return (
    <div className={`book-pop ${sinking ? "sinking" : ""}`} aria-hidden="true">
      <span className="book-pop-shadow" style={place} />
      <img src={cutout} alt="" style={place} />
    </div>
  );
}

// A page turn in progress: the spread it leads to, and whether it turns back toward the earlier pages.
interface Turn {
  to: number;
  back: boolean;
}

// A drag this many pixels wide turns the page.
const SWIPE = 40;

// The home page header's centrepiece: an open catalogue lying on a table. On each spread the product rises
// out of its photo in 3D; then the page turns, by itself or when the visitor drags it, clicks an arrow or
// presses an arrow key. Going forward, the turning leaf carries this spread's photo page on its front and the
// next spread's text page on its back; going back it is the other way round.
export function HeroBook() {
  const { t, lang } = useShop();
  const [spread, setSpread] = useState(0);
  const [turn, setTurn] = useState<Turn | null>(null);
  const [sinking, setSinking] = useState(false);
  // The pages turn by themselves unless the visitor asked for less motion, paused them or took over.
  const [playing, setPlaying] = useState(() => !calm());
  const sinkTimer = useRef(0);
  const press = useRef<number | null>(null);
  // A drag must not also open the product the page links to (nor start the browser's own link dragging).
  const dragged = useRef(false);

  const turnBy = (step: 1 | -1) => {
    const to = (spread + step + SPREADS.length) % SPREADS.length;
    if (turn || sinking) return;
    // With less motion the spread simply changes.
    if (calm()) return setSpread(to);
    // The product lies back down first, then the page turns.
    setSinking(true);
    sinkTimer.current = window.setTimeout(() => {
      setSinking(false);
      setTurn({ to, back: step === -1 });
    }, SINK_MS);
  };

  // The visitor turning a page takes over from the automatic turning.
  const byVisitor = (step: 1 | -1) => {
    setPlaying(false);
    turnBy(step);
  };

  const landed = () => {
    if (turn) setSpread(turn.to);
    setTurn(null);
  };

  useEffect(() => () => window.clearTimeout(sinkTimer.current), []);

  useEffect(() => {
    if (!playing || turn || sinking) return;
    // A hidden tab waits, so the visitor returns to the page they left.
    const timer = window.setTimeout(() => !document.hidden && turnBy(1), SPREAD_MS);
    return () => window.clearTimeout(timer);
    // turnBy reads only the state listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, spread, turn, sinking]);

  // A Hebrew book opens the other way, so the same drag or arrow key turns it the opposite way.
  const forward = lang === "he" ? 1 : -1;
  const onPointerUp = (x: number) => {
    const moved = press.current === null ? 0 : x - press.current;
    press.current = null;
    dragged.current = Math.abs(moved) > SWIPE;
    if (dragged.current) byVisitor(Math.sign(moved) === forward ? 1 : -1);
  };
  const onKeyDown = (key: string) => {
    if (key === "ArrowLeft") byVisitor(forward === 1 ? 1 : -1);
    if (key === "ArrowRight") byVisitor(forward === 1 ? -1 : 1);
  };

  const current = SPREADS[spread];
  const target = turn && SPREADS[turn.to];

  return (
    <div className="book-stage">
      <div className="book" onPointerDown={(event) => { press.current = event.clientX; dragged.current = false; }} onPointerUp={(event) => onPointerUp(event.clientX)}
        onPointerCancel={() => { press.current = null; }} onDragStart={(event) => event.preventDefault()} onClickCapture={(event) => dragged.current && event.preventDefault()} onKeyDown={(event) => onKeyDown(event.key)}>
        {/* Under a leaf turning back lies the earlier spread's text page; under one turning forward, the next photo page. */}
        <div className="book-page text"><TextPage product={turn?.back ? target! : current} /></div>
        <div className="book-page photo"><PhotoPage product={target && !turn.back ? target : current} /></div>
        {target ? (
          <div className={`book-leaf ${turn.back ? "back-turn" : ""}`} onAnimationEnd={landed}>
            <div className="book-page front">{turn.back ? <TextPage product={current} /> : <PhotoPage product={current} />}</div>
            <div className="book-page back">{turn.back ? <PhotoPage product={target} /> : <TextPage product={target} />}</div>
          </div>
        ) : <PopOut product={current} sinking={sinking} key={current.id} />}
      </div>
      <div className="book-controls">
        <button type="button" className="round" onClick={() => byVisitor(-1)} aria-label={t.bookPrev}>{lang === "he" ? "›" : "‹"}</button>
        <span>{(turn?.to ?? spread) + 1} / {SPREADS.length}</span>
        <button type="button" className="round" onClick={() => byVisitor(1)} aria-label={t.bookNext}>{lang === "he" ? "‹" : "›"}</button>
        <button type="button" className="round" onClick={() => setPlaying(!playing)} aria-label={playing ? t.reelPause : t.reelPlay}>{playing ? "❚❚" : "▶"}</button>
        <small>{t.bookHint}</small>
      </div>
    </div>
  );
}
