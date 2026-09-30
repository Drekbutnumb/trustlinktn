import type { AssistantAction, AssistantAnswer, AssistantSource } from "@/lib/api";

/** Who produced an answer (api map 11): every answer says it, the UI shows it. */
export type AssistantEngine = AssistantAnswer["engine"];

/** The thumbs under an answer: `helpful` is what the visitor said, `pending` while it is sent. */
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
  /** Follow-up questions shown as chips; clicking one sends it. */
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
