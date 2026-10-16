/**
 * The assistant's types: the website's (frontend/src/features/assistant/types.ts and the
 * assistant part of frontend/src/lib/api/assistant.ts), read from the same API schema.
 * The phone's `@/lib/api` has no assistant module yet, so they are spelled here.
 */
import type { components } from "@/lib/api";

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

/** Who produced an answer (api map 11): every answer says it, the screen shows it. */
export type AssistantEngine = AssistantAnswer["engine"];

/** The thumbs under an answer: `helpful` is what the reader said, `pending` while it is sent. */
export interface FeedbackState {
  helpful: boolean | null;
  pending: boolean;
}

export interface UserMessage {
  id: string;
  role: "user";
  text: string;
}

export interface AssistantReply {
  id: string;
  role: "assistant";
  /** Backend message id, needed for feedback; `null` for the greeting or restored gaps. */
  messageId: string | null;
  text: string;
  /** Buttons that open an app route (`AssistantActionOut`). */
  actions: AssistantAction[];
  /** Help-center topics the answer came from ("Depuis le centre d'aide : ..."). */
  sources: AssistantSource[];
  /** Follow-up questions shown as chips; a tap sends it. */
  suggestions: string[];
  engine: AssistantEngine | null;
  feedback: FeedbackState;
}

export type ChatMessage = UserMessage | AssistantReply;

export type ChatStatus = "idle" | "sending" | "restoring";

/** Translated through `assistant.errors.<kind>`. */
export type ChatErrorKind = "rateLimited" | "network" | "generic";

export interface ChatError {
  kind: ChatErrorKind;
  /** The message that failed, so "Réessayer" can send it again. */
  text: string;
  retryAfterSeconds: number | null;
}
