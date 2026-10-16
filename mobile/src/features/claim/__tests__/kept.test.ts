/**
 * Files kept in "Mes preuves" joining a claim on the phone (the website's `addKept`): the same
 * evidence (no re-upload), never twice, an image's picture from a view link, its proposed zones
 * read as for any image.
 */
import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, renderHook } from "@testing-library/react-native";

import * as claimApi from "../api";
import { useProofs } from "../hooks/useProofs";
import * as claimWebApi from "../web/api";

jest.mock("../api", () => ({
  evidenceViewUrl: jest.fn(() => Promise.resolve("https://files.test/ev1.jpg")),
  fileFrom: jest.fn(),
}));
jest.mock("../web/api", () => ({
  maskSuggestions: jest.fn(() => Promise.resolve(null)),
  setMasks: jest.fn(),
}));

const viewUrl = claimApi.evidenceViewUrl as unknown as jest.Mock;
const suggestions = claimWebApi.maskSuggestions as unknown as jest.Mock;

const evidence = (id: string, mime = "image/jpeg") =>
  ({
    id,
    kind: "payment_receipt",
    mime,
    size_bytes: 1000,
    status: "ready",
    strength_level: 1,
    reused_elsewhere: false,
    uploaded_at: null,
    processing_status: "done",
    viewable: true,
    shared_with_other_party: false,
  }) as Parameters<ReturnType<typeof useProofs>["addKept"]>[0][number];

beforeEach(() => {
  // the proposed zones are asked a moment after (timers): no real wait in a test
  jest.useFakeTimers();
  viewUrl.mockClear();
  suggestions.mockClear();
});
afterEach(() => {
  jest.useRealTimers();
});

describe("kept files in a claim", () => {
  it("adds them ready as they are, once each, with an image's picture", async () => {
    const { result, unmount } = await renderHook(() => useProofs(null));
    await act(async () => {
      result.current.addKept([evidence("ev1"), evidence("ev2", "application/pdf")]);
    });
    expect(result.current.proofs.map((p) => [p.id, p.status, p.kind, p.image])).toEqual([
      ["ev1", "ready", "payment_receipt", true],
      ["ev2", "ready", "payment_receipt", false],
    ]);
    // the picture of the image only, from a view link (the file stays where it is)
    expect(viewUrl).toHaveBeenCalledTimes(1);
    expect(viewUrl).toHaveBeenCalledWith("ev1");
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.proofs[0]!.uri).toBe("https://files.test/ev1.jpg");

    await act(async () => {
      result.current.addKept([evidence("ev1"), evidence("ev3")]);
    });
    expect(result.current.proofs.map((p) => p.id)).toEqual(["ev1", "ev2", "ev3"]);
    // each image's zones are read as for any image
    await act(async () => {
      await jest.runOnlyPendingTimersAsync();
    });
    expect(suggestions).toHaveBeenCalledWith("ev1");
    expect(suggestions).toHaveBeenCalledWith("ev3");
    await unmount();
  });
});
