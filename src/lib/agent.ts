// The store's AI agent: sends the chat to the AI model and turns its answer into product suggestions.
import { PRODUCTS, productById, type Product } from "../data/catalog";
import colours from "../data/colors.json";
import { cutoutOf } from "../data/cutouts";
import { detailsOf, POLICIES } from "../data/details";
import fabrics from "../data/fabrics.json";
import { catalogsFor } from "../data/fabrics";
import { isMattress, rulesFor } from "./custom";
import { colourName } from "./colours";
import { TEXT, type Lang } from "../i18n/text";
import { agentPagesText, describePage, isAgentPage } from "./agentPages";
import { buildRoom, roomTotal, slotForProduct, type Piece, type RoomKey } from "./designer";
import { countStep } from "./visits";
import { DEPTH_RANGE, sizeOf, WALL_RANGE, type RoomDimensions } from "./measure";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AgentReply {
  message: string;
  // Suggested products; null when the answer suggests none.
  pieces: Piece[] | null;
  budget: number | null;
  // The room's measurements, when the visitor gave them.
  dimensions: RoomDimensions | null;
  // A page of the site that answers the question better, e.g. "shipping" or "beds".
  page: string | null;
  // Products the visitor asked the agent to put in the cart (eSentriX only); null when none.
  addToCart: Piece[] | null;
  // True when the visitor asked the agent to check out.
  checkout: boolean;
  // Short follow-ups the visitor can tap.
  suggestions: string[];
  source: "ai" | "rules";
}

interface AgentContext {
  // The products suggested so far (the visitor's current room).
  pieces: Piece[];
  budget: number;
  dimensions: RoomDimensions;
  lang: Lang;
  // The product page the visitor is on, if any.
  viewing?: Product;
  // The page the visitor is on right now.
  route: string;
  // Search: answer from the whole catalog and suggest more products.
  search?: boolean;
  // What is in the visitor's cart, so the agent can suggest what goes with it.
  cart?: { product: Product; quantity: number }[];
}

type Ask = (system: string, messages: ChatMessage[]) => Promise<string>;

const AGENT_ENDPOINT = "/api/designer";
const MAX_PIECES = 6;
const MAX_QUANTITY = 8;
const MAX_SEARCH_RESULTS = 12;
const MAX_SUGGESTIONS = 4;
const ESENTRIX_SESSION = "betak.esentrix";

// The size lines of a product's specs (length, width, depth, height, diameter, other sizes), in cm.
const SIZE_SPEC = /^(length|width|depth|height|diameter|seat height|size|more sizes|mattress)/i;
const sizesOf = (product: Product) => detailsOf(product, "en").specs.filter((spec) => SIZE_SPEC.test(spec)).join("; ");
// The colours read from the product's photo: its main colour and, when there is one, its legs or frame.
const PRODUCT_COLOURS: Record<string, string[] | undefined> = colours.products;
const coloursOf = (product: Product) => (PRODUCT_COLOURS[product.id] ?? []).map((hex) => colourName(hex)).join(" with ");
// Like the product page: every upholstered piece can be made in the fabrics it offers (all of them when its photos show none).
const fabricsOf = (product: Product) => (rulesFor(product) && !isMattress(product) ? catalogsFor(product).map((catalog) => catalog.id).join(",") : "");
const catalogLine = (product: Product) =>
  [product.id, product.category, product.name.en, product.name.he, product.price, coloursOf(product), sizesOf(product), fabricsOf(product)].join("|");
// Like the designer, the agent offers pieces that can be shown standing in the room (any rug works).
const CATALOG = PRODUCTS.filter((product) => product.category === "rugs" || cutoutOf(product)).map(catalogLine).join("\n");
// Search looks through every product, also those that cannot be shown standing in a room.
const FULL_CATALOG = PRODUCTS.map(catalogLine).join("\n");
// Every fabric colour the store offers, by its code on the fabric chart, with a name and the colour measured from the chart's photo.
const FABRICS = fabrics.catalogs.map((catalog) => `${catalog.id}: ${catalog.swatches.map((swatch) => `${swatch.code} ${colourName(swatch.color)} ${swatch.color}`).join(", ")}`).join("\n");

