import { useState, type FormEvent } from "react";
import { Dialog } from "../components/Dialog";
import { money } from "../lib/format";
import type { Address, Order, OrderEdit, OrderLine } from "../lib/orders";
import { useShop } from "../state/ShopContext";

const EMPTY_ADDRESS: Address = { city: "", street: "", house: "", entrance: "", floor: "", apartment: "", entryCode: "", zip: "" };
const ADDRESS_FIELDS = Object.keys(EMPTY_ADDRESS) as (keyof Address)[];
const NEW_LINE: OrderLine = { productId: 0, name: "", sku: "", design: "", quantity: 1, price: 0 };

// The store edits an order: the customer's details, the address, and the items with their quantities and prices.
export function AdminOrderEdit({ order, onSave, onClose }: { order: Order; onSave: (edit: OrderEdit) => Promise<boolean>; onClose: () => void }) {
  const { t } = useShop();
  const a = t.admin;
  const e = a.edit;
  const [edit, setEdit] = useState<OrderEdit>({
    name: order.name, phone: order.phone, phone2: order.phone2 ?? "", email: order.email, note: order.note ?? "",
    address: { ...EMPTY_ADDRESS, ...order.address }, lines: order.lines.map((line) => ({ ...line })),
    discount: order.discount ?? 0,
  });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const total = Math.max(0, edit.lines.reduce((sum, line) => sum + line.price * line.quantity, 0) - edit.discount);

  const set = (change: Partial<OrderEdit>) => setEdit({ ...edit, ...change });
  const setLine = (index: number, change: Partial<OrderLine>) => set({ lines: edit.lines.map((line, at) => (at === index ? { ...line, ...change } : line)) });

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const saved = await onSave({ ...edit, lines: edit.lines.filter((line) => line.name.trim()) });
    setBusy(false);
    if (saved) onClose();
    else setFailed(true);
  };

  return (
    <Dialog label={e.title(order.number)} onClose={onClose}>
      <form className="order-edit" onSubmit={onSubmit}>
        <h2>{e.title(order.number)}</h2>

        <fieldset>
          <legend>{a.customer}</legend>
          <label>{e.name} <input value={edit.name} onChange={(event) => set({ name: event.target.value })} required /></label>
          <label>{a.phone} <input value={edit.phone} onChange={(event) => set({ phone: event.target.value })} required dir="ltr" /></label>
          <label>{a.phone2} <input value={edit.phone2} onChange={(event) => set({ phone2: event.target.value })} dir="ltr" /></label>
          <label>{a.email} <input type="email" value={edit.email} onChange={(event) => set({ email: event.target.value })} dir="ltr" /></label>
        </fieldset>

        <fieldset>
          <legend>{a.address}</legend>
          {ADDRESS_FIELDS.map((field) => (
            <label key={field}>{t.checkout[field]} <input value={edit.address[field]} onChange={(event) => set({ address: { ...edit.address, [field]: event.target.value } })} /></label>
          ))}
        </fieldset>

        <fieldset className="order-edit-lines">
          <legend>{a.items}</legend>
          {edit.lines.map((line, index) => (
            <div className="order-edit-line" key={index}>
              <label className="grow">{e.item} <input value={line.name} onChange={(event) => setLine(index, { name: event.target.value })} required /></label>
              <label>{e.quantity} <input type="number" min="1" max="99" value={line.quantity} onChange={(event) => setLine(index, { quantity: Number(event.target.value) })} /></label>
              <label>{e.price} <input type="number" min="0" value={line.price} onChange={(event) => setLine(index, { price: Number(event.target.value) })} /></label>
              <button type="button" className="btn ghost small" onClick={() => set({ lines: edit.lines.filter((_, at) => at !== index) })} aria-label={e.remove(line.name)}>✕</button>
            </div>
          ))}
          <button type="button" className="btn ghost small" onClick={() => set({ lines: [...edit.lines, { ...NEW_LINE }] })}>+ {e.addItem}</button>
        </fieldset>

        <label className="order-edit-note">{a.note} <textarea rows={2} value={edit.note} onChange={(event) => set({ note: event.target.value })} /></label>

        {/* The sale discount the order got; the store can change or clear it. */}
        <label className="order-edit-note">{e.discount} <input type="number" min="0" value={edit.discount} onChange={(event) => set({ discount: Number(event.target.value) })} /></label>

        <footer>
          <b>{a.total}: {money(total)}</b>
          {failed && <span className="admin-login-error" role="alert">{e.failed}</span>}
          <button type="button" className="btn ghost" onClick={onClose}>{e.cancel}</button>
          <button className="btn" disabled={busy}>{e.save}</button>
        </footer>
      </form>
    </Dialog>
  );
}
