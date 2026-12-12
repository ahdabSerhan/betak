import { adminFetch, type AdminStatus } from "./orders";

// What a shopper and the site assistant said, as the server kept it (phones and emails already hidden).
export interface ConversationTurn { role: "user" | "assistant"; text: string; products: { id: string; name: string }[] }
export interface Conversation {
  id: string;
  kind: "designer" | "search";
  lang: string;
  page: string;
  product: { id: string; name: string } | null;
  started: string;
  updated: string;
  turns: ConversationTurn[];
}

export async function listConversations(token: string, days: number): Promise<{ status: AdminStatus; conversations: Conversation[] }> {
  const { status, data } = await adminFetch(`/api/admin/conversations?days=${days}`, token).catch(() => ({ status: "error" as const, data: null }));
  return { status, conversations: data?.conversations ?? [] };
}
