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

export function showContact(orderId: string, field: "phone" | "address") {
  return unwrap(
    api.POST("/api/v1/me/store/orders/{order_id}/contact", {
      params: { path: { order_id: orderId } },
      body: { field },
    }),
  );
}

export async function translate(
  text: string,
  target: string,
): Promise<{ text: string | null; simple: boolean }> {
  const out = await unwrap(
    api.POST("/api/v1/ai/translate", { body: { text, target: target as "fr" | "ar" | "en" } }),
  );
  return { text: out.translated, simple: out.engine === "internal" };
}

export function checkDraft(text: string, signal?: AbortSignal) {
  return unwrap(api.POST("/api/v1/content-check", { body: { text }, signal }));
}

export const uploadPhoto = uploadMedia;

export function openOrderConversation(orderId: string) {
  return unwrap(api.POST("/api/v1/me/conversations", { body: { order_id: orderId } }));
}
