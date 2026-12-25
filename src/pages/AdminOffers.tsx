import { useEffect, useState, type FormEvent } from "react";
import { Configurator } from "../components/Configurator";
import { CATEGORIES, productById, productsIn, type Product } from "../data/catalog";
import { describeDesign, designRows, isMattress, MATTRESS_SIZES, mattressSize, rulesFor, sizeExtra, sizeLabel, standardDesign, withWidth, type Design } from "../lib/custom";
import { money } from "../lib/format";
import { createOffer, listOffers, offerLink, removeOffer, type AdminOffer, type OfferLine } from "../lib/offers";
import { TEXT } from "../i18n/text";
import { useShop } from "../state/ShopContext";

// The design of a product as words and rows in both languages, and the catalog price with the chosen size.
function lineFor(product: Product, design: Design | null, mattress: string): Omit<OfferLine, "quantity" | "price"> {
  const rules = rulesFor(product);
  const base = { productId: product.id, name: product.name.he, nameEn: product.name.en, sku: product.sku ?? "" };
  if (isMattress(product)) {
    const { size, extra } = mattressSize(mattress);
    const words = (lang: "he" | "en") => `${TEXT[lang].mattressSize}: ${sizeLabel(size)} ${TEXT[lang].cm}`;
    return { ...base, design: words("he"), designEn: words("en"), specs: [[TEXT.he.mattressSize, `${sizeLabel(size)} ${TEXT.he.cm}`]], listPrice: product.price + extra };
  }
  if (!rules || !design) return { ...base, design: "", designEn: "", specs: [], listPrice: product.price };
  return {
    ...base,
    design: describeDesign(design, rules, TEXT.he, "he"),
    designEn: describeDesign(design, rules, TEXT.en, "en"),
    specs: designRows(product, design, rules, TEXT.he, "he"),
    listPrice: product.price + sizeExtra(rules, design),
  };
}

