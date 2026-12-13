// Betak's own chat answered by the eSentriX agent: the site keeps its look, eSentriX's discover API gives the answer.
// On when ESENTRIX_STORE names Betak's store in CommerceOS; when eSentriX fails, the server falls back to Gemini.

const API = process.env.ESENTRIX_API ?? "https://core-backend-230492521256.me-west1.run.app";
const STORE = process.env.ESENTRIX_STORE ?? "";
// eSentriX turns a store's channels on and off by name; a website chat is "web".
const CHANNEL = "web";
const TIMEOUT_MS = 30_000;
const MAX_PIECES = 12;
const MAX_QUANTITY = 8;
const MAX_SUGGESTIONS = 4;
const MAX_MESSAGE = 2000;

export const esentrixOn = () => STORE !== "";

async function post(path, body, token = "") {
  const response = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { "x-user-token": token } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`eSentriX answered ${response.status} for ${path}`);
  return response.json();
}

// The browser keeps its eSentriX session and sends it back, so the conversation continues across pages and servers.
const validSession = (session) =>
  ["userId", "sessionId", "token"].every((key) => typeof session?.[key] === "string" && session[key].length > 0 && session[key].length < 2000);

async function openSession(previous) {
  if (validSession(previous)) return previous;
  const started = await post("/api/session/init", { store_id: STORE });
  return { userId: started.user_id, sessionId: started.session_id, token: started.user_token ?? "" };
}

// The visitor's cart as eSentriX reads it, so the agent can suggest what goes with it.
function cartOf(lines) {
  return (Array.isArray(lines) ? lines : []).slice(0, 30).flatMap((line) => {
    const quantity = Math.round(Number(line?.quantity));
    if (!Number.isInteger(Number(line?.id)) || !(quantity > 0)) return [];
    return [{ id: String(line.id), name: String(line.name ?? "").slice(0, 200), quantity, price: Number(line.price) || 0, currency: "ILS" }];
  });
}

export function discoverRequest({ session, message, lang, cart, viewing }) {
  const lines = cartOf(cart);
  return {
    message: String(message ?? "").slice(0, MAX_MESSAGE),
    channel: CHANNEL,
    session: { user_id: session.userId, session_id: session.sessionId },
    store: { store_id: STORE },
    agent_config: { language: lang === "en" ? "EN" : "HE", max_items: 10 },
    personalization: { timezone: "Asia/Jerusalem" },
    cart: lines,
    cart_total: lines.reduce((sum, line) => sum + line.price * line.quantity, 0),
    // The product page the visitor is on, so "this sofa" and the matching suggestions are about it.
    looking_at: String(viewing ?? "").slice(0, 200),
  };
}

const PRODUCT_PATH = /\/product\/(\d+)(?:-|$)/;

// Betak's product for one eSentriX item: by the product page it came from, by its id, or by a name only one product has.
// CommerceOS gives items its own ids, so an id counts only when the item's name agrees; anything unmatched is dropped,
// so the chat never shows a product the store does not sell.
export function productIdOf(item, catalog) {
  const byId = new Map(catalog.map((product) => [product.id, product]));
  const titles = [item?.title, item?.product_name, ...Object.values(item?.title_i18n ?? {})].map((title) => String(title ?? "").trim()).filter(Boolean);
  const named = (product) => titles.length === 0 || titles.includes(product.name.he) || titles.includes(product.name.en);
  const page = Object.values(item?.metadata ?? {}).map((value) => String(value).match(PRODUCT_PATH)?.[1]).find(Boolean);
  if (byId.has(Number(page))) return Number(page);
  const fromId = byId.get(Number(String(item?.item_id ?? "").match(/(\d+)$/)?.[1]));
  if (fromId && named(fromId)) return fromId.id;
  // Several products can share a name (two models called Camila), so a name counts only when it fits one product.
  const matches = titles.length > 0 ? catalog.filter((product) => named(product)) : [];
  if (matches.length === 1) return matches[0].id;
  // The store's website words some titles differently ("ספה תלת דגם ספיידר"), so a model name only one product has also counts.
  const models = titles.map((title) => title.split(" דגם ").at(-1)).filter((model, i) => model !== titles[i]);
  const byModel = models.length > 0 ? catalog.filter((product) => product.he && models.includes(product.he)) : [];
  return byModel.length === 1 ? byModel[0].id : null;
}

const quantityOf = (value) => Math.min(Math.max(Math.round(Number(value) || 1), 1), MAX_QUANTITY);

// eSentriX's answer in the shape the site's chat already reads (the same JSON Gemini returns), plus the agent's actions.
export function replyText(answer, catalog) {
  const toPiece = (item, quantity) => {
    const id = productIdOf(item, catalog);
    return id ? [{ id, quantity: quantityOf(quantity) }] : [];
  };
  const byItemId = new Map((answer?.products ?? []).map((choice) => [String(choice?.product?.item_id), choice.product]));
  const pieces = (answer?.products ?? []).flatMap((choice) => toPiece(choice?.product, 1)).slice(0, MAX_PIECES);

  // What the visitor asked the agent to put in the cart; an item it did not show is matched by its id alone.
  const actions = answer?.user_actions ?? {};
  const asked = actions.add_to_cart?.item_ids ?? [];
  const add = asked.flatMap((itemId, index) => toPiece(byItemId.get(String(itemId)) ?? { item_id: itemId }, actions.add_to_cart?.quantities?.[index]));

  return JSON.stringify({
    message: String(answer?.continuation ?? ""),
    pieces: pieces.length > 0 ? pieces : null,
    budget: null,
    wall: null,
    depth: null,
    page: null,
    add: add.length > 0 ? add : null,
    checkout: actions.action_type === "CHECKOUT",
    suggestions: (answer?.suggestions ?? []).map(String).slice(0, MAX_SUGGESTIONS),
  });
}

// One turn with the eSentriX agent; eSentriX keeps the conversation, so only the newest message is sent.
export async function askEsentrix({ messages, lang, cart, viewing, session }, catalog) {
  const latest = [...(messages ?? [])].reverse().find((turn) => turn?.role === "user");
  if (!latest?.content) throw new Error("No question to ask eSentriX");
  const current = await openSession(session);
  const answer = await post("/api/ucp/discover", discoverRequest({ session: current, message: latest.content, lang, cart, viewing }), current.token);
  if (!answer?.continuation) throw new Error("eSentriX gave no answer");
  return { text: replyText(answer, catalog), session: current };
}
