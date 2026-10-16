/**
 * The assistant's API calls (api map 11.1): the website's `frontend/src/lib/api/assistant.ts`
 * and `frontend/src/features/assistant/api.ts` on the phone's client (tokens, `X-Client-Type: app`).
 *
 * Every answer says who produced it (`engine`: internal | external | rules) and is a suggestion,
 * never a verdict. Feature detection: the whole `/ai` router is absent when the AI module is off
 * (`AI_ENABLED=false`), so any route there answers 404 and the assistant is not offered.
 */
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

/** `AssistantIn.message` accepts 1 to 1000 characters. */
export const ASSISTANT_MESSAGE_MAX = 1000;

/**
 * The languages the assistant answers in: the runtime mirror of `AssistantIn.language`. The
 * `Record` makes a language the API adds or drops (after `pnpm gen:api`) a compile error here.
 */
const ASSISTANT_LANGUAGES: Record<AssistantLanguage, true> = { ar: true, fr: true, en: true };

/** The assistant language for an app locale; `null` = the backend picks (account or message). */
export function assistantLanguage(locale: string): AssistantLanguage | null {
  return Object.hasOwn(ASSISTANT_LANGUAGES, locale) ? (locale as AssistantLanguage) : null;
}

/** Locale prefixes a website path may carry (a shared link): the website's locales. */
const LOCALE_PREFIXES: readonly string[] = ["fr", "ar", "en"];

/**
 * The `page.route` the assistant expects: the route without query string, hash or locale prefix
 * (`/en/claims/123?tab=x` -> `/claims/123`). Never a looked-up number or link.
 */
export function pageRoute(pathname: string): string {
  let path = pathname.split(/[?#]/, 1)[0] || "/";
  if (!path.startsWith("/")) path = `/${path}`;
  const [, first = "", ...rest] = path.split("/");
  if (LOCALE_PREFIXES.includes(first)) path = `/${rest.join("/")}`;
  return path.length > 1 ? path.replace(/\/+$/, "") : "/";
}

export interface AssistantAskOptions {
  /** Kept for the app's run to continue the same conversation. */
  conversationId?: string | null;
  /** The entity shown on the page (claim id, order id...), if any. */
  entityId?: string | null;
  /** Answer language; defaults to the account's language / the message's. */
  language?: AssistantLanguage | null;
  signal?: AbortSignal;
}

/**
 * `POST /ai/assistant {message, conversation_id?, page {route, entity_id?}, language?}`.
 * Anyone (signed in: knows your claims, deadlines, notifications, stores, orders).
 * Rate limit: 40 / h per user, 15 / h per IP signed out.
 */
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

/** `POST /ai/assistant/feedback {message_id, helpful}`: the thumbs under an answer. */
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

/** `GET /ai/assistant/conversations/{id}`: the owner's earlier messages, oldest first. */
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

/**
 * `GET /ai/help/topics?lang=`: the help center, public, one language (the backend's default
 * when `lang` is omitted). Resolves `null` on 404: the AI module is off.
 */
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

/**
 * Is the AI module on? A 404 on the help center (the cheapest public GET of `/ai`) resolves
 * `false`; any other failure (backend down or starting) resolves `true`: the entry shows and the
 * send itself reports the problem with "Réessayer"; a later 404 still switches it off.
 */
export async function probeAssistant(options: { signal?: AbortSignal } = {}): Promise<boolean> {
  try {
    return (await helpTopics(null, options)) !== null;
  } catch (raw) {
    return !toApiError(raw).isModuleOff;
  }
}

/** The probe, once per app run: `useResource(assistantModule)` (`data === true` = on). */
export const assistantModule = createResource<boolean>(() => probeAssistant());

const topicResources = new Map<string, Resource<HelpTopic[] | null>>();

/** The help topics of one language, fetched once per app run (`null` data = module off). */
export function helpTopicsResource(lang: AssistantLanguage | null): Resource<HelpTopic[] | null> {
  const key = lang ?? "";
  let resource = topicResources.get(key);
  if (!resource) {
    resource = createResource<HelpTopic[] | null>(() => helpTopics(lang));
    topicResources.set(key, resource);
  }
  return resource;
}

/**
 * A 404 on the assistant routes means the AI module is off: hide the assistant. A missing
 * conversation is also a 404 but has its own code and only means "start a new one".
 */
export function isAssistantOff(error: ApiError): boolean {
  return error.isModuleOff && !error.is(ApiErrorCode.conversationNotFound);
}
