import { useSitemap } from "expo-router";
import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import { ApiErrorCode, toApiError, useCommunityReference, useResource } from "@/lib/api";
import { useAuth } from "@/lib/auth";

import {
  askAssistant,
  ASSISTANT_MESSAGE_MAX,
  assistantModule,
  helpTopicsResource,
  isAssistantOff,
  loadConversation,
  rateAnswer,
} from "./api";
import {
  canRate,
  cleanMessage,
  errorKind,
  messageFromStored,
  nextId,
  replyFromAnswer,
  type ChatState,
} from "./chat";
import { appRoutePatterns, type ActionContext, type SitemapNode } from "./data";
import { chatStore, storeConversationId } from "./store";
import type { AssistantAnswer, AssistantLanguage, HelpTopic } from "./types";

export type AssistantModuleState = "unknown" | "on" | "off";

function useChatState(): ChatState {
  return useSyncExternalStore(chatStore.subscribe, chatStore.getSnapshot, chatStore.getSnapshot);
}

export function useAssistantModule(): AssistantModuleState {
  const probe = useResource(assistantModule);
  const chat = useChatState();
  if (probe.status !== "ready") return "unknown";
  return probe.data === true && chat.available ? "on" : "off";
}

export function useAssistantOffered(): boolean {
  return useAssistantModule() === "on";
}

export function useHelpTopics(language: AssistantLanguage | null, enabled: boolean): HelpTopic[] {
  const resource = useMemo(() => helpTopicsResource(language), [language]);
  const result = useResource(resource, enabled);
  return result.data ?? [];
}

export function useActionContext(): ActionContext {
  const sitemap = useSitemap();
  const communities = useCommunityReference().module === "on";
  const routes = useMemo(() => appRoutePatterns(sitemap as SitemapNode | null), [sitemap]);
  return useMemo(() => ({ routes, modules: { communities } }), [routes, communities]);
}

export interface AssistantChat {
  readonly available: boolean;
  readonly off: boolean;
  readonly status: ChatState["status"];
  readonly conversationId: string | null;
  readonly messages: ChatState["messages"];
  readonly error: ChatState["error"];
  send(text: string): Promise<void>;
  retry(): Promise<void>;
  sendFeedback(id: string, helpful: boolean): Promise<void>;
  restore(): Promise<void>;
}

export interface UseAssistantChatOptions {
  pathname: string;
  language: AssistantLanguage | null;
}

async function request(
  text: string,
  append: boolean,
  { pathname, language }: UseAssistantChatOptions,
): Promise<void> {
  const generation = chatStore.generation();
  if (append)
    chatStore.dispatch({ type: "sent", message: { id: nextId("u"), role: "user", text } });
  else chatStore.dispatch({ type: "retrying" });
  const stale = () => chatStore.generation() !== generation;
  const ask = (id: string | null) => askAssistant(text, pathname, { conversationId: id, language });
  const conversationId = chatStore.getSnapshot().conversationId;

  try {
    let answer: AssistantAnswer;
    try {
      answer = await ask(conversationId);
    } catch (first) {
      const firstError = toApiError(first);
      if (conversationId && firstError.is(ApiErrorCode.conversationNotFound)) {
        if (stale()) return;
        storeConversationId(null);
        chatStore.dispatch({ type: "conversation_dropped" });
        answer = await ask(null);
      } else {
        throw firstError;
      }
    }
    if (stale()) return;
    storeConversationId(answer.conversation_id);
    chatStore.dispatch({
      type: "answered",
      reply: replyFromAnswer(answer),
      conversationId: answer.conversation_id,
    });
  } catch (raw) {
    if (stale()) return;
    const apiError = toApiError(raw);
    if (apiError.code === "aborted") return;
    if (isAssistantOff(apiError)) {
      chatStore.dispatch({ type: "unavailable" });
      return;
    }
    chatStore.dispatch({
      type: "failed",
      error: { kind: errorKind(apiError), text, retryAfterSeconds: apiError.retryAfterSeconds },
    });
  }
}

export function useAssistantChat({ pathname, language }: UseAssistantChatOptions): AssistantChat {
  const state = useChatState();
  const moduleState = useAssistantModule();
  const { isSignedIn, isRestoring, user } = useAuth();
  const owner = isRestoring ? undefined : isSignedIn ? (user?.id ?? undefined) : null;

  useEffect(() => {
    chatStore.claim(owner);
  }, [owner]);

  const available = moduleState === "on";
  const { status, conversationId, messages, error } = state;

  const send = useCallback(
    async (text: string) => {
      const clean = cleanMessage(text, ASSISTANT_MESSAGE_MAX);
      if (!clean || !available || chatStore.getSnapshot().status !== "idle") return;
      await request(clean, true, { pathname, language });
    },
    [available, language, pathname],
  );

  const retry = useCallback(async () => {
    const snapshot = chatStore.getSnapshot();
    if (!snapshot.error || !available || snapshot.status !== "idle") return;
    await request(snapshot.error.text, false, { pathname, language });
  }, [available, language, pathname]);

  const sendFeedback = useCallback(async (id: string, helpful: boolean) => {
    const message = chatStore.getSnapshot().messages.find((m) => m.id === id);
    if (!canRate(message, helpful) || !message.messageId) return;
    const before = message.feedback;
    chatStore.dispatch({ type: "feedback", id, feedback: { helpful, pending: true } });
    try {
      await rateAnswer(message.messageId, helpful);
      chatStore.dispatch({ type: "feedback", id, feedback: { helpful, pending: false } });
    } catch {
      chatStore.dispatch({ type: "feedback", id, feedback: { ...before, pending: false } });
    }
  }, []);

  const restore = useCallback(async () => {
    const snapshot = chatStore.getSnapshot();
    const id = snapshot.conversationId;
    if (!isSignedIn || !available || !id) return;
    if (snapshot.messages.length > 0 || snapshot.status !== "idle") return;
    const generation = chatStore.generation();
    chatStore.dispatch({ type: "restoring" });
    try {
      const conversation = await loadConversation(id);
      if (chatStore.generation() !== generation) return;
      chatStore.dispatch({
        type: "restored",
        messages: conversation.messages.map(messageFromStored),
      });
    } catch (raw) {
      if (chatStore.generation() !== generation) return;
      const apiError = toApiError(raw);
      if (isAssistantOff(apiError)) {
        chatStore.dispatch({ type: "unavailable" });
        return;
      }
      storeConversationId(null);
      chatStore.dispatch({ type: "restore_failed" });
    }
  }, [available, isSignedIn]);

  return {
    available,
    off: moduleState === "off",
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
