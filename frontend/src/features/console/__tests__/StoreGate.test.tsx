// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api";
import { AuthContext, createAuthStore, type AuthStore, type AuthUser } from "@/lib/auth";

import { LABEL_WORDS } from "./fixtures";
import fr from "../../../../messages/fr.json";
import { StoreGate } from "../components/ConsoleGates";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/", useParams: () => ({ locale: "fr" }) };
});

const getMe = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api/auth")>();
  return { ...actual, getMe };
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const ACCOUNT: AuthUser = {
  id: "5d1c0c0e-0000-4000-8000-000000000002",
  phone: "+216 •• ••• 204",
  role: "user",
  status: "active",
  display_name: "Chic Store",
  nickname: null,
  full_name: null,
  email: null,
  email_verified: false,
  account_type: null,
  has_password: false,
  language: "fr",
  verified_store: false,
  represented_carriers: [],
  unread_notifications: 0,
  preferences: { personalization: true },
};
const VERIFIED_STORE: AuthUser = { ...ACCOUNT, verified_store: true };

const INPUT = "+216 29 510 107";

function renderGate(store: AuthStore = createAuthStore({ channel: false })) {
  const utils = render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <AuthContext.Provider value={store}>
        <StoreGate input={INPUT} />
      </AuthContext.Provider>
    </NextIntlClientProvider>,
  );
  return { store, ...utils };
}

const lock = () => document.querySelector("[data-viewer]") as HTMLElement;
const linkNames = () => screen.getAllByRole("link").map((link) => link.textContent);

function expectNumberNotInLinks() {
  for (const link of screen.getAllByRole("link")) {
    const href = link.getAttribute("href") ?? "";
    expect(href).not.toContain("29510107");
    expect(href).not.toContain("29%20510");
    expect(href).not.toContain("?");
  }
}

function expectNoLabels() {
  const text = document.body.textContent ?? "";
  for (const word of LABEL_WORDS) expect(text).not.toMatch(word);
}

afterEach(() => {
  cleanup();
  getMe.mockReset();
});

describe("StoreGate", () => {
  it("visitor (no session, or the restore has not answered): the drawing's two buttons", () => {
    renderGate();
    expect(lock()).toHaveAttribute("data-viewer", "visitor");
    expect(screen.getByText("Réservé aux boutiques vérifiées")).toBeInTheDocument();
    expect(screen.getByText(/s'ouvre en deux étapes/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Créer un compte" })).toHaveAttribute(
      "href",
      "/sign-up",
    );
    expect(screen.getByRole("link", { name: "Se connecter" })).toHaveAttribute("href", "/sign-in");
    expect(linkNames()).toEqual(["Créer un compte", "Se connecter"]);

    const signedOut = createAuthStore({ channel: false });
    signedOut.markSignedOut();
    cleanup();
    renderGate(signedOut);
    expect(lock()).toHaveAttribute("data-viewer", "visitor");
    expect(linkNames()).toEqual(["Créer un compte", "Se connecter"]);
  });

  it("a verified store: one link to the buyer check page, never 'Créer un compte'", () => {
    const store = createAuthStore({ channel: false });
    store.setSession({ accessToken: "test-token", user: VERIFIED_STORE });
    renderGate(store);
    expect(lock()).toHaveAttribute("data-viewer", "verified");
    expect(screen.getByText("Réservé aux boutiques vérifiées")).toBeInTheDocument();
    expect(screen.getByText(/Votre boutique est vérifiée/)).toBeInTheDocument();
    expect(screen.queryByText(/s'ouvre en deux étapes/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vérifier cet acheteur" })).toHaveAttribute(
      "href",
      "/check",
    );
    expect(linkNames()).toEqual(["Vérifier cet acheteur"]);
    expect(screen.getByText("Aperçu flouté d'un rapport de démonstration.")).toBeInTheDocument();
    expectNumberNotInLinks();
    expectNoLabels();
  });

  it("an account without a verified store: one link to the store verification", () => {
    const store = createAuthStore({ channel: false });
    store.setSession({ accessToken: "test-token", user: ACCOUNT });
    renderGate(store);
    expect(lock()).toHaveAttribute("data-viewer", "unverified");
    expect(screen.getByText(/Vous êtes connecté/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vérifier ma boutique" })).toHaveAttribute(
      "href",
      "/setup",
    );
    expect(linkNames()).toEqual(["Vérifier ma boutique"]);
    expectNumberNotInLinks();
    expectNoLabels();
  });

  it("follows the session: restored after the gate showed, then signed out", () => {
    const { store } = renderGate();
    expect(linkNames()).toEqual(["Créer un compte", "Se connecter"]);

    act(() => store.setSession({ accessToken: "test-token", user: VERIFIED_STORE }));
    expect(lock()).toHaveAttribute("data-viewer", "verified");
    expect(linkNames()).toEqual(["Vérifier cet acheteur"]);

    act(() => store.markSignedOut());
    expect(lock()).toHaveAttribute("data-viewer", "visitor");
    expect(linkNames()).toEqual(["Créer un compte", "Se connecter"]);
  });

  function renderLoadingProfile() {
    const pending = deferred<AuthUser>();
    getMe.mockReturnValue(pending.promise);
    const store = createAuthStore({ channel: false });
    store.setToken("test-token");
    renderGate(store);
    return { store, pending };
  }

  it("signed in while /me loads: no step is claimed, then the answer picks the link", async () => {
    const { store, pending } = renderLoadingProfile();
    expect(getMe).toHaveBeenCalledTimes(1);
    expect(lock()).toHaveAttribute("data-viewer", "checking");
    expect(screen.queryAllByRole("link")).toEqual([]);
    expect(lock().querySelector("[aria-busy='true'] [data-slot='skeleton']")).not.toBeNull();
    expect(screen.getByText(/s'ouvre en deux étapes/)).toBeInTheDocument();

    await act(async () => {
      store.setUser(VERIFIED_STORE);
      pending.resolve(VERIFIED_STORE);
      await pending.promise;
    });
    expect(lock()).toHaveAttribute("data-viewer", "verified");
    expect(linkNames()).toEqual(["Vérifier cet acheteur"]);
    expect(lock().querySelector("[aria-busy]")).toBeNull();
  });

  it("a failed /me: nothing is claimed about the account, the verification page is offered", async () => {
    const { pending } = renderLoadingProfile();
    expect(lock()).toHaveAttribute("data-viewer", "checking");

    await act(async () => {
      pending.reject(new ApiError({ status: 500, code: "internal_error", message: "x" }));
      await pending.promise.catch(() => {});
    });
    await vi.waitFor(() => expect(lock()).toHaveAttribute("data-viewer", "unknown"));
    expect(screen.getByText(/s'ouvre en deux étapes/)).toBeInTheDocument();
    expect(screen.queryByText(/Vous êtes connecté/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vérifier ma boutique" })).toHaveAttribute(
      "href",
      "/setup",
    );
    expect(linkNames()).toEqual(["Vérifier ma boutique"]);
    expect(lock().querySelector("[aria-busy]")).toBeNull();
  });
});
