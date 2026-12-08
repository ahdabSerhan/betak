// The order sheet: one page with the items, the totals, the customer's details and the payment.
// The same page is emailed to the store and to the customer, and shown in the admin.

const STORE_NAME = { he: "רהיטי ביתאק", en: "Betak Furniture" };
// Old-site orders carry one line with no product, so they have no photo.
const photoOf = (line, siteUrl) => (line.productId ? `${siteUrl}/img/p${line.productId}.webp` : "");

const LABELS = {
  he: {
    number: "מספר ההזמנה", thanks: "תודה שהזמנת מאתרנו", items: "רשימת המוצרים בהזמנה", item: "תאור", price: "מחיר", quantity: "כמות", sum: "סה\"כ",
    total: "סה\"כ לתשלום", subtotal: "סיכום ביניים", discount: "הנחת מבצע סוף שנה", shipping: "סה\"כ משלוח", delivery: "משלוח, הובלה והרכבה תשלום במזומן למוביל במועד האספקה 450 ש\"ח", time: "זמן ביצוע הזמנה", customer: "פרטי הלקוח", name: "שם הלקוח", phone: "טלפון", phone2: "נייד", email: "Email",
    city: "עיר", street: "רחוב", entrance: "כניסה", floor: "קומה", apartment: "דירה", entryCode: "קוד כניסה", zip: "מיקוד", note: "הערות",
    elevator: "יש מעלית?", yes: "כן", no: "לא", payment: "אמצעי תשלום", reference: "אסמכתא", installments: "תשלומים", oldStatus: "סטטוס",
    pay: { phone: "הזמנה טלפונית", "old-card": "כרטיס אשראי", pending: "כרטיס אשראי: עוד לא שולם", reported: "כרטיס אשראי: שולם", failed: "כרטיס אשראי: התשלום נכשל", "amount-mismatch": "כרטיס אשראי: שולם סכום אחר" },
    storeSubject: (order) => `הזמנה חדשה ${order.number}: ${order.name}`, customerSubject: (order) => `ההזמנה שלך ברהיטי ביתאק, מספר ${order.number}`,
  },
  en: {
    number: "Order number", thanks: "Thank you for your order", items: "Items in the order", item: "Description", price: "Price", quantity: "Quantity", sum: "Total",
    total: "Total to pay", subtotal: "Subtotal", discount: "Year-end sale discount", shipping: "Delivery charged", delivery: "Delivery, transport and assembly: ₪450, paid in cash to the carrier on the delivery day", time: "Ordered at", customer: "Customer details", name: "Name", phone: "Phone", phone2: "Other phone", email: "Email",
    city: "City", street: "Street", entrance: "Entrance", floor: "Floor", apartment: "Apartment", entryCode: "Entry code", zip: "Postcode", note: "Notes",
    elevator: "Lift?", yes: "Yes", no: "No", payment: "Payment", reference: "Reference", installments: "Instalments", oldStatus: "Status",
    pay: { phone: "Phone order", "old-card": "Credit card", pending: "Credit card: not paid yet", reported: "Credit card: paid", failed: "Credit card: payment failed", "amount-mismatch": "Credit card: a different amount was paid" },
    storeSubject: (order) => `New order ${order.number}: ${order.name}`, customerSubject: (order) => `Your Betak Furniture order, number ${order.number}`,
  },
};

const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
// Whole shekels show no agorot, so the narrow phone columns stay on one line.
const money = (amount) => `₪${Number(amount || 0).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const paymentKey = (order) => order.payment?.status ?? (order.source === "2all" && order.payWith === "card" ? "old-card" : "phone");

const CELL = "padding:8px 6px;border-bottom:1px solid #e3e0da;vertical-align:top";
const HEAD = `${CELL};background:#f5f3ef;font-size:13px;color:#555;white-space:nowrap`;

// One row of the customer table; an empty value leaves the row out.
const detail = (label, value) => (value ? `<tr><td style="${HEAD};width:110px">${escape(label)}</td><td style="${CELL}">${escape(value)}</td></tr>` : "");

// The chosen design under its item, across the whole table so long sizes stay on one line:
// labelled rows when the order has them, else the older one-line note split at its dots.
function designRows(line) {
  const rows = line.specs?.length > 0 ? line.specs : (line.design ? line.design.split(" · ").map((part) => ["", part]) : []);
  if (rows.length === 0) return "";
  // Values are kept left to right inside (sizes, codes) and long codes may break anywhere.
  const body = rows.map(([label, value]) => `<tr>${label ? `<td style="padding:3px 10px;color:#666;font-size:13px;white-space:nowrap;vertical-align:top;width:1%">${escape(label)}</td>` : ""}`
    + `<td style="padding:3px 10px;font-size:14px;font-weight:bold;word-break:break-all" ${label ? "" : "colspan=\"2\""}><bdi>${escape(value)}</bdi></td></tr>`).join("");
  return `<tr><td style="${CELL}" colspan="5"><table role="presentation" style="width:100%;border-collapse:collapse;background:#faf8f4;border-radius:6px">${body}</table></td></tr>`;
}

