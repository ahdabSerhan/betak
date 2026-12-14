import type { OrderSize } from "../state/ShopContext";
import type { OldOrder } from "./oldOrders";
// Orders: the cart sends one to the server, and the store's orders page reads them back.

export interface OrderLine {
  productId: number;
  name: string;
  sku: string;
  design: string;
  // The chosen sizes, fabric and firmness as labelled rows, e.g. ["אורך", "310 ס\"מ"].
  specs?: [label: string, value: string][];
  quantity: number;
  price: number;
  // The chosen sofa sizes in cm (or a mattress size), so the server can add the size extra itself.
  size?: OrderSize;
}

export interface Address {
  city: string;
  street: string;
  house: string;
  entrance: string;
  floor: string;
  apartment: string;
  entryCode: string;
  zip: string;
}

export type PayWith = "card" | "phone";

// How a card order is paid: by card, in one payment or several, or with a wallet the store offers.
export type PayMethod = "card" | "bit" | "applepay" | "googlepay";
export interface PayChoice {
  method: PayMethod;
  payments: number;
}

// What the server offers for paying online.
export interface PaymentConfig {
  card: boolean;
  maxPayments: number;
  wallets: PayMethod[];
}

export interface NewOrder {
  firstName: string;
  lastName: string;
  phone: string;
  phone2: string;
  email: string;
  address: Address;
  elevator: "" | "yes" | "no";
  payWith: PayWith;
  pay?: PayChoice;
  note: string;
  lang: string;
  lines: OrderLine[];
  // The draft this checkout saved while the customer typed; the server removes it once the order is in.
  checkoutId?: string;
  // The store's ready-made cart the order comes from; the server prices it from that cart.
  offer?: string;
}

// What the clearing company reported about a card payment; orders from before card payments have none.
export interface Payment {
  method: "upay" | "invoice4u";
  status: "pending" | "reported" | "failed" | "amount-mismatch";
  live: boolean;
  amount?: number | null;
  reference?: string;
  // Why the clearing company gave no payment page, or why it refused the charge.
  error?: string;
  payments?: string;
  reportedAt?: string;
}

// Older orders have only a name, phone, email and note, so the newer fields are optional.
export interface Order extends Omit<NewOrder, "firstName" | "lastName" | "phone2" | "address" | "elevator" | "payWith" | "checkoutId" | "offer"> {
  id: string;
  number: number;
  name: string;
  phone2?: string;
  address?: Address;
  elevator?: string;
  payWith?: PayWith;
  payment?: Payment;
  // The status an order had in the old 2all admin; only imported orders have one.
  oldStatus?: string;
  // The year-end sale discount, already taken off the total; older orders have none.
  discount?: number;
  total: number;
  source: string;
  read: boolean;
  createdAt: string;
}

// Saves the order. A card order also gets the address of the secure payment page.
// The view key lets the customer open their own order on the thank-you page.
export async function saveOrder(order: NewOrder): Promise<{ number: number; total: number; viewKey?: string; payUrl?: string } | null> {
  try {
    const response = await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(order) });
    if (!response.ok) return null;
    const answer = await response.json();
    return answer.number ? answer : null;
  } catch {
    return null;
  }
}

// The customer's own order, as the order email shows it (an HTML page), or null when it cannot be read.
export async function viewOrder(number: string, key: string): Promise<{ number: number; total: number; payWith: PayWith; html: string } | null> {
  try {
    const response = await fetch(`/api/orders/${encodeURIComponent(number)}?key=${encodeURIComponent(key)}`);
    return response.ok ? response.json() : null;
  } catch {
    return null;
  }
}

// The WhatsApp link of a phone order, kept for its thank-you page in this tab.
const whatsappKey = (number: number | string) => `betak.whatsapp.${number}`;
export function rememberWhatsApp(number: number, link: string) {
  try {
    sessionStorage.setItem(whatsappKey(number), link);
  } catch {
    // Storage is blocked: the thank-you page offers the store's plain WhatsApp link instead.
  }
}
export function rememberedWhatsApp(number: string) {
  try {
    return sessionStorage.getItem(whatsappKey(number)) ?? "";
  } catch {
    return "";
  }
}

