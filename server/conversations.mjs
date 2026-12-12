// Conversations with the site's AI assistant and its search, kept so the store can read what shoppers ask.
// One Firestore document per conversation ("conversations/<id>", the id a random one from the browser), rewritten
// on every turn with the whole exchange. No name, phone or email is kept: numbers and addresses typed in a
// message are masked before saving. Local runs with ORDERS_STORE=memory keep them in memory.

import { firestore, fromFields, toFields } from "./orders.mjs";

const KINDS = ["designer", "search"];
const MAX_TURNS = 60;
const MAX_TEXT = 2000;
const MAX_PRODUCTS = 12;
const LIST_LIMIT = 300;
const DAY_MS = 24 * 60 * 60 * 1000;

// Phone numbers (Israeli and international) and email addresses become a placeholder.
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
export const masked = (text) => String(text ?? "").replace(EMAIL, "[email]").replace(PHONE, "[phone]").slice(0, MAX_TEXT);

const validId = (id) => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
const productIds = (value) => (Array.isArray(value) ? value : []).map(Number).filter(Number.isInteger).slice(0, MAX_PRODUCTS);

// The assistant's answer as the site reads it: its message and the products it suggested.
function answerOf(reply) {
  try {
    const answer = JSON.parse(reply.slice(reply.indexOf("{"), reply.lastIndexOf("}") + 1));
    return { text: masked(answer.message), products: productIds((answer.pieces ?? []).map((piece) => piece?.id)) };
  } catch {
    return { text: "", products: [] };
  }
}

// The conversation to keep after one turn, or null when the request is not one to keep.
// `messages` are the turns the browser sent (the whole exchange so far); `reply` is the assistant's raw answer.
export function conversationOf(input, reply) {
  const about = input?.conversation;
  if (!validId(about?.id) || !Array.isArray(input?.messages)) return null;
  const turns = input.messages.slice(-MAX_TURNS + 1)
    .filter((turn) => turn?.role === "user" || turn?.role === "assistant")
    .map((turn) => ({ role: turn.role, text: masked(turn.content), products: [] }));
  const answer = answerOf(reply);
  if (answer.text) turns.push({ role: "assistant", ...answer });
  if (!turns.some((turn) => turn.role === "user" && turn.text)) return null;
  return {
    id: about.id,
    kind: KINDS.includes(about.kind) ? about.kind : "designer",
    lang: about.lang === "en" ? "en" : "he",
    page: /^[a-z0-9-]{1,40}$/.test(about.page ?? "") ? about.page : "",
    product: Number.isInteger(about.product) ? about.product : 0,
    turns,
    updatedAt: new Date(),
  };
}

function firestoreStore(cloud) {
  const { call } = firestore(cloud);
  return {
    async put(conversation) {
      const { id, ...fields } = conversation;
      await call(`/conversations/${id}`, { method: "PATCH", body: { fields: toFields(fields) } });
    },
    // Newest first, within the last `days`; a conversation started when Firestore first saved it.
    async list(days) {
      const since = new Date(Date.now() - days * DAY_MS).toISOString();
      const rows = await call(":runQuery", {
        method: "POST",
        body: { structuredQuery: {
          from: [{ collectionId: "conversations" }],
          where: { fieldFilter: { field: { fieldPath: "updatedAt" }, op: "GREATER_THAN_OR_EQUAL", value: { timestampValue: since } } },
          orderBy: [{ field: { fieldPath: "updatedAt" }, direction: "DESCENDING" }], limit: LIST_LIMIT,
        } },
      });
      return rows.filter((row) => row.document).map(({ document }) => ({ ...fromFields(document.fields), id: document.name.split("/").pop(), startedAt: document.createTime }));
    },
  };
}

// In-memory store for local runs.
function memoryStore() {
  const kept = new Map();
  return {
    async put(conversation) {
      const startedAt = kept.get(conversation.id)?.startedAt ?? new Date().toISOString();
      kept.set(conversation.id, { ...conversation, updatedAt: conversation.updatedAt.toISOString(), startedAt });
    },
    async list(days) {
      const since = new Date(Date.now() - days * DAY_MS).toISOString();
      return [...kept.values()].filter((item) => item.updatedAt >= since).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, LIST_LIMIT);
    },
  };
}

export const createConversationStore = (cloud) => (process.env.ORDERS_STORE === "memory" ? memoryStore() : firestoreStore(cloud));
