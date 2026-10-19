// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api/errors";

import fr from "../../../../messages/fr.json";
import { SessionGate } from "../gate";
import { writeSessionHint } from "../hint";
import { AuthProvider } from "../provider";
import { createAuthStore, type AuthStore } from "../session";

const { restoreSession } = vi.hoisted(() => ({
  restoreSession: vi.fn<(options: { store: AuthStore }) => Promise<unknown>>(),
}));

vi.mock("@/lib/api/auth", () => ({ restoreSession }));

function mount(store: AuthStore) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr as never} timeZone="Africa/Tunis">
      <AuthProvider store={store}>
        <SessionGate>
          <p>the page</p>
        </SessionGate>
      </AuthProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  restoreSession.mockReset();
});

afterEach(() => {
  window.localStorage.clear();
});

describe("SessionGate", () => {
  it("shows the page while nothing failed", () => {
    const store = createAuthStore({ channel: false });
    store.setToken("t");
    mount(store);
    expect(screen.getByText("the page")).toBeInTheDocument();
  });

  it("offers to retry when the session could not be restored, then shows the page", async () => {
    writeSessionHint(true);
    const store = createAuthStore({ channel: false });
    restoreSession.mockRejectedValueOnce(
      new ApiError({ status: 503, code: "network_error", message: "down" }),
    );
    restoreSession.mockImplementationOnce(async ({ store: target }) => {
      target.setToken("fresh");
      return null;
    });
    mount(store);

    const retry = await screen.findByRole("button", { name: fr.common.actions.retry });
    expect(screen.queryByText("the page")).toBeNull();
    expect(store.getSnapshot().status).toBe("unknown");
    await act(async () => {
      fireEvent.click(retry);
    });
    await waitFor(() => expect(screen.getByText("the page")).toBeInTheDocument());
    expect(restoreSession).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot().status).toBe("signed_in");
  });

  it("never blocks a visitor the backend signed out", async () => {
    writeSessionHint(true);
    const store = createAuthStore({ channel: false });
    restoreSession.mockImplementation(async ({ store: target }) => {
      target.markSignedOut();
      return null;
    });
    mount(store);
    await waitFor(() => expect(store.getSnapshot().status).toBe("signed_out"));
    expect(screen.getByText("the page")).toBeInTheDocument();
  });
});
