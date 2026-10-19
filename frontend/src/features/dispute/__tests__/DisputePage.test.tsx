import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import ar from "../../../../messages/ar.json";
import fr from "../../../../messages/fr.json";
import { DisputePage, type DisputeActions, type DisputePageProps } from "../components/DisputePage";
import type { ThreadView } from "../types";
import { makeView, proof } from "./fixtures";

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

function renderPage(
  view: ThreadView,
  opts: {
    asPublic?: boolean;
    locale?: "fr" | "ar";
    acts?: Partial<DisputeActions>;
    outside?: DisputePageProps["outside"];
  } = {},
) {
  const acts = actions(opts.acts);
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
        outside={opts.outside ?? { others: [], level: null, reportHref: null }}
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

  it("tells the store its originals open once a moderator approved the claim", () => {
    const waiting = makeView({ viewer: "store", state: "unverified" });
    const blocks = waiting.blocks.map((b) =>
      b.type === "entry"
        ? {
            ...b,
            entry: {
              ...b.entry,
              proofs: [
                proof(1, { src: "https://s3/redacted/1.jpg", masked: true, afterReview: true }),
                proof(2, { afterReview: true }),
              ],
            },
          }
        : b,
    );
    renderPage({ ...waiting, blocks });
    expect(screen.getByTestId("proofs-after-review")).toHaveTextContent(
      "Les originaux s'ouvrent quand un modérateur a validé la réclamation.",
    );
    expect(screen.getByText(/seules leurs copies masquées s'ouvrent/)).toBeInTheDocument();
    expect(screen.queryByText(/parce qu'un modérateur a approuvé/)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /Ouvrir la preuve P2/ })[0]);
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "Les originaux s'ouvrent quand un modérateur a validé la réclamation.",
    );
  });

  it("says nothing about waiting once a moderator approved the claim", () => {
    renderPage(makeView({ viewer: "store", state: "verified" }));
    expect(screen.queryByTestId("proofs-after-review")).toBeNull();
    expect(screen.getByText(/parce qu'un modérateur a approuvé/)).toBeInTheDocument();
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

describe("DisputePage: the holes filled (2026-10-16)", () => {
  it("opens the thread menu: copy the link, a visible personal detail, how we verify", () => {
    const reportPersonal = vi.fn();
    renderPage(makeView({ viewer: "public" }), { acts: { reportPersonal } });
    fireEvent.click(screen.getByRole("button", { name: "Plus d'options" }));
    const menu = screen.getByRole("menu");
    expect(within(menu).getByRole("menuitem", { name: "Copier le lien" })).toBeInTheDocument();
    expect(within(menu).getByRole("menuitem", { name: "Comment on vérifie" })).toHaveAttribute(
      "href",
      "/#verif",
    );
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "Signaler une info personnelle visible" }),
    );
    expect(reportPersonal).toHaveBeenCalledOnce();
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("offers no personal-detail report when the page gives none (a private claim)", () => {
    renderPage(makeView({ viewer: "reporter" }));
    fireEvent.click(screen.getByRole("button", { name: "Plus d'options" }));
    expect(screen.queryByText("Signaler une info personnelle visible")).toBeNull();
  });

  it("translates an entry under its original, and hides it again", async () => {
    const translate = vi.fn(async () => ({
      text: "Dress received in another colour",
      simple: false,
    }));
    renderPage(makeView({ viewer: "guest" }), { acts: { translate } });
    fireEvent.click(screen.getAllByTestId("entry-translate")[0]);
    expect(await screen.findByText("Dress received in another colour")).toBeInTheDocument();
    expect(translate).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Masquer la traduction" }));
    expect(screen.queryByTestId("entry-translation")).toBeNull();
    // read once: showing it again asks nothing more
    fireEvent.click(screen.getAllByTestId("entry-translate")[0]);
    expect(translate).toHaveBeenCalledOnce();
  });

  it("says when nothing could be translated, and offers nothing when the module is off", async () => {
    renderPage(makeView({ viewer: "guest" }), { acts: { translate: vi.fn(async () => null) } });
    fireEvent.click(screen.getAllByTestId("entry-translate")[0]);
    expect(await screen.findByText(/Rien n'a pu être traduit/)).toBeInTheDocument();
    cleanup();
    renderPage(makeView({ viewer: "guest" }), { acts: { translate: null } });
    expect(screen.queryByTestId("entry-translate")).toBeNull();
  });

  it("shows the reporter's storyline in the claim, masked for the public", () => {
    renderPage(
      makeView({
        viewer: "guest",
        timeline: [
          {
            at: "2026-09-12T10:02",
            text: [
              { kind: "text", text: "Appel au " },
              { kind: "mask", what: "phone" },
            ],
            withheld: false,
          },
          { at: "2026-09-13T09:00", text: [], withheld: true },
        ],
      }),
    );
    const story = screen.getByTestId("dispute-storyline");
    expect(story).toHaveTextContent("LE DÉROULÉ · 2 ÉTAPES DATÉES");
    expect(story).toHaveTextContent("Appel au");
    expect(within(story).getByRole("img", { name: "Numéro masqué" })).toBeInTheDocument();
    expect(story).toHaveTextContent("Étape retenue");
  });

  it("lets a party of a parcel problem report the delivery company", () => {
    renderPage(makeView({ viewer: "reporter", typeCode: "paid_not_received" }));
    expect(screen.getByTestId("dispute-delivery-report")).toHaveAttribute(
      "href",
      "/disputes/new?about=company&related=c-1",
    );
    cleanup();
    renderPage(makeView({ viewer: "guest", typeCode: "paid_not_received" }));
    expect(screen.queryByTestId("dispute-delivery-report")).toBeNull();
  });

  it("shares a public dispute in a community from the band", () => {
    renderPage(makeView({ viewer: "public" }));
    fireEvent.click(screen.getByRole("button", { name: "Partager le lien du litige" }));
    const link = screen.getByTestId("dispute-share-community");
    expect(link).toHaveAttribute("href", "/home?feed=community&share_dispute=TL-2026-0143");
    expect(link).toHaveTextContent("avec votre question, sous votre pseudo");
  });

  it("gives the outside reader the store's public level and its page", () => {
    renderPage(makeView({ viewer: "guest" }), {
      outside: {
        others: [],
        level: "Résolu à l'amiable",
        reportHref: null,
        storeHref: "/stores/chic-store",
      },
    });
    expect(screen.getByTestId("dispute-outside-level")).toHaveTextContent(
      "Niveau public : Résolu à l'amiable",
    );
    expect(screen.getByTestId("dispute-outside-store")).toHaveAttribute(
      "href",
      "/stores/chic-store",
    );
  });

  it("takes a pasted or dropped screenshot as a proof", () => {
    renderPage(makeView({ viewer: "store", turn: { ...makeView().turn!, canWrite: true } }));
    const composer = screen.getByTestId("dispute-composer");
    expect(composer).toHaveTextContent("ou collez une capture");
    const shot = new File(["png"], "capture.png", { type: "image/png" });
    fireEvent.paste(within(composer).getByRole("textbox"), {
      clipboardData: { files: [shot], types: ["Files"] },
    });
    expect(within(composer).getByText("capture.png")).toBeInTheDocument();
    const note = new File(["txt"], "note.txt", { type: "text/plain" });
    const pdf = new File(["pdf"], "recu.pdf", { type: "application/pdf" });
    fireEvent.drop(composer, { dataTransfer: { files: [note, pdf], types: ["Files"] } });
    expect(within(composer).getByText("recu.pdf")).toBeInTheDocument();
    expect(within(composer).queryByText("note.txt")).toBeNull();
  });
});