function itemRow(line, siteUrl) {
  const photo = photoOf(line, siteUrl);
  const image = photo ? `<img src="${escape(photo)}" alt="" width="60" height="60" style="border-radius:6px;object-fit:cover;display:block">` : "";
  const sku = line.sku ? `<br><small style="color:#666">${escape(line.sku)}</small>` : "";
  // With design rows below, the item row has no line under it, so the two read as one item.
  const cell = designRows(line) ? CELL.replace("border-bottom:1px solid #e3e0da", "border-bottom:0") : CELL;
  return `<tr><td style="${cell};width:60px">${image}</td><td style="${cell}">${escape(line.name)}${sku}</td>`
    + `<td style="${cell};white-space:nowrap">${money(line.price)}</td><td style="${cell}">${line.quantity}</td><td style="${cell};white-space:nowrap">${money(line.price * line.quantity)}</td></tr>`
    + designRows(line);
}

// The whole sheet as an HTML page, in the order's language.
// For the customer's own view after paying, a payment not yet reported reads just "credit card", since the report may still be on its way.
export function orderSheet(order, siteUrl, { customer = false } = {}) {
  const lang = order.lang === "en" ? "en" : "he";
  const t = LABELS[lang];
  const address = order.address ?? {};
  const payment = order.payment;
  // The sale discount, already taken off the total; older orders have none.
  const discount = Number(order.discount) || 0;
  const when = new Date(order.createdAt).toLocaleString(lang === "he" ? "he-IL" : "en-GB", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "medium" });
  const paid = [
    t.pay[customer && paymentKey(order) === "pending" ? "old-card" : paymentKey(order)] ?? t.pay.phone,
    payment?.reference && `${t.reference}: ${payment.reference}`,
    Number(payment?.payments) > 1 && `${t.installments}: ${payment.payments}`,
    order.oldStatus && `${t.oldStatus}: ${order.oldStatus}`,
  ].filter(Boolean).join(" · ");
  const dir = lang === "he" ? "rtl" : "ltr";
  const html = `<!doctype html><html lang="${lang}" dir="${dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(t.number)} ${order.number}</title></head>
<body style="margin:0;padding:16px;background:#fff;color:#222;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5">
<div dir="${dir}" style="max-width:640px;margin:0 auto;direction:${dir};text-align:${dir === "rtl" ? "right" : "left"}">
<h1 style="font-size:18px;text-align:center;margin:0 0 6px">${escape(t.number)} <span style="color:#c0392b">${order.number}</span></h1>
<p style="text-align:center;font-weight:bold;margin:0 0 6px">${escape(t.thanks)} - ${escape(STORE_NAME[lang])}</p>
<h2 style="font-size:16px;text-align:center;margin:14px 0 6px">${escape(t.items)}</h2>
<table role="presentation" style="width:100%;border-collapse:collapse">
<tr><td style="${HEAD}" colspan="2">${escape(t.item)}</td><td style="${HEAD}">${escape(t.price)}</td><td style="${HEAD}">${escape(t.quantity)}</td><td style="${HEAD}">${escape(t.sum)}</td></tr>
${order.lines.map((line) => itemRow(line, siteUrl)).join("\n")}
<tr><td style="${CELL}" colspan="4">${escape(t.subtotal)}</td><td style="${CELL}">${money(order.total + discount)}</td></tr>
${discount ? `<tr><td style="${CELL};color:#1e7d32" colspan="4">${escape(t.discount)}</td><td style="${CELL};color:#1e7d32;white-space:nowrap"><span dir="ltr">-${money(discount)}</span></td></tr>` : ""}
${order.deliveryPaid ? "" : `<tr><td style="${CELL}" colspan="3">${escape(t.delivery)}</td><td style="${CELL}">${escape(t.shipping)}</td><td style="${CELL}">${money(0)}</td></tr>`}
<tr><td style="${CELL};font-weight:bold" colspan="4">${escape(t.total)}</td><td style="${CELL};font-weight:bold">${money(order.total)}</td></tr>
</table>
<p style="margin:10px 0">${escape(t.time)}: ${escape(when)}</p>
<h2 style="font-size:16px;text-align:center;margin:14px 0 6px">${escape(t.customer)}</h2>
<table role="presentation" style="width:100%;border-collapse:collapse">
${[
    detail(t.name, order.name), detail(t.phone, order.phone), detail(t.phone2, order.phone2), detail(t.email, order.email),
    detail(t.city, address.city), detail(t.street, [address.street, address.house].filter(Boolean).join(" ")), detail(t.entrance, address.entrance),
    detail(t.floor, address.floor), detail(t.apartment, address.apartment), detail(t.entryCode, address.entryCode), detail(t.zip, address.zip),
    detail(t.note, order.note), detail(t.elevator, order.elevator && (order.elevator === "yes" ? t.yes : t.no)), detail(t.payment, paid),
  ].join("")}
</table>
</div></body></html>`;
  // Mail apps such as Gmail drop the page's own direction, so every table and cell carries it too.
  const align = dir === "rtl" ? "right" : "left";
  return html.replaceAll("<table ", `<table dir="${dir}" `).replaceAll('<td style="', `<td style="text-align:${align};`);
}

// The two emails for a new order: one for the store (replies go to the customer) and one for the customer.
export function orderMails(order, siteUrl, storeEmail) {
  const html = orderSheet(order, siteUrl);
  const t = LABELS[order.lang === "en" ? "en" : "he"];
  const customer = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(order.email) ? order.email : "";
  return [
    { to: storeEmail, subject: LABELS.he.storeSubject(order), html, replyTo: customer },
    ...(customer ? [{ to: customer, subject: t.customerSubject(order), html, replyTo: storeEmail }] : []),
  ];
}
