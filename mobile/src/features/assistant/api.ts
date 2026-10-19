import {
  api,
  ApiErrorCode,
  createResource,
  toApiError,
  unwrap,
  unwrapOptional,
  type ApiError,
  type Resource,
} from "@/lib/api";

import type {
  AssistantAnswer,
  AssistantConversation,
  AssistantFeedback,
  AssistantLanguage,
  HelpTopic,
} from "./types";

export const ASSISTANT_MESSAGE_MAX = 1000;

const ASSISTANT_LANGUAGES: Record<AssistantLanguage, true> = { ar: true, fr: true, en: true };

export function assistantLanguage(locale: string): AssistantLanguage | null {
  return Object.hasOwn(ASSISTANT_LANGUAGES, locale) ? (locale as AssistantLanguage) : null;
}

const LOCALE_PREFIXES: readonly string[] = ["fr", "ar", "en"];

export function pageRoute(pathname: string): string {
  let path = pathname.split(/[?#]/, 1)[0] || "/";
  if (!path.startsWith("/")) path = `/${path}`;
  const [, first = "", ...rest] = path.split("/");
  if (LOCALE_PREFIXES.includes(first)) path = `/${rest.join("/")}`;
  return path.length > 1 ? path.replace(/\/+$/, "") : "/";
}

export interface AssistantAskOptions {
  conversationId?: string | null;
  entityId?: string | null;
  language?: AssistantLanguage | null;
  signal?: AbortSignal;
}

export function askAssistant(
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

export function rateAnswer(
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

export function loadConversation(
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

export function helpTopics(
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

export async function probeAssistant(options: { signal?: AbortSignal } = {}): Promise<boolean> {
  try {
    return (await helpTopics(null, options)) !== null;
  } catch (raw) {
    return !toApiError(raw).isModuleOff;
  }
}

export const assistantModule = createResource<boolean>(() => probeAssistant());

const topicResources = new Map<string, Resource<HelpTopic[] | null>>();

export function helpTopicsResource(lang: AssistantLanguage | null): Resource<HelpTopic[] | null> {
  const key = lang ?? "";
  let resource = topicResources.get(key);
  if (!resource) {
    resource = createResource<HelpTopic[] | null>(() => helpTopics(lang));
    topicResources.set(key, resource);
  }
  return resource;
}

export function isAssistantOff(error: ApiError): boolean {
  return error.isModuleOff && !error.is(ApiErrorCode.conversationNotFound);
}
