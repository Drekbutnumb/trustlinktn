// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, checkHealth, type StoreLookup } from "@/lib/api";

import fr from "../../../../messages/fr.json";
import { ScanConsole } from "../components/ScanConsole";
import { MIN_THEATRE_MS, STEP_ANNOUNCE_MS, STEP_MS } from "../data";
import { PHONE_MEDIA_QUERY } from "../hooks/usePhoneLayout";
import type { ScanMode, ScanRequest } from "../types";
import {
  CORROBORATED,
  LABEL_WORDS,
  REFERENCE,
  RESOLVED,
  UNDER_FINAL_REVIEW,
  UNKNOWN_STORE,
} from "./fixtures";

// The console links with next-intl's Link: pretend we are on the French landing page.
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/", useParams: () => ({ locale: "fr" }) };
});

// No network: `GET /reference` answers from the fixture, `POST /lookup/store` is injected per test.
// `GET /health` (asked after a server-side failure) says "healthy" unless a test says otherwise.
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    lookupStore: vi.fn(),
    checkHealth: vi.fn(async () => ({ ok: true, report: { status: "ok", checks: {} } })),
    useReference: () => ({
      status: "ready",
      data: REFERENCE,
      error: null,
      loading: false,
      reload: vi.fn(),
    }),
  };
});

type Props = {
  mode?: ScanMode;
  request?: ScanRequest | null;
  lookup?: (url: string, options: { signal?: AbortSignal }) => Promise<StoreLookup>;
  onReset?: () => void;
  onExample?: (request: ScanRequest) => void;
  /** Rendered before the console (a paste box the page moves focus to). */
  before?: ReactNode;
};

function renderConsole(props: Props = {}) {
  const lookup = props.lookup ?? vi.fn().mockResolvedValue(CORROBORATED);
  const ui = (p: Props) => (
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      {p.before}
      <ScanConsole
        mode={p.mode ?? "buyer"}
        request={p.request ?? null}
        lookup={lookup}
        onReset={p.onReset}
        onExample={p.onExample}
      />
    </NextIntlClientProvider>
  );
  const utils = render(ui({ ...props, lookup }));
  return {
    ...utils,
    lookup,
    rerender: (p: Props) => utils.rerender(ui({ ...props, ...p, lookup })),
  };
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const consoleEl = () => screen.getByRole("complementary");

function expectNoLabels() {
  const text = document.body.textContent ?? "";
  for (const word of LABEL_WORDS) expect(text).not.toMatch(word);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ScanConsole: idle", () => {
  it("is an aside named after the mode, with the checks, the radar caption and the examples", () => {
    renderConsole();
    const aside = screen.getByRole("complementary", { name: "Console de scan" });
    expect(aside).toHaveAttribute("data-phase", "idle");
    expect(within(aside).getByText("EN ATTENTE")).toBeInTheDocument();
    for (const title of [
      "Signalements vérifiés",
      "Identité liée",
      "Photos réutilisées",
      "Réponses et résolutions",
    ]) {
      expect(within(aside).getByText(title)).toBeInTheDocument();
    }
    expect(within(aside).getByText("Essayer :")).toBeInTheDocument();
    // The only chip that scans a store with reports says it is a demo (reported parties are
    // never suggested).
    const reported = within(aside).getByRole("button", { name: "boutique signalée (démo)" });
    expect(reported.textContent).toContain(fr.common.demo);
    expect(within(aside).getByRole("button", { name: "sans signalement" })).toBeInTheDocument();
    expect(within(aside).getByRole("button", { name: "un numéro" })).toBeInTheDocument();
    expect(within(aside).queryByRole("button", { name: "Nouveau scan" })).not.toBeInTheDocument();
    expectNoLabels();
  });

  it("store mode: 'Rapport acheteur' with its own checks and example", () => {
    renderConsole({ mode: "store" });
    const aside = screen.getByRole("complementary", { name: "Rapport acheteur" });
    expect(within(aside).getByText("Signalements examinés uniquement")).toBeInTheDocument();
    expect(within(aside).getByText("Connexion et boutique vérifiée")).toBeInTheDocument();
    // The chip puts a seeded buyer's full number (one with reports) in the box: it says "démo",
    // like the reported store of buyer mode (reported parties are never suggested).
    const buyer = within(aside).getByRole("button", { name: "un numéro d'acheteur (démo)" });
    expect(buyer.textContent).toContain(fr.common.demo);
  });
});

