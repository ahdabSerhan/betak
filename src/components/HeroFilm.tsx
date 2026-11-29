import { useEffect, useState, type CSSProperties } from "react";
import { CATEGORIES, isOnSale, PRODUCTS, type Product } from "../data/catalog";
import { asset } from "../lib/asset";
import { money } from "../lib/format";
import { calm, smallScreen } from "../lib/motion";
import { href, productHref } from "../lib/routes";
import { useShop } from "../state/ShopContext";

// One room photo. `spot` is where its Betak product sits, in percent of the photo. Wide photos fill the header;
// the square catalog photos are too small for that, so they show sharp inside a frame over a blurred copy.
interface Room {
  image: string;
  ratio: number;
  spot: [x: number, y: number];
  product: Product;
}

const wide = (file: string, height: number, id: number, spot: Room["spot"]): Room =>
  ({ image: asset(`img/${file}.webp`), ratio: 1600 / height, spot, product: PRODUCTS.find((item) => item.id === id)! });

const framed = (id: number, spot: Room["spot"]): Room => {
  const product = PRODUCTS.find((item) => item.id === id)!;
  return { image: product.image, ratio: 1, spot, product };
};

const ROOMS: Room[] = [
  wide("hero1", 625, 1682, [53, 60]),
  framed(1789, [48, 64]),
  wide("hero2", 583, 1686, [38, 50]),
  framed(1805, [50, 62]),
  framed(1715, [45, 66]),
  framed(1672, [42, 62]),
];

// How long each room stays before the next one fades in.
const ROOM_MS = 6500;

// The card that opens from a room's dot: photo, name, price and add to cart.
function SpotCard({ product, onClose }: { product: Product; onClose: () => void }) {
  const { t, nameOf, addToCart, openCart } = useShop();

  const addAndShowCart = () => {
    addToCart(product.id);
    openCart();
  };

  return (
    <div className="film-card">
      <a href={productHref(product)} tabIndex={-1} aria-hidden="true"><img src={product.image} alt="" /></a>
      <div>
        <a className="film-card-name" href={productHref(product)}>{nameOf(product)}</a>
        <div className="row price">
          <span className="now">{money(product.price)}</span>
          {isOnSale(product) && <span className="was">{money(product.listPrice)}</span>}
        </div>
        <button className="btn" onClick={addAndShowCart}>{t.add}</button>
      </div>
      <button className="film-card-close" onClick={onClose} aria-label={t.close}>×</button>
    </div>
  );
}

// The home header as a slow film: wide room photos that zoom gently and fade into each other, each with a
// gold dot on the Betak product that opens its price and add-to-cart card.
export function HeroFilm() {
  const { t, lang, nameOf } = useShop();
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(() => !calm());
  const [held, setHeld] = useState(false);
  // Wide screens show the product card straight away; phones wait for a tap so the photo stays clear.
  const [cardOpen, setCardOpen] = useState(() => !smallScreen());
  const room = ROOMS[current];
  // The small line above the headline names the collection the current photo comes from.
  const collection = CATEGORIES.find((category) => category.id === room.product.category)!;

  const show = (index: number) => {
    setCurrent(index);
    setCardOpen(!smallScreen());
  };

  // Moves to the next room, unless the visitor paused the film or is pointing at it.
  useEffect(() => {
    if (!playing || held) return;
    const timer = window.setTimeout(() => show((current + 1) % ROOMS.length), ROOM_MS);
    return () => window.clearTimeout(timer);
  }, [current, playing, held]);

  return (
    <section
      className="film"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      onKeyDown={(event) => event.key === "Escape" && setCardOpen(false)}
    >
      {ROOMS.map((item, index) => (
        <div
          key={item.image}
          className={["film-room", item.ratio === 1 && "framed", index === current && "on"].filter(Boolean).join(" ")}
          aria-hidden={index !== current}
        >
          {item.ratio === 1 && <img className="film-blur" src={item.image} alt="" loading="lazy" />}
          {/* The stage keeps the photo's shape, so a dot placed in percent stays on its product at any screen size. */}
          <div className="film-stage" style={{ "--ratio": item.ratio, "--x": item.spot[0] / 100, "--y": item.spot[1] / 100 } as CSSProperties}>
            <img src={item.image} alt={nameOf(item.product)} loading={index === 0 ? "eager" : "lazy"} />
            <button
              className="film-dot"
              onClick={() => setCardOpen(!cardOpen)}
              aria-expanded={index === current && cardOpen}
              aria-label={`${t.filmShow}: ${nameOf(item.product)}`}
            />
          </div>
        </div>
      ))}
      <div className="film-shade" />

      <div className="film-copy">
        <span className="eyebrow">✦ {collection[lang]}</span>
        <h1>{t.filmTitle}</h1>
        <p>{t.filmText}</p>
        <div className="hero-actions">
          <a className="btn gold" href={href("sofas")}>{t.shopSofas}</a>
          <a className="btn light" href={href("designer")}>✦ {t.tryDesigner}</a>
        </div>
      </div>

      {cardOpen && <SpotCard product={room.product} onClose={() => setCardOpen(false)} />}

      <div className="film-bars">
        <button className="film-pause" onClick={() => setPlaying(!playing)} aria-label={playing ? t.filmPause : t.filmPlay}>
          {playing ? "❚❚" : "▶"}
        </button>
        {ROOMS.map((item, index) => (
          <button
            key={item.image}
            className={index === current && playing && !held ? "film-bar on running" : index === current ? "film-bar on" : "film-bar"}
            onClick={() => show(index)}
            aria-current={index === current}
            aria-label={`${t.filmRoom} ${index + 1} / ${ROOMS.length}`}
          />
        ))}
      </div>
    </section>
  );
}