// The store puts together a ready-made cart (products, sizes, fabric, firmness and an agreed price)
// and gets a link that fills the customer's cart with it.
export function AdminOffers({ token }: { token: string }) {
  const { t, lang } = useShop();
  const o = t.admin.offers;
  const [offers, setOffers] = useState<AdminOffer[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [productId, setProductId] = useState(0);
  const [design, setDesign] = useState<Design | null>(null);
  const [mattress, setMattress] = useState(MATTRESS_SIZES[0].size);
  const [quantity, setQuantity] = useState(1);
  const [lines, setLines] = useState<OfferLine[]>([]);
  const [label, setLabel] = useState("");
  const [note, setNote] = useState("");
  // Delivery and assembly charged now with the order; 0 keeps the usual cash-to-carrier note.
  const [delivery, setDelivery] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<AdminOffer | null>(null);

  const product = productId ? productById(productId) : undefined;
  const rules = product ? rulesFor(product) : null;
  const total = lines.reduce((sum, line) => sum + line.price * line.quantity, 0) + delivery;
  const listTotal = lines.reduce((sum, line) => sum + line.listPrice * line.quantity, 0) + delivery;

  const load = () => listOffers(token).then((found) => {
    setOffers(found ?? []);
    setFailed(found === null);
  });
  useEffect(() => { load(); }, [token]);

  // A new product starts as the store usually makes it.
  const choose = (id: number) => {
    setProductId(id);
    const picked = productById(id);
    const pickedRules = picked && rulesFor(picked);
    setDesign(picked && pickedRules ? standardDesign(picked, pickedRules) : null);
    setMattress(MATTRESS_SIZES[0].size);
    setQuantity(1);
    setNotice("");
  };

  // Any whole length the product can be made in; an empty box keeps the current one.
  const setExactLength = (input: HTMLInputElement) => {
    if (!rules || !design) return;
    const typed = Math.round(Number(input.value)) || design.width;
    const width = Math.min(rules.width.max, Math.max(rules.width.min, typed));
    input.value = String(width);
    setDesign(withWidth(design, rules, width));
  };

  const addLine = () => {
    if (!product) return;
    // Like on the site, a piece with a fabric choice needs its fabric.
    if (rules && !design?.colorCode) return setNotice(t.fabricRequired);
    const line = lineFor(product, design, mattress);
    setLines([...lines, { ...line, quantity, price: line.listPrice }]);
    setProductId(0);
    setDesign(null);
    setNotice(o.added(product.name[lang]));
  };

  const setPrice = (index: number, price: number) => setLines(lines.map((line, at) => (at === index ? { ...line, price: Math.max(0, Math.round(price || 0)) } : line)));

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (lines.length === 0) return setNotice(o.empty);
    setBusy(true);
    const offer = await createOffer(token, { label, note, lines, delivery });
    setBusy(false);
    if (!offer) return setNotice(o.saveFailed);
    setCreated(offer);
    setLines([]);
    setLabel("");
    setNote("");
    setDelivery(0);
    setNotice("");
    load();
  };

  const copy = async (id: string) => {
    await navigator.clipboard?.writeText(offerLink(id)).catch(() => undefined);
    setNotice(o.copied);
  };

  // Starts a new cart from a saved one, to change a price or the delivery; the saved link stays as it was.
  const copyToNew = (offer: AdminOffer) => {
    setLines(offer.lines.map((line) => ({ ...line })));
    setLabel(offer.label);
    setNote(offer.note);
    setDelivery(offer.delivery ?? 0);
    setCreated(null);
    setNotice(o.copiedToNew);
    window.scrollTo({ top: 0 });
  };

  const remove = async (offer: AdminOffer) => {
    if (await removeOffer(token, offer.id)) setOffers((current) => current?.filter((item) => item.id !== offer.id) ?? null);
    else setNotice(o.removeFailed);
  };

  return (
    <div className="admin-offers">
      <p className="muted">{o.intro}</p>

      {created && (
        <div className="offer-created" role="status">
          <b>{o.ready(money(created.total))}</b>
          <input readOnly value={offerLink(created.id)} dir="ltr" aria-label={o.link} onFocus={(event) => event.target.select()} />
          <div className="order-actions">
            <button type="button" className="btn small" onClick={() => copy(created.id)}>{o.copy}</button>
            <a className="btn ghost small" href={`https://wa.me/?text=${encodeURIComponent(offerLink(created.id))}`} target="_blank" rel="noopener">{o.whatsapp}</a>
            <a className="btn ghost small" href={offerLink(created.id)} target="_blank" rel="noopener">{o.open}</a>
          </div>
        </div>
      )}

      {/* The product picker sits outside the form: the configurator's buttons must not send it. */}
      <div className="product-form">
        <h2>{o.new}</h2>
        <fieldset className="product-photos">
          <legend>{o.addProduct}</legend>
          <label>
            {o.product}
            <select value={productId} onChange={(event) => choose(Number(event.target.value))}>
              <option value={0}>{o.choose}</option>
              {CATEGORIES.map((category) => (
                <optgroup label={category[lang]} key={category.id}>
                  {productsIn(category.id).map((item) => <option value={item.id} key={item.id}>{item.name[lang]}{item.sku ? ` (${item.sku})` : ""} · {money(item.price)}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
          {product && rules && design && (
            <Configurator product={product} design={design} rules={rules} onChange={setDesign} onReset={() => setDesign(standardDesign(product, rules))} key={product.id} />
          )}
          {/* The slider moves in 10 cm steps; an agreed length between them (e.g. 265) is typed here. */}
          {product && rules && design && rules.priceBase.width && (
            <label>
              {o.exactLength}
              <input type="number" min={rules.width.min} max={rules.width.max} defaultValue={design.width} onBlur={(event) => setExactLength(event.target)} key={`${product.id}-${design.width}`} />
            </label>
          )}
          {product && isMattress(product) && (
            <label>
              {t.mattressSize}
              <select value={mattress} onChange={(event) => setMattress(event.target.value)}>
                {MATTRESS_SIZES.map(({ size, extra }) => <option value={size} key={size}>{sizeLabel(size)}{extra ? ` (+${money(extra)})` : ""}</option>)}
              </select>
            </label>
          )}
          {product && (
            <div className="offer-add">
              <label>{o.quantity} <input type="number" min="1" max="99" value={quantity} onChange={(event) => setQuantity(Math.max(1, Number(event.target.value) || 1))} /></label>
              <span>{o.listPrice}: <b>{money(lineFor(product, design, mattress).listPrice)}</b></span>
              <button type="button" className="btn" onClick={addLine}>{o.add}</button>
            </div>
          )}
          <p className="admin-products-notice" role="status">{notice}</p>
        </fieldset>
      </div>

      <form className="product-form" onSubmit={save}>

        {lines.length > 0 && (
          <fieldset className="product-photos">
            <legend>{o.lines}</legend>
            <ul className="offer-lines">
              {lines.map((line, index) => (
                <li key={index}>
                  <div>
                    <b>{lang === "en" ? line.nameEn : line.name}{line.quantity > 1 && ` ×${line.quantity}`}</b>
                    {line.design && <small className="muted">{lang === "en" ? line.designEn : line.design}</small>}
                    <small className="muted">{o.listPrice}: {money(line.listPrice)}</small>
                  </div>
                  <label>{o.price} <input type="number" min="0" value={line.price} onChange={(event) => setPrice(index, Number(event.target.value))} /></label>
                  <button type="button" className="btn ghost small" onClick={() => setLines(lines.filter((_, at) => at !== index))} aria-label={o.remove(line.name)}>✕</button>
                </li>
              ))}
            </ul>
            <label>{o.delivery} <input type="number" min="0" value={delivery} onChange={(event) => setDelivery(Math.max(0, Math.round(Number(event.target.value) || 0)))} /></label>
            <small className="muted">{o.deliveryNote}</small>
            <p><b>{o.total}: {money(total)}</b>{listTotal > total && <span className="muted"> · {o.below(money(listTotal - total))}</span>}</p>
            <small className="muted">{delivery ? o.noSaleDelivery : o.noSale}</small>
          </fieldset>
        )}

        <div className="product-form-grid">
          <label>{o.label} <input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={80} /></label>
          <label>{o.note} <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} /></label>
        </div>
        <footer>
          <button className="btn" disabled={busy || lines.length === 0}>{busy ? o.saving : o.save}</button>
        </footer>
      </form>

      <h2>{o.list}</h2>
      {offers === null && <p className="muted">{t.admin.messagesLoading}</p>}
      {failed && <p className="muted">{t.admin.error}</p>}
      {offers?.length === 0 && !failed && <p className="muted">{o.none}</p>}
      {offers && offers.length > 0 && (
        <ul className="admin-products-list offer-list">
          {offers.map((offer) => (
            <li key={offer.id}>
              <div>
                <b>{offer.label || o.untitled}</b>
                <small className="muted">{new Date(offer.createdAt).toLocaleString(lang === "he" ? "he-IL" : "en-GB", { dateStyle: "short", timeStyle: "short" })}</small>
                <small>{offer.lines.map((line) => `${lang === "en" ? line.nameEn || line.name : line.name}${line.quantity > 1 ? ` ×${line.quantity}` : ""}`).join(", ")}</small>
                {offer.delivery > 0 && <small>{t.offer.delivery}: {money(offer.delivery)}</small>}
                {offer.note && <small className="muted">{offer.note}</small>}
              </div>
              <b className="price">{money(offer.total)}</b>
              <div className="order-actions">
                <button type="button" className="btn small" onClick={() => copy(offer.id)}>{o.copy}</button>
                <a className="btn ghost small" href={offerLink(offer.id)} target="_blank" rel="noopener">{o.open}</a>
                <button type="button" className="btn ghost small" onClick={() => copyToNew(offer)}>{o.copyToNew}</button>
                <button type="button" className="btn ghost small" onClick={() => remove(offer)} aria-label={o.remove(offer.label || o.untitled)}>{t.admin.remove.open}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
