import { useState, type FormEvent } from "react";
import { Dialog } from "../components/Dialog";
import type { Checkout } from "../lib/checkouts";
import { adminFetch, type Order } from "../lib/orders";
import { useShop } from "../state/ShopContext";

// Google Ads takes retractions in this time zone; the file names it on every row.
const ADS_TIME_ZONE = "Asia/Jerusalem";

interface ClearProps {
  token: string;
  orders: Order[];
  checkouts: Checkout[];
  onBackup: (orders: Order[]) => void;
  onDone: () => void;
  onClose: () => void;
}

// Moves orders and checkouts out of the admin (kept aside as deletedOrders/deletedCheckouts in Firestore).
async function deleteRecords(token: string, orders: string[], checkouts: string[]): Promise<{ data: { orders: number; checkouts: number } | null }> {
  return adminFetch("/api/admin/orders/delete", token, { method: "POST", body: JSON.stringify({ orders, checkouts }) }).catch(() => ({ data: null }));
}

// What one delete covers: an order (with the checkout it came from) or an unfinished checkout.
export interface DeleteRequest {
  title: string;
  orders: string[];
  checkouts: string[];
}

// Asks before deleting one order or one unfinished checkout.
export function ConfirmDelete({ token, request, onDeleted, onClose }: { token: string; request: DeleteRequest; onDeleted: () => void; onClose: () => void }) {
  const r = useShop().t.admin.remove;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const onConfirm = async () => {
    setBusy(true);
    const { data } = await deleteRecords(token, request.orders, request.checkouts);
    setBusy(false);
    if (!data) return setFailed(true);
    onDeleted();
    onClose();
  };

  return (
    <Dialog label={r.title(request.title)} onClose={onClose} narrow>
      <div className="order-edit">
        <h2>{r.title(request.title)}</h2>
        <p>{r.question}</p>
        {failed && <p role="alert">{r.failed}</p>}
        <footer>
          <button type="button" className="btn danger" onClick={onConfirm} disabled={busy}>{busy ? r.working : r.confirm}</button>
          <button type="button" className="btn ghost" onClick={onClose}>{r.cancel}</button>
        </footer>
      </div>
    </Dialog>
  );
}

// Saves a text file in the browser.
function download(name: string, text: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

// The time now in Israel, as Google Ads reads it: "yyyy-MM-dd HH:mm:ss Asia/Jerusalem".
function adsNow() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: ADS_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date()).reduce<Record<string, string>>((all, part) => ({ ...all, [part.type]: part.value }), {});
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second} ${ADS_TIME_ZONE}`;
}

// One RETRACT row per test order, by its order number (the transaction id the site sent with the purchase).
function adsRetractions(orders: Order[], conversion: string) {
  const cell = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  const time = adsNow();
  const rows = orders.map((order) => [order.number, conversion, time, "RETRACT", "", ""]);
  return [["Order ID", "Conversion Name", "Adjustment Time", "Adjustment Type", "Adjusted Value", "Adjusted Value Currency"], ...rows]
    .map((row) => row.map(cell).join(",")).join("\r\n");
}

// The store removes its test orders: backup first, then a typed confirmation. Orders imported from the old
// 2all site are never part of it, and order numbers carry on from the last one, so no number is used twice.
export function AdminClearTests({ token, orders, checkouts, onBackup, onDone, onClose }: ClearProps) {
  const { t, lang } = useShop();
  const c = t.admin.clear;
  const tests = orders.filter((order) => order.source !== "2all").sort((a, b) => a.number - b.number);
  const [backedUp, setBackedUp] = useState(false);
  const [conversion, setConversion] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");

  const day = (time: string) => new Date(time).toLocaleDateString(lang === "he" ? "he-IL" : "en-GB");
  const times = tests.map((order) => order.createdAt).sort();
  const ready = backedUp && typed.trim() === c.word && tests.length > 0 && !busy;

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    const body = { orders: tests.map((order) => order.id), checkouts: checkouts.map((item) => item.id) };
    const { data } = await deleteRecords(token, body.orders, body.checkouts);
    setBusy(false);
    setNote(data ? c.done(data.orders, data.checkouts) : c.failed);
    if (data) onDone();
  };

  return (
    <Dialog label={c.title} onClose={onClose}>
      <form className="order-edit" onSubmit={onSubmit}>
        <h2>{c.title}</h2>
        {tests.length === 0 ? !note && <p>{c.none}</p> : (
          <>
            <p>{c.summary(tests.length, tests[0].number, tests[tests.length - 1].number, day(times[0]), day(times[times.length - 1]))}</p>
            {checkouts.length > 0 && <p>{c.drafts(checkouts.length)}</p>}
            <p className="muted">{c.kept}</p>

            <fieldset className="clear-step">
              <legend>{c.backupStep}</legend>
              <button type="button" className="btn small" onClick={() => { onBackup(tests); setBackedUp(true); }}>{c.backup}</button>
              <label>{c.adsName}<input value={conversion} onChange={(event) => setConversion(event.target.value)} /></label>
              <button type="button" className="btn ghost small" onClick={() => download(`google-ads-retract-${new Date().toISOString().slice(0, 10)}.csv`, adsRetractions(tests, conversion.trim()))}>{c.ads}</button>
              <p className="muted">{c.adsNote}</p>
            </fieldset>


            <fieldset className="clear-step">
              <legend>{c.confirmStep}</legend>
              <label>{c.confirm(c.word)}<input value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" /></label>
              {!backedUp && <p className="muted">{c.needBackup}</p>}
            </fieldset>
          </>
        )}
        {note && <p role="status">{note}</p>}
        <footer>
          {tests.length > 0 && <button type="submit" className="btn danger" disabled={!ready}>{busy ? c.removing : c.remove(tests.length)}</button>}
          <button type="button" className="btn ghost" onClick={onClose}>{c.cancel}</button>
        </footer>
      </form>
    </Dialog>
  );
}
