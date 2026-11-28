// Reads the orders file the old 2all admin exports ("יצא לאקסל"): an HTML table saved as .xls.
// The export glues each cell's parts together with no separators, so the parts are found by their shape.

export interface OldOrder {
  number: number;
  createdAt: string;
  name: string;
  phone: string;
  email: string;
  note: string;
  street: string;
  house: string;
  city: string;
  total: number;
  payWith: "card" | "phone";
  oldStatus: string;
}

// The labels of the contact buttons, which open every contact cell.
const CONTACT_LABELS = "ווצאפניידמייל";
const NOTE_LABEL = "הערה";
const STATUSES = ["CRM - ניהול לקוח", "בייצור", "הזמנה סגורה (סופקה)", "ממתין לתשלום", "ביטול הזמנה", "לשלוח לייצור"];
const CARD_CLEARER = "Rivhit";
const PAID = "שולם";

const squash = (value: string) => value.replace(/\s+/g, "");
const tidy = (value: string) => value.replace(/\s+/g, " ").trim();

// The moment a clock time in Israel names; summer and winter time differ, so the one that reads back right is kept.
function israelTime(day: string, time: string) {
  const hourIn = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", hourCycle: "h23" });
  const options = ["+03:00", "+02:00"].map((offset) => new Date(`${day}T${time}:00${offset}`));
  return (options.find((date) => hourIn.format(date) === time.slice(0, 2)) ?? options[1]).toISOString();
}

// "note, name, note again, email" with the name known: returns the note and the email.
function splitNoteAndEmail(glued: string, name: string) {
  for (let at = glued.indexOf(name); at >= 0; at = glued.indexOf(name, at + 1)) {
    const note = glued.slice(0, at);
    const rest = squash(glued.slice(at + name.length));
    if (rest.startsWith(squash(note))) return { note: tidy(note), email: rest.slice(squash(note).length) };
  }
  return null;
}

// "שוהם 14אשדוד" is a street, a house number and a city; without a number the whole text stays as the street.
function splitAddress(glued: string) {
  const match = glued.match(/^(.*?)\s*(\d+)\s*([^\d]+)$/);
  return match ? { street: tidy(match[1]), house: match[2], city: tidy(match[3]) } : { street: tidy(glued), house: "", city: "" };
}

function contactOf(cell: string, name: string) {
  // The export leaves a hidden direction mark after some emails.
  const text = cell.replace(/[‎‏]/g, "").trim();
  if (!text.startsWith(CONTACT_LABELS)) return null;
  // The phone is the run of digits right after the email's domain.
  const phone = text.match(/@[A-Za-z0-9.-]+\.[A-Za-z]+(0[\d-]{8,10})/);
  if (!phone || phone.index === undefined) return null;
  const phoneAt = phone.index + phone[0].length - phone[1].length;
  const body = text.slice(CONTACT_LABELS.length, phoneAt);
  const parts = body.startsWith(NOTE_LABEL) ? splitNoteAndEmail(body.slice(NOTE_LABEL.length), name) : null;
  // Without a note the cell is just the name and the email.
  const { note, email } = parts ?? { note: "", email: squash(body.slice(body.indexOf(name) + name.length)) };
  return { note, email, phone: phone[1], ...splitAddress(text.slice(phoneAt + phone[1].length)) };
}

// The orders in the file; rows that cannot be read (like the totals row) are counted in `skipped`.
export function parseOldOrders(html: string): { orders: OldOrder[]; skipped: number } {
  const rows = [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("tr")].filter((row) => row.querySelector("td"));
  const orders: OldOrder[] = [];
  for (const row of rows) {
    const cells = [...row.querySelectorAll("td")].map((cell) => cell.textContent ?? "");
    const [, , number, rawName, contactCell, total, date, method, paid, , , , status] = cells;
    const name = tidy(rawName ?? "");
    const when = date?.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/);
    const contact = name && contactCell ? contactOf(contactCell, name) : null;
    // Old numbers may end with where the visitor came from ("1655GMC"); only the number is kept.
    const digits = number?.match(/^\d+/);
    if (!digits || !when || !contact) continue;
    const oldStatus = STATUSES.find((option) => tidy(status ?? "").endsWith(option)) ?? "";
    orders.push({
      ...contact, name,
      number: Number(digits[0]),
      createdAt: israelTime(when[1], when[2]),
      total: Number(total.replace(/[^\d.]/g, "")) || 0,
      payWith: method.includes(CARD_CLEARER) ? "card" : "phone",
      oldStatus: [oldStatus, paid?.startsWith(PAID) ? PAID : ""].filter(Boolean).join(" · "),
    });
  }
  return { orders, skipped: rows.length - orders.length };
}
