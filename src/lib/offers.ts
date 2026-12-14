// Ready-made carts: the store builds one in the admin and sends its link; opening the link fills the cart with it.
import { adminFetch } from "./orders";

export interface OfferLine {
  productId: number;
  name: string;
  nameEn: string;
  sku: string;
  // The design as one line of text in Hebrew and English, and as labelled rows for the order.
  design: string;
  designEn: string;
  specs: [label: string, value: string][];
  quantity: number;
  // The agreed unit price, and the catalog price when the cart was made.
  price: number;
  listPrice: number;
}

export interface Offer {
  id: string;
  lines: OfferLine[];
  // Delivery and assembly paid now with the order, already in the total (0: paid to the carrier on the day).
  delivery: number;
  total: number;
}

// The store's own view: also who the cart is for, a note, and when it was made.
export interface AdminOffer extends Offer {
  label: string;
  note: string;
  createdAt: string;
}

// The query parameter of a ready-made cart link, e.g. https://betak.co.il/?offer=…
export const OFFER_PARAM = "offer";
export const offerLink = (id: string) => `${window.location.origin}/?${OFFER_PARAM}=${id}`;

// The ready-made cart behind a link, null when the link is wrong or was removed, undefined when the server cannot be reached.
export async function fetchOffer(id: string): Promise<Offer | null | undefined> {
  try {
    const response = await fetch(`/api/offers/${encodeURIComponent(id)}`);
    if (response.ok) return response.json();
    return response.status === 404 ? null : undefined;
  } catch {
    return undefined;
  }
}

export async function listOffers(token: string): Promise<AdminOffer[] | null> {
  const { data } = await adminFetch("/api/admin/offers", token).catch(() => ({ data: null }));
  return data?.offers ?? null;
}

export async function createOffer(token: string, offer: Pick<AdminOffer, "label" | "note" | "lines" | "delivery">): Promise<AdminOffer | null> {
  const { data } = await adminFetch("/api/admin/offers", token, { method: "POST", body: JSON.stringify(offer) }).catch(() => ({ data: null }));
  return data?.offer ?? null;
}

export async function removeOffer(token: string, id: string): Promise<boolean> {
  const { status } = await adminFetch(`/api/admin/offers/${id}`, token, { method: "DELETE" }).catch(() => ({ status: "error" }));
  return status === "ok";
}
