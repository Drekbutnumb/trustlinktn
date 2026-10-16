/**
 * The conversation's pure state: the website's `chatReducer` and its converters
 * (frontend/src/features/assistant/hooks/useAssistantChat.ts), plus `reset` for the phone,
 * where the thread outlives the screen and is dropped when the person using the app changes.
 */
import type { ApiError } from "@/lib/api";

import type {
  AssistantAnswer,
  AssistantMessage,
  AssistantReply,
  ChatError,
  ChatErrorKind,
  ChatMessage,
  ChatStatus,
  FeedbackState,
  UserMessage,
} from "./types";

export interface ChatState {
  /** false once a call of this chat answered 404 (module off); combined with the probe. */
  available: boolean;
  status: ChatStatus;
  /** Continues the same thread on the backend. */
  conversationId: string | null;
  messages: ChatMessage[];
  /** The last failed send, shown under the messages with "Réessayer". */
  error: ChatError | null;
}

export type ChatAction =
  | { type: "sent"; message: UserMessage }
  | { type: "retrying" }
  | { type: "answered"; reply: AssistantReply; conversationId: string }
  | { type: "failed"; error: ChatError }
  | { type: "unavailable" }
  | { type: "conversation_dropped" }
  | { type: "restoring" }
  | { type: "restored"; messages: ChatMessage[] }
  | { type: "restore_failed" }
  | { type: "feedback"; id: string; feedback: FeedbackState }
  | { type: "reset"; conversationId: string | null };

export const initialChatState: ChatState = {
  available: true,
  status: "idle",
  conversationId: null,
  messages: [],
  error: null,
};

export function chatReducer(state: ChatState, action: ChatAction): ChatState {
  switch (action.type) {
    case "sent":
      return {
        ...state,
        status: "sending",
        error: null,
        messages: [...state.messages, action.message],
      };
    case "retrying":
      return { ...state, status: "sending", error: null };
    case "answered":
      return {
        ...state,
        status: "idle",
        conversationId: action.conversationId,
        messages: [...state.messages, action.reply],
      };
    case "failed":
      return { ...state, status: "idle", error: action.error };
    case "unavailable":
      return { ...state, status: "idle", available: false, error: null };
    case "conversation_dropped":
      return { ...state, conversationId: null };
    case "restoring":
      return { ...state, status: "restoring" };
    case "restored":
      return { ...state, status: "idle", messages: action.messages };
    case "restore_failed":
      return { ...state, status: "idle", conversationId: null };
    case "feedback":
      return {
        ...state,
        messages: state.messages.map((m) =>
          m.role === "assistant" && m.id === action.id ? { ...m, feedback: action.feedback } : m,
        ),
      };
    case "reset":
      return {
        ...initialChatState,
        available: state.available,
        conversationId: action.conversationId,
      };
  }
}

let sequence = 0;
export function nextId(prefix: "u" | "a"): string {
  sequence += 1;
  return `${prefix}-${sequence}`;
}

export const NO_FEEDBACK: FeedbackState = { helpful: null, pending: false };

export function replyFromAnswer(answer: AssistantAnswer): AssistantReply {
  return {
    id: nextId("a"),
    role: "assistant",
    messageId: answer.message_id,
    text: answer.answer,
    actions: answer.actions,
    sources: answer.sources,
    suggestions: answer.suggestions,
    engine: answer.engine,
    feedback: NO_FEEDBACK,
  };
}

export function messageFromStored(stored: AssistantMessage): ChatMessage {
  if (stored.role === "user") return { id: nextId("u"), role: "user", text: stored.content };
  return {
    id: nextId("a"),
    role: "assistant",
    messageId: stored.id,
    text: stored.content,
    actions: stored.actions,
    sources: [],
    suggestions: stored.suggestions,
    engine: stored.engine,
    feedback: NO_FEEDBACK,
  };
}

export function errorKind(error: ApiError): ChatErrorKind {
  if (error.isRateLimited) return "rateLimited";
  if (error.isNetworkError) return "network";
  return "generic";
}

/** A message ready to send: trimmed, cut at `max` characters; `""` = nothing to send. */
export function cleanMessage(text: string, max: number): string {
  return text.trim().slice(0, max);
}

/** Whether the thumbs may send `helpful` for this message (the website's guard). */
export function canRate(
  message: ChatMessage | undefined,
  helpful: boolean,
): message is AssistantReply {
  if (!message || message.role !== "assistant" || !message.messageId) return false;
  return !message.feedback.pending && message.feedback.helpful !== helpful;
}

/* ------------------------------------------------------------------ */
/* The log: what the chat screen lists, in order                       */
/* ------------------------------------------------------------------ */

export type LogItem =
  | { key: "greeting"; kind: "greeting" }
  | { key: "topics"; kind: "topics" }
  | { key: "restoring"; kind: "restoring" }
  | { key: string; kind: "message"; message: ChatMessage }
  | { key: "pending"; kind: "pending" }
  | { key: "error"; kind: "error"; error: ChatError }
  | { key: "unavailable"; kind: "unavailable" };

/**
 * The website's panel, top to bottom: the greeting (with the disclaimer), the help topics while
 * nothing was asked yet (the phone's start), "Reprise de la conversation…", the thread, the
 * typing row, the failed send with "Réessayer", and the "module off" note.
 */
export function logItems(
  state: Pick<ChatState, "status" | "messages" | "error">,
  options: {
    /** The module answered and no call said 404 since: the topics may be offered. */
    available: boolean;
    /** The module is known to be off (probe or a later 404): the note says so. */
    off: boolean;
    hasTopics: boolean;
  },
): LogItem[] {
  const items: LogItem[] = [{ key: "greeting", kind: "greeting" }];
  const empty = state.messages.length === 0 && state.status === "idle";
  if (empty && options.available && options.hasTopics)
    items.push({ key: "topics", kind: "topics" });
  if (state.status === "restoring") items.push({ key: "restoring", kind: "restoring" });
  for (const message of state.messages) items.push({ key: message.id, kind: "message", message });
  if (state.status === "sending") items.push({ key: "pending", kind: "pending" });
  if (state.error) items.push({ key: "error", kind: "error", error: state.error });
  if (options.off) items.push({ key: "unavailable", kind: "unavailable" });
  return items;
}
