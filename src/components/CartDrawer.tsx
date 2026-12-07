import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { rememberPendingOrder, trackBeginCheckout, trackPurchase, type AnalyticsItem } from "../lib/analytics";
import { newCheckoutId, reachable, saveDraft, type CheckoutDraft } from "../lib/checkouts";
import { slotForProduct } from "../lib/designer";
import { money, promoLastDay, whatsappLink } from "../lib/format";
import { addressLine, paymentConfig, rememberWhatsApp, saveOrder, type Address, type NewOrder, type PayChoice, type PaymentConfig, type PayWith } from "../lib/orders";
import { href, productHref } from "../lib/routes";
import { navigate } from "../hooks/useRoute";
import { useShop, type CartLine } from "../state/ShopContext";
import { nextTier, promoDiscount } from "../../server/promo.mjs";
import { PaymentDialog } from "./PaymentDialog";

function CartRow({ line }: { line: CartLine }) {
  const { t, nameOf, addToCart, designNote, needsFabric, priceOf, closeCart } = useShop();
  const { product, quantity } = line;

  return (
    <div className="line">
      <img src={product.image} alt="" />
      <div>
        <b>{nameOf(product)}</b>
        {designNote(product) && <small className="line-design">{designNote(product)}</small>}
        {/* A piece with a fabric choice cannot be ordered until its fabric is picked. */}
        {needsFabric(product) && <a className="line-missing" href={productHref(product)} onClick={closeCart}>{t.fabricRequiredCart}</a>}
        <div className="price muted">{money(priceOf(product))}</div>
        <div className="qty">
          <button onClick={() => addToCart(product.id, -1)} aria-label="-">−</button>
          <span>{quantity}</span>
          <button onClick={() => addToCart(product.id, 1)} aria-label="+">+</button>
        </div>
        <button className="link small" onClick={() => addToCart(product.id, -quantity)}>{t.remove}</button>
      </div>
      <b className="price">{money(priceOf(product) * quantity)}</b>
    </div>
  );
}

const EMPTY_ADDRESS: Address = { city: "", street: "", house: "", entrance: "", floor: "", apartment: "", entryCode: "", zip: "" };
// How long after the last keystroke the checkout draft is saved.
const DRAFT_DELAY_MS = 2000;
const EMPTY_DETAILS = { firstName: "", lastName: "", email: "", phone: "", phone2: "", note: "", elevator: "" as NewOrder["elevator"] };

// A labelled form field; required ones carry a visible star and the required attribute.
function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return <label><span>{label}{required && <span className="required" aria-hidden="true"> *</span>}</span>{children}</label>;
}

