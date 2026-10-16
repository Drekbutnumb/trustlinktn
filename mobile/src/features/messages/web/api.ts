// SYNCED FROM frontend/src/features/messages/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The Messages page's calls (build map MSG-1…6; contract `docs/contracts/section-7b-messages-tickets.md`):
 * my conversations, one conversation with the order's events merged, writing (guarded by the server:
 * label words refused, numbers masked, a store asking to be paid first flagged), reading, the
 * store's ready replies, the buyer's contact on an order (each display logged), translation.
 */
import { api, unwrap } from "@/lib/api";
import { uploadMedia } from "@/lib/api/uploads";

import type { Filter } from "./data";

const conv = (id: string) => ({ path: { conversation_id: id } });

export function listConversations(
  q: { filter: Filter; q?: string; cursor?: string | null },
  signal?: AbortSignal,
) {
  return unwrap(
    api.GET("/api/v1/me/conversations", {
      params: { query: { filter: q.filter, q: q.q || undefined, cursor: q.cursor ?? undefined } },
      signal,
    }),
  );
}
export type ConversationPage = Awaited<ReturnType<typeof listConversations>>;
export type ConversationRow = ConversationPage["items"][number];

export function getConversation(id: string, before?: string | null, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/me/conversations/{conversation_id}", {
      params: { ...conv(id), query: { before: before ?? undefined } },
      signal,
    }),
  );
}
export type ConversationStream = Awaited<ReturnType<typeof getConversation>>;
export type Conversation = ConversationStream["conversation"];
export type StreamItem = ConversationStream["items"][number];

export function sendMessage(id: string, body: { body?: string; media_id?: string }) {
  return unwrap(
    api.POST("/api/v1/me/conversations/{conversation_id}/messages", { params: conv(id), body }),
  );
}

export function markRead(id: string) {
  return unwrap(api.POST("/api/v1/me/conversations/{conversation_id}/read", { params: conv(id) }));
}

export function readyReplies(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/me/store/ready-replies", { signal }));
}

/** The buyer's phone or address on an order, for its store (logged, shown to the buyer). */
export function showContact(orderId: string, field: "phone" | "address") {
  return unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/contact", {
      params: { path: { order_id: orderId } },
      body: { field },
    }),
  );
}

/** Null when no AI provider is reachable right now (said, not an error). */
export async function translate(
  text: string,
  target: string,
): Promise<{ text: string | null; simple: boolean }> {
  const out = await unwrap(
    api.POST("/api/v1/ai/translate", { body: { text, target: target as "fr" | "ar" | "en" } }),
  );
  // without an AI key, Derja / Arabizi gets the internal normaliser's plain reading
  return { text: out.translated, simple: out.engine === "internal" };
}

/** Label words and numbers in a draft (the community's check; hints only, the server decides). */
export function checkDraft(text: string, signal?: AbortSignal) {
  return unwrap(api.POST("/api/v1/content-check", { body: { text }, signal }));
}

export const uploadPhoto = uploadMedia;

/** An order's conversation: opens it, or finds the one that exists (only its buyer or its store). */
export function openOrderConversation(orderId: string) {
  return unwrap(api.POST("/api/v1/me/conversations", { body: { order_id: orderId } }));
}
