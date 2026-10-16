// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Reference, StoreLookup } from "@/lib/api";

import fr from "../../../../messages/fr.json";
import { LandingPage } from "../components/LandingPage";

/* ---- test doubles ----------------------------------------------------------------------- */

// next-intl's Link reads the current path from Next: pretend we are on the French landing.
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/", useParams: () => ({ locale: "fr" }) };
});

const lookupStore = vi.fn<(url: string) => Promise<StoreLookup>>();

const REFERENCE: Reference = {
  order_channels: [],
  claim_types: [],
  evidence_kinds: [],
  platforms: [],
  carriers: [],
  claim_outcomes: [],
  payment_methods: [],
  label_words: [],
  limits: { default_response_window_days: 14 },
  rating_proof_kinds: [],
  names: {
    claim_types: {},
    claim_outcomes: {},
    evidence_kinds: {},
    content_report_reasons: {},
    post_kinds: {},
    reaction_kinds: {},
    payment_methods: {},
    platforms: {},
    roles: {},
    store_statuses: {},
    identifier_types: {},
    edge_reasons: {},
    verification_kinds: {},
  },
  descriptions: {
    roles: {},
    store_statuses: {},
    identifier_types: {},
    edge_reasons: {},
    verification_kinds: {},
  },
};

// No network: `POST /lookup/store` and `GET /reference` answer from here.
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    lookupStore: (url: string) => lookupStore(url),
    useReference: () => ({
      status: "ready",
      data: REFERENCE,
      error: null,
      loading: false,
      reload: vi.fn(),
    }),
  };
});

/** `tiktok.com/@bestdeals.tn.demo` of the demo seed: 3 independent reviewed claims. */
const CORROBORATED: StoreLookup = {
  kind: "store",
  display: "tiktok.com/@bestdeals.tn.demo",
  claims_by_buyers: {
    under_review: 0,
    under_review_by_type: {},
    under_final_review: 0,
    under_final_review_by_type: {},
    reviewed_total: 3,
    by_type: { different_product: 2, preorder_not_delivered: 1 },
    by_status: { unanswered: 3 },
    by_outcome: { unanswered: 3 },
    tier: "corroborated",
  },
  claims_by_sellers: null,
  buyer_report: null,
  claims_as_delivery: null,
  delivery_agent_report: null,
  delivery_stats: null,
  is_self: false,
  store: {
    owner_verified: false,
    verified_since: null,
    first_seen: "2026-05-12",
    current_handle: "bestdeals.tn.demo",
    previous_handles: ["bestdeals.demo"],
    name_changes: 1,
    business_phone: null,
    profile_id: null,
    name: null,
    reviewed_claims: 3,
    answered: 0,
    settled: 0,
  },
  photos: { photos_indexed: 4, also_on_other_stores: 4, originals_registered: 0, examples: [] },
  commerce: {
    orders_delivered_confirmed: 0,
    distinct_buyers: 0,
    ratings: { count: 0, averages: null, average: null },
  },
  link_unresolved: false,
  reports: [],
  timeline: [],
  since_last_check: null,
};

/* ---- helpers ---------------------------------------------------------------------------- */

function renderLanding() {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <LandingPage />
    </NextIntlClientProvider>,
  );
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const consoleEl = () =>
  screen.getByRole("complementary", { name: /console de scan|rapport acheteur/i });
const scanInput = () => screen.getByLabelText("Lien de boutique ou numéro");
const levelMap = () => document.querySelector<HTMLElement>('[data-feature="levels"]');

async function scan(text: string) {
  fireEvent.change(scanInput(), { target: { value: text } });
  fireEvent.submit(scanInput().closest("form")!);
  await advance(0);
}

beforeEach(() => {
  vi.useFakeTimers();
  lookupStore.mockReset();
  lookupStore.mockResolvedValue(CORROBORATED);
});

afterEach(() => {
  vi.useRealTimers();
});

/* ---- tests ------------------------------------------------------------------------------ */

describe("LandingPage", () => {
  it("renders the drawing's sections in order: hero + console, how we verify with the level map, roles", () => {
    const { container } = renderLanding();

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Vérifiez avant de payer/);
    expect(consoleEl()).toHaveAttribute("data-phase", "idle");
    const verif = container.querySelector("#verif");
    expect(verif).not.toBeNull();
    expect(within(verif as HTMLElement).getByRole("heading", { level: 2 })).toHaveTextContent(
      "De la preuve au résultat public, en cinq étapes",
    );
    // The level map sits inside the "Comment on vérifie" section, as in the drawing.
    expect(verif!.contains(levelMap())).toBe(true);
    expect(levelMap()).not.toHaveAttribute("data-current-tier");
    expect(screen.getByRole("region", { name: fr.roles.sectionLabel })).toBeInTheDocument();

    const order = [
      container.querySelector('[data-slot="landing-hero"]'),
      verif,
      container.querySelector('[data-slot="role-cards"]'),
    ].map((el) => Array.from(container.querySelectorAll("section")).indexOf(el as HTMLElement));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("scanning a store link drives the console, the hero button and the level map", async () => {
    renderLanding();
    const button = screen.getByRole("button", { name: "Scanner" });

    await scan("tiktok.com/@bestdeals.tn.demo");
    expect(lookupStore).toHaveBeenCalledWith("tiktok.com/@bestdeals.tn.demo");
    expect(consoleEl()).toHaveAttribute("data-phase", "scanning");
    expect(button).toHaveAttribute("aria-busy", "true");

    await advance(3000);
    expect(consoleEl()).toHaveAttribute("data-phase", "report");
    expect(button).not.toHaveAttribute("aria-busy");
    expect(levelMap()).toHaveAttribute("data-current-tier", "corroborated");
    expect(screen.getAllByText("résultat du scan").length).toBeGreaterThan(0);

    // "Nouveau scan" empties the box and hands it the focus its button gives up; the drawing
    // keeps the last result on the map.
    fireEvent.click(screen.getByRole("button", { name: "Nouveau scan" }));
    expect(consoleEl()).toHaveAttribute("data-phase", "idle");
    expect(scanInput()).toHaveValue("");
    expect(scanInput()).toHaveFocus();
    expect(levelMap()).toHaveAttribute("data-current-tier", "corroborated");
  });

  it("an example chip of the console mirrors its text into the paste box", async () => {
    renderLanding();
    const chip = within(consoleEl()).getByRole("button", {
      name: fr.console.examples.reportedStore,
    });
    fireEvent.click(chip);
    await advance(0);
    expect(scanInput()).toHaveValue("tiktok.com/@bestdeals.tn.demo");
    expect(consoleEl()).toHaveAttribute("data-phase", "scanning");
    // The chip unmounts with the theatre: keyboard focus stays in the console, not on <body>.
    expect(consoleEl()).toHaveFocus();
  });

  it("a number in buyer mode opens the sign-up gate; store mode + number opens the store gate", async () => {
    renderLanding();

    await scan("+216 22 123 456");
    expect(consoleEl()).toHaveAttribute("data-phase", "phone-gate");
    expect(lookupStore).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("radio", { name: "Je suis une boutique" }));
    expect(consoleEl()).toHaveAttribute("data-phase", "idle");
    expect(consoleEl()).toHaveAccessibleName("Rapport acheteur");
    expect(scanInput()).toHaveValue("");

    fireEvent.change(scanInput(), { target: { value: "+216 29 510 107" } });
    fireEvent.submit(scanInput().closest("form")!);
    await advance(0);
    expect(consoleEl()).toHaveAttribute("data-phase", "store-gate");
    expect(lookupStore).not.toHaveBeenCalled();
  });
});