export function CartDrawer() {
  const { t, lang, nameOf, cartLines, cartTotal, closeCart, showInRoom, designNote, designSpecs, needsFabric, sizeOf, priceOf } = useShop();
  const c = t.checkout;
  // The year-end sale comes off the cart total once it reaches the minimum; the server works it out the same way.
  const discount = promoDiscount(cartTotal);
  const toPay = cartTotal - discount;
  const next = nextTier(cartTotal);
  const [details, setDetails] = useState(EMPTY_DETAILS);
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [payments, setPayments] = useState<PaymentConfig>({ card: false, maxPayments: 1, wallets: [] });
  const [payWith, setPayWith] = useState<PayWith>("phone");
  const [pay, setPay] = useState<PayChoice>({ method: "card", payments: 1 });
  // The secure payment page of an order that was just saved, shown in a window over the site.
  const [paying, setPaying] = useState<{ url: string; number: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const checkoutId = useRef(newCheckoutId());
  // The draft as it was when an order went out, so the same details are not saved again as a new checkout.
  const orderedKey = useRef("");
  const draftTimer = useRef(0);
  const draftSending = useRef<Promise<void>>(Promise.resolve());
  // The draft waiting for its timer, sent at once if the cart closes first.
  const pendingDraft = useRef<CheckoutDraft | null>(null);
  const field = (key: keyof typeof details) => ({ value: details[key], onChange: (event: { target: { value: string } }) => setDetails({ ...details, [key]: event.target.value }) });
  const addressField = (key: keyof Address) => ({ value: address[key], onChange: (event: { target: { value: string } }) => setAddress({ ...address, [key]: event.target.value }) });

  // Card payment is offered only when the server has a clearing company set up.
  useEffect(() => {
    paymentConfig().then((config) => {
      setPayments(config);
      if (config.card) setPayWith("card");
    });
  }, []);

  const seeInRoom = () => {
    closeCart();
    showInRoom(cartLines.map(({ product, quantity }) => ({ slot: slotForProduct(product), product, quantity })));
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && closeCart();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [closeCart]);

  // The order goes to the store as a ready-to-send WhatsApp message, with its order number once saved.
  const orderMessage = (number: number | null) => [
    t.waOrder,
    ...(number ? [`${t.orderNumber}: ${number}`] : []),
    `${c.name}: ${details.firstName} ${details.lastName}`,
    `${c.phone}: ${details.phone}${details.phone2 ? `, ${details.phone2}` : ""}`,
    `${c.email}: ${details.email}`,
    `${c.address}: ${addressLine(address, c)}`,
    `${c.elevator} ${details.elevator === "yes" ? c.yes : c.no}`,
    ...cartLines.map(({ product, quantity }) => `• ${nameOf(product)}${product.sku ? ` (${product.sku})` : ""} ×${quantity} ${money(priceOf(product) * quantity)}${designNote(product) ? `\n   ${designNote(product)}` : ""}`),
    ...(discount ? [`${t.promo.subtotal}: ${money(cartTotal)}`, `${t.promo.discount}: -${money(discount)}`] : []),
    `${t.total}: ${money(toPay)}`,
    t.delivery,
    ...(details.note.trim() ? [details.note.trim()] : []),
  ].join("\n");

  // The sofa sizes the server prices the line by (none for a product sold as it is).
  const orderLines = () => cartLines.map(({ product, quantity }) => ({ productId: product.id, name: product.name.he, sku: product.sku, design: designNote(product) ?? "", specs: designSpecs(product) ?? undefined, quantity, price: priceOf(product), size: sizeOf(product) }));

  const analyticsItems = (): AnalyticsItem[] => cartLines.map(({ product, quantity }) => ({ item_id: String(product.id), item_name: product.name.he, item_category: product.category, price: priceOf(product), quantity }));

  // Opening the cart with products in it is counted as a checkout started.
  useEffect(() => {
    if (cartLines.length > 0) trackBeginCheckout(analyticsItems());
  }, []);

  const newOrder = (): NewOrder => ({ ...details, address, payWith, pay, lang, lines: orderLines(), checkoutId: checkoutId.current });

  // While the customer fills the form, a short draft (name, phone, email, city, cart) is saved,
  // so the store sees checkouts that were never finished. It waits for a pause in typing.
  const draft: CheckoutDraft = { firstName: details.firstName, lastName: details.lastName, phone: details.phone, email: details.email, city: address.city, payWith, lang, lines: orderLines() };
  const draftKey = JSON.stringify(draft);
  useEffect(() => {
    pendingDraft.current = null;
    if (sending || cartLines.length === 0 || draftKey === orderedKey.current || !reachable(draft)) return;
    pendingDraft.current = draft;
    draftTimer.current = window.setTimeout(() => {
      pendingDraft.current = null;
      draftSending.current = saveDraft(checkoutId.current, draft);
    }, DRAFT_DELAY_MS);
    return () => window.clearTimeout(draftTimer.current);
    // draftKey stands for the draft's contents.
  }, [draftKey, sending]);

  // Closing the cart sends a draft that was still waiting.
  useEffect(() => () => {
    if (pendingDraft.current) saveDraft(checkoutId.current, pendingDraft.current);
  }, []);

  // Before the order goes out, a pending draft is dropped and one on its way is let through,
  // so it cannot reach the server after the order and bring the draft back.
  const settleDraft = async () => {
    window.clearTimeout(draftTimer.current);
    pendingDraft.current = null;
    await draftSending.current;
  };

  // A card order is saved, then the clearing company's payment page opens in a window over the site.
  // The card is typed on that page and never touches this site.
  const payByCard = async () => {
    setMessage(c.toPaymentNow);
    await settleDraft();
    const saved = await saveOrder(newOrder());
    if (!saved?.payUrl) {
      setSending(false);
      return setMessage(c.payError);
    }
    // The order is counted in analytics when the customer returns from paying.
    rememberPendingOrder({ number: saved.number, total: saved.total, items: analyticsItems() });
    setSending(false);
    setMessage("");
    setPaying({ url: saved.payUrl, number: saved.number });
  };

  // A phone order is saved, then this tab moves to the whole order (as the order email shows it),
  // where a button sends it on WhatsApp. When saving fails, WhatsApp opens straight away with the order.
  const orderByPhone = async () => {
    await settleDraft();
    const saved = await saveOrder(newOrder());
    const link = whatsappLink(orderMessage(saved?.number ?? null));
    setSending(false);
    if (!saved?.viewKey) {
      window.location.href = link;
      return;
    }
    trackPurchase(saved.number, saved.total, analyticsItems(), "phone");
    // Changes after this order belong to a new checkout.
    checkoutId.current = newCheckoutId();
    orderedKey.current = draftKey;
    rememberWhatsApp(saved.number, link);
    closeCart();
    navigate("paid", `?order=${saved.number}&key=${saved.viewKey}`);
  };

  const sendOrder = (event: FormEvent) => {
    event.preventDefault();
    // Every piece with a fabric choice needs its fabric before the order goes out.
    if (cartLines.some(({ product }) => needsFabric(product))) return setMessage(t.fabricRequiredOrder);
    setSending(true);
    return payWith === "card" ? payByCard() : orderByPhone();
  };

  return (
    <>
      <div className="scrim" onClick={closeCart} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label={t.cart}>
        <header>
          <h2>{t.cart}</h2>
          <button className="icon-btn" onClick={closeCart}>{t.close} ✕</button>
        </header>
        <div className="items">
          {cartLines.length === 0 && <p className="empty">{t.cartEmpty}</p>}
          {cartLines.map((line) => <CartRow line={line} key={line.product.id} />)}
          {cartLines.length > 0 && (
            // The submit button sits in the footer so it is always in view.
            <form id="order-form" className="order-form" onSubmit={sendOrder}>
              <fieldset>
                <legend>{c.buyer}</legend>
                <small className="muted">{c.required}</small>
                <div className="form-row">
                  <Field label={c.firstName} required><input {...field("firstName")} required minLength={2} maxLength={40} autoComplete="given-name" /></Field>
                  <Field label={c.lastName} required><input {...field("lastName")} required minLength={2} maxLength={40} autoComplete="family-name" /></Field>
                </div>
                <Field label={c.email} required><input {...field("email")} required type="email" maxLength={120} autoComplete="email" dir="ltr" /></Field>
                <div className="form-row">
                  <Field label={c.phone} required><input {...field("phone")} required type="tel" pattern="[0-9+\-\s]{9,}" maxLength={30} autoComplete="tel" dir="ltr" /></Field>
                  <Field label={c.phone2}><input {...field("phone2")} type="tel" pattern="[0-9+\-\s]{9,}" maxLength={30} dir="ltr" /></Field>
                </div>
                <div className="form-row">
                  <Field label={c.city} required><input {...addressField("city")} required minLength={2} maxLength={60} autoComplete="address-level2" /></Field>
                  <Field label={c.street} required><input {...addressField("street")} required minLength={2} maxLength={80} autoComplete="address-line1" /></Field>
                </div>
                <div className="form-row small-fields">
                  <Field label={c.house}><input {...addressField("house")} maxLength={10} /></Field>
                  <Field label={c.entrance}><input {...addressField("entrance")} maxLength={10} /></Field>
                  <Field label={c.floor}><input {...addressField("floor")} maxLength={10} /></Field>
                  <Field label={c.apartment}><input {...addressField("apartment")} maxLength={10} /></Field>
                  <Field label={c.entryCode}><input {...addressField("entryCode")} maxLength={20} dir="ltr" /></Field>
                  <Field label={c.zip}><input {...addressField("zip")} maxLength={10} inputMode="numeric" autoComplete="postal-code" dir="ltr" /></Field>
                </div>
                <Field label={c.note}><textarea {...field("note")} rows={2} maxLength={1000} /></Field>
              </fieldset>
              <fieldset>
                <legend>{c.more}</legend>
                <Field label={c.elevator} required>
                  <select {...field("elevator")} required>
                    <option value="">{c.choose}</option>
                    <option value="yes">{c.yes}</option>
                    <option value="no">{c.no}</option>
                  </select>
                </Field>
              </fieldset>
              <fieldset className="pay-choice">
                <legend>{c.payTitle}</legend>
                {/* Reassures the customer before they choose how to pay; every claim here is true for both clearing companies. */}
                <div className="secure-note">
                  <Lock />
                  <span><b>{c.secureTitle}</b><small>{c.secureText}</small></span>
                </div>
                {payments.card && (
                  <label className="pay-option">
                    <input type="radio" name="pay-with" value="card" checked={payWith === "card"} onChange={() => setPayWith("card")} />
                    <span><b>{c.payCard}</b><small className="muted">{c.payCardNote(payments.maxPayments)}</small></span>
                  </label>
                )}
                {payments.card && payWith === "card" && (
                  <div className="pay-how">
                    {payments.wallets.length > 0 && (
                      <div className="pay-methods" role="radiogroup" aria-label={c.payMethod}>
                        {(["card", ...payments.wallets] as const).map((method) => (
                          <label className="pay-method" key={method}>
                            <input type="radio" name="pay-method" value={method} checked={pay.method === method} onChange={() => setPay({ method, payments: method === "card" ? pay.payments : 1 })} />
                            <span>{c.payMethods[method]}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {pay.method === "card" && payments.maxPayments > 1 && (
                      <label className="pay-installments">
                        <span>{c.payInstallments}</span>
                        <select value={pay.payments} onChange={(event) => setPay({ method: "card", payments: Number(event.target.value) })}>
                          {Array.from({ length: payments.maxPayments }, (_, index) => index + 1).map((count) => (
                            <option value={count} key={count}>{c.payInstallmentsOption(count, money(toPay / count))}</option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}
                <label className="pay-option">
                  <input type="radio" name="pay-with" value="phone" checked={payWith === "phone"} onChange={() => setPayWith("phone")} />
                  <span><b>{c.payPhone}</b><small className="muted">{c.payPhoneNote}</small></span>
                </label>
              </fieldset>
              <small className="muted">{t.orderPrivacy}<a href={href("privacy")} onClick={closeCart}>{t.privacy}</a>.</small>
            </form>
          )}
        </div>
        <footer>
          {discount > 0 && (
            <>
              <div className="subtotal price"><span>{t.promo.subtotal}</span><span>{money(cartTotal)}</span></div>
              <div className="promo-line price"><span>{t.promo.discount}</span><span dir="ltr">-{money(discount)}</span></div>
              <small className="sale-terms">{t.promo.terms(promoLastDay(lang))}</small>
            </>
          )}
          <div className="total price">
            <span>{t.total}</span>
            <span>{money(toPay)}</span>
          </div>
          {/* Below a step of the sale, the cart says how much more gets its discount. */}
          {cartLines.length > 0 && next && <p className="promo-hint">{t.promo.toGo(money(next.minimum - cartTotal), money(next.amount))}</p>}
          {/* Delivery is not charged on the site: the customer pays the carrier on the day. */}
          {cartLines.length > 0 && <p className="delivery-note">{t.delivery}</p>}
          {cartLines.length > 0 && (
            <>
              <button className={payWith === "card" ? "btn" : "btn wa"} form="order-form" disabled={sending}>{sending ? t.orderSending : payWith === "card" ? c.toPayment : c.sendPhone}</button>
              {payWith === "card" && <p className="secure-line"><Lock />{c.secureShort}</p>}
              <p className="order-saved" role="status">{message}</p>
              <button className="btn gold" onClick={seeInRoom}>✦ {t.cartInRoom}</button>
            </>
          )}
          <button className="btn ghost" onClick={closeCart}>{t.keep}</button>
        </footer>
      </aside>
      {paying && <PaymentDialog url={paying.url} number={paying.number} onClose={() => setPaying(null)} />}
    </>
  );
}

// A small padlock icon; decorative, the text next to it says the same.
function Lock() {
  return (
    <svg className="lock" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 0 1 6 0v3H9Zm3 3.5a1.75 1.75 0 0 1 1 3.19V19h-2v-2.31a1.75 1.75 0 0 1 1-3.19Z" />
    </svg>
  );
}
