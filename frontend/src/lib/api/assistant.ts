/**
 * Website assistant (api map 11.1): the small round button bottom-right.
 *
 * Every answer says who produced it (`engine`: internal | external | rules) and is
 * a suggestion, never a verdict. Feature-detect: the whole `/ai` router is absent
 * when the AI module is off (`AI_ENABLED=false`), so any route there answers 404.
 * Probe it before offering the button with `assistantHelpTopics()` (404 -> `null`);
 * a 404 on `POST /ai/assistant` later means the same (`isApiError(e) && e.isModuleOff`).
 */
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
/** One help-center topic (`GET /ai/help/topics`): title, answer and its app links. */
export type HelpTopic = Schemas["HelpTopicOut"];

/**
 * The languages the assistant answers in: the runtime mirror of the schema's
 * `AssistantIn.language` union. The `Record` makes a language the API adds or drops
 * (after `pnpm gen:api`) a compile error here until this table matches.
 */
const ASSISTANT_LANGUAGES: Record<AssistantLanguage, true> = { ar: true, fr: true, en: true };

/**
 * The assistant language for an app locale. The app's locales (`src/i18n/routing.ts`)
 * and the assistant's languages are two separate lists: a locale the assistant does
 * not speak gives `null`, and the backend then answers in the account's language or
 * the message's (`AssistantAskOptions.language`). So a new app locale needs no change
 * here; it starts being sent once the API lists it.
 */
export function assistantLanguage(locale: string): AssistantLanguage | null {
  return Object.hasOwn(ASSISTANT_LANGUAGES, locale) ? (locale as AssistantLanguage) : null;
}

/**
 * Locale prefixes a path of the app may carry: every locale of `src/i18n/routing.ts`
 * (one list, so a new locale is stripped without an edit here). French, the default,
 * normally has none, but `/fr/x` is the same page as `/x`.
 */
const LOCALE_PREFIXES: readonly string[] = locales;

/**
 * The `page.route` the assistant expects: the app route without query string,
 * hash or locale prefix (`/en/claims/123?tab=x` -> `/claims/123`). Never put a
 * looked-up number or link in it.
 */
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
  /** Keep it per tab to continue the same conversation. */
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
 * Show `actions` as buttons (open `route`), `suggestions` as chips, `sources` as
 * "From the help center". Rate limit: 40 / h per user, 15 / h per IP signed out.
 *
 * @param message 1-1000 characters
 * @param pagePath the current path (query string is stripped, see `pageRoute`)
 */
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

/** `POST /ai/assistant/feedback {message_id, helpful}`: the thumbs under an answer. */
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

/**
 * `GET /ai/help/topics?lang=` (`helpTopicsList` in the api map 11.1): the help
 * center, public, one language (the backend picks its default when `lang` is
 * omitted). Feature-detect: resolves `null` on 404, which means the AI module is
 * off (`AI_ENABLED=false`, no `/ai` route exists): hide the assistant. It is the
 * cheapest call of the module, so the app probes it once per session before it
 * offers the assistant button.
 */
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

/**
 * `GET /ai/assistant/conversations/{id}`: restore the chat (its owner only),
 * messages oldest first. Errors: `conversation_not_found` 404.
 */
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
