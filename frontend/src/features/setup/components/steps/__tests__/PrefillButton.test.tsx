/**
 * "Remplir depuis ma page" on the first step (drawing start-desktop `fillFromPage`, STO-8): the
 * button's words as drawn, pressed once filled, the facts under it, "Enregistrer" / "Annuler",
 * the other states, in the three languages; never for a store born here.
 */
import "@testing-library/jest-dom/vitest";
import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { StorePrefill } from "../../../api";
import type { PrefillState } from "../../../prefill";
import type { PrefillProps } from "../types";
import { renderCard, storeOf, type TestLocale } from "./fixtures";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    useReference: () => ({
      status: "ready",
      data: { platforms: [{ code: "instagram", name: "Instagram" }] },
      error: null,
      loading: false,
      reload: vi.fn(),
    }),
  };
});

const PROPOSAL: StorePrefill = {
  state: "ready",
  refreshing: true,
  platform: "instagram",
  page_url: "https://instagram.com/chic.store.demo",
  snapshot_id: "00000000-0000-4000-8000-0000000000aa",
  snapshot_at: "2026-10-06T09:00:00Z",
  last_result: null,
  tagline: {
    value: "Vêtements en lin, coupés et cousus à Tunis. Petites séries.",
    source: "page_description",
    shortened: false,
    removed: ["hashtag", "phone_number"],
  },
  categories: { value: ["fashion"], source: "page_description", words: ["vêtement"] },
  hashtags: { value: ["lin", "faitmain"], source: "page_description", left_out: 2 },
  logo: null,
  expires_in: 300,
};

function prefillOf(state: PrefillState) {
  return {
    state,
    onFill: vi.fn<PrefillProps["onFill"]>(),
    onKeep: vi.fn<PrefillProps["onKeep"]>(),
    onUndo: vi.fn<PrefillProps["onUndo"]>(),
  } satisfies PrefillProps;
}

function show(state: PrefillState, locale: TestLocale = "fr", kind: "page" | "here" = "page") {
  const prefill = prefillOf(state);
  renderCard({ prefill, locale, store: storeOf(kind) });
  return prefill;
}

describe("Remplir depuis ma page", () => {
  it("says what it fills, as drawn, and asks for the page's proposal", () => {
    const prefill = show({ status: "idle" });
    const button = screen.getByTestId("prefill-button");
    expect(button).toHaveTextContent(
      "Remplir depuis ma page Instagram (phrase, catégorie, hashtags)",
    );
    expect(button).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(button);
    expect(prefill.onFill).toHaveBeenCalledOnce();
  });

  it("once filled: pressed, the drawing's words, the facts and the two choices", () => {
    const prefill = show({
      status: "proposed",
      proposal: PROPOSAL,
      fields: ["tagline", "categories", "hashtags"],
      keeping: false,
    });
    const button = screen.getByTestId("prefill-button");
    expect(button).toHaveTextContent("Rempli depuis votre page Instagram ✓ : vérifiez et corrigez");
    expect(button).toHaveAttribute("aria-pressed", "true");
    const proposal = screen.getByText(/Rien n'est enregistré avant « Enregistrer »\./);
    expect(proposal).toHaveTextContent(/^Lu sur votre page le 6 oct\. 2026\./);
    expect(proposal).toHaveTextContent("Une lecture plus récente de votre page est en cours.");
    expect(
      screen.getByText(
        "Retiré de la phrase : les hashtags (repris plus bas) et les numéros de téléphone.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "2 hashtags de votre page ne sont pas repris (règles des hashtags ou limite).",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("prefill-keep"));
    fireEvent.click(screen.getByTestId("prefill-undo"));
    expect(prefill.onKeep).toHaveBeenCalledOnce();
    expect(prefill.onUndo).toHaveBeenCalledOnce();
    expect(screen.getByTestId("prefill-keep")).toHaveTextContent("Enregistrer");
    expect(screen.getByTestId("prefill-undo")).toHaveTextContent("Annuler");
  });

  it("says when the page is being read, cannot be read, or gives nothing new", () => {
    const { unmount } = renderCard({ prefill: prefillOf({ status: "reading" }) });
    expect(screen.getByTestId("prefill-note")).toHaveTextContent(
      "Nous lisons votre page Instagram : la proposition arrive dans une minute.",
    );
    unmount();
    const second = renderCard({
      prefill: prefillOf({ status: "unavailable", lastResult: "blocked" }),
    });
    expect(screen.getByTestId("prefill-note")).toHaveTextContent(
      "Votre page Instagram n'a pas pu être lue dernièrement : remplissez à la main. Elle n'est pas publique ou demande une connexion.",
    );
    second.unmount();
    renderCard({ prefill: prefillOf({ status: "empty", proposal: PROPOSAL }) });
    expect(screen.getByTestId("prefill-note")).toHaveTextContent(
      "Votre page Instagram ne donne rien de plus à reprendre : remplissez à la main.",
    );
  });

  it("is never offered to a store born here", () => {
    show({ status: "idle" }, "fr", "here");
    expect(screen.queryByTestId("prefill-button")).not.toBeInTheDocument();
  });

  it.each([
    [
      "ar",
      "املأ من صفحتي على Instagram (الجملة، الفئة، الهاشتاغات)",
      "مُلئ من صفحتك على Instagram ✓ : راجِع وصحِّح",
      "مُلئ من صفحتك على Instagram ✓ : تمّ الحفظ",
    ],
    [
      "en",
      "Fill from my Instagram page (line, category, hashtags)",
      "Filled from your Instagram page ✓: check and correct",
      "Filled from your Instagram page ✓: saved",
    ],
  ] as const)("speaks %s", (locale, fill, filled, kept) => {
    const button = () => screen.getByTestId("prefill-button");
    const first = renderCard({ locale, prefill: prefillOf({ status: "idle" }) });
    expect(button()).toHaveTextContent(fill);
    first.unmount();
    const second = renderCard({
      locale,
      prefill: prefillOf({ status: "proposed", proposal: PROPOSAL, fields: [], keeping: false }),
    });
    expect(button()).toHaveTextContent(filled);
    second.unmount();
    renderCard({
      locale,
      prefill: prefillOf({ status: "kept", proposal: PROPOSAL, fields: ["tagline"] }),
    });
    expect(button()).toHaveAttribute("aria-pressed", "true");
    expect(button()).toHaveTextContent(kept);
    expect(screen.queryByTestId("prefill-keep")).not.toBeInTheDocument();
  });
});
