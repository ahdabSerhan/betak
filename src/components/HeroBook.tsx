import { useEffect, useState } from "react";
import { CATEGORIES, isOnSale, PRODUCTS, type Product } from "../data/catalog";
import { detailsOf } from "../data/details";
import { asset } from "../lib/asset";
import { money } from "../lib/format";
import { calm } from "../lib/motion";
import { productHref } from "../lib/routes";
import { useShop } from "../state/ShopContext";

// The catalogue shows the store's picks, one product to a spread.
const SPREADS = PRODUCTS.filter((product) => product.featured).slice(0, 8);
const SPREAD_MS = 4600;
// Close-up photos under the product's text, like the detail shots in a printed catalogue.
const DETAIL_SHOTS = 3;

// The text page of a spread: the collection, the product's name, a few words about it, its price and detail photos.
function TextPage({ product }: { product: Product }) {
  const { t, lang, nameOf } = useShop();
  const details = detailsOf(product, lang);
  const collection = CATEGORIES.find((category) => category.id === product.category)![lang];
  return (
    <div className="book-text">
      <img className="book-logo" src={asset("img/logo.webp")} alt="" />
      <span className="book-collection">{collection}</span>
      <h2>{nameOf(product)}</h2>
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

// The photo page of a spread: the product's photo to the edges of the paper, leading to its page.
function PhotoPage({ product }: { product: Product }) {
  const { nameOf } = useShop();
  return (
    <a className="book-photo" href={productHref(product)} aria-label={nameOf(product)}>
      <img src={product.image} alt="" />
    </a>
  );
}

// The home page header's centrepiece: an open catalogue lying on a table, whose pages turn by themselves.
// A turning leaf carries this spread's photo on its front and the next spread's text on its back.
export function HeroBook() {
  const { t, lang } = useShop();
  const [spread, setSpread] = useState(0);
  // The spread the leaf is turning to, or null while the book lies open.
  const [turningTo, setTurningTo] = useState<number | null>(null);
  // The pages turn by themselves unless the visitor asked for less motion or paused them.
  const [playing, setPlaying] = useState(() => !calm());

  const turnTo = (index: number) => {
    const target = (index + SPREADS.length) % SPREADS.length;
    if (turningTo !== null || target === spread) return;
    // With less motion the spread simply changes.
    if (calm()) setSpread(target);
    else setTurningTo(target);
  };

  const landed = () => {
    if (turningTo !== null) setSpread(turningTo);
    setTurningTo(null);
  };

  useEffect(() => {
    if (!playing || turningTo !== null) return;
    // A hidden tab waits, so the visitor returns to the page they left.
    const timer = window.setTimeout(() => !document.hidden && setTurningTo((spread + 1) % SPREADS.length), SPREAD_MS);
    return () => window.clearTimeout(timer);
  }, [playing, spread, turningTo]);

  const current = SPREADS[spread];
  const next = turningTo === null ? null : SPREADS[turningTo];

  return (
    <div className="book-stage">
      <div className="book">
        <div className="book-page text"><TextPage product={current} /></div>
        {/* Under the turning leaf lies the next spread's photo. */}
        <div className="book-page photo"><PhotoPage product={next ?? current} /></div>
        {next && (
          <div className="book-leaf" onAnimationEnd={landed}>
            <div className="book-page photo front"><PhotoPage product={current} /></div>
            <div className="book-page text back"><TextPage product={next} /></div>
          </div>
        )}
      </div>
      <div className="book-controls">
        <button type="button" className="round" onClick={() => turnTo(spread - 1)} aria-label={t.bookPrev}>{lang === "he" ? "›" : "‹"}</button>
        <span aria-live="off">{(turningTo ?? spread) + 1} / {SPREADS.length}</span>
        <button type="button" className="round" onClick={() => turnTo(spread + 1)} aria-label={t.bookNext}>{lang === "he" ? "‹" : "›"}</button>
        <button type="button" className="round" onClick={() => setPlaying(!playing)} aria-label={playing ? t.reelPause : t.reelPlay}>{playing ? "❚❚" : "▶"}</button>
      </div>
    </div>
  );
}
