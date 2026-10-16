import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ok, REFERENCE } from "./fixtures";
import fr from "../../../../messages/fr.json";
import { SearchBox } from "../components/SearchBox";

const calls = vi.hoisted(() => ({ get: vi.fn(), push: vi.fn() }));

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/check",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push: calls.push, replace: vi.fn(), prefetch: vi.fn() }),
  };
});

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    api: { ...actual.api, GET: calls.get },
    useMe: () => ({
      me: { nickname: "amira", verified_store: false },
      isSignedIn: true,
      loading: false,
      error: null,
      reload: vi.fn(),
    }),
    useReference: () => ({ status: "ready", data: REFERENCE, error: null, reload: vi.fn() }),
  };
});

const CHECKS = {
  followed: [
    {
      id: "c1",
      store: {
        url: "tiktok.com/@bestdeals.tn.demo",
        name: "BestDeals TN",
        handle: "bestdeals.tn.demo",
      },
      tier: "corroborated",
      summary: [],
      checked_at: null,
      changes: [],
    },
  ],
  recent: [],
};

beforeEach(() => {
  calls.get.mockReset();
  calls.push.mockReset();
  calls.get.mockReturnValue(ok(CHECKS));
});
afterEach(cleanup);

function Box({ onRun, onPickStore }: { onRun: () => void; onPickStore: (url: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <SearchBox
      value={value}
      onChange={setValue}
      onRun={onRun}
      busy={false}
      onSample={setValue}
      onPickStore={onPickStore}
    />
  );
}

function renderBox() {
  const onRun = vi.fn();
  const onPickStore = vi.fn();
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <Box onRun={onRun} onPickStore={onPickStore} />
    </NextIntlClientProvider>,
  );
  return { onRun, onPickStore, input: screen.getByRole("combobox") };
}

describe("SearchBox suggestions", () => {
  it("opens on focus with the reader's own store checks and the tip; ↓ Entrée re-checks one", async () => {
    const { input, onPickStore } = renderBox();
    fireEvent.focus(input);
    expect(screen.getByTestId("verify-suggestions")).toBeInTheDocument();
    expect(screen.getByText("ASTUCE")).toBeInTheDocument();
    expect(await screen.findByText("tiktok.com/@bestdeals.tn.demo")).toBeInTheDocument();
    expect(calls.get).toHaveBeenCalledWith("/api/v1/me/checks");
    expect(input).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onPickStore).toHaveBeenCalledWith("tiktok.com/@bestdeals.tn.demo");
  });

  it("a link: VÉRIFIER first, Entrée scans it", () => {
    const { input, onRun } = renderBox();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "instagram.com/chic.store.demo" } });
    expect(screen.getByText("VÉRIFIER")).toBeInTheDocument();
    expect(screen.getByText("Boutique Instagram · scanner maintenant")).toBeInTheDocument();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRun).toHaveBeenCalled();
  });

  it("a number: a private report, never kept in the list", () => {
    const { input } = renderBox();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "29 510 107" } });
    expect(
      screen.getByText("Rapport privé, lié à votre compte · jamais public"),
    ).toBeInTheDocument();
    expect(screen.queryByText("VOS VÉRIFICATIONS RÉCENTES · privées")).not.toBeInTheDocument();
  });

  it("a delivery company's name goes to its page", () => {
    const { input } = renderBox();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "colis express" } });
    expect(screen.getByText("SOCIÉTÉ DE LIVRAISON")).toBeInTheDocument();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(calls.push).toHaveBeenCalledWith("/delivery?company=colisexpress");
  });

  it("other words: PAS ICI; Échap closes the list", async () => {
    const { input } = renderBox();
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "robe beige" } });
    expect(screen.getByText("« robe beige » n'est ni un lien ni un numéro")).toBeInTheDocument();
    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("verify-suggestions")).not.toBeInTheDocument());
  });
});
