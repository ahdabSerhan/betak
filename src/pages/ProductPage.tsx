import { pieceAlone } from "../lib/designer";
import { trackViewItem } from "../lib/analytics";
import { countStep } from "../lib/visits";
import { lazy, Suspense, useState, type PointerEvent, useEffect } from "react";
import { Configurator, DesignSummary } from "../components/Configurator";
import { DesignDrawing } from "../components/DesignDrawing";
import { discountPercent, ProductCard } from "../components/ProductCard";
import { CATEGORIES, isOnSale, PRODUCTS, productsIn, type Product } from "../data/catalog";
import { detailsOf, POLICIES } from "../data/details";
import { modelOf } from "../data/models";
import { GOOGLE_REVIEWS_URL } from "../data/reviewLinks";
import { MATTRESS_SIZES, fabricText, isMattress, isSofaBed, ottomanExtra, rulesFor, storageExtra, sizeLabel, type Design, type DesignRules } from "../lib/custom";
import { money, phoneLink, whatsappLink } from "../lib/format";
import { STORE } from "../data/store";
import { useShop } from "../state/ShopContext";
import { href } from "../lib/routes";

const RELATED_COUNT = 4;

// three.js is heavy, so the 3D viewer loads only when a visitor opens it.
const Model3D = lazy(() => import("../components/Model3D"));

type View = "photos" | "design" | "model";

// Same model name in other categories, e.g. the Camila sofa, armchair and bed.
const sameCollection = (product: Product) => PRODUCTS.filter((other) => other.model && other.model === product.model && other.id !== product.id);

const sameCategory = (product: Product) => productsIn(product.category).filter((other) => other.id !== product.id && other.model !== product.model).slice(0, RELATED_COUNT);