describe("ScanConsole: scanning -> report", () => {
  it("plays the theatre from an example chip, then shows the report with tabs and actions", async () => {
    const onExample = vi.fn();
    const { lookup } = renderConsole({ onExample });
    fireEvent.click(screen.getByRole("button", { name: "boutique signalée (démo)" }));
    expect(onExample).toHaveBeenCalledWith(
      expect.objectContaining({ input: "tiktok.com/@bestdeals.tn.demo" }),
    );
    expect(lookup).toHaveBeenCalledWith(
      "tiktok.com/@bestdeals.tn.demo",
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-phase", "scanning");
    expect(within(aside).getByText("Analyse")).toBeInTheDocument();
    expect(within(aside).getByText("Plateforme et identifiant reconnus")).toBeInTheDocument();
    // The busy element is the scanning block, never an ancestor of the status region:
    // assistive technologies may drop updates owned by a busy element (ARIA 1.2).
    const status = within(aside).getByRole("status");
    expect(status).toHaveTextContent("Scan en cours : tiktok.com/@bestdeals.tn.demo");
    expect(aside).not.toHaveAttribute("aria-busy");
    const busy = aside.querySelector("[aria-busy='true']");
    expect(busy).not.toBeNull();
    expect(busy).not.toContainElement(status);
    expect(status.closest("[aria-busy='true']")).toBeNull();

    await advance(STEP_MS);
    // Step 1 states only what the browser knows (the platform), nothing about the answer.
    expect(within(aside).getByText("TikTok reconnu")).toBeInTheDocument();
    expect(within(aside).queryByText(/identifiant permanent/)).not.toBeInTheDocument();
    await advance(STEP_MS);
    expect(within(aside).getByText("1 ancien nom trouvé")).toBeInTheDocument();
    expect(within(aside).queryByText(/numéro lié/)).not.toBeInTheDocument();

    await advance(MIN_THEATRE_MS);
    expect(aside).toHaveAttribute("data-phase", "report");
    expect(aside.querySelector("[aria-busy='true']")).toBeNull();
    expect(within(aside).getByRole("status")).toHaveTextContent(
      "Rapport prêt : Signalements corroborés",
    );

    // Header: canonical display, platform tag, former name, seen since (joined with " · ").
    expect(aside.querySelector("[data-slot='handle']")).toHaveTextContent(
      "tiktok: @bestdeals.tn.demo",
    );
    expect(within(aside).getByRole("button", { name: "Copier l'identifiant" })).toBeInTheDocument();
    // The clock is a <time> introduced by hidden text, never an aria-label on a generic span
    // (ARIA prohibits naming generic elements; where honoured it would replace the digits).
    expect(within(aside).getByText("Heure locale")).toHaveClass("sr-only");
    expect(within(aside).queryByLabelText("Heure locale")).not.toBeInTheDocument();
    expect(within(aside).queryByLabelText("Identifiant de la boutique")).not.toBeInTheDocument();
    expect(aside.querySelector("time")).toHaveAttribute(
      "dateTime",
      expect.stringMatching(/^\d{2}:\d{2}:\d{2}$/),
    );
    expect(within(aside).getByText("TikTok")).toBeInTheDocument();
    expect(within(aside).getByText("ancien nom bestdeals.demo")).toBeInTheDocument();
    expect(within(aside).getByText(/vue depuis mai 2026/)).toBeInTheDocument();
    expect(aside.querySelector("[data-slot='report-meta']")).toHaveTextContent(
      "ancien nom bestdeals.demo · vue depuis mai 2026",
    );
    expect(within(aside).queryByText(/vous avez collé/)).not.toBeInTheDocument();

    // Facts tab: level chip + sentence, claim types, four tiles, identity tree.
    expect(within(aside).getByRole("tablist", { name: "Rapport" })).toBeInTheDocument();
    expect(within(aside).getByRole("tab", { name: "Faits" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(within(aside).getByText("Signalements corroborés")).toBeInTheDocument();
    // The count is `reviewed_total` (claims): the sentence never presents it as reporters.
    expect(
      within(aside).getByText(
        "3 signalements examinés, de sources indépendantes, confirmés par un modérateur",
      ),
    ).toBeInTheDocument();
    expect(within(aside).queryByText(/3 indépendants/)).not.toBeInTheDocument();
    expect(within(aside).getByText("produit différent · 2")).toBeInTheDocument();
    expect(within(aside).getByText("précommande jamais livrée · 1")).toBeInTheDocument();
    const tiles = aside.querySelectorAll("[data-tile]");
    expect(Array.from(tiles).map((t) => t.getAttribute("data-value"))).toEqual([
      "0/3",
      "0",
      "1",
      "4/4",
    ]);
    expect(within(aside).getByText("réponses de la boutique")).toBeInTheDocument();
    expect(within(aside).getByText("changement de nom")).toBeInTheDocument();
    expect(within(aside).getByText("photos vues sur d'autres boutiques")).toBeInTheDocument();
    const tree = aside.querySelector("[data-slot='identity-tree']");
    expect(tree).not.toBeNull();
    expect(tree).toHaveTextContent("bestdeals.tn.demo");
    expect(tree).toHaveTextContent("bestdeals.demo");
    expect(tree).toHaveTextContent("ancien nom de la page");

    // Actions: full report (store link in the query), WhatsApp share, permalink line, scan id.
    const full = within(aside).getByRole("link", { name: /rapport complet/i });
    expect(full).toHaveAttribute("href", "/check?q=tiktok.com%2F%40bestdeals.tn.demo");
    const share = within(aside).getByRole("link", { name: "Partager sur WhatsApp" });
    expect(share).toHaveAttribute("target", "_blank");
    const shareText = decodeURIComponent(
      share.getAttribute("href")!.replace("https://wa.me/?text=", ""),
    );
    expect(shareText).toContain(
      "TrustLinkTN · tiktok: @bestdeals.tn.demo · Signalements corroborés",
    );
    // The facts of the share text are the four tiles, in the tiles' order.
    expect(shareText).toContain(
      "0/3 réponses · 0 commande confirmée · 1 changement de nom · 4/4 photos vues sur d'autres boutiques",
    );
    expect(shareText).toContain("?q=tiktok.com%2F%40bestdeals.tn.demo");
    // Permalink line: the URL (decoded, the only part that may be cut) then "· faits seulement".
    expect(aside.querySelector("[data-slot='permalink']")).toHaveTextContent(
      /\?q=tiktok\.com\/@bestdeals\.tn\.demo$/,
    );
    expect(within(aside).getByText(/faits seulement/)).toBeInTheDocument();
    expect(within(aside).getByText(/^scan #[a-z2-9]{5} · /)).toBeInTheDocument();
    expectNoLabels();

    // Replies and history tabs.
    fireEvent.click(within(aside).getByRole("tab", { name: "Réponses" }));
    expect(within(aside).getByText("0 réponse sur 3")).toBeInTheDocument();
    expect(
      within(aside).getByText("Fenêtre de réponse de 14 jours pour chaque signalement."),
    ).toBeInTheDocument();
    // Statuses and outcomes read the same way (same casing after the count).
    expect(
      within(aside).getByText(
        "3 · sans réponse (pas définitif : une réponse tardive rouvre le dossier)",
      ),
    ).toBeInTheDocument();
    expect(within(aside).getByText("3 · sans réponse")).toBeInTheDocument();
    // Three claims closed as not answered: a late reply reopens them.
    expect(within(aside).getByText(/La boutique peut encore répondre/)).toBeInTheDocument();
    fireEvent.click(within(aside).getByRole("tab", { name: "Historique" }));
    expect(within(aside).getByText("Première fois vue sur TrustLinkTN")).toBeInTheDocument();
    // Drawing: the month starts with a capital ("Mai 2026").
    expect(within(aside).getByText("Mai 2026")).toBeInTheDocument();
    expect(aside.querySelector("[data-history='renamed']")).toHaveTextContent(
      "Renommée : bestdeals.demo → bestdeals.tn.demo",
    );
    // Drawing: "niveau Corroborés" (the level map's short label), not the chip's long one.
    const reviewedRow = within(aside).getByText(/3 signalements examinés · niveau/);
    expect(reviewedRow).toHaveTextContent("3 signalements examinés · niveau Corroborés");
    expect(reviewedRow).not.toHaveTextContent("Signalements corroborés");

    // "Nouveau scan" goes back to idle.
    fireEvent.click(within(aside).getByRole("button", { name: "Nouveau scan" }));
    expect(aside).toHaveAttribute("data-phase", "idle");
    expect(within(aside).getByText("EN ATTENTE")).toBeInTheDocument();
  });

  it("announces the start with the input, then each settled step alone, then the result", async () => {
    renderConsole();
    fireEvent.click(screen.getByRole("button", { name: "boutique signalée (démo)" }));
    const status = within(consoleEl()).getByRole("status");
    expect(status).toHaveTextContent("Scan en cours : tiktok.com/@bestdeals.tn.demo");

    // Step 1 turns active at STEP_MS; the region names it once it has settled, without the
    // input (a link read again at every step would bury the result). Each tick is advanced
    // to on its own: the render that arms the delay commits when the `act` scope ends.
    await advance(STEP_MS);
    expect(status).toHaveTextContent("Scan en cours : tiktok.com/@bestdeals.tn.demo");
    await advance(STEP_ANNOUNCE_MS);
    expect(status).toHaveTextContent(
      "Scan en cours — Identité résolue : numéros liés, anciens noms",
    );
    expect(status).not.toHaveTextContent("bestdeals");

    await advance(STEP_MS - STEP_ANNOUNCE_MS);
    expect(status).toHaveTextContent(
      "Scan en cours — Identité résolue : numéros liés, anciens noms",
    );
    await advance(STEP_ANNOUNCE_MS);
    expect(status).toHaveTextContent("Scan en cours — IA : preuves lues, photos comparées");

    // The last step ("Rapport prêt") is active while the answer is awaited: not named early,
    // the result message covers it.
    await advance(STEP_MS - STEP_ANNOUNCE_MS);
    await advance(STEP_ANNOUNCE_MS);
    expect(status).toHaveTextContent("Scan en cours — IA : preuves lues, photos comparées");

    await advance(MIN_THEATRE_MS);
    expect(status).toHaveTextContent("Rapport prêt : Signalements corroborés");
  });

  it("shows the empty state for a store with nothing on record, without inventing facts", async () => {
    renderConsole({ lookup: vi.fn().mockResolvedValue(UNKNOWN_STORE) });
    fireEvent.click(screen.getByRole("button", { name: "sans signalement" }));
    const aside = consoleEl();

    // The AI log line says what the answer holds (0 photos, 0 reviewed), not "page enregistrée".
    await advance(STEP_MS * 3);
    expect(
      within(aside).getByText("IA : aucune photo indexée · aucun signalement examiné"),
    ).toBeInTheDocument();
    expect(within(aside).queryByText(/enregistrée/)).not.toBeInTheDocument();

    await advance(MIN_THEATRE_MS);
    expect(aside).toHaveAttribute("data-phase", "empty");
    // Black on the grey tier colour in both themes (white on `--faint` was 3.15:1 in dark mode).
    const emptyChip = within(aside).getByText("Aucun signalement pour l'instant");
    expect(emptyChip).toHaveClass("bg-tier-none", "text-black");
    expect(emptyChip).not.toHaveClass("text-white");
    expect(
      within(aside).getByText("Nouvelle sur notre radar — ça ne veut pas dire sans risque."),
    ).toBeInTheDocument();
    expect(within(aside).getByText(/Rien sur le dossier pour l'instant/)).toBeInTheDocument();
    // `POST /lookup/store` registers nothing: no "first seen today", no "page recorded".
    expect(within(aside).queryByText(/première fois vue/)).not.toBeInTheDocument();
    expect(within(aside).queryByText(/vue depuis/)).not.toBeInTheDocument();
    expect(within(aside).queryByText(/enregistrée|indexées/)).not.toBeInTheDocument();
    expect(within(aside).getByText("Instagram")).toBeInTheDocument();
    // "Ajoutez votre reçu": the store's full report with the proof-of-purchase window open.
    expect(within(aside).getByRole("link", { name: /ajoutez votre reçu/i })).toHaveAttribute(
      "href",
      `/check?q=${encodeURIComponent("instagram.com/nouvelle.boutique.demo")}&receipt=1`,
    );
    expect(within(aside).getByRole("link", { name: /déposez une réclamation/i })).toHaveAttribute(
      "href",
      "/disputes/new",
    );
    expectNoLabels();
  });

  it("a zero-report store the API dates is a report: 'vue depuis', never 'aujourd'hui'", async () => {
    renderConsole({
      lookup: vi.fn().mockResolvedValue({
        ...UNKNOWN_STORE,
        store: {
          owner_verified: false,
          verified_since: null,
          first_seen: "2026-05-12",
          current_handle: "nouvelle.boutique.demo",
          previous_handles: [],
          name_changes: 0,
          reviewed_claims: 0,
          answered: 0,
          settled: 0,
        },
        photos: {
          photos_indexed: 3,
          also_on_other_stores: 0,
          originals_registered: 0,
          examples: [],
        },
      }),
      request: { input: "instagram.com/nouvelle.boutique.demo", nonce: 1 },
    });
    await advance(MIN_THEATRE_MS);
    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-phase", "report");
    expect(within(aside).getByText(/vue depuis mai 2026/)).toBeInTheDocument();
    const levelChip = within(aside).getByText("Aucun signalement").closest("[data-tier]");
    expect(levelChip).toHaveAttribute("data-tier", "no_reports");
    expect(levelChip).toHaveClass("bg-tier-none", "text-black");
    expect(levelChip).not.toHaveClass("text-white");
    expect(within(aside).queryByText(/première fois vue/)).not.toBeInTheDocument();
    expect(within(aside).queryByText(/Nouvelle sur notre radar/)).not.toBeInTheDocument();
    expectNoLabels();
  });

  it("a report without any indexed photo never logs 'photos comparées'", async () => {
    // facebook.com/electro.bizerte.demo: 3 claims under review, no photo indexed.
    renderConsole({
      lookup: vi.fn().mockResolvedValue({
        ...UNKNOWN_STORE,
        display: "facebook: @electro.bizerte.demo",
        claims_by_buyers: {
          ...UNKNOWN_STORE.claims_by_buyers,
          under_review: 3,
          under_review_by_type: { paid_not_received: 3 },
          tier: "under_review",
        },
      }),
      request: { input: "facebook.com/electro.bizerte.demo", nonce: 1 },
    });
    await advance(STEP_MS * 3);
    const aside = consoleEl();
    expect(
      within(aside).getByText("IA : aucune photo indexée · aucun signalement examiné"),
    ).toBeInTheDocument();
    expect(within(aside).queryByText(/IA : photos? comparées?/)).not.toBeInTheDocument();
    await advance(MIN_THEATRE_MS);
    expect(aside).toHaveAttribute("data-phase", "report");
  });

  it("scanned by a former handle: the headline shows the current one, the meta says what was pasted", async () => {
    // Real answer for tiktok.com/@bestdeals.demo: `display` names the typed (old) handle.
    renderConsole({
      lookup: vi.fn().mockResolvedValue({ ...CORROBORATED, display: "tiktok: @bestdeals.demo" }),
      request: { input: "tiktok.com/@bestdeals.demo", kind: "link", platform: "tiktok", nonce: 1 },
    });
    await advance(MIN_THEATRE_MS);
    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-phase", "report");
    expect(aside.querySelector("[data-slot='handle']")).toHaveTextContent(
      "tiktok: @bestdeals.tn.demo",
    );
    expect(aside.querySelector("[data-slot='report-meta']")).toHaveTextContent(
      "vous avez collé l'ancien nom bestdeals.demo · vue depuis mai 2026",
    );
    expect(within(aside).queryByText("ancien nom bestdeals.demo")).not.toBeInTheDocument();
    // The identity tree still puts the current handle on top of the former one.
    const tree = aside.querySelector("[data-slot='identity-tree']");
    expect(tree).toHaveTextContent("bestdeals.tn.demo");
    expect(tree).toHaveTextContent("ancien nom de la page");
    // The permalink and the share text keep what the visitor typed.
    expect(within(aside).getByRole("link", { name: /rapport complet/i })).toHaveAttribute(
      "href",
      "/check?q=tiktok.com%2F%40bestdeals.demo",
    );
    const share = within(aside).getByRole("link", { name: "Partager sur WhatsApp" });
    expect(decodeURIComponent(share.getAttribute("href") ?? "")).toContain(
      "TrustLinkTN · tiktok: @bestdeals.demo · Signalements corroborés",
    );
    expectNoLabels();
  });

  it("one reporter with several reviewed claims: the count is claims, the source is named", async () => {
    // `single_report` with reviewed_total 2 (two claims, one independent group).
    renderConsole({
      lookup: vi.fn().mockResolvedValue({
        ...RESOLVED,
        claims_by_buyers: {
          ...RESOLVED.claims_by_buyers,
          reviewed_total: 2,
          by_type: { wrong_variant: 2 },
          by_status: { unanswered: 2 },
          by_outcome: { unanswered: 2 },
          tier: "single_report",
        },
        store: { ...RESOLVED.store!, reviewed_claims: 2, answered: 0, settled: 0 },
      }),
      request: {
        input: "instagram.com/chic.store.demo",
        kind: "link",
        platform: "instagram",
        nonce: 1,
      },
    });
    await advance(MIN_THEATRE_MS);
    const aside = consoleEl();
    expect(within(aside).getByText("Un signalement")).toBeInTheDocument();
    expect(
      within(aside).getByText("2 signalements examinés par un modérateur, une seule source"),
    ).toBeInTheDocument();
    expect(within(aside).queryByText(/1 signalement indépendant/)).not.toBeInTheDocument();
    fireEvent.click(within(aside).getByRole("tab", { name: "Historique" }));
    expect(within(aside).getByText(/2 signalements examinés · niveau/)).toHaveTextContent(
      "2 signalements examinés · niveau Un signalement",
    );
  });

  it("starts from the hero's request prop and re-scans on a new nonce", async () => {
    const lookup = vi.fn().mockResolvedValue(CORROBORATED);
    const { rerender } = renderConsole({ lookup });
    rerender({
      request: {
        input: "instagram.com/bestdeals.tn.demo",
        kind: "link",
        platform: "instagram",
        nonce: 1,
      },
    });
    expect(consoleEl()).toHaveAttribute("data-phase", "scanning");
    await advance(MIN_THEATRE_MS);
    expect(consoleEl()).toHaveAttribute("data-phase", "report");
    expect(lookup).toHaveBeenCalledTimes(1);

    rerender({
      request: {
        input: "instagram.com/bestdeals.tn.demo",
        kind: "link",
        platform: "instagram",
        nonce: 2,
      },
    });
    expect(consoleEl()).toHaveAttribute("data-phase", "scanning");
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("takes the hero's ScanInput shape: the formatted number is shown, never the E.164 value", () => {
    renderConsole({
      request: {
        kind: "phone",
        platform: "phone",
        value: "+21622123456",
        display: "+216 22 123 456",
        nonce: 1,
      },
    });
    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-phase", "phone-gate");
    expect(within(aside).getByText("+216 22 123 456")).toBeInTheDocument();
    expect(within(aside).queryByText("+21622123456")).not.toBeInTheDocument();
  });
});

describe("ScanConsole: gates and unknown input", () => {
  it("a number in buyer mode: the sign-up gate, no API call, number never in a link", () => {
    const onReset = vi.fn();
    const { lookup } = renderConsole({ request: { input: "+216 22 123 456", nonce: 1 }, onReset });
    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-phase", "phone-gate");
    expect(lookup).not.toHaveBeenCalled();
    expect(within(aside).getByText("Vérifier un numéro demande un compte")).toBeInTheDocument();
    expect(within(aside).getByText(/code SMS/)).toBeInTheDocument();
    expect(within(aside).getByRole("link", { name: /créer un compte/i })).toHaveAttribute(
      "href",
      "/sign-up",
    );
    expect(within(aside).getByRole("link", { name: /se connecter/i })).toHaveAttribute(
      "href",
      "/sign-in",
    );
    for (const link of within(aside).getAllByRole("link")) {
      expect(link.getAttribute("href")).not.toContain("22123456");
      expect(link.getAttribute("href")).not.toContain("22%20123");
    }
    fireEvent.click(within(aside).getByRole("button", { name: "Nouveau scan" }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(aside).toHaveAttribute("data-phase", "idle");
  });

  it("store mode: a link is refused, a number shows the blurred demo behind the lock", () => {
    const { lookup, rerender } = renderConsole({
      mode: "store",
      request: { input: "instagram.com/chic.store.demo", nonce: 1 },
    });
    const aside = screen.getByRole("complementary", { name: "Rapport acheteur" });
    expect(within(aside).getByText("Entrez le numéro complet")).toBeInTheDocument();

    rerender({ request: { input: "+216 29 510 107", nonce: 2 } });
    expect(aside).toHaveAttribute("data-phase", "store-gate");
    expect(lookup).not.toHaveBeenCalled();
    expect(within(aside).getByText("Réservé aux boutiques vérifiées")).toBeInTheDocument();
    expect(within(aside).getByText(/vérification de votre boutique/)).toBeInTheDocument();
    expect(
      within(aside).getByText("Aperçu flouté d'un rapport de démonstration."),
    ).toBeInTheDocument();
    expect(within(aside).getByRole("link", { name: "Créer un compte" })).toHaveAttribute(
      "href",
      "/sign-up",
    );
    expect(within(aside).getByRole("link", { name: "Se connecter" })).toHaveAttribute(
      "href",
      "/sign-in",
    );
    const blurred = aside.querySelector("[aria-hidden='true'] .font-mono");
    expect(blurred).not.toBeNull();
    expectNoLabels();
  });

  it("buyer mode: plain text is 'Entrée non reconnue'", () => {
    renderConsole({ request: { input: "bestdeals", nonce: 1 } });
    // The title and the live announcer both carry the sentence.
    expect(within(consoleEl()).getAllByText("Entrée non reconnue").length).toBeGreaterThan(0);
  });
});

describe("ScanConsole: keyboard focus", () => {
  it("is a focus target for scripts only, never in the tab order", () => {
    renderConsole();
    expect(consoleEl()).toHaveAttribute("tabindex", "-1");
  });

  it("an example chip hands focus to the console, which keeps it through the theatre and the report", async () => {
    renderConsole();
    const aside = consoleEl();
    fireEvent.click(screen.getByRole("button", { name: "boutique signalée (démo)" }));
    expect(aside).toHaveAttribute("data-phase", "scanning");
    expect(aside).toHaveFocus();
    await advance(MIN_THEATRE_MS);
    expect(aside).toHaveAttribute("data-phase", "report");
    expect(aside).toHaveFocus();
  });

  it("'Nouveau scan' keeps the focus in the console when nothing outside takes it", () => {
    renderConsole({ request: { input: "+216 22 123 456", nonce: 1 } });
    const aside = consoleEl();
    fireEvent.click(within(aside).getByRole("button", { name: "Nouveau scan" }));
    expect(aside).toHaveAttribute("data-phase", "idle");
    expect(aside).toHaveFocus();
  });

  it("'Nouveau scan' leaves the focus where the page's onReset put it (the paste box)", () => {
    renderConsole({
      request: { input: "+216 22 123 456", nonce: 1 },
      before: <input aria-label="Lien de boutique ou numéro" />,
      onReset: () => screen.getByLabelText("Lien de boutique ou numéro").focus(),
    });
    const aside = consoleEl();
    fireEvent.click(within(aside).getByRole("button", { name: "Nouveau scan" }));
    expect(aside).toHaveAttribute("data-phase", "idle");
    expect(screen.getByLabelText("Lien de boutique ou numéro")).toHaveFocus();
  });

  it("'Réessayer' hands focus to the console", async () => {
    const lookup = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValue(CORROBORATED);
    renderConsole({ lookup, request: { input: "instagram.com/x", nonce: 1 } });
    await advance(STEP_MS);
    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-phase", "error");
    fireEvent.click(within(aside).getByRole("button", { name: "Réessayer" }));
    expect(aside).toHaveAttribute("data-phase", "scanning");
    expect(aside).toHaveFocus();
  });
});

describe("ScanConsole: phone layout (landing-mobile.dc.html)", () => {
  const desktopMatchMedia = window.matchMedia;

  /** A phone-width viewport: only the console's phone query matches. */
  function phoneMatchMedia(query: string): MediaQueryList {
    const noop = () => {};
    return {
      matches: query === PHONE_MEDIA_QUERY,
      media: query,
      onchange: null,
      addListener: noop,
      removeListener: noop,
      addEventListener: noop,
      removeEventListener: noop,
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  }

  const setMatchMedia = (value: typeof window.matchMedia) =>
    Object.defineProperty(window, "matchMedia", { configurable: true, writable: true, value });

  beforeEach(() => {
    setMatchMedia(phoneMatchMedia);
  });

  afterEach(() => {
    setMatchMedia(desktopMatchMedia);
  });

  it("keeps the console frame while idle and scanning, then shows the 'Dernier scan' card", async () => {
    renderConsole();
    const aside = screen.getByRole("complementary", { name: "Console de scan" });
    expect(aside).toHaveAttribute("data-layout", "console");
    expect(within(aside).getByText("Essayer :")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "boutique signalée (démo)" }));
    expect(aside).toHaveAttribute("data-phase", "scanning");
    expect(aside).toHaveAttribute("data-layout", "console");
    expect(within(aside).getByText("Analyse")).toBeInTheDocument();

    await advance(MIN_THEATRE_MS);
    expect(aside).toHaveAttribute("data-phase", "report");
    expect(aside).toHaveAttribute("data-layout", "compact");
    expect(aside).toHaveAccessibleName("Console de scan");
    expect(within(aside).getByRole("status")).toHaveTextContent(
      "Rapport prêt : Signalements corroborés",
    );

    // The card: eyebrow, mono handle, "Plateforme · ancien nom", chip + one line of facts.
    const card = aside.querySelector("[data-slot='last-scan']");
    expect(card).not.toBeNull();
    expect(within(aside).getByText("Dernier scan")).toBeInTheDocument();
    expect(aside.querySelector("[data-slot='handle']")).toHaveTextContent(
      "tiktok: @bestdeals.tn.demo",
    );
    expect(within(aside).getByText("TikTok · ancien nom bestdeals.demo")).toBeInTheDocument();
    const chip = within(aside).getByText("Signalements corroborés");
    expect(chip.closest("[data-tier]")).toHaveAttribute("data-tier", "corroborated");
    // Claims are counted (the API gives no reporter groups): never the drawing's "indépendants".
    expect(within(aside).getByText("3 signalements examinés · 0 réponse")).toBeInTheDocument();

    // Two 44 px actions with the desktop's links; nothing of the desktop console frame.
    expect(within(aside).getByRole("link", { name: "Rapport complet" })).toHaveAttribute(
      "href",
      "/check?q=tiktok.com%2F%40bestdeals.tn.demo",
    );
    const share = within(aside).getByRole("link", { name: "Partager sur WhatsApp" });
    expect(share).toHaveAttribute("target", "_blank");
    const shareText = decodeURIComponent(
      share.getAttribute("href")!.replace("https://wa.me/?text=", ""),
    );
    expect(shareText).toContain(
      "TrustLinkTN · tiktok: @bestdeals.tn.demo · Signalements corroborés",
    );
    expect(shareText).toContain("0/3 réponses · 0 commande confirmée · 1 changement de nom");
    expect(within(aside).queryByRole("tablist")).not.toBeInTheDocument();
    expect(aside.querySelector("[data-tile]")).toBeNull();
    expect(aside.querySelector("[data-slot='identity-tree']")).toBeNull();
    expect(within(aside).queryByRole("button", { name: "Nouveau scan" })).not.toBeInTheDocument();
    expect(within(aside).queryByRole("button", { name: "Copier l'identifiant" })).toBeNull();
    expect(within(aside).queryByText(/faits seulement/)).not.toBeInTheDocument();
    expectNoLabels();
  });

  it("the facts line says what is known: pending reports, reviewed reports and replies", async () => {
    const lookup = vi.fn().mockResolvedValueOnce(UNDER_FINAL_REVIEW).mockResolvedValue(RESOLVED);
    const { rerender } = renderConsole({
      lookup,
      request: { input: "instagram.com/montres.sousse.demo", nonce: 1 },
    });
    await advance(MIN_THEATRE_MS);
    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-layout", "compact");
    expect(within(aside).getByText("En examen final")).toBeInTheDocument();
    // Nothing reviewed: replies are counted on reviewed reports, so the line stops there.
    expect(within(aside).getByText("1 signalement en examen")).toBeInTheDocument();
    expect(within(aside).queryByText(/0 réponse/)).not.toBeInTheDocument();
    // No former name: the meta line is the platform alone.
    expect(within(aside).getByText("Instagram")).toBeInTheDocument();

    // Settled by agreement without a thread reply: the settlement is named next to the replies.
    rerender({ request: { input: "instagram.com/chic.store.demo", nonce: 2 } });
    await advance(MIN_THEATRE_MS);
    expect(within(aside).getByText("Résolu à l'amiable")).toBeInTheDocument();
    expect(
      within(aside).getByText("1 signalement examiné · 0 réponse · 1 réglé à l'amiable"),
    ).toBeInTheDocument();
    const share = within(aside).getByRole("link", { name: "Partager sur WhatsApp" });
    expect(decodeURIComponent(share.getAttribute("href") ?? "")).toContain(
      "Résolu à l'amiable · 0/1 réponses · 1 réglé à l'amiable · 4 commandes confirmées",
    );
    expectNoLabels();
  });

  it("the empty result and the gates keep the console frame (the phone drawing has no card for them)", async () => {
    const { rerender } = renderConsole({ lookup: vi.fn().mockResolvedValue(UNKNOWN_STORE) });
    fireEvent.click(screen.getByRole("button", { name: "sans signalement" }));
    await advance(MIN_THEATRE_MS);
    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-phase", "empty");
    expect(aside).toHaveAttribute("data-layout", "console");
    expect(
      within(aside).getByText("Nouvelle sur notre radar — ça ne veut pas dire sans risque."),
    ).toBeInTheDocument();

    rerender({ request: { input: "+216 22 123 456", nonce: 1 } });
    expect(aside).toHaveAttribute("data-phase", "phone-gate");
    expect(aside).toHaveAttribute("data-layout", "console");
  });

  it("desktop widths never get the card", async () => {
    setMatchMedia(desktopMatchMedia);
    renderConsole();
    fireEvent.click(screen.getByRole("button", { name: "boutique signalée (démo)" }));
    await advance(MIN_THEATRE_MS);
    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-phase", "report");
    expect(aside).toHaveAttribute("data-layout", "console");
    expect(aside.querySelector("[data-slot='last-scan']")).toBeNull();
    expect(within(aside).getByRole("tablist", { name: "Rapport" })).toBeInTheDocument();
  });
});

describe("ScanConsole: errors", () => {
  it("rate limited: countdown, retry disabled until the delay is over, then a new scan", async () => {
    const lookup = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError({ status: 429, code: "rate_limited", message: "x", retryAfterSeconds: 3 }),
      )
      .mockResolvedValue(CORROBORATED);
    renderConsole({ lookup, request: { input: "instagram.com/x", nonce: 1 } });
    await advance(STEP_MS);
    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-phase", "error");
    expect(within(aside).getByText("Trop de scans pour l'instant")).toBeInTheDocument();
    expect(within(aside).getByText("Réessayez dans 3 secondes.")).toBeInTheDocument();
    const retry = within(aside).getByRole("button", { name: /réessayer/i });
    expect(retry).toBeDisabled();
    expect(retry).toHaveTextContent("Réessayer (3 s)");

    await advance(3100);
    expect(within(aside).getByRole("button", { name: "Réessayer" })).toBeEnabled();
    fireEvent.click(within(aside).getByRole("button", { name: "Réessayer" }));
    expect(aside).toHaveAttribute("data-phase", "scanning");
    await advance(MIN_THEATRE_MS);
    expect(aside).toHaveAttribute("data-phase", "report");
    expect(lookup).toHaveBeenCalledTimes(2);
  });

  it("rate limited for a long time: the wait is said in minutes, then in seconds", async () => {
    // The backend's window is one hour: `retry_after_seconds` can be far above a minute.
    const lookup = vi
      .fn()
      .mockRejectedValue(
        new ApiError({ status: 429, code: "rate_limited", message: "x", retryAfterSeconds: 125 }),
      );
    renderConsole({ lookup, request: { input: "instagram.com/x", nonce: 1 } });
    await advance(STEP_MS);
    const aside = consoleEl();
    expect(within(aside).getByText("Réessayez dans 3 minutes.")).toBeInTheDocument();
    const retry = within(aside).getByRole("button", { name: /réessayer/i });
    expect(retry).toBeDisabled();
    expect(retry).toHaveTextContent("Réessayer (3 min)");

    await advance(65_000);
    expect(within(aside).getByText("Réessayez dans 60 secondes.")).toBeInTheDocument();
    expect(retry).toBeDisabled();
    expect(retry).toHaveTextContent("Réessayer (60 s)");
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  it("backend unreachable and services starting", async () => {
    const lookup = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockRejectedValueOnce(
        new ApiError({ status: 503, code: "service_unavailable", message: "x" }),
      );
    renderConsole({ lookup, request: { input: "instagram.com/x", nonce: 1 } });
    await advance(STEP_MS);
    const aside = consoleEl();
    expect(within(aside).getByText("Service injoignable")).toBeInTheDocument();
    expect(within(aside).getByText(/Vérifiez votre connexion/)).toBeInTheDocument();
    fireEvent.click(within(aside).getByRole("button", { name: "Réessayer" }));
    await advance(STEP_MS);
    expect(within(aside).getByText(/Les services démarrent/)).toBeInTheDocument();
  });

  it("the API's own 500 while `/health` answers 503 is shown as services starting", async () => {
    vi.mocked(checkHealth).mockResolvedValueOnce({ ok: false, report: null, reason: "starting" });
    renderConsole({
      lookup: vi
        .fn()
        .mockRejectedValue(new ApiError({ status: 500, code: "internal_error", message: "x" })),
      request: { input: "instagram.com/x", nonce: 1 },
    });
    await advance(STEP_MS);
    const aside = consoleEl();
    expect(within(aside).getByText("Service injoignable")).toBeInTheDocument();
    expect(within(aside).getByText(/Les services démarrent/)).toBeInTheDocument();
    expect(within(aside).queryByText("code internal_error")).not.toBeInTheDocument();
  });

  // `link_unresolved` only says "nothing matched this link": a share link, or a Tayara listing
  // the backend cannot tie to a seller. The API never says the page is private or unreachable.
  it.each([
    ["a share link", "vm.tiktok.com/ZMabc123", "tiktok: https://vm.tiktok.com/ZMabc123"],
    ["a Tayara listing", "tayara.tn/item/12345", "tayara: listing 12345"],
  ])("%s that matched nothing asks for the store address or a screenshot", async (...row) => {
    const [, input, display] = row;
    renderConsole({
      lookup: vi.fn().mockResolvedValue({ ...UNKNOWN_STORE, display, link_unresolved: true }),
      request: { input, nonce: 1 },
    });
    await advance(MIN_THEATRE_MS);
    const aside = consoleEl();
    expect(aside).toHaveAttribute("data-phase", "error");
    expect(within(aside).getByText("Lien non relié à une boutique")).toBeInTheDocument();
    expect(
      within(aside).getByText(/Collez l'adresse de la boutique ou du profil du vendeur/),
    ).toBeInTheDocument();
    expect(within(aside).getByText(/un modérateur vérifie/)).toBeInTheDocument();
    expect(within(aside).queryByText(/privée|inaccessible|de partage/i)).not.toBeInTheDocument();
    expect(within(aside).getByRole("link", { name: "Envoyer une capture" })).toHaveAttribute(
      "href",
      "/disputes/new",
    );
    expect(within(aside).getByRole("button", { name: "Réessayer" })).toBeEnabled();
  });

  it("an unexpected code shows the generic error with the code", async () => {
    renderConsole({
      lookup: vi
        .fn()
        .mockRejectedValue(new ApiError({ status: 500, code: "internal_error", message: "x" })),
      request: { input: "instagram.com/x", nonce: 1 },
    });
    await advance(STEP_MS);
    const aside = consoleEl();
    expect(within(aside).getAllByText("Le scan n'a pas abouti").length).toBeGreaterThan(0);
    expect(within(aside).getByText("code internal_error")).toBeInTheDocument();
  });
});
