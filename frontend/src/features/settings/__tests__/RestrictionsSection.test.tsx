import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";

import fr from "../../../../messages/fr.json";
import { fileAppeal, myAppeals, mySanctions } from "../api";
import { RestrictionsSection } from "../components/RestrictionsSection";

vi.mock("../api", () => ({
  mySanctions: vi.fn(),
  myAppeals: vi.fn(),
  fileAppeal: vi.fn(),
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  useReference: () => ({
    status: "ready",
    data: { limits: { appeal_window_days: 14 } },
    error: null,
    loading: false,
    reload: vi.fn(),
  }),
}));

function renderFr(ui: ReactElement) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      {ui}
    </NextIntlClientProvider>,
  );
}

const SANCTION = {
  id: "s1",
  kind: "filing_suspended",
  source: "staff",
  reason: "Trois réclamations sans preuve de commande.",
  starts_at: "2026-10-10T09:00:00Z",
  ends_at: "2026-11-10T09:00:00Z",
  lifted_at: null,
  active: true,
  appealable: true,
  appeal_id: null,
  appeal_status: null,
};

describe("Restrictions et recours", () => {
  it("says the account is not limited when nothing is in force", async () => {
    vi.mocked(mySanctions).mockResolvedValue([]);
    vi.mocked(myAppeals).mockResolvedValue([]);
    renderFr(<RestrictionsSection />);
    expect(await screen.findByTestId("no-limits")).toHaveTextContent(
      "Aucune restriction sur votre compte en ce moment.",
    );
    expect(screen.getByText("Aucun recours pour l'instant.")).toBeInTheDocument();
    expect(screen.getByText(/dans les 14 jours qui suivent/)).toBeInTheDocument();
  });

  it("explains a limited account, the restriction's facts, and appeals it (20 characters)", async () => {
    vi.mocked(mySanctions).mockResolvedValue([SANCTION] as never);
    vi.mocked(myAppeals).mockResolvedValue([]);
    vi.mocked(fileAppeal).mockResolvedValue({} as never);
    renderFr(<RestrictionsSection />);
    const band = await screen.findByTestId("limited-account");
    expect(band).toHaveTextContent("Dépôt de réclamations suspendu");
    const card = screen.getByTestId("sanction");
    expect(card).toHaveTextContent("Trois réclamations sans preuve de commande.");
    expect(card).toHaveTextContent("Décision de l'équipe de modération");
    // never a label, never who decided
    expect(card.textContent).not.toMatch(/fraud|arnaque|coupable/i);

    fireEvent.click(within(card).getByTestId("sanction-appeal-open"));
    const send = screen.getByTestId("appeal-send");
    fireEvent.change(screen.getByTestId("appeal-text"), { target: { value: "Trop court" } });
    expect(send).toBeDisabled();
    const text = "Les trois commandes ont un reçu, joint à chaque réclamation.";
    fireEvent.change(screen.getByTestId("appeal-text"), { target: { value: text } });
    expect(send).not.toBeDisabled();
    fireEvent.click(send);
    await waitFor(() => expect(fileAppeal).toHaveBeenCalledWith("sanction", "s1", text));
    await waitFor(() => expect(mySanctions).toHaveBeenCalledTimes(2)); // read again after
  });

  it("lists her appeals with the moderator's answer and a way to the decision", async () => {
    vi.mocked(mySanctions).mockResolvedValue([]);
    vi.mocked(myAppeals).mockResolvedValue([
      {
        id: "a1",
        target_type: "claim_outcome",
        target_id: "c1",
        text: "La boutique a remboursé après la décision.",
        status: "overturned",
        decision_reason: "Le reçu du remboursement est au dossier.",
        created_at: "2026-10-01T10:00:00Z",
        decided_at: "2026-10-03T10:00:00Z",
      },
    ] as never);
    renderFr(<RestrictionsSection />);
    const row = await screen.findByTestId("appeal");
    expect(row).toHaveTextContent("Décision sur un litige");
    expect(row).toHaveTextContent("recours : décision annulée");
    expect(row).toHaveTextContent("Le reçu du remboursement est au dossier.");
    expect(within(row).getByRole("link", { name: /Ouvrir le litige/ })).toHaveAttribute(
      "href",
      expect.stringContaining("/disputes/c1"),
    );
  });
});
