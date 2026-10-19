import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import type { LabAttack, LabResult } from "../api";
import { AbuseLab } from "../components/AbuseLab";
import { factParams, isLabKind, LAB_FACTS, LAB_KINDS, LAB_VALUES, retryHours } from "../lab-data";

const api = vi.hoisted(() => ({
  listAttacks: vi.fn<() => Promise<LabAttack[] | null>>(),
  runAttack: vi.fn<(kind: string) => Promise<LabResult>>(),
}));
vi.mock("../api", () => ({ listAttacks: api.listAttacks, runAttack: api.runAttack }));

afterEach(cleanup);

const ATTACKS: LabAttack[] = [
  {
    kind: "number_probing",
    defence: "phone_lookup_limit",
    test: "backend/tests/db/test_abuse_scenarios.py::test_number_probing",
  },
];

const RESULT: LabResult = {
  kind: "number_probing",
  defence: "phone_lookup_limit",
  stopped: true,
  rolled_back: true,
  ms: 812,
  test: "backend/tests/db/test_abuse_scenarios.py::test_number_probing",
  facts: [
    { code: "lookups_answered", params: { n: 30, limit: 30 } },
    {
      code: "lookup_refused",
      params: { status: 429, code: "rate_limited", retry_after_seconds: 86399, at: 31 },
    },
  ],
};

function show(messages: typeof fr = fr, locale: "fr" | "en" = "fr") {
  render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Africa/Tunis">
      <AbuseLab />
    </NextIntlClientProvider>,
  );
}

describe("AbuseLab", () => {
  it("runs an attack and shows the facts its defence recorded", async () => {
    api.listAttacks.mockResolvedValue(ATTACKS);
    api.runAttack.mockResolvedValue(RESULT);
    show(en as typeof fr, "en");
    const card = await screen.findByTestId("lab-attack-number_probing");
    expect(within(card).getByText("Probing numbers in bulk")).toBeInTheDocument();
    expect(within(card).getByText("The phone lookup limit")).toBeInTheDocument();
    fireEvent.click(within(card).getByTestId("lab-run-number_probing"));
    await waitFor(() => expect(card).toHaveAttribute("data-state", "done"));
    expect(api.runAttack).toHaveBeenCalledWith("number_probing");
    expect(within(card).getByTestId("lab-stopped")).toHaveTextContent("Stopped");
    expect(within(card).getByText("30 number checks answered (limit: 30 a day)")).toBeVisible();
    expect(
      within(card).getByText("Check number 31 is refused: 429 rate_limited, next try in 24 h"),
    ).toBeVisible();
    expect(screen.getByTestId("lab-summary")).toHaveTextContent("1 of 1 attacks stopped");
  });

  it("says the lab is off when the demo tools answer 404", async () => {
    api.listAttacks.mockResolvedValue(null);
    show();
    expect(await screen.findByText("Outils de démo coupés")).toBeInTheDocument();
  });
});

describe("lab data", () => {
  it("has words for every attack, fact and value in the three languages", () => {
    for (const messages of [fr, en]) {
      const lab = (messages as unknown as { lab: Record<string, Record<string, unknown>> }).lab;
      for (const kind of LAB_KINDS) expect(lab.attacks![kind], kind).toBeTruthy();
      for (const fact of LAB_FACTS) expect(lab.facts![fact], fact).toBeTruthy();
      for (const value of LAB_VALUES) expect(lab.values![value], value).toBeTruthy();
    }
    expect(isLabKind("sybil_ring")).toBe(true);
    expect(isLabKind("nope")).toBe(false);
  });

  it("translates code values and turns a wait into hours", () => {
    const out = factParams(
      { attempt: "label", code: "accusation_not_allowed", status: 422, refused: true, x: null },
      (v) => `<${v}>`,
    );
    expect(out).toEqual({
      attempt: "<label>",
      code: "<accusation_not_allowed>",
      status: 422,
      refused: "true",
      x: "",
    });
    expect(retryHours(86_399)).toBe(24);
    expect(retryHours(10)).toBe(1);
    expect(retryHours(undefined)).toBe(0);
  });
});