// What the store says about one product, for the AI.
function productFacts(product: Product): string[] {
  const details = detailsOf(product, "he");
  return [
    `About product ${product.id} (${product.name.he} / ${product.name.en}), price ${product.price} ILS${product.listPrice > product.price ? `, was ${product.listPrice} ILS` : ""}:`,
    ...details.paragraphs,
    ...details.specs,
  ];
}

function instructions({ pieces, budget, dimensions, lang, viewing, route, search }: AgentContext): string {
  const current = pieces.map((piece) => `${piece.product.id} ${piece.product.name.en} x${piece.quantity}`).join(", ") || "none";
  return [
    "You are the sales and interior design assistant of Betak, a furniture store in Israel. You help visitors find furniture, answer questions and design rooms, using only Betak's catalog. Your name is \"המעצב של ביתאק\" (in English: the Betak Designer).",
    "Catalog, one product per line as id|category|English name|Hebrew name|price in ILS|colours in its photo|sizes in cm|fabric catalogs it can be made in:",
    search ? FULL_CATALOG : CATALOG,
    "Fabric catalogs, one per line as catalog id: code name measured-colour, ...:",
    FABRICS,
    search ? `The visitor typed this into the site's search box. Find the products that best match it (up to ${MAX_SEARCH_RESULTS}), best match first, and say in one sentence why they fit.` : "",
    `Products in the visitor's room so far (product id, name x quantity): ${current}. Budget for a room: ${budget} ILS.`,
    `The room is ${dimensions.wall} m along its main wall and ${dimensions.depth} m deep, unless the visitor gives other measurements.`,
    viewing ? `The visitor is looking at product ${viewing.id} (${viewing.name.en}) right now.` : "",
    ...(viewing ? productFacts(viewing) : []),
    `The visitor is on: ${describePage(route)}. Help with what that page is about first.`,
    "Pages of the site, one per line as key: what it is:",
    agentPagesText(),
    "Delivery notes:",
    ...POLICIES.en.delivery,
    "Rules:",
    `- Use only ids from the catalog. Suggest up to ${MAX_PIECES} different products.`,
    "- A room you design has no rug; suggest a rug only when the visitor asks for one.",
    "- Dining chairs come in quantities of 4 or 6; everything else is quantity 1 unless the visitor asks.",
    "- When designing a room, keep the total within the budget unless the visitor says otherwise. If they name a budget, use it.",
    "- Match what the visitor describes: room type, size, colours, mood, who lives there.",
    "- Size the room to its measurements: under 15 square metres take 2 or 3 pieces and no corner sofa; over 25 take more. Leave an 80 cm walkway.",
    "- Answer questions about the product the visitor is looking at from its description and specs above. Never invent details or customer reviews; for reviews, point to the store's Google reviews.",
    "- Sizes: answer from the product's sizes above. When a size is not listed, say the store will confirm it.",
    "- \"This\", \"it\" or \"the sofa\" (the table, the bed...) mean the product the visitor is looking at, or else that kind of piece in their room above.",
    "- Colours: a product's colours are what it looks like in its photo. A product with fabric catalogs can be made in any colour of those catalogs: name the codes (e.g. RADO-7) that fit what the visitor asks for. Asked which colours there are, give the colour families with a few codes each and say how many colours the catalogs hold; never just send them to WhatsApp for colours. The colour names are approximate and the measured colours come from a photo, so they look darker than the fabric; use both to judge. Upholstered pieces without catalogs can be ordered in other colours; the store confirms which.",
    "- Complete the look: when the visitor is interested in a product (looks at it, asks about it or wants to buy it), also suggest 1 or 2 products from other categories that go with it, and say in one short sentence why. Sofa or corner sofa: a coffee table, a TV unit or sideboard set, a rug, an armchair. Bed: a mattress of its size, a dresser or an ottoman. Dining table: 4 or 6 chairs, a sideboard. Armchair: a coffee table or a rug. Mattress: a bed of its size. Put the product and the suggestions in \"pieces\". Do not repeat a suggestion the visitor turned down.",
    "- What goes with what: match sizes (a coffee table about half to two thirds of the sofa's length; a rug wider than the sofa) and colours. Light neutral sofas (white, cream, beige, light grey) go with natural wood, walnut, black metal or marble and one accent colour; dark or colourful sofas (anthracite, navy, green, petrol, burgundy) with light wood, white or marble and a light rug; keep one wood tone in a room; a rug a shade lighter or darker than the sofa, not the same.",
    "- For anything the catalog and the delivery notes do not cover (stock, exact dates), say the store will confirm on WhatsApp.",
    "- Never call the furniture \"custom-made\" (in Hebrew never \"התאמה אישית\"); say it is made in the visitor's sizes (\"במידות שלכם\").",
    `- Write to the visitor in their language (default: ${lang === "he" ? "Hebrew" : "English"}), warm and brief: 2 or 3 sentences.`,
    "- When a page of the site answers the visitor better (all the beds, the shipping policy, the terms, the room designer), set \"page\" to its key so they get a button to it. Do not link to the page they are already on.",
    "Answer with one JSON object and nothing else:",
    '{"message": string, "pieces": [{"id": number, "quantity": number}] | null, "budget": number | null, "wall": number | null, "depth": number | null, "page": string | null}',
    '"wall" and "depth" are the room measurements in metres, only when the visitor states them.',
    'Set "pieces" to the products you suggest (for a room: the full room), or to null when no products are involved.',
  ].filter(Boolean).join("\n");
}

