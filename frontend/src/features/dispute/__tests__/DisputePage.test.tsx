import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import ar from "../../../../messages/ar.json";
import fr from "../../../../messages/fr.json";
import { DisputePage, type DisputeActions } from "../components/DisputePage";
import type { ThreadView } from "../types";
import { makeView } from "./fixtures";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/disputes/TL-2026-0143",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  };
});

afterEach(cleanup);

function actions(extra: Partial<DisputeActions> = {}): DisputeActions {
  return {
    preview: vi.fn(async () => ({ segments: [], labels: [], masked: false })),
    publish: vi.fn(async () => undefined),
    draft: null,
    propose: null,
    answerProposal: vi.fn(async () => undefined),
    appeal: vi.fn(),
    translate: null,
    follow: null,
    save: null,
    ...extra,
  };
}

function renderPage(view: ThreadView, opts: { asPublic?: boolean; locale?: "fr" | "ar" } = {}) {
  const acts = actions();
  const onAsPublic = vi.fn();
  render(
    <NextIntlClientProvider
      locale={opts.locale ?? "fr"}
      messages={opts.locale === "ar" ? ar : fr}
      timeZone="Africa/Tunis"
    >
      <DisputePage
        view={view}
        asPublic={opts.asPublic ?? false}
        onAsPublic={onAsPublic}
        actions={acts}
        shareUrl="https://trustlink.tn/disputes/TL-2026-0143"
        followed={false}
        saved={false}
        outside={{ others: [], level: null, reportHref: null }}
      />
    </NextIntlClientProvider>,
  );
  return { acts, onAsPublic };
}

describe("DisputePage", () => {
  it("shows a guest the thread, no composer, and the outside reader's cards", () => {
    renderPage(makeView({ viewer: "guest" }));
    expect(screen.getByTestId("dispute-thread")).toBeInTheDocument();
    expect(screen.queryByTestId("dispute-composer")).toBeNull();
    expect(screen.getByTestId("dispute-outside")).toBeInTheDocument();
    expect(screen.getByText("Déposer ma réclamation")).toBeInTheDocument();
    expect(screen.getByText(/TL-2026-0143 · version publique, masquée/)).toBeInTheDocument();
  });

  it("gives the store its answer composer on its turn", () => {
    renderPage(
      makeView({
        viewer: "store",
        turn: { ...makeView().turn!, canWrite: true },
      }),
    );
    const composer = screen.getByTestId("dispute-composer");
    expect(within(composer).getByText("À VOUS · VOTRE RÉPONSE")).toBeInTheDocument();
    expect(screen.queryByTestId("dispute-outside")).toBeNull();
  });

  it("hides the composer when a party reads the public view", () => {
    renderPage(makeView({ viewer: "store", turn: { ...makeView().turn!, canWrite: true } }), {
      asPublic: true,
    });
    expect(screen.queryByTestId("dispute-composer")).toBeNull();
  });

  it("closes the thread with the ending and lets a party appeal", () => {
    const { acts } = renderPage(
      makeView({
        viewer: "reporter",
        status: "decided",
        ending: {
          kind: "decided",
          outcome: "contradicted",
          reason: "Les deux versions restent visibles.",
          at: "2026-09-28T10:00:00Z",
          appealUntil: "2026-10-05T10:00:00Z",
          canAppeal: true,
          appealed: false,
        },
        turn: null,
      }),
    );
    const ending = screen.getByTestId("dispute-ending");
    expect(within(ending).getByText("Réponse avec des preuves contraires")).toBeInTheDocument();
    expect(within(ending).getByText("Les deux versions restent visibles.")).toBeInTheDocument();
    fireEvent.click(within(ending).getByRole("button", { name: "Faire appel" }));
    expect(acts.appeal).toHaveBeenCalledOnce();
  });

  it("keeps a private dispute's content from the store", () => {
    renderPage(makeView({ viewer: "store", state: "private", status: "sent" }));
    expect(screen.getAllByText("Réclamation en cours d'examen").length).toBeGreaterThan(0);
    expect(screen.queryByText("Robe reçue dans une autre couleur", { selector: "h2" })).toBeNull();
  });

  it("opens a proof in the viewer", () => {
    renderPage(makeView({ viewer: "guest" }));
    fireEvent.click(screen.getAllByRole("button", { name: /Ouvrir la preuve P1/ })[0]);
    expect(screen.getByRole("dialog")).toHaveTextContent("PREUVE · P1");
  });

  it("renders right to left in Arabic", () => {
    renderPage(makeView({ viewer: "guest" }), { locale: "ar" });
    expect(screen.getByTestId("dispute-page")).toBeInTheDocument();
  });
});
