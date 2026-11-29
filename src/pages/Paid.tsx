import { useEffect } from "react";
import { money } from "../lib/format";
import { href } from "../lib/routes";
import { useShop } from "../state/ShopContext";

// Where UPay sends the customer back after the payment page, at /paid?order=5001&total=4590.
export function Paid() {
  const { t, clearCart } = useShop();
  const query = new URLSearchParams(window.location.search);
  const number = query.get("order")?.replace(/\D/g, "") ?? "";
  // The server put the order's total in the address; anything else in its place is not shown.
  const total = /^\d+(\.\d+)?$/.test(query.get("total") ?? "") ? Number(query.get("total")) : null;

  // The cart is already ordered, also when the customer comes back in another tab.
  useEffect(() => clearCart(), [clearCart]);

  return (
    <div className="wrap page stack paid-page">
      <h1>{t.paid.title}</h1>
      <p className="lead">{t.paid.text}</p>
      {(number || total !== null) && (
        <dl className="paid-summary">
          {number && (
            <div>
              <dt>{t.paid.number}</dt>
              <dd>{number}</dd>
            </div>
          )}
          {total !== null && (
            <div>
              <dt>{t.paid.total}</dt>
              <dd>{money(total)}</dd>
            </div>
          )}
        </dl>
      )}
      <p>{t.paid.more}</p>
      <p><a className="btn" href={href("home")}>{t.paid.home}</a></p>
    </div>
  );
}
