// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, assistantHelpTopics, type HelpTopic } from "@/lib/api";

import { assistantModule, probeAssistant } from "../api";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, assistantHelpTopics: vi.fn() };
});

const helpTopics = vi.mocked(assistantHelpTopics);

const TOPICS: HelpTopic[] = [
  {
    id: "file-claim",
    title: "Déposer une réclamation",
    answer: "Depuis votre compte.",
    actions: [],
  },
];

afterEach(() => {
  assistantModule.reset();
  vi.clearAllMocks();
});

describe("probeAssistant", () => {
  it("is on when the help center answers", async () => {
    helpTopics.mockResolvedValueOnce(TOPICS);
    await expect(probeAssistant()).resolves.toBe(true);
    expect(helpTopics).toHaveBeenCalledWith(null, expect.anything());
  });

  it("is on even when the help center is empty", async () => {
    helpTopics.mockResolvedValueOnce([]);
    await expect(probeAssistant()).resolves.toBe(true);
  });

  it("is off when the AI routes do not exist (404 -> null)", async () => {
    helpTopics.mockResolvedValueOnce(null);
    await expect(probeAssistant()).resolves.toBe(false);
  });

  it("is off when a 404 reaches it as an error", async () => {
    helpTopics.mockRejectedValueOnce(
      new ApiError({ status: 404, code: "not_found", message: "Not Found" }),
    );
    await expect(probeAssistant()).resolves.toBe(false);
  });

  it("is on when the backend cannot be reached or fails otherwise: the send reports it", async () => {
    helpTopics.mockRejectedValueOnce(
      new ApiError({ status: 0, code: "network_error", message: "fetch failed" }),
    );
    await expect(probeAssistant()).resolves.toBe(true);
    helpTopics.mockRejectedValueOnce(
      new ApiError({ status: 503, code: "service_unavailable", message: "starting" }),
    );
    await expect(probeAssistant()).resolves.toBe(true);
  });
});

describe("assistantModule", () => {
  it("runs the probe once for the session and shares the answer", async () => {
    helpTopics.mockResolvedValue(null);
    await Promise.all([assistantModule.ensure(), assistantModule.ensure()]);
    expect(helpTopics).toHaveBeenCalledTimes(1);
    expect(assistantModule.getSnapshot()).toEqual({ status: "ready", data: false, error: null });
    // Already answered: no new request.
    await assistantModule.ensure();
    expect(helpTopics).toHaveBeenCalledTimes(1);
  });

  it("starts idle on the server and before the first read", () => {
    expect(assistantModule.getServerSnapshot().status).toBe("idle");
    expect(assistantModule.getSnapshot().status).toBe("idle");
  });
});
