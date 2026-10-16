import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import fr from "../../../../messages/fr.json";
import { FeedCard } from "../components/FeedCard";
import type { FeedCard as Card } from "../types";

vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => "/home",
    useParams: () => ({ locale: "fr" }),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  };
});

afterEach(cleanup);

const NOW = new Date("2026-10-05T13:00:00Z");

function card(extra: Partial<Card> = {}): Card {
  return {
    caseNumber: "TL-2026-0023",
    at: "2026-10-05T12:30:00Z",
    filedAt: "2026-10-05T12:30:00Z",
    typeLabel: "Mauvaise taille, couleur ou modèle",
    amount: "86.000",
    currency: "TND",
    target: {
      kind: "store",
      name: "Promo Nabeul",
      initials: "PN",
      platform: "Facebook",
      link: "facebook.com/promo.nabeul.demo",
      href: null,
      profileId: "p-1",
      verified: true,
    },
    state: "unverified",
    status: "awaiting",
    mine: null,
    claimant: { since: 2025, entries: 1, proofs: 2 },
    respondent: { entries: 0, proofs: 0 },
    title: [{ kind: "text", text: "Sweat commandé en L, reçu en S" }],
    story: [
      { kind: "text", text: "Appelez le " },
      { kind: "mask", what: "phone" },
    ],
    proofs: [],
    reply: null,
    deadline: "2026-10-15T12:00:00Z",
    ending: null,
    ...extra,
  };
}

function renderCard(c: Card, notInterested = vi.fn(async () => undefined)) {
  render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <FeedCard
        card={c}
        now={NOW}
        followed={false}
        actions={{ follow: null, notInterested, why: null }}
      />
    </NextIntlClientProvider>,
  );
  return { notInterested };
}

describe("FeedCard", () => {
  it("shows the case, the state, masked text and what happens now", () => {
    renderCard(card());
    expect(screen.getByText("LITIGE TL-2026-0023")).toBeInTheDocument();
    expect(screen.getByText("· il y a 30 min")).toBeInTheDocument();
    expect(screen.getByTestId("feed-card-state")).toHaveTextContent("Non vérifié");
    expect(screen.getByText(/ne compte pas dans le niveau/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Numéro masqué" })).toBeInTheDocument();
    expect(screen.getByText(/n'a pas encore répondu/)).toBeInTheDocument();
    expect(screen.getByText("Réponse attendue jusqu'au 15/10")).toBeInTheDocument();
  });

  it("shows a moderator's outcome instead of the steps", () => {
    renderCard(
      card({
        state: "verified",
        status: "decided",
        ending: { outcome: "contradicted", by: "moderator", at: "2026-10-05T01:00:00Z" },
      }),
    );
    expect(
      screen.getByText("Issue du modérateur : Réponse avec des preuves contraires"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Réponse attendue/)).toBeNull();
  });

  it("the menu: follow as the home knows it, report the dispute, share it in a community", () => {
    const follow = vi.fn(async () => undefined);
    const report = vi.fn();
    const shareTo = (n: string) => `/home?feed=community&share_dispute=${n}`;
    const c = card();
    const view = render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
        <FeedCard
          card={c}
          now={NOW}
          followed
          actions={{ follow, notInterested: null, why: null, report, shareTo }}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Plus d'options" }));
    // followed already: the menu offers to stop, and asks the home to change its list
    fireEvent.click(screen.getByRole("menuitem", { name: "Ne plus suivre la boutique" }));
    expect(follow).toHaveBeenCalledWith("p-1", false);

    fireEvent.click(screen.getByRole("button", { name: "Plus d'options" }));
    const share = screen.getByRole("menuitem", { name: /Dans une communauté/ });
    expect(share).toHaveAttribute("href", "/home?feed=community&share_dispute=TL-2026-0023");
    expect(share).toHaveTextContent("avec votre question, sous votre pseudo");
    fireEvent.click(screen.getByRole("menuitem", { name: "Signaler" }));
    expect(report).toHaveBeenCalledWith(c);
    view.unmount();
  });

  it("the viewfinder's card is marked, and 'Voir plus' can be held by the feed", () => {
    const onExpand = vi.fn();
    render(
      <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
        <FeedCard
          card={card()}
          now={NOW}
          followed={false}
          actions={{ follow: null, notInterested: null, why: null }}
          current
          expanded={false}
          onExpand={onExpand}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByTestId("feed-card")).toHaveAttribute("aria-current", "true");
    fireEvent.click(screen.getByRole("button", { name: "Voir plus" }));
    expect(onExpand).toHaveBeenCalledWith(true);
  });

  it("says it is the reader's own claim, and hides a dispute on 'pas intéressé' (undo)", () => {
    const { notInterested } = renderCard(card({ mine: "reporter" }));
    expect(screen.getByText("Votre réclamation")).toBeInTheDocument();
    expect(screen.getByText("Vous")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Plus d'options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Pas intéressé" }));
    expect(notInterested).toHaveBeenCalledWith("TL-2026-0023", true);
    expect(screen.getByText(/ne vous sera plus proposé/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(notInterested).toHaveBeenLastCalledWith("TL-2026-0023", false);
    expect(screen.getByTestId("feed-card")).toBeInTheDocument();
  });
});
