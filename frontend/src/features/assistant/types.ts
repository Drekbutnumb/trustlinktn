import type { AssistantAction, AssistantAnswer, AssistantSource } from "@/lib/api";

export type AssistantEngine = AssistantAnswer["engine"];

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
  messageId: string | null;
  text: string;
  actions: AssistantAction[];
  sources: AssistantSource[];
  suggestions: string[];
  engine: AssistantEngine | null;
  feedback: FeedbackState;
}

export type ChatMessage = UserMessage | AssistantReply;

export type ChatStatus = "idle" | "sending" | "restoring";

export type ChatErrorKind = "rateLimited" | "network" | "generic";

export interface ChatError {
  kind: ChatErrorKind;
  text: string;
  retryAfterSeconds: number | null;
}
