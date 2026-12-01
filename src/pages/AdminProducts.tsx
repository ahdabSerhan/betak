import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import type { CategoryId, ProductType } from "../data/catalog";
import { money } from "../lib/format";
import type { Lang } from "../i18n/text";
import { draftProduct, importProducts, listProducts, saveProduct, uploadPhoto, type AdminCatalog, type AdminProduct, type ProductDraft } from "../lib/products";
import { canListen, listen } from "../lib/voice";
import { useShop } from "../state/ShopContext";

// The most photos one product holds: the main photo and ten more, as Google's feed accepts.
const MAX_PHOTOS = 11;

const EMPTY: ProductDraft = {
  category: "sofas", type: "corner", he: "", en: "", listPrice: 0, salePrice: 0, sku: "",
  featured: false, hidden: false, photos: [], description: { he: [], en: [] }, specs: { he: [], en: [] },
};

// Text boxes hold one paragraph or one spec per line.
const toLines = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);

// A microphone beside a text box: the store says the text and it is added to what is already written.
function Dictate({ lang, label, onText }: { lang: Lang; label: string; onText: (text: string) => void }) {
  const { t } = useShop();
  const [listening, setListening] = useState(false);
  const stop = useRef<() => void>(() => undefined);

  // The microphone is let go when the form closes.
  useEffect(() => () => stop.current(), []);
  if (!canListen()) return null;

  const toggle = () => {
    if (listening) return stop.current();
    setListening(true);
    stop.current = listen(lang, (text, final) => final && onText(text), () => setListening(false));
  };

  return (
    <button type="button" className={listening ? "dictate on" : "dictate"} onClick={toggle} aria-pressed={listening} aria-label={`${listening ? t.agentMicStop : t.admin.products.dictate}: ${label}`} title={listening ? t.agentMicStop : t.admin.products.dictate}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1a7 7 0 0 0 6-6.9h-2Z" /></svg>
      {listening && <span>{t.agentListening}</span>}
    </button>
  );
}