// Inside a Claude artifact the page can ask Claude directly.
async function previewAsk(): Promise<Ask | null> {
  const claude = (window as { claude?: { use: (name: string) => Promise<unknown> } }).claude;
  const sample = (await claude?.use("sample")) as ((input: ChatMessage[], options: { cache: boolean }) => Promise<{ text: string }>) | null | undefined;
  if (!sample) return null;
  // This channel has no system prompt, so the instructions ride on the first message.
  return async (system, [first, ...rest]) => (await sample([{ ...first, content: `${system}\n\nCustomer: ${first.content}` }, ...rest], { cache: false })).text;
}

// The eSentriX conversation this tab has open; the designer and the search share it.
function savedSession(): unknown {
  try {
    return JSON.parse(sessionStorage.getItem(ESENTRIX_SESSION) ?? "null");
  } catch {
    return null;
  }
}

function saveSession(session: unknown) {
  try {
    if (session) sessionStorage.setItem(ESENTRIX_SESSION, JSON.stringify(session));
  } catch {
    // Without storage each answer starts a new eSentriX conversation, which still works.
  }
}

// What the store's server passes to the eSentriX agent when it is switched on: the cart, the product in view and the session.
function esentrixContext({ lang, viewing, cart = [] }: AgentContext) {
  return {
    lang,
    viewing: viewing ? viewing.name[lang] : "",
    cart: cart.map(({ product, quantity }) => ({ id: product.id, name: product.name[lang], quantity, price: product.price })),
    session: savedSession(),
  };
}

// On the real site the chat goes through the store's own server, which calls the eSentriX agent or Gemini on Vertex AI.
const serverAsk = async (system: string, messages: ChatMessage[], conversation: Conversation, context: AgentContext) => {
  const response = await fetch(AGENT_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ system, messages, conversation, esentrix: esentrixContext(context) }),
  });
  if (!response.ok) throw new Error(`Designer server answered ${response.status}`);
  const answer = (await response.json()) as { text: string; esentrix?: unknown };
  saveSession(answer.esentrix);
  return answer.text;
};

const clamp = (value: number, range: { min: number; max: number }) => Math.min(Math.max(value, range.min), range.max);

// Measurements are kept only when both are given, and inside what the designer can draw.
function toDimensions(wall?: number | null, depth?: number | null): RoomDimensions | null {
  if (typeof wall !== "number" || typeof depth !== "number" || !(wall > 0) || !(depth > 0)) return null;
  return { wall: clamp(wall, WALL_RANGE), depth: clamp(depth, DEPTH_RANGE) };
}

type PieceIds = { id: number; quantity?: number }[] | null | undefined;

// Anything the model invented is dropped; only real catalog products stay.
const toPieces = (ids: PieceIds): Piece[] =>
  (Array.isArray(ids) ? ids : []).flatMap(({ id, quantity }) => {
    const product = productById(Number(id));
    return product ? [{ slot: slotForProduct(product), product, quantity: Math.min(Math.max(Math.round(quantity ?? 1), 1), MAX_QUANTITY) }] : [];
  });

