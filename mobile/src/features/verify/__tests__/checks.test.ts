/**
 * "Vos vérifications récentes" as Vérifier reads them: loaded as soon as the session is back, also
 * when a link opened the report first (the rehearsal's "+ Suivre" on a store the reader follows:
 * the report came before the session, so her follows were never read).
 */
import { describe, expect, it, jest } from "@jest/globals";
import { renderHook, waitFor } from "@testing-library/react-native";

import * as verifyApi from "../api";
import { useMyChecks } from "../components/MyChecks";
import { followsStore } from "../data";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), setParams: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({}),
}));

jest.mock("../api", () => ({
  myChecks: jest.fn(() =>
    Promise.resolve({ followed: [{ store: { profile_id: "p-chic" } }], recent: [] }),
  ),
  forgetCheck: jest.fn(),
}));

const myChecks = verifyApi.myChecks as unknown as jest.Mock;

describe("the reader's checks in Vérifier", () => {
  it("are read once the session is back, whatever is on screen", async () => {
    const { result, rerender } = await renderHook(
      ({ signedIn }: { signedIn: boolean }) => useMyChecks(signedIn),
      {
        initialProps: { signedIn: false },
      },
    );
    expect(myChecks).not.toHaveBeenCalled();
    expect(followsStore(result.current.checks, "p-chic")).toBeNull();

    await rerender({ signedIn: true });
    await waitFor(() => expect(result.current.checks).not.toBeNull());
    expect(myChecks).toHaveBeenCalledTimes(1);
    // the report's button then reads "Suivie"
    expect(followsStore(result.current.checks, "p-chic")).toBe(true);
  });
});
