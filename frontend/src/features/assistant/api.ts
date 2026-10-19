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

export const ASSISTANT_MESSAGE_MAX = 1000;

export async function probeAssistant(options: { signal?: AbortSignal } = {}): Promise<boolean> {
  try {
    return (await assistantHelpTopics(null, options)) !== null;
  } catch (raw) {
    return !toApiError(raw).isModuleOff;
  }
}

export const assistantModule = createResource<boolean>(() => probeAssistant());

export function askAssistant(
  message: string,
  pagePath: string,
  options: AssistantAskOptions = {},
): Promise<AssistantAnswer> {
  return assistantAsk(message, pagePath, options);
}

export function rateAnswer(
  messageId: string,
  helpful: boolean,
  options: { signal?: AbortSignal } = {},
): Promise<AssistantFeedback> {
  return assistantFeedback(messageId, helpful, options);
}

export function loadConversation(
  conversationId: string,
  options: { signal?: AbortSignal } = {},
): Promise<AssistantConversation> {
  return assistantConversation(conversationId, options);
}

export function isAssistantOff(error: ApiError): boolean {
  return error.isModuleOff && !error.is(ApiErrorCode.conversationNotFound);
}
