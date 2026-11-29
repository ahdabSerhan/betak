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

// The home page header's centrepiece: an open catalogue lying on a table. On each spread the product rises
// out of its photo in 3D; then the page turns by itself. A turning leaf carries this spread's photo page on
// its front and the next spread's text page on its back.
export function HeroBook() {
  const { t, lang } = useShop();
  const [spread, setSpread] = useState(0);
  // The spread the leaf is turning to, or null while the book lies open.
  const [turningTo, setTurningTo] = useState<number | null>(null);
  const [sinking, setSinking] = useState(false);
  // The pages turn by themselves unless the visitor asked for less motion or paused them.
  const [playing, setPlaying] = useState(() => !calm());
  const sinkTimer = useRef(0);

  const turnTo = (index: number) => {
    const target = (index + SPREADS.length) % SPREADS.length;
    if (turningTo !== null || sinking || target === spread) return;
    // With less motion the spread simply changes.
    if (calm()) return setSpread(target);
    // The product lies back down first, then the page turns.
    setSinking(true);
    sinkTimer.current = window.setTimeout(() => {
      setSinking(false);
      setTurningTo(target);
    }, SINK_MS);
  };

  const landed = () => {
    if (turningTo !== null) setSpread(turningTo);
    setTurningTo(null);
  };

  useEffect(() => () => window.clearTimeout(sinkTimer.current), []);

  useEffect(() => {
    if (!playing || turningTo !== null || sinking) return;
    // A hidden tab waits, so the visitor returns to the page they left.
    const timer = window.setTimeout(() => !document.hidden && turnTo(spread + 1), SPREAD_MS);
    return () => window.clearTimeout(timer);
    // turnTo reads only the state listed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, spread, turningTo, sinking]);

  const current = SPREADS[spread];
  const next = turningTo === null ? null : SPREADS[turningTo];

  return (
    <div className="book-stage">
      <div className="book">
        <div className="book-page text"><TextPage product={current} /></div>
        {/* Under the turning leaf lies the next spread's photo page. */}
        <div className="book-page photo"><PhotoPage product={next ?? current} /></div>
        {next ? (
          <div className="book-leaf" onAnimationEnd={landed}>
            <div className="book-page photo front"><PhotoPage product={current} /></div>
            <div className="book-page text back"><TextPage product={next} /></div>
          </div>
        ) : <PopOut product={current} sinking={sinking} key={current.id} />}
      </div>
      <div className="book-controls">
        <button type="button" className="round" onClick={() => turnTo(spread - 1)} aria-label={t.bookPrev}>{lang === "he" ? "›" : "‹"}</button>
        <span>{(turningTo ?? spread) + 1} / {SPREADS.length}</span>
        <button type="button" className="round" onClick={() => turnTo(spread + 1)} aria-label={t.bookNext}>{lang === "he" ? "‹" : "›"}</button>
        <button type="button" className="round" onClick={() => setPlaying(!playing)} aria-label={playing ? t.reelPause : t.reelPlay}>{playing ? "❚❚" : "▶"}</button>
      </div>
    </div>
  );
}
