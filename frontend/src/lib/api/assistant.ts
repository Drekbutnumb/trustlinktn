import { locales } from "@/i18n/routing";

import { api, unwrap, unwrapOptional } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type AssistantAnswer = Schemas["AssistantAnswerOut"];
export type AssistantAction = Schemas["AssistantActionOut"];
export type AssistantSource = Schemas["AssistantSourceOut"];
export type AssistantConversation = Schemas["AssistantConversationOut"];
export type AssistantMessage = Schemas["AssistantMessageOut"];
export type AssistantFeedback = Schemas["AssistantFeedbackOut"];
export type AssistantLanguage = NonNullable<Schemas["AssistantIn"]["language"]>;
export type HelpTopic = Schemas["HelpTopicOut"];

const ASSISTANT_LANGUAGES: Record<AssistantLanguage, true> = { ar: true, fr: true, en: true };

export function assistantLanguage(locale: string): AssistantLanguage | null {
  return Object.hasOwn(ASSISTANT_LANGUAGES, locale) ? (locale as AssistantLanguage) : null;
}

const LOCALE_PREFIXES: readonly string[] = locales;

export function pageRoute(pathname: string): string {
  let path = pathname.split(/[?#]/, 1)[0] || "/";
  if (!path.startsWith("/")) path = `/${path}`;
  const [, first = "", ...rest] = path.split("/");
  if (LOCALE_PREFIXES.includes(first)) {
    path = `/${rest.join("/")}`;
  }
  return path.length > 1 ? path.replace(/\/+$/, "") : "/";
}

export interface AssistantAskOptions {
  conversationId?: string | null;
  entityId?: string | null;
  language?: AssistantLanguage | null;
  signal?: AbortSignal;
}

export function assistantAsk(
  message: string,
  pagePath: string,
  options: AssistantAskOptions = {},
): Promise<AssistantAnswer> {
  return unwrap(
    api.POST("/api/v1/ai/assistant", {
      body: {
        message,
        conversation_id: options.conversationId ?? null,
        page: { route: pageRoute(pagePath), entity_id: options.entityId ?? null },
        language: options.language ?? null,
      },
      signal: options.signal,
    }),
  );
}

export function assistantFeedback(
  messageId: string,
  helpful: boolean,
  options: { signal?: AbortSignal } = {},
): Promise<AssistantFeedback> {
  return unwrap(
    api.POST("/api/v1/ai/assistant/feedback", {
      body: { message_id: messageId, helpful },
      signal: options.signal,
    }),
  );
}

export function assistantHelpTopics(
  lang?: AssistantLanguage | null,
  options: { signal?: AbortSignal } = {},
): Promise<HelpTopic[] | null> {
  return unwrapOptional(
    api.GET("/api/v1/ai/help/topics", {
      params: lang ? { query: { lang } } : undefined,
      signal: options.signal,
    }),
  );
}

export function assistantConversation(
  conversationId: string,
  options: { signal?: AbortSignal } = {},
): Promise<AssistantConversation> {
  return unwrap(
    api.GET("/api/v1/ai/assistant/conversations/{conversation_id}", {
      params: { path: { conversation_id: conversationId } },
      signal: options.signal,
    }),
  );
}
