"use client";

/**
 * The assistant conversation: messages, sending, feedback, restore, and the
 * module detection: the module is probed once per session (`assistantModule`,
 * `GET /ai/help/topics`) before the bubble is offered, and a 404 on any later
 * call (`POST /ai/assistant`, restore) hides it as well.
 *
 * Pure state lives in `chatReducer` (tested alone); the async flow around it
 * uses the closures of the latest render, so a suggestion chip clicked right
 * after an answer already carries the new conversation id.
 */
import { useCallback, useEffect, useReducer, useRef } from "react";

import {
  ApiErrorCode,
  toApiError,
  useResource,
  type ApiError,
  type AssistantAnswer,
  type AssistantLanguage,
  type AssistantMessage,
} from "@/lib/api";

import {
  askAssistant,
  ASSISTANT_MESSAGE_MAX,
  assistantModule,
  isAssistantOff,
  loadConversation,
  rateAnswer,
} from "../api";
import type {
  AssistantReply,
  ChatError,
  ChatErrorKind,
  ChatMessage,
  ChatStatus,
  FeedbackState,
  UserMessage,
} from "../types";
import { readStoredConversationId, storeConversationId } from "./conversationStorage";

export interface ChatState {
  /**
   * false once a call of this chat answered 404 (module off). The session probe
   * (`assistantModule`) is combined with it in the hook, not here.
   */
  available: boolean;
  status: ChatStatus;
  /** Continues the same thread on the backend; kept per tab. */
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
  | { type: "feedback"; id: string; feedback: FeedbackState };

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
  }
}

let sequence = 0;
function nextId(prefix: "u" | "a"): string {
  sequence += 1;
  return `${prefix}-${sequence}`;
}

const NO_FEEDBACK: FeedbackState = { helpful: null, pending: false };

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
  if (stored.role === "user") {
    return { id: nextId("u"), role: "user", text: stored.content };
  }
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

function errorKind(error: ApiError): ChatErrorKind {
  if (error.isRateLimited) return "rateLimited";
  if (error.isNetworkError) return "network";
  return "generic";
}

export interface UseAssistantChatOptions {
  /** Current app path; the client reduces it to the route (never a number or a link). */
  pathname: string;
  /**
   * Answer language (`assistantLanguage(locale)`); `null` = a locale the assistant does not
   * speak: the backend then answers in the account's language or the message's.
   */
  language: AssistantLanguage | null;
  /** Signed in: an earlier thread of this tab can be restored (its owner only). */
  canRestore?: boolean;
}

export interface AssistantChat {
  /**
   * true only once the session probe confirmed the AI module and no call answered
   * 404 since: nothing is offered before the probe answers, nothing after a 404.
   */
  readonly available: boolean;
  readonly status: ChatStatus;
  readonly conversationId: string | null;
  readonly messages: readonly ChatMessage[];
  readonly error: ChatError | null;
  /** Sends a message (trimmed, cut at 1000 characters); ignored while busy or empty. */
  send(text: string): Promise<void>;
  /** Sends the failed message again. */
  retry(): Promise<void>;
  /** The thumbs under an answer; a second click with the same value does nothing. */
  sendFeedback(id: string, helpful: boolean): Promise<void>;
  /** Loads the tab's earlier thread once (signed in, nothing shown yet). */
  restore(): Promise<void>;
}

function initState(): ChatState {
  return { ...initialChatState, conversationId: readStoredConversationId() };
}

export function useAssistantChat({
  pathname,
  language,
  canRestore = false,
}: UseAssistantChatOptions): AssistantChat {
  const [state, dispatch] = useReducer(chatReducer, undefined, initState);
  const controllerRef = useRef<AbortController | null>(null);
  // Once per session (module singleton): idle on the server and until mounted, then
  // loading, then ready with `data` = module on. The bubble stays hidden meanwhile.
  const probe = useResource(assistantModule);

  useEffect(() => {
    return () => controllerRef.current?.abort();
  }, []);

  const { status, conversationId, messages, error } = state;
  const available = probe.status === "ready" && probe.data === true && state.available;

  const request = useCallback(
    async (text: string, append: boolean) => {
      if (append) dispatch({ type: "sent", message: { id: nextId("u"), role: "user", text } });
      else dispatch({ type: "retrying" });

      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const ask = (id: string | null) =>
        askAssistant(text, pathname, { conversationId: id, language, signal: controller.signal });

      try {
        let answer: AssistantAnswer;
        try {
          answer = await ask(conversationId);
        } catch (first) {
          const firstError = toApiError(first);
          // A thread the backend no longer knows (or not ours): start a new one, once.
          if (conversationId && firstError.is(ApiErrorCode.conversationNotFound)) {
            storeConversationId(null);
            dispatch({ type: "conversation_dropped" });
            answer = await ask(null);
          } else {
            throw firstError;
          }
        }
        if (controller.signal.aborted) return;
        storeConversationId(answer.conversation_id);
        dispatch({
          type: "answered",
          reply: replyFromAnswer(answer),
          conversationId: answer.conversation_id,
        });
      } catch (raw) {
        if (controller.signal.aborted) return;
        const apiError = toApiError(raw);
        if (apiError.code === "aborted") return;
        if (isAssistantOff(apiError)) {
          dispatch({ type: "unavailable" });
          return;
        }
        dispatch({
          type: "failed",
          error: { kind: errorKind(apiError), text, retryAfterSeconds: apiError.retryAfterSeconds },
        });
      }
    },
    [conversationId, language, pathname],
  );

  const send = useCallback(
    async (text: string) => {
      const clean = text.trim().slice(0, ASSISTANT_MESSAGE_MAX);
      if (!clean || !available || status !== "idle") return;
      await request(clean, true);
    },
    [available, request, status],
  );

  const retry = useCallback(async () => {
    if (!error || !available || status !== "idle") return;
    await request(error.text, false);
  }, [available, error, request, status]);

  const sendFeedback = useCallback(
    async (id: string, helpful: boolean) => {
      const message = messages.find((m) => m.id === id);
      if (!message || message.role !== "assistant" || !message.messageId) return;
      if (message.feedback.pending || message.feedback.helpful === helpful) return;
      dispatch({ type: "feedback", id, feedback: { helpful, pending: true } });
      try {
        await rateAnswer(message.messageId, helpful);
        dispatch({ type: "feedback", id, feedback: { helpful, pending: false } });
      } catch {
        dispatch({ type: "feedback", id, feedback: { ...message.feedback, pending: false } });
      }
    },
    [messages],
  );

  const restore = useCallback(async () => {
    if (!canRestore || !available || !conversationId) return;
    if (messages.length > 0 || status !== "idle") return;
    dispatch({ type: "restoring" });
    try {
      const conversation = await loadConversation(conversationId);
      dispatch({ type: "restored", messages: conversation.messages.map(messageFromStored) });
    } catch (raw) {
      const apiError = toApiError(raw);
      if (isAssistantOff(apiError)) {
        dispatch({ type: "unavailable" });
        return;
      }
      storeConversationId(null);
      dispatch({ type: "restore_failed" });
    }
  }, [available, canRestore, conversationId, messages.length, status]);

  return {
    available,
    status,
    conversationId,
    messages,
    error,
    send,
    retry,
    sendFeedback,
    restore,
  };
}
