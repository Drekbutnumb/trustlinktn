import type { components } from "@/lib/api";

type Schemas = components["schemas"];

export type AssistantAnswer = Schemas["AssistantAnswerOut"];
export type AssistantAction = Schemas["AssistantActionOut"];
export type AssistantSource = Schemas["AssistantSourceOut"];
export type AssistantConversation = Schemas["AssistantConversationOut"];
export type AssistantMessage = Schemas["AssistantMessageOut"];
export type AssistantFeedback = Schemas["AssistantFeedbackOut"];
export type AssistantLanguage = NonNullable<Schemas["AssistantIn"]["language"]>;
export type HelpTopic = Schemas["HelpTopicOut"];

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
