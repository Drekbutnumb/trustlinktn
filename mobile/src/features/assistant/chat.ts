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
  available: boolean;
  status: ChatStatus;
  conversationId: string | null;
  messages: ChatMessage[];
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

export function cleanMessage(text: string, max: number): string {
  return text.trim().slice(0, max);
}

export function canRate(
  message: ChatMessage | undefined,
  helpful: boolean,
): message is AssistantReply {
  if (!message || message.role !== "assistant" || !message.messageId) return false;
  return !message.feedback.pending && message.feedback.helpful !== helpful;
}

export type LogItem =
  | { key: "greeting"; kind: "greeting" }
  | { key: "topics"; kind: "topics" }
  | { key: "restoring"; kind: "restoring" }
  | { key: string; kind: "message"; message: ChatMessage }
  | { key: "pending"; kind: "pending" }
  | { key: "error"; kind: "error"; error: ChatError }
  | { key: "unavailable"; kind: "unavailable" };

export function logItems(
  state: Pick<ChatState, "status" | "messages" | "error">,
  options: {
    available: boolean;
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