// The form for one product: its names, prices, texts and photos.
function ProductForm({ token, catalog, start, onSaved, onClose }: { token: string; catalog: AdminCatalog; start: ProductDraft; onSaved: (product: AdminProduct) => void; onClose: () => void }) {
  const { t, lang } = useShop();
  const p = t.admin.products;
  const [draft, setDraft] = useState(start);
  // The long texts are edited as plain text and split into lines when saving.
  const [texts, setTexts] = useState({ descriptionHe: start.description.he.join("\n"), descriptionEn: start.description.en.join("\n"), specsHe: start.specs.he.join("\n"), specsEn: start.specs.en.join("\n") });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // What the store tells the AI about the product, typed or spoken.
  const [notes, setNotes] = useState("");
  const [aiMessage, setAiMessage] = useState("");

  const set = <Key extends keyof ProductDraft>(key: Key, value: ProductDraft[Key]) => setDraft((current) => ({ ...current, [key]: value }));
  const text = (key: keyof typeof texts) => ({ value: texts[key], onChange: (event: ChangeEvent<HTMLTextAreaElement>) => setTexts({ ...texts, [key]: event.target.value }) });

  // Each picked photo is shrunk and uploaded, then added after the photos already there.
  const addPhotos = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = [...(event.target.files ?? [])].slice(0, MAX_PHOTOS - draft.photos.length);
    event.target.value = "";
    setBusy(true);
    setMessage(p.uploading);
    const paths = (await Promise.all(files.map((file) => uploadPhoto(token, file)))).filter((path): path is string => Boolean(path));
    setDraft((current) => ({ ...current, photos: [...current.photos, ...paths] }));
    setBusy(false);
    setMessage(paths.length < files.length ? p.uploadFailed : "");
  };

  // Adds dictated text to a text box, on a new line when the box already has text.
  const say = (key: keyof typeof texts) => (spoken: string) => setTexts((current) => ({ ...current, [key]: [current[key].trim(), spoken].filter(Boolean).join("\n") }));

  // The AI writes a first draft from the notes and photos. Prices and photos are never touched,
  // and a field the AI left empty keeps what the store already wrote.
  const fillWithAi = async () => {
    setBusy(true);
    setAiMessage(p.aiWorking);
    const suggestion = await draftProduct(token, notes, draft.photos);
    setBusy(false);
    if (!suggestion) return setAiMessage(p.aiFailed);
    setDraft((current) => ({ ...current, category: suggestion.category || current.category, type: suggestion.type || current.type, he: suggestion.he || current.he, en: suggestion.en || current.en }));
    setTexts((current) => ({
      descriptionHe: suggestion.description.he.join("\n") || current.descriptionHe,
      descriptionEn: suggestion.description.en.join("\n") || current.descriptionEn,
      specsHe: suggestion.specs.he.join("\n") || current.specsHe,
      specsEn: suggestion.specs.en.join("\n") || current.specsEn,
    }));
    setAiMessage(p.aiDone);
  };

  const removePhoto = (path: string) => set("photos", draft.photos.filter((photo) => photo !== path));
  // The first photo is the main one, shown on the product's card.
  const makeMain = (path: string) => set("photos", [path, ...draft.photos.filter((photo) => photo !== path)]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(p.saving);
    const result = await saveProduct(token, {
      ...draft,
      description: { he: toLines(texts.descriptionHe), en: toLines(texts.descriptionEn) },
      specs: { he: toLines(texts.specsHe), en: toLines(texts.specsEn) },
    });
    setBusy(false);
    if (!result.product) return setMessage(p.errors[result.error ?? "server"]);
    onSaved(result.product);
  };

  return (
    <form className="product-form" onSubmit={save}>
      <header>
        <h2>{draft.id ? p.edit : p.add}</h2>
        <button type="button" className="btn ghost small" onClick={onClose}>{p.back}</button>
      </header>

      <section className="product-ai" aria-label={p.aiTitle}>
        <div className="product-ai-head">
          <b><span aria-hidden="true">✦</span> {p.aiTitle}</b>
          <Dictate lang={lang} label={p.aiNotes} onText={(spoken) => setNotes((current) => [current.trim(), spoken].filter(Boolean).join(" "))} />
        </div>
        <label className="sr-only" htmlFor="product-notes">{p.aiNotes}</label>
        <textarea id="product-notes" rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={p.aiPlaceholder} />
        <div className="product-ai-foot">
          <button type="button" className="btn" onClick={fillWithAi} disabled={busy || (!notes.trim() && draft.photos.length === 0)}>{p.aiFill}</button>
          <small className="muted">{p.aiNote}</small>
        </div>
        <p role="status">{aiMessage}</p>
      </section>

      <div className="product-form-grid">
        <label>{p.category}
          <select value={draft.category} onChange={(event) => set("category", event.target.value as CategoryId)}>
            {catalog.categories.map((category) => <option value={category.id} key={category.id}>{category[lang]}</option>)}
          </select>
        </label>
        <label>{p.type}
          <select value={draft.type} onChange={(event) => set("type", event.target.value as ProductType)}>
            {(Object.keys(catalog.types) as ProductType[]).map((type) => <option value={type} key={type}>{catalog.types[type][lang === "he" ? 0 : 1]}</option>)}
          </select>
        </label>
        <label>{p.modelHe}<input value={draft.he} onChange={(event) => set("he", event.target.value)} /></label>
        <label>{p.modelEn}<input dir="ltr" value={draft.en} onChange={(event) => set("en", event.target.value)} /></label>
        <label>{p.listPrice}<input type="number" min="1" required dir="ltr" value={draft.listPrice || ""} onChange={(event) => set("listPrice", Number(event.target.value))} /></label>
        <label>{p.salePrice}<input type="number" min="0" dir="ltr" value={draft.salePrice || ""} onChange={(event) => set("salePrice", Number(event.target.value))} /><small className="muted">{p.salePriceNote}</small></label>
        <label>{p.sku}<input dir="ltr" value={draft.sku} onChange={(event) => set("sku", event.target.value)} /></label>
        <div className="product-form-checks">
          <label><input type="checkbox" checked={draft.featured} onChange={(event) => set("featured", event.target.checked)} /> {p.featured}</label>
          <label><input type="checkbox" checked={draft.hidden} onChange={(event) => set("hidden", event.target.checked)} /> {p.hidden}</label>
        </div>
      </div>

      <fieldset className="product-photos">
        <legend>{p.photos}</legend>
        <ul>
          {draft.photos.map((photo, index) => (
            <li key={photo}>
              <img src={photo} alt={`${p.photo} ${index + 1}`} />
              {index === 0 ? <span className="product-photo-main">{p.mainPhoto}</span> : <button type="button" className="btn ghost small" onClick={() => makeMain(photo)}>{p.makeMain}</button>}
              <button type="button" className="btn ghost small" onClick={() => removePhoto(photo)} aria-label={`${p.removePhoto} ${index + 1}`}>{p.removePhoto}</button>
            </li>
          ))}
        </ul>
        {draft.photos.length < MAX_PHOTOS && <label className="btn ghost small product-photo-add">{p.addPhotos}<input type="file" accept="image/*" multiple onChange={addPhotos} disabled={busy} /></label>}
        <small className="muted">{p.photosNote}</small>
      </fieldset>

      <div className="product-form-grid">
        <label><span className="with-dictate">{p.descriptionHe}<Dictate lang="he" label={p.descriptionHe} onText={say("descriptionHe")} /></span><textarea rows={4} {...text("descriptionHe")} /></label>
        <label><span className="with-dictate">{p.descriptionEn}<Dictate lang="en" label={p.descriptionEn} onText={say("descriptionEn")} /></span><textarea rows={4} dir="ltr" {...text("descriptionEn")} /></label>
        <label><span className="with-dictate">{p.specsHe}<Dictate lang="he" label={p.specsHe} onText={say("specsHe")} /></span><textarea rows={5} {...text("specsHe")} /><small className="muted">{p.linesNote}</small></label>
        <label><span className="with-dictate">{p.specsEn}<Dictate lang="en" label={p.specsEn} onText={say("specsEn")} /></span><textarea rows={5} dir="ltr" {...text("specsEn")} /></label>
      </div>

      <footer>
        <button className="btn gold" disabled={busy}>{p.save}</button>
        <p role="status">{message}</p>
      </footer>
    </form>
  );
}

