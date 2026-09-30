// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import type { AssistantAnswer, AssistantMessage } from "@/lib/api";

import {
  chatReducer,
  initialChatState,
  messageFromStored,
  replyFromAnswer,
  type ChatState,
} from "../hooks/useAssistantChat";

const ANSWER: AssistantAnswer = {
  conversation_id: "c1",
  message_id: "m1",
  answer: "Déposez la réclamation depuis votre compte.",
  actions: [{ id: "a1", label: "Déposer une réclamation", route: "/claims/new" }],
  sources: [{ id: "s1", title: "Déposer une réclamation" }],
  suggestions: ["Quelles preuves faut-il ?"],
  engine: "internal",
  language: "fr",
};

function sent(state: ChatState = initialChatState, text = "Bonjour"): ChatState {
  return chatReducer(state, { type: "sent", message: { id: "u-1", role: "user", text } });
}

describe("chatReducer", () => {
  it("appends the user message and marks the send in progress", () => {
    const state = sent();
    expect(state.status).toBe("sending");
    expect(state.error).toBeNull();
    expect(state.messages).toEqual([{ id: "u-1", role: "user", text: "Bonjour" }]);
  });

  it("appends the answer with its actions, sources, suggestions and engine, and keeps the thread id", () => {
    const reply = replyFromAnswer(ANSWER);
    const state = chatReducer(sent(), { type: "answered", reply, conversationId: "c1" });
    expect(state.status).toBe("idle");
    expect(state.conversationId).toBe("c1");
    expect(state.messages).toHaveLength(2);
    const last = state.messages[1];
    expect(last.role).toBe("assistant");
    if (last.role !== "assistant") throw new Error("expected an answer");
    expect(last.messageId).toBe("m1");
    expect(last.text).toBe(ANSWER.answer);
    expect(last.actions).toEqual(ANSWER.actions);
    expect(last.sources).toEqual(ANSWER.sources);
    expect(last.suggestions).toEqual(ANSWER.suggestions);
    expect(last.engine).toBe("internal");
    expect(last.feedback).toEqual({ helpful: null, pending: false });
  });

  it("keeps the user message and records the failure for a retry", () => {
    const state = chatReducer(sent(), {
      type: "failed",
      error: { kind: "rateLimited", text: "Bonjour", retryAfterSeconds: 60 },
    });
    expect(state.status).toBe("idle");
    expect(state.messages).toHaveLength(1);
    expect(state.error?.kind).toBe("rateLimited");
    const retrying = chatReducer(state, { type: "retrying" });
    expect(retrying.status).toBe("sending");
    expect(retrying.error).toBeNull();
    expect(retrying.messages).toHaveLength(1);
  });

  it("switches the module off on 'unavailable' and clears the error", () => {
    const failed = chatReducer(sent(), {
      type: "failed",
      error: { kind: "generic", text: "x", retryAfterSeconds: null },
    });
    const state = chatReducer(failed, { type: "unavailable" });
    expect(state.available).toBe(false);
    expect(state.error).toBeNull();
    expect(state.status).toBe("idle");
  });

  it("updates the feedback of one answer only", () => {
    const first = replyFromAnswer(ANSWER);
    const second = replyFromAnswer({ ...ANSWER, message_id: "m2" });
    let state = chatReducer(initialChatState, {
      type: "answered",
      reply: first,
      conversationId: "c1",
    });
    state = chatReducer(state, { type: "answered", reply: second, conversationId: "c1" });
    state = chatReducer(state, {
      type: "feedback",
      id: first.id,
      feedback: { helpful: true, pending: false },
    });
    const [a, b] = state.messages;
    if (a.role !== "assistant" || b.role !== "assistant") throw new Error("expected answers");
    expect(a.feedback.helpful).toBe(true);
    expect(b.feedback.helpful).toBeNull();
  });

  it("restores a stored thread and drops the id when the restore fails", () => {
    const stored: AssistantMessage[] = [
      {
        id: "s-u",
        role: "user",
        content: "Comment signaler ?",
        actions: [],
        suggestions: [],
        engine: null,
        created_at: "2026-09-30T10:00:00Z",
      },
      {
        id: "s-a",
        role: "assistant",
        content: "Depuis votre compte.",
        actions: [{ id: "a", label: "Mon compte", route: "/account" }],
        suggestions: ["Et les preuves ?"],
        engine: "rules",
        created_at: "2026-09-30T10:00:05Z",
      },
    ];
    const withId: ChatState = { ...initialChatState, conversationId: "c-old" };
    const restoring = chatReducer(withId, { type: "restoring" });
    expect(restoring.status).toBe("restoring");
    const restored = chatReducer(restoring, {
      type: "restored",
      messages: stored.map(messageFromStored),
    });
    expect(restored.status).toBe("idle");
    expect(restored.messages.map((m) => m.role)).toEqual(["user", "assistant"]);
    const answer = restored.messages[1];
    if (answer.role !== "assistant") throw new Error("expected an answer");
    expect(answer.messageId).toBe("s-a");
    expect(answer.engine).toBe("rules");
    expect(answer.actions[0].route).toBe("/account");

    const failed = chatReducer(restoring, { type: "restore_failed" });
    expect(failed.conversationId).toBeNull();
    expect(failed.status).toBe("idle");
  });
});
