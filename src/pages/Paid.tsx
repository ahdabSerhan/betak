import { useEffect, useState } from "react";
import { trackPaidOrder } from "../lib/analytics";
import { money, whatsappLink } from "../lib/format";
import { rememberedWhatsApp, viewOrder, type PayWith } from "../lib/orders";
import { href } from "../lib/routes";
import { useShop } from "../state/ShopContext";

// The order email's sheet, ready to show inside this page: only its content, with its headings one level down under the page's own title.
function sheetContent(html: string) {
  const sheet = new DOMParser().parseFromString(html, "text/html").body.firstElementChild;
  if (!sheet) return "";
  for (const heading of Array.from(sheet.querySelectorAll("h1, h2"))) {
    const lower = sheet.ownerDocument.createElement(heading.tagName === "H1" ? "h2" : "h3");
    lower.setAttribute("style", heading.getAttribute("style") ?? "");
    lower.innerHTML = heading.innerHTML;
    heading.replaceWith(lower);
  }
  return sheet.outerHTML;
}

// The thank-you page after an order, at /paid?order=5001&total=4990.00&key=...
// The clearing company sends the customer here after paying, and a phone order comes here while WhatsApp opens.
// With the order's key, the whole order shows, as in the order email.
export function Paid() {
  const { t, clearCart } = useShop();
  const params = new URLSearchParams(window.location.search);
  const number = params.get("order")?.replace(/\D/g, "") ?? "";
  const key = params.get("key")?.replace(/[^a-f0-9]/g, "") ?? "";
  // The total the server put in the return address; anything that is not a positive number is left out.
  const total = Number.parseFloat(params.get("total") ?? "");
  const hasTotal = Number.isFinite(total) && total > 0;
  const [order, setOrder] = useState<{ payWith: PayWith; html: string } | null>(null);

  // The cart is already ordered, also when the customer comes back in another tab.
  useEffect(() => clearCart(), [clearCart]);

  // The paid order is counted in analytics, with its number and value.
  useEffect(() => trackPaidOrder(number), [number]);

  // When the payment page was open in a window over the site, this page takes over the whole tab.
  useEffect(() => {
    if (window.top && window.top !== window.self) window.top.location.replace(window.location.href);
  }, []);

  // The whole order, read from the server; without it the page keeps the short summary.
  useEffect(() => {
    if (!number || !key) return;
    viewOrder(number, key).then((found) => found && setOrder({ payWith: found.payWith, html: sheetContent(found.html) }));
  }, [number, key]);

  return (
    <div className="wrap page stack paid-page">
      <h1>{t.paid.title}</h1>
      <p className="lead">{t.paid.text}</p>
      {order?.payWith === "phone" && (
        // A phone order goes on in WhatsApp; the message with the order is ready to send.
        <div className="paid-whatsapp">
          <p>{t.paid.phoneMore}</p>
          <a className="btn wa" href={rememberedWhatsApp(number) || whatsappLink(`${t.orderNumber}: ${number}`)} target="_blank" rel="noopener">{t.paid.whatsapp}</a>
        </div>
      )}
      {order ? (
        // The sheet comes from the server with every value escaped, as in the email.
        <div className="order-view" dangerouslySetInnerHTML={{ __html: order.html }} />
      ) : (
        <>
          {(number || hasTotal) && (
            <dl className="paid-summary">
              {number && (<><dt>{t.paid.number}</dt><dd>{number}</dd></>)}
              {hasTotal && (<><dt>{t.paid.total}</dt><dd>{money(total)}</dd></>)}
            </dl>
          )}
          <p className="delivery-note">{t.delivery}</p>
        </>
      )}
      {order?.payWith !== "phone" && <p>{t.paid.more}</p>}
      <p className="paid-actions">
        {order && <button type="button" className="btn ghost" onClick={() => window.print()}>{t.paid.print}</button>}
        <a className="btn" href={href("home")}>{t.paid.home}</a>
      </p>
    </div>
  );
}