// The catalog page of the admin: every product with its price, a search, and the form to add or change one.
export function AdminProducts({ token }: { token: string }) {
  const { t, lang } = useShop();
  const p = t.admin.products;
  const [catalog, setCatalog] = useState<AdminCatalog | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryId | "">("");
  const [editing, setEditing] = useState<ProductDraft | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    listProducts(token).then((answer) => (answer ? setCatalog(answer) : setFailed(true)));
  }, [token]);

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase();
    return (catalog?.products ?? []).filter((product) =>
      (!category || product.category === category) && (!words || `${product.name.he} ${product.name.en} ${product.sku} ${product.id}`.toLowerCase().includes(words)));
  }, [catalog, query, category]);

  // The saved product replaces its row, or joins the list when it is new.
  const onSaved = (saved: AdminProduct) => {
    setCatalog((current) => current && { ...current, products: current.products.some((item) => item.id === saved.id) ? current.products.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...current.products] });
    setEditing(null);
    setNotice(p.saved(saved.name[lang]));
  };

  // Copies the products that are still only in the site's built-in copy into the database.
  const importAll = async () => {
    setNotice(p.importing);
    const result = await importProducts(token);
    if (!result) return setNotice(p.importFailed);
    setCatalog((current) => current && { ...current, inDatabase: result.inDatabase });
    setNotice(p.imported(result.added));
  };

  if (failed) return <p className="muted">{p.loadFailed}</p>;
  if (!catalog) return <p className="muted">{p.loading}</p>;
  if (editing) return <ProductForm token={token} catalog={catalog} start={editing} onSaved={onSaved} onClose={() => setEditing(null)} />;

  return (
    <div className="admin-products">
      <div className="admin-products-bar">
        <label className="sr-only" htmlFor="product-search">{p.search}</label>
        <input id="product-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={p.search} />
        <label className="sr-only" htmlFor="product-category">{p.category}</label>
        <select id="product-category" value={category} onChange={(event) => setCategory(event.target.value as CategoryId | "")}>
          <option value="">{p.allCategories}</option>
          {catalog.categories.map((item) => <option value={item.id} key={item.id}>{item[lang]}</option>)}
        </select>
        <button className="btn gold" onClick={() => { setNotice(""); setEditing(EMPTY); }}>+ {p.add}</button>
      </div>
      <p role="status" className="admin-products-notice">{notice}</p>
      <p className="muted">{p.count(shown.length)} · {p.liveNote}</p>
      <p className="admin-products-database">
        {p.inDatabase(Math.min(catalog.inDatabase, catalog.products.length), catalog.products.length)}
        {catalog.inDatabase < catalog.products.length && <button className="btn ghost small" onClick={importAll}>{p.importAll}</button>}
      </p>
      <ul className="admin-products-list">
        {shown.map((product) => (
          <li key={product.id} className={product.hidden ? "is-hidden" : undefined}>
            <img src={product.photos[0]} alt="" loading="lazy" />
            <div>
              <b>{product.name[lang]}</b>
              <span className="muted">#{product.id}{product.sku && ` · ${product.sku}`}{product.hidden && ` · ${p.hiddenTag}`}</span>
            </div>
            <span className="price">
              <span className="now">{money(product.salePrice || product.listPrice)}</span>
              {product.salePrice > 0 && <span className="was">{money(product.listPrice)}</span>}
            </span>
            <button className="btn ghost small" onClick={() => { setNotice(""); setEditing(product); }} aria-label={`${p.edit}: ${product.name[lang]}`}>{p.edit}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}
