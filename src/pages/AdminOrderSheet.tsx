import { useEffect, useRef, useState } from "react";
import { Dialog } from "../components/Dialog";
import { orderSheet, type Order } from "../lib/orders";
import { useShop } from "../state/ShopContext";

// Shows an order as one sheet, the same page the store and the customer get by email, ready to print.
export function AdminOrderSheet({ order, token, onClose }: { order: Order; token: string; onClose: () => void }) {
  const s = useShop().t.admin.sheet;
  const [html, setHtml] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    orderSheet(token, order.id).then(setHtml);
  }, [token, order.id]);

  return (
    <Dialog label={s.title(order.number)} onClose={onClose}>
      <div className="order-sheet">
        {/* The sheet is a whole page with its own styles, so it sits in a frame. */}
        <iframe ref={frame} title={s.title(order.number)} srcDoc={html} sandbox="allow-same-origin allow-modals" />
        <div className="order-sheet-actions">
          <button type="button" className="btn small" onClick={() => frame.current?.contentWindow?.print()} disabled={!html}>{s.print}</button>
          <button type="button" className="btn ghost small" onClick={onClose}>{s.close}</button>
        </div>
      </div>
    </Dialog>
  );
}