function parseReply(text: string, limit = MAX_PIECES): AgentReply {
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const answer = JSON.parse(json) as { message?: string; pieces?: PieceIds; budget?: number | null; wall?: number | null; depth?: number | null; page?: unknown; add?: PieceIds; checkout?: unknown; suggestions?: unknown };
  if (!answer.message) throw new Error("The agent's answer had no message");

  const pieces = toPieces(answer.pieces);
  const added = toPieces(answer.add);
  const suggestions = Array.isArray(answer.suggestions) ? answer.suggestions.filter((item): item is string => typeof item === "string" && item.trim() !== "") : [];

  return {
    message: answer.message,
    pieces: pieces.length > 0 ? pieces.slice(0, limit) : null,
    budget: typeof answer.budget === "number" && answer.budget > 0 ? answer.budget : null,
    dimensions: toDimensions(answer.wall, answer.depth),
    // Only real pages of the site; anything else the model names is dropped.
    page: isAgentPage(answer.page) ? answer.page : null,
    addToCart: added.length > 0 ? added : null,
    checkout: answer.checkout === true,
    suggestions: suggestions.slice(0, MAX_SUGGESTIONS),
    source: "ai",
  };
}

const mentions = (text: string, words: RegExp) => words.test(text.toLowerCase());

// Without AI, read the basics (room, size, budget) from the message and build by rules.
function rulesReply(request: string, { budget, dimensions, lang }: AgentContext): AgentReply {
  const room: RoomKey = mentions(request, /bedroom|bed\b|שינה|מיטה/) ? "bedroom" : mentions(request, /dining|אוכל/) ? "dining" : "living";
  // "4x3.5", "4 על 3.5" or "4 by 3.5" are room measurements in metres.
  const measured = request.match(/(\d(?:\.\d)?)\s*(?:x|×|על|by)\s*(\d(?:\.\d)?)/i);
  const statedRoom = measured ? toDimensions(Number(measured[1]), Number(measured[2])) : null;
  const size = statedRoom ? sizeOf(statedRoom) : mentions(request, /small|tiny|קטן|קטנה/) ? "small" : mentions(request, /large|big|גדול|גדולה/) ? "large" : sizeOf(dimensions);
  const stated = request.replace(/,/g, "").match(/\d{4,6}/);
  const cheaper = mentions(request, /cheaper|less|זול|פחות/);
  const newBudget = stated ? Number(stated[0]) : cheaper ? Math.round(budget * 0.8) : budget;
  const pieces = buildRoom(room, size, newBudget, { liked: [], skipped: [] }, 3);

  return { message: TEXT[lang].agentRules(roomTotal(pieces)), pieces, budget: newBudget, dimensions: statedRoom, page: null, addToCart: null, checkout: false, suggestions: [], source: "rules" };
}

// What the server is told about the conversation, so the store can read it later: a random id per chat in this
// browser tab (the designer and the search each have their own), the page and the language. Nothing about the visitor.
interface Conversation { id: string; kind: "designer" | "search"; page: string; product?: number; lang: Lang }

function conversationId(kind: Conversation["kind"]): string {
  const key = `betak.chat.${kind}`;
  try {
    const saved = sessionStorage.getItem(key);
    if (saved) return saved;
    const id = [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return "";
  }
}

// Uses Claude inside the Claude preview, the store's server everywhere else, and rules if both fail.
export async function askAgent(messages: ChatMessage[], context: AgentContext): Promise<AgentReply> {
  const system = instructions(context);
  // The dashboard counts visits that asked the designer or the search a question.
  countStep(context.search ? "search-ask" : "designer-ask");
  try {
    const kind = context.search ? "search" : "designer";
    const conversation: Conversation = { id: conversationId(kind), kind, page: context.route, product: context.viewing ? Number(context.viewing.id) : undefined, lang: context.lang };
    const preview = await previewAsk();
    const reply = preview ? await preview(system, messages) : await serverAsk(system, messages, conversation, context);
    return parseReply(reply, context.search ? MAX_SEARCH_RESULTS : MAX_PIECES);
  } catch {
    // The designer could not answer; counted so the store sees when it is down.
    if (!context.search) countStep("designer-offline");
    return rulesReply(messages[messages.length - 1].content, context);
  }
}
