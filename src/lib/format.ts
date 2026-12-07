import { PROMO } from "../../server/promo.mjs";
import { STORE } from "../data/store";

export const money = (amount: number) => "₪" + amount.toLocaleString("en-US");

export const quantitySuffix = (quantity: number) => (quantity > 1 ? ` ×${quantity}` : "");

export const whatsappLink = (message = "") => `https://wa.me/${STORE.whatsapp}?text=${encodeURIComponent(message)}`;

export const phoneLink = `tel:${STORE.phone.replace("-", "")}`;

// The last day of the year-end sale, as the visitor reads it (31.12.2026 or 31/12/2026).
export const promoLastDay = (lang: string) => new Date(Date.parse(PROMO.endsAt) - 1).toLocaleDateString(lang === "he" ? "he-IL" : "en-GB", { timeZone: "Asia/Jerusalem" });
