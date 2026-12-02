import { useEffect } from "react";
import { trackPaidOrder } from "../lib/analytics";
import { money } from "../lib/format";
import { href } from "../lib/routes";
import { useShop } from "../state/ShopContext";

// Where the clearing company sends the customer back after the payment page, at /paid?order=5001&total=4990.00.
export function Paid() {
  const { t, clearCart } = useShop();
  const params = new URLSearchParams(window.location.search);
  const number = params.get("order")?.replace(/\D/g, "") ?? "";
  // The total the server put in the return address; anything that is not a positive number is left out.
  const total = Number.parseFloat(params.get("total") ?? "");
  const hasTotal = Number.isFinite(total) && total > 0;

  // The cart is already ordered, also when the customer comes back in another tab.
  useEffect(() => clearCart(), [clearCart]);

  // The paid order is counted in analytics, with its number and value.
  useEffect(() => trackPaidOrder(number), [number]);

  // When the payment page was open in a window over the site, this page takes over the whole tab.
  useEffect(() => {
    if (window.top && window.top !== window.self) window.top.location.replace(window.location.href);
  }, []);

  return (
    <div className="wrap page stack paid-page">
      <h1>{t.paid.title}</h1>
      <p className="lead">{t.paid.text}</p>
      {(number || hasTotal) && (
        <dl className="paid-summary">
          {number && (<><dt>{t.paid.number}</dt><dd>{number}</dd></>)}
          {hasTotal && (<><dt>{t.paid.total}</dt><dd>{money(total)}</dd></>)}
        </dl>
      )}
      <p className="delivery-note">{t.delivery}</p>
      <p>{t.paid.more}</p>
      <p><a className="btn" href={href("home")}>{t.paid.home}</a></p>
    </div>
  );
}