const NO_PAYMENTS: PaymentConfig = { card: false, maxPayments: 1, wallets: [] };

// Whether card payment is set up on the server, the most installments offered, and the wallets offered.
export async function paymentConfig(): Promise<PaymentConfig> {
  try {
    const response = await fetch("/api/payments/config");
    return response.ok ? { ...NO_PAYMENTS, ...(await response.json()) } : NO_PAYMENTS;
  } catch {
    return NO_PAYMENTS;
  }
}

// One line for an address, e.g. "הרצל 12, כניסה ב, קומה 3, דירה 7, תל אביב".
export function addressLine(address: Address | undefined, t: { entrance: string; floor: string; apartment: string; entryCode: string }) {
  if (!address) return "";
  return [
    [address.street, address.house].filter(Boolean).join(" "),
    address.entrance && `${t.entrance} ${address.entrance}`,
    address.floor && `${t.floor} ${address.floor}`,
    address.apartment && `${t.apartment} ${address.apartment}`,
    address.entryCode && `${t.entryCode} ${address.entryCode}`,
    [address.city, address.zip].filter(Boolean).join(" "),
  ].filter(Boolean).join(", ");
}

export type AdminStatus = "ok" | "signed-out" | "not-allowed" | "error";

export async function adminFetch(path: string, token: string, init: RequestInit = {}) {
  const response = await fetch(path, { ...init, headers: { "content-type": "application/json", authorization: `Bearer ${token}` } });
  const status: AdminStatus = response.ok ? "ok" : response.status === 401 ? "signed-out" : response.status === 403 ? "not-allowed" : "error";
  return { status, data: response.ok ? await response.json() : null };
}

export async function adminConfig(): Promise<{ clientId: string; ready: boolean; password?: boolean }> {
  const response = await fetch("/api/admin/config");
  return response.ok ? response.json() : { clientId: "", ready: false };
}

// Signs in with the store's username and password; returns the session token, or why it failed.
export async function adminLogin(username: string, password: string): Promise<{ token?: string; error?: "wrong" | "locked" | "off" }> {
  const response = await fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username, password }) }).catch(() => null);
  return response ? response.json() : { error: "wrong" };
}

export async function listOrders(token: string): Promise<{ status: AdminStatus; orders: Order[] }> {
  const { status, data } = await adminFetch("/api/admin/orders", token).catch(() => ({ status: "error" as const, data: null }));
  return { status, orders: data?.orders ?? [] };
}

// What the store can change in an order from the admin page.
export interface OrderEdit {
  name: string;
  phone: string;
  phone2: string;
  email: string;
  note: string;
  address: Address;
  lines: OrderLine[];
  discount: number;
}

// Saves the store's changes to an order; returns the saved fields (with the new total), or null when it failed.
export async function editOrder(token: string, id: string, edit: OrderEdit): Promise<(OrderEdit & { total: number }) | null> {
  const { data } = await adminFetch(`/api/admin/orders/${id}`, token, { method: "PATCH", body: JSON.stringify({ edit }) }).catch(() => ({ data: null }));
  return data?.order ?? null;
}

// Loads orders from the old site into the store; ones already there are left alone.
export async function importOrders(token: string, orders: OldOrder[]): Promise<{ added: number; existing: number } | null> {
  const { data } = await adminFetch("/api/admin/orders/import", token, { method: "POST", body: JSON.stringify({ orders }) }).catch(() => ({ data: null }));
  return data;
}

// The order sheet as an HTML page, the same one the emails carry.
export async function orderSheet(token: string, id: string): Promise<string> {
  const { data } = await adminFetch(`/api/admin/orders/${id}/sheet`, token).catch(() => ({ data: null }));
  return data?.html ?? "";
}

export async function markRead(token: string, id: string, read: boolean): Promise<boolean> {
  const { status } = await adminFetch(`/api/admin/orders/${id}`, token, { method: "PATCH", body: JSON.stringify({ read }) }).catch(() => ({ status: "error" }));
  return status === "ok";
}
