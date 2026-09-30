// @vitest-environment jsdom
/**
 * The report states the store's response record as the API gives it, for every shape of the
 * demo seed and not only the drawn one ("0 réponse sur 3", all claims closed as not answered):
 *
 * - chic.store.demo: one claim settled by agreement without a thread reply (answered 0,
 *   settled 1). The settlement is named wherever the replies are, and nothing says the store
 *   "can still reply" (a late reply only reopens a claim closed as not answered);
 * - montres.sousse.demo: nothing reviewed yet. Nothing is counted "out of 0";
 * - mode.sfax.demo: every claim answered (already disputed);
 * - bestdeals.tn.demo: the drawn case.
 *
 * Also here: the history row "Renommée : old → new", whose two handles are separate
 * left-to-right isolates so the Arabic sentence reads old, arrow, new in its own direction.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { Reference, StoreLookup } from "@/lib/api";

import ar from "../../../../messages/ar.json";
import fr from "../../../../messages/fr.json";
import { ConsoleReport } from "../components/ConsoleReport";
import { mapLookup } from "../view";
import {
  CORROBORATED,
  DISPUTED,
  LABEL_WORDS,
  REFERENCE,
  RESOLVED,
  UNDER_FINAL_REVIEW,
} from "./fixtures";

// The report links with next-intl's Link: pretend we are on the landing page.
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/", useParams: () => ({ locale: "fr" }) };
});

const catalogs = { fr, ar } as const;

function renderReport(
  result: StoreLookup,
  input: string,
  options: { locale?: keyof typeof catalogs; reference?: Reference | null } = {},
) {
  const locale = options.locale ?? "fr";
  return render(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="Africa/Tunis">
      <div dir={locale === "ar" ? "rtl" : "ltr"}>
        <ConsoleReport
          view={mapLookup(result)}
          input={input}
          platform={null}
          scanId="k7p2q"
          clock="12:34:56"
          reference={options.reference === undefined ? REFERENCE : options.reference}
        />
      </div>
    </NextIntlClientProvider>,
  );
}

const tile = (container: HTMLElement, id: string) =>
  container.querySelector<HTMLElement>(`[data-tile='${id}']`);

function shareText(): string {
  const share = screen.getByRole("link", { name: "Partager sur WhatsApp" });
  return decodeURIComponent((share.getAttribute("href") ?? "").replace("https://wa.me/?text=", ""));
}

function expectNoLabels() {
  const text = document.body.textContent ?? "";
  for (const word of LABEL_WORDS) expect(text).not.toMatch(word);
}

afterEach(() => {
  cleanup();
});

describe("ConsoleReport: a claim settled by agreement (chic.store.demo)", () => {
  it("names the settlement next to the replies: tile, share text and replies tab", () => {
    const { container } = renderReport(RESOLVED, "instagram.com/chic.store.demo");

    // Tile: the replies as the API counts them, and the settled claim in the label.
    const replies = tile(container, "replies");
    expect(replies).toHaveAttribute("data-value", "0/1");
    expect(replies).toHaveTextContent("réponses de la boutique · 1 réglé à l'amiable");

    // Share text: the four tiles in order, the settlement after the replies.
    expect(shareText()).toContain(
      "Résolu à l'amiable · 0/1 réponses · 1 réglé à l'amiable · 4 commandes confirmées · " +
        "0 changement de nom · 0/6 photos vues sur d'autres boutiques",
    );

    fireEvent.click(screen.getByRole("tab", { name: "Réponses" }));
    expect(screen.getByText("0 réponse sur 1")).toBeInTheDocument();
    expect(
      screen.getByText("1 signalement réglé à l'amiable, par accord des deux parties."),
    ).toBeInTheDocument();
    expect(screen.getByText("1 · résolu à l'amiable")).toBeInTheDocument();
    expect(screen.getByText("1 · résolu : remboursé")).toBeInTheDocument();
    // No claim is closed as not answered: nothing a late reply could reopen.
    expect(screen.queryByText(/peut encore répondre/)).not.toBeInTheDocument();
    expect(container.querySelector("[data-slot='late-reply']")).toBeNull();
    expectNoLabels();
  });
});

describe("ConsoleReport: nothing reviewed yet (montres.sousse.demo)", () => {
  it("never counts out of zero: tile, share text and replies tab", () => {
    const { container } = renderReport(UNDER_FINAL_REVIEW, "instagram.com/montres.sousse.demo");

    // The replies tile counts the reviewed reports (0): there is nothing to answer yet.
    const replies = tile(container, "replies");
    expect(replies).toHaveAttribute("data-value", "0");
    expect(replies).toHaveTextContent("signalement examiné");
    expect(replies).not.toHaveTextContent("réponses");
    expect(tile(container, "photos")).toHaveAttribute("data-value", "0");
    expect(container.querySelector("[data-value$='/0']")).toBeNull();

    // Share text: no replies fact, no photos fact (nothing reviewed, nothing indexed).
    const text = shareText();
    expect(text).toContain("En examen final · 0 commande confirmée · 0 changement de nom · ");
    expect(text).not.toContain("0/0");
    expect(text).not.toMatch(/réponses|photos/);

    fireEvent.click(screen.getByRole("tab", { name: "Réponses" }));
    expect(screen.getByText("Aucun signalement examiné")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Les réponses sont comptées sur les signalements examinés par un modérateur.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/réponse sur/)).not.toBeInTheDocument();
    expect(screen.queryByText(/peut encore répondre/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Fenêtre de réponse/)).not.toBeInTheDocument();
    expect(screen.queryByText("Statuts")).not.toBeInTheDocument();
    expect(screen.queryByText("Résultats")).not.toBeInTheDocument();
    expectNoLabels();
  });
});

describe("ConsoleReport: replies tab, other shapes", () => {
  it("every claim answered (mode.sfax.demo): no 'can still reply' on a disputed claim", () => {
    const { container } = renderReport(DISPUTED, "facebook.com/mode.sfax.demo");
    expect(tile(container, "replies")).toHaveAttribute("data-value", "2/2");
    expect(tile(container, "replies")).toHaveTextContent(/réponses de la boutique$/);
    fireEvent.click(screen.getByRole("tab", { name: "Réponses" }));
    expect(screen.getByText("2 réponses sur 2")).toBeInTheDocument();
    expect(screen.getByText("2 · les deux parties ont répondu")).toBeInTheDocument();
    expect(screen.queryByText(/peut encore répondre/)).not.toBeInTheDocument();
    expect(container.querySelector("[data-slot='replies-settled']")).toBeNull();
  });

  it("claims closed as not answered (bestdeals.tn.demo): the late-reply sentence of the drawing", () => {
    renderReport(CORROBORATED, "tiktok.com/@bestdeals.tn.demo");
    fireEvent.click(screen.getByRole("tab", { name: "Réponses" }));
    expect(screen.getByText("0 réponse sur 3")).toBeInTheDocument();
    expect(screen.getByText(/La boutique peut encore répondre/)).toHaveTextContent(
      "La boutique peut encore répondre : une réponse tardive avec preuves rouvre le dossier et le passe en Contesté.",
    );
  });

  it("the reply window is the one of the reviewed claim types, a range when they differ", () => {
    // Same window for every reviewed type: "pour chaque signalement" is true.
    renderReport(CORROBORATED, "tiktok.com/@bestdeals.tn.demo");
    fireEvent.click(screen.getByRole("tab", { name: "Réponses" }));
    expect(
      screen.getByText("Fenêtre de réponse de 14 jours pour chaque signalement."),
    ).toBeInTheDocument();
    cleanup();

    // Types with their own window: a range, never one number for all.
    const mixed: Reference = {
      ...REFERENCE,
      claim_types: [
        ...REFERENCE.claim_types,
        { ...REFERENCE.claim_types[0], code: "preorder_not_delivered", response_window_days: 21 },
      ],
    };
    renderReport(CORROBORATED, "tiktok.com/@bestdeals.tn.demo", { reference: mixed });
    fireEvent.click(screen.getByRole("tab", { name: "Réponses" }));
    expect(
      screen.getByText("Fenêtre de réponse de 14 à 21 jours, selon le type de signalement."),
    ).toBeInTheDocument();
    cleanup();

    // `GET /reference` has not answered: no number the console cannot know.
    renderReport(CORROBORATED, "tiktok.com/@bestdeals.tn.demo", { reference: null });
    fireEvent.click(screen.getByRole("tab", { name: "Réponses" }));
    expect(screen.getByText("0 réponse sur 3")).toBeInTheDocument();
    expect(screen.queryByText(/Fenêtre de réponse/)).not.toBeInTheDocument();
  });
});

describe("ConsoleReport: history tab", () => {
  it("drawing: capitalised months, 'Renommée : ' in the text font, the handles and the arrow in mono", () => {
    const { container } = renderReport(CORROBORATED, "tiktok.com/@bestdeals.tn.demo");
    fireEvent.click(screen.getByRole("tab", { name: "Historique" }));
    expect(screen.getByText("Mai 2026")).toBeInTheDocument();
    expect(screen.queryByText("mai 2026")).not.toBeInTheDocument();

    const row = container.querySelector<HTMLElement>("[data-history='renamed']");
    if (!row) throw new Error("no 'renamed' row in the history tab");
    expect(row).toHaveTextContent("Renommée : bestdeals.demo → bestdeals.tn.demo");
    // The cell itself is not mono any more: only the run "old → new" is.
    const cell = within(row).getByText(/Renommée/);
    expect(cell).not.toHaveClass("font-mono");
    const run = within(row).getByText("→");
    expect(run).toHaveClass("font-mono");
    expect(run).not.toHaveAttribute("dir");
    expect(run).toHaveTextContent("bestdeals.demo → bestdeals.tn.demo");
    expect(cell).toContainElement(run);
  });

  it("/ar: each handle is its own LTR isolate, so the row reads old name, arrow, new name", () => {
    const { container } = renderReport(CORROBORATED, "tiktok.com/@bestdeals.tn.demo", {
      locale: "ar",
    });
    fireEvent.click(screen.getByRole("tab", { name: ar.console.report.tabs.history }));
    const row = container.querySelector<HTMLElement>("[data-history='renamed']");
    if (!row) throw new Error("no 'renamed' row in the history tab");
    expect(row).toHaveTextContent("تغيير الاسم : bestdeals.demo ← bestdeals.tn.demo");

    // Two isolates, never one Latin run "old ← new" (it would display left-to-right with a
    // left-pointing arrow: new -> old). The arrow sits between them, in the page direction.
    const from = within(row).getByText("bestdeals.demo");
    const to = within(row).getByText("bestdeals.tn.demo");
    expect(from).toHaveAttribute("dir", "ltr");
    expect(to).toHaveAttribute("dir", "ltr");
    expect(from).not.toBe(to);
    const run = within(row).getByText("←");
    expect(run).not.toHaveAttribute("dir");
    expect(Array.from(run.children)).toEqual([from, to]);
    expect(from.compareDocumentPosition(to) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(from.nextSibling?.textContent).toBe(" ← ");
  });
});
