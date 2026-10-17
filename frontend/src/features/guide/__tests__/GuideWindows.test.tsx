import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ar from "../../../../messages/ar.json";
import fr from "../../../../messages/fr.json";
import type { GuideServer } from "../api";
import { GuideTour } from "../components/GuideTour";
import { GuideWindows } from "../components/GuideWindows";
import { guideStore } from "../store";

const push = vi.fn();

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/check",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn() }),
  };
});

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    useMe: () => ({ me: { nickname: "amira" }, isSignedIn: true, loading: false }),
  };
});

// the server is told in the background: answered with the state it was sent
vi.mock("../api", () => ({
  getGuide: vi.fn(async () => SERVER),
  putGuide: vi.fn(async () => SERVER),
}));

const SERVER: GuideServer = {
  status: "new",
  track: "buyer",
  store_kind: null,
  store_slug: null,
  chapter: null,
  step: null,
  chapters_done: [],
  later_count: 0,
  later_max: 3,
  auto_open: true,
  open_reason: "first",
};

function intl(children: React.ReactNode, locale: "fr" | "ar" = "fr") {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "fr" ? fr : ar}
      timeZone="Africa/Tunis"
    >
      {children}
    </NextIntlClientProvider>
  );
}

beforeEach(async () => {
  guideStore.reset();
  await guideStore.load();
});

afterEach(() => {
  cleanup();
  guideStore.reset();
  document.documentElement.dir = "";
});

describe("the welcome", () => {
  it("greets her by nickname, lists the essentials and starts them", async () => {
    act(() => guideStore.dispatch({ type: "auto" }));
    render(intl(<GuideWindows server={SERVER} view={guideStore.getSnapshot().view} />));
    const dialog = await screen.findByRole("dialog", { name: "Bienvenue sur TrustLinkTN, amira." });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByText("L'ESSENTIEL · 6 ÉTAPES · 3 MIN")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(6);
    expect(within(dialog).getByText("01")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /Commencer/ }));
    expect(guideStore.getSnapshot().view).toMatchObject({ kind: "tour", step: "check" });
  });

  it("is 'Plus tard' on Escape", async () => {
    act(() => guideStore.dispatch({ type: "auto" }));
    render(intl(<GuideWindows server={SERVER} view={guideStore.getSnapshot().view} />));
    await screen.findByRole("dialog");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(guideStore.getSnapshot().view).toEqual({ kind: "closed" });
  });
});

describe("the end window", () => {
  it("offers the other chapters, the done ones marked", async () => {
    const server = { ...SERVER, chapters_done: ["essentials", "shop"] };
    render(intl(<GuideWindows server={server} view={{ kind: "end", chapter: "shop" }} />));
    const dialog = await screen.findByRole("dialog", { name: "L'essentiel est fait." });
    const shop = within(dialog).getByTestId("guide-chapter-shop");
    expect(shop).toHaveTextContent("Acheter");
    expect(shop).toHaveTextContent("Fait");
    expect(within(dialog).getByTestId("guide-chapter-community")).toHaveTextContent(
      "2 étapes · 1 min",
    );
    expect(within(dialog).queryByTestId("guide-chapter-essentials")).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Plus tard" })).toBeInTheDocument();
  });

  it("says when everything is seen, and only offers 'Terminer'", async () => {
    const server = { ...SERVER, chapters_done: ["essentials", "shop", "community", "account"] };
    render(intl(<GuideWindows server={server} view={{ kind: "end", chapter: null }} />));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Vous avez tout vu.");
    expect(within(dialog).queryByRole("button", { name: "Plus tard" })).toBeNull();
  });
});

describe("a step", () => {
  beforeEach(() => {
    guideStore.dispatch({ type: "begin" });
    vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
    // jsdom has no layout: the lit part gets a box
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this.dataset.guide
        ? ({
            x: 100,
            y: 100,
            left: 100,
            top: 100,
            width: 400,
            height: 120,
            right: 500,
            bottom: 220,
          } as DOMRect)
        : ({ x: 0, y: 0, left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 } as DOMRect);
    });
  });

  afterEach(() => vi.restoreAllMocks());

  function renderStep(locale: "fr" | "ar" = "fr") {
    if (locale === "ar") document.documentElement.dir = "rtl";
    return render(
      intl(
        <>
          <section data-guide="check-box">la boîte</section>
          <GuideTour server={SERVER} chapter="essentials" step="check" quitting={false} />
        </>,
        locale,
      ),
    );
  }

  it("lights its part, names the step and its place, and moves on with the keys", async () => {
    renderStep();
    const pop = screen.getByTestId("guide-popover");
    expect(pop).toHaveAttribute("role", "dialog");
    expect(screen.getByRole("dialog", { name: "Guide de démarrage" })).toBe(pop);
    expect(pop).toHaveTextContent("L'essentiel · 1 / 6");
    expect(pop).toHaveTextContent("Vérifier avant de payer");
    expect(within(pop).queryByRole("button", { name: "Retour" })).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId("guide-tour")).toHaveAttribute("data-phase", "shown"),
    );
    expect(push).not.toHaveBeenCalled(); // already on its page
    expect(screen.getByText("Étape 1 sur 6 : Vérifier avant de payer")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(guideStore.getSnapshot().view).toMatchObject({ step: "feed" });
  });

  it("asks before quitting on Escape", async () => {
    renderStep();
    await waitFor(() =>
      expect(screen.getByTestId("guide-tour")).toHaveAttribute("data-phase", "shown"),
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(guideStore.getSnapshot().view).toMatchObject({ kind: "tour", quitting: true });
  });

  it("goes forward with the left arrow in Arabic", async () => {
    renderStep("ar");
    await waitFor(() =>
      expect(screen.getByTestId("guide-tour")).toHaveAttribute("data-phase", "shown"),
    );
    fireEvent.keyDown(window, { key: "ArrowRight" }); // back in Arabic: the first step stays
    expect(guideStore.getSnapshot().view).toMatchObject({ step: "check" });
    // keys wait while a step is still moving or looking for its part, as a person would
    await waitFor(() =>
      expect(screen.getByTestId("guide-tour")).toHaveAttribute("data-phase", "shown"),
    );
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(guideStore.getSnapshot().view).toMatchObject({ step: "feed" });
  });
});