// Main photo with thumbnails; moving the pointer over the photo zooms into that spot.
function Gallery({ photos: allPhotos, title, badge }: { photos: string[]; title: string; badge: string | null }) {
  const [active, setActive] = useState(0);
  // A photo the store's server no longer has is left out.
  const [missing, setMissing] = useState<string[]>([]);
  const photos = allPhotos.filter((photo) => !missing.includes(photo));
  const shown = photos[Math.min(active, photos.length - 1)];
  const [origin, setOrigin] = useState<string | null>(null);

  const zoomAt = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    const box = event.currentTarget.getBoundingClientRect();
    setOrigin(`${((event.clientX - box.left) / box.width) * 100}% ${((event.clientY - box.top) / box.height) * 100}%`);
  };

  return (
    <div className="gallery">
      <div className={origin ? "gallery-main zoomed" : "gallery-main"} onPointerMove={zoomAt} onPointerLeave={() => setOrigin(null)}>
        {badge && <span className="badge sale">{badge}</span>}
        <img src={shown} alt={title} style={{ transformOrigin: origin ?? "center" }} key={shown} />
        {photos.length > 1 && <span className="gallery-count">{active + 1} / {photos.length}</span>}
      </div>
      {photos.length > 1 && (
        <div className="gallery-thumbs">
          {photos.map((photo, index) => (
            <button aria-pressed={index === active} aria-label={`${title} ${index + 1}`} onClick={() => setActive(index)} key={photo}>
              <img src={photo} alt="" loading="lazy" onError={() => setMissing((gone) => [...gone, photo])} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// The visitor's own version of the piece: a measured drawing in the chosen fabric.
function DesignSheet({ design, rules, summary }: { design: Design; rules: DesignRules; summary: string }) {
  const { t, lang } = useShop();
  return (
    <div className="design-sheet">
      <DesignDrawing design={design} rules={rules} />
      <div className="design-fabric">
        <b>{fabricText(design, t, lang) ?? `${t.fabricLabel}: ${t.colorCodeMissing}`}</b>
        <span className="muted">{summary}</span>
      </div>
    </div>
  );
}

// What customers wrote about the product, as on the store's site.
function ProductRow({ title, products }: { title: string; products: Product[] }) {
  if (products.length === 0) return null;
  return (
    <section className="block flush-top">
      <div className="section-head"><h2>{title}</h2></div>
      <div className="grid flush">{products.map((item) => <ProductCard product={item} key={item.id} />)}</div>
    </section>
  );
}

// Text longer than this is folded to its opening lines until the visitor asks for the rest.
const SHORT_DESCRIPTION = 160;

// The product description, folded to its first paragraph with a button that opens the full text.
function Description({ paragraphs }: { paragraphs: string[] }) {
  const { t } = useShop();
  const [open, setOpen] = useState(false);
  const foldable = paragraphs.length > 1 || paragraphs[0].length > SHORT_DESCRIPTION;
  const shown = open || !foldable ? paragraphs : paragraphs.slice(0, 1);

  return (
    <div className="description">
      <div id="product-description" className={foldable && !open ? "folded" : undefined}>
        {shown.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      </div>
      {foldable && (
        <button type="button" className="link-button" aria-expanded={open} aria-controls="product-description" onClick={() => setOpen(!open)}>
          {open ? t.descLess : t.descMore}
        </button>
      )}
    </div>
  );
}

export function ProductPage({ product }: { product: Product }) {
  // Each product opened is counted as a product view.
  useEffect(() => trackViewItem({ item_id: String(product.id), item_name: product.name.he, item_category: product.category, price: product.price, quantity: 1 }), [product]);
  const { t, lang, nameOf, addToCart, openCart, showInRoom, isSaved, toggleSaved, setDesign, designNote, designOf, needsFabric, mattressOf, setMattress, extraOf, priceOf } = useShop();
  const [quantity, setQuantity] = useState(1);
  const [view, setView] = useState<View>("photos");
  // Counts presses of "add to cart" without a fabric; each one opens the fabric step again.
  const [fabricAsked, setFabricAsked] = useState(0);
  const missingFabric = needsFabric(product);
  const model = modelOf(product.id);
  const rules = rulesFor(product);
  const design = designOf(product);
  // A larger size than the listed one costs more.
  const extra = extraOf(product);
  // The part of it that pays for an added ottoman, noted on its own.
  const ottoman = rules && design ? ottomanExtra(rules, design) : 0;
  // And the part that pays for a bedding box.
  const storage = rules && design ? storageExtra(rules, design) : 0;
  const price = priceOf(product);
  const summary = designNote(product);
  const category = CATEGORIES.find((item) => item.id === product.category)!;
  const details = detailsOf(product, lang);
  const title = nameOf(product);
  const saved = isSaved(product.id);
  const question = `${t.waAsk} ${title}${product.sku ? ` (${product.sku})` : ""}${summary ? `\n${t.waDesign} ${summary}` : ""}`;

  // Every change is saved for the cart and shown at once in the drawing.
  const changeDesign = (next: Design) => {
    setDesign(product.id, next);
    setView("design");
  };

  const addAndShowCart = () => {
    if (missingFabric) {
      // Counted so the store sees how many visitors meet the fabric requirement.
      countStep("fabric-missing");
      return setFabricAsked(fabricAsked + 1);
    }
    addToCart(product.id, quantity);
    openCart();
  };

  const buyRow = (
    <div className="buy">
      <div className="qty" aria-label={t.quantity}>
        <button onClick={() => setQuantity(Math.max(1, quantity - 1))} aria-label="-">−</button>
        <span>{quantity}</span>
        <button onClick={() => setQuantity(quantity + 1)} aria-label="+">+</button>
      </div>
      <button className="btn grow" onClick={addAndShowCart}>{t.add} · {money(price * quantity)}</button>
      <button className="round light" onClick={() => toggleSaved(product.id)} aria-pressed={saved} aria-label={saved ? t.unsave : t.save}>{saved ? "♥" : "♡"}</button>
    </div>
  );
  // Shown after a press of "add to cart" while the fabric is still missing.
  const fabricAlert = <p className="fabric-required" role="alert">{fabricAsked > 0 && missingFabric ? t.fabricRequired : ""}</p>;

  return (
    <div className="wrap">
      <p className="crumbs">
        <a href={href("home")}>{t.crumbsHome}</a> / <a href={href(category.id)}>{category[lang]}</a> / {title}
      </p>

      <div className="product">
        <div className="product-view">
          {((rules && design) || model) && (
            <div className="view-tabs" role="tablist">
              <button role="tab" aria-selected={view === "photos"} onClick={() => setView("photos")}>{t.tabPhotos}</button>
              {model && <button role="tab" aria-selected={view === "model"} onClick={() => setView("model")}>◈ {t.tabModel}</button>}
              {rules && design && <button role="tab" aria-selected={view === "design"} onClick={() => setView("design")}>✦ {t.tabDesign}</button>}
            </div>
          )}
          {view === "design" && rules && design && <DesignSheet design={design} rules={rules} summary={`${design.width} × ${design.depth} ${t.cm}`} />}
          {view === "model" && model && (
            <div className="model-sheet">
              <Suspense fallback={null}><Model3D src={model} label={title} /></Suspense>
              <small className="muted">{t.modelHint}</small>
            </div>
          )}
          {view === "photos" && <Gallery photos={details.photos} title={title} badge={isOnSale(product) ? `-${discountPercent(product)}%` : null} key={product.id} />}
          {/* Under the photos: what was chosen, then what every buyer wants to know. */}
          {rules && design && <DesignSummary product={product} design={design} rules={rules} />}
          <ul className="trust">{t.points.map((point) => <li key={point}>{point}</li>)}</ul>

          <div className="accordion">
            <details>
              <summary>{t.deliveryTitle}</summary>
              <ul>{POLICIES[lang].delivery.map((note) => <li key={note}>{note}</li>)}</ul>
            </details>
            {POLICIES[lang].questions.map(([ask, answer]) => (
              <details key={ask}>
                <summary>{ask}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </div>

        <div className="product-info stack">
          <a className="eyebrow ink" href={href(category.id)}>{category[lang]}</a>
          <h1>{title}</h1>
          <div className="row price">
            <span className="now xl">{money(price)}</span>
            {isOnSale(product) && <span className="was">{money(product.listPrice + extra)}</span>}
            {product.sku && <span className="muted sku">{t.sku}: {product.sku}</span>}
            <a className="review-link" href={GOOGLE_REVIEWS_URL} target="_blank" rel="noopener">{t.reviewGoogle}</a>
          </div>
          {extra - ottoman - storage > 0 && <small className="muted">{t.sizeExtraNote(money(extra - ottoman - storage))}</small>}
          {ottoman > 0 && <small className="muted">{t.ottomanNote(money(ottoman))}</small>}
          {storage > 0 && <small className="muted">{t.storageNote(money(storage))}</small>}

          {details.paragraphs.length > 0 ? <Description paragraphs={details.paragraphs} key={`${product.id}-${lang}`} /> : <p className="muted">{t.intro}</p>}

          {details.specs.length > 0 && (
            <ul className="specs" aria-label={t.sizesTitle}>
              {details.specs.map((spec) => <li key={spec}>{spec}</li>)}
            </ul>
          )}

          {/* Mattresses come in a few sizes; a bigger one adds its price. */}
          {isMattress(product) && (
            <fieldset className="mattress-sizes">
              <legend>{t.mattressSizes}</legend>
              <div className="chips">
                {MATTRESS_SIZES.map(({ size, extra: sizeExtra }) => (
                  <button type="button" className="chip" aria-pressed={mattressOf(product) === size} onClick={() => setMattress(product.id, size)} key={size}>
                    <span dir="ltr">{sizeLabel(size)}</span>{sizeExtra > 0 && <small> · <bdi dir="ltr">+{money(sizeExtra)}</bdi></small>}
                  </button>
                ))}
              </div>
              <small className="muted">{t.mattressOther}</small>
            </fieldset>
          )}

          {rules && design && (
            <Configurator product={product} design={design} rules={rules} onChange={changeDesign} onReset={() => { setDesign(product.id, null); setView("photos"); }} fabricAsked={fabricAsked} key={product.id} />
          )}

          {/* Sofa beds have no designer: changes are agreed with the store. */}
          {isSofaBed(product) && (
            <p className="custom-contact">
              {t.sofaBedChanges} <a href={whatsappLink(question)} target="_blank" rel="noopener">{t.sofaBedWhatsapp}</a> {t.sofaBedOr} <a href={phoneLink} dir="ltr">{STORE.phone}</a>
            </p>
          )}

          {buyRow}
          {fabricAlert}
          <div className="buy">
            <a className="btn wa grow" href={whatsappLink(question)} target="_blank" rel="noopener">{t.ask}</a>
            <button type="button" className="btn ghost grow" onClick={() => showInRoom(pieceAlone(product), product)}>✦ {t.seeInRoom}</button>
          </div>
        </div>
      </div>

      <ProductRow title={t.collectionOf(product.model)} products={sameCollection(product)} />
      <ProductRow title={t.alsoLike} products={sameCategory(product)} />

      <div className="buy-bar">
        <div><b>{title}</b><span className="price">{money(price)}</span></div>
        <button className="btn gold" onClick={addAndShowCart}>{t.add}</button>
      </div>
    </div>
  );
}
