// Card payments through Invoice4U's hosted payment page: the customer types the card on the clearing
// company's page, never on ours. Set INVOICE4U_API_KEY (the organization's API key, from Invoice4U's
// Settings) on the server to turn it on. INVOICE4U_QA=1 uses Invoice4U's test system instead of real money.
import { randomBytes } from "node:crypto";

const API_KEY = process.env.INVOICE4U_API_KEY ?? "";
const QA = process.env.INVOICE4U_QA === "1";
const ENDPOINT = `https://${QA ? "apiqa" : "api"}.invoice4u.co.il/Services/ApiService.svc/ProcessApiRequestV2`;
// The most installments a customer may choose; the store offers up to 10.
const MAX_PAYMENTS = Math.min(36, Math.max(1, Number.parseInt(process.env.INVOICE4U_MAX_PAYMENTS ?? "10", 10) || 1));
// INVOICE4U_INVOICE=1 asks Invoice4U to issue the invoice and receipt after a successful charge.
const CREATE_DOCUMENT = process.env.INVOICE4U_INVOICE === "1";
// Each wallet and the request flag that asks for it. A wallet is offered only when it is listed in
// INVOICE4U_WALLETS (e.g. "bit,applepay"), because Invoice4U has to enable it on the account first.
const WALLET_FLAGS = { bit: "IsBitPayment", applepay: "IsApplePay", googlepay: "IsGooglePay" };
const WALLETS = (process.env.INVOICE4U_WALLETS ?? "").split(",").map((name) => name.trim().toLowerCase()).filter((name) => name in WALLET_FLAGS);
const REQUEST_TIMEOUT_MS = 15000;
const REPORT_VALUE_LENGTH = 200;
// Invoice4U's payment type: one charge, or a charge split into installments.
const TYPE = { regular: 1, installments: 2 };

// An Israeli phone as digits only (0501234567): Invoice4U's payment page can fail on other shapes (its error 314).
const localPhone = (phone) => String(phone ?? "").replace(/\D/g, "").replace(/^972/, "0");

export const paymentsEnabled = () => Boolean(API_KEY);
export const paymentConfig = () => ({ card: paymentsEnabled(), maxPayments: MAX_PAYMENTS, wallets: WALLETS });

// What a new card order starts with; the token is the secret part of the address Invoice4U reports back to.
export const newPayment = () => ({ method: "invoice4u", status: "pending", token: randomBytes(16).toString("hex"), live: !QA });

// How the customer chose to pay: by card (in one payment or several) or with a wallet the store offers.
export function cleanChoice(input) {
  const method = WALLETS.includes(input?.method) ? input.method : "card";
  const asked = Number.parseInt(input?.payments, 10) || 1;
  return { method, payments: method === "card" ? Math.min(MAX_PAYMENTS, Math.max(1, asked)) : 1 };
}

// Asks Invoice4U for a payment page for the order and returns its address.
// The amount comes from the order the server saved, never from the browser.
export async function paymentUrl(order, siteUrl, choice) {
  const number = String(order.number);
  const english = order.lang === "en";
  const title = `${english ? "Betak Furniture order" : "הזמנה מרהיטי ביתאק"} ${number}`;
  const request = {
    Invoice4UUserApiKey: API_KEY,
    Sum: order.total,
    Currency: "NIS",
    Type: choice.payments > 1 ? TYPE.installments : TYPE.regular,
    PaymentsNum: choice.payments,
    FullName: order.name,
    Phone: localPhone(order.phone),
    Email: order.email,
    Description: title,
    OrderIdClientUsage: number,
    IsDocCreate: CREATE_DOCUMENT,
    DocHeadline: title,
    Language: english ? "en" : "he",
    DocLanguage: english ? "en" : "he",
    // The thank-you page shows the order number and total.
    ReturnUrl: `${siteUrl}/paid?order=${number}&total=${order.total.toFixed(2)}&key=${order.viewKey ?? ""}`,
    CallBackUrl: `${siteUrl}/api/invoice4u/callback?order=${number}&token=${order.payment.token}`,
    IsQaMode: QA,
    Platform: "betak.co.il",
  };
  if (choice.method !== "card") request[WALLET_FLAGS[choice.method]] = true;

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ request }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await response.text();
  // A refusal can come back as a web page instead of JSON.
  const answer = text.trim().startsWith("{") ? JSON.parse(text)?.d : null;
  const page = String(answer?.ClearingRedirectUrl ?? "");
  // Anything but an https address in this field is the clearing company's error text.
  if (!page.startsWith("https://")) {
    const errors = (answer?.Errors ?? []).map((error) => `${error.ID} ${error.Error}`).join(", ");
    // The answer repeats the request, so the key is cut out of anything that is kept.
    const reason = (errors || page || text.slice(0, REPORT_VALUE_LENGTH)).replaceAll(API_KEY, "***");
    throw new Error(`Invoice4U gave no payment page: HTTP ${response.status} ${reason}`);
  }
  return page;
}

// Long digit runs could be card numbers; they are never stored, even if Invoice4U sends one.
const safeValue = (value) => String(value ?? "").slice(0, REPORT_VALUE_LENGTH).replace(/\d{9,}/g, (run) => `…${run.slice(-4)}`);

// What Invoice4U reported for a payment. Its report is a form field named Data that holds JSON,
// where every value is text and true is written "True".
export function readCallback(body, order) {
  const data = JSON.parse(new URLSearchParams(body).get("Data") ?? "{}");
  const paid = String(data.Success).toLowerCase() === "true";
  const amount = Number.parseFloat(data.Amount);
  const amountMatches = Number.isNaN(amount) ? null : Math.abs(amount - order.total) < 0.01;
  const sameOrder = String(data.OrderIdClientUsage ?? order.number) === String(order.number);
  const status = !paid || !sameOrder ? "failed" : amountMatches === false ? "amount-mismatch" : "reported";
  return {
    status,
    amount: Number.isNaN(amount) ? null : amount,
    reference: safeValue(data.PaymentId || data.ClearingTraceId || data.AuthNumber),
    payments: safeValue(data.AllPaymentsNum),
    card: safeValue([data.CardBrandName, data.CardSuffix].filter(Boolean).join(" ")),
    document: safeValue(data.DocumentNumber),
    error: safeValue(data.ErrorMessage),
    reportedAt: new Date().toISOString(),
  };
}
