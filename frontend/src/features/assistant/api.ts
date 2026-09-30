/**
 * The assistant's API calls (api map 11.1), thin wrappers over `@/lib/api` so
 * the hooks never touch the client directly and tests can mock one module.
 */
import {
  ApiErrorCode,
  assistantAsk,
  assistantConversation,
  assistantFeedback,
  assistantHelpTopics,
  createResource,
  toApiError,
  type ApiError,
  type AssistantAnswer,
  type AssistantAskOptions,
  type AssistantConversation,
  type AssistantFeedback,
} from "@/lib/api";

/** `AssistantIn.message` accepts 1 to 1000 characters. */
export const ASSISTANT_MESSAGE_MAX = 1000;

/**
 * Is the AI module on? (api map §0 / 11.1: a 404 on the assistant routes = hide the
 * module.) `/api/v1/ai/*` is not mounted at all when `AI_ENABLED=false`, so the
 * cheapest public GET there, the help center, answers 404: resolves `false`, the
 * button is never offered. Any other failure (backend down or still starting, 5xx)
 * resolves `true`: the button shows and the send itself reports the problem with
 * "Réessayer"; a 404 on a later call still switches the module off (`isAssistantOff`).
 */
export async function probeAssistant(options: { signal?: AbortSignal } = {}): Promise<boolean> {
  try {
    return (await assistantHelpTopics(null, options)) !== null;
  } catch (raw) {
    return !toApiError(raw).isModuleOff;
  }
}

/**
 * The probe, once per session for the whole app: read it with
 * `useResource(assistantModule)` (`data === true` = on); `reset()` between tests.
 */
export const assistantModule = createResource<boolean>(() => probeAssistant());

/** `POST /ai/assistant`: the page path is reduced to its route by the client. */
export function askAssistant(
  message: string,
  pagePath: string,
  options: AssistantAskOptions = {},
): Promise<AssistantAnswer> {
  return assistantAsk(message, pagePath, options);
}

/** `POST /ai/assistant/feedback`: the thumbs under an answer. */
export function rateAnswer(
  messageId: string,
  helpful: boolean,
  options: { signal?: AbortSignal } = {},
): Promise<AssistantFeedback> {
  return assistantFeedback(messageId, helpful, options);
}

/** `GET /ai/assistant/conversations/{id}`: the owner's earlier messages, oldest first. */
export function loadConversation(
  conversationId: string,
  options: { signal?: AbortSignal } = {},
): Promise<AssistantConversation> {
  return assistantConversation(conversationId, options);
}

/**
 * A 404 on the assistant routes means the AI module is off (`AI_ENABLED=false`):
 * hide the bubble. A missing conversation is also a 404 but has its own code and
 * only means "start a new one".
 */
export function isAssistantOff(error: ApiError): boolean {
  return error.isModuleOff && !error.is(ApiErrorCode.conversationNotFound);
}
