// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import "@testing-library/jest-dom/vitest";
import { DEFAULT_THRESHOLDS } from "@/lib/thresholds";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { LevelMap } from "../components/LevelMap";

afterEach(cleanup);

/** The Arabic catalog may carry a top-level `_review` list (dropped by src/i18n/request.ts). */
function catalog(messages: Record<string, unknown>): Record<string, unknown> {
  const { _review: _ignored, ...rest } = messages;
  return rest;
}

function renderMap(props: { currentTier?: string | null } = {}) {
  return render(
    <NextIntlClientProvider locale="fr" messages={fr} timeZone="Africa/Tunis">
      <LevelMap {...props} />
    </NextIntlClientProvider>,
  );
}

const MAP_NAME = fr.levels.title;

function map() {
  return within(screen.getByRole("group", { name: MAP_NAME }));
}

describe("LevelMap", () => {
  it("renders the 7 tiers as focusable dots on the map and as a list for phones", () => {
    renderMap();
    const dots = map().getAllByRole("button");
    expect(dots.map((d) => d.getAttribute("aria-label"))).toEqual([
      "Aucun signalement",
      "En examen",
      "Un signalement",
      "Plusieurs signalements",
      "Corroborés",
      "Contesté",
      "Résolu à l'amiable",
    ]);
    expect(dots.every((d) => d.getAttribute("type") === "button")).toBe(true);

    const list = screen.getByRole("list", { name: MAP_NAME });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(7);
    // Branches sit right under the level they leave from.
    expect(items.map((li) => li.getAttribute("data-tier"))).toEqual([
      "no_reports",
      "under_review",
      "single_report",
      "disputed",
      "multiple_reports",
      "resolved",
      "corroborated",
    ]);
    expect(within(list).getByText("réponse avec preuves")).toBeInTheDocument();
  });

  it("shows the counts, the end labels and the branch hints of the drawing", () => {
    renderMap();
    const m = map();
    for (const count of [
      "0",
      "en attente",
      "1 indépendant",
      "≥ 2 indépendants",
      "≥ 2 · confirmés",
    ]) {
      expect(m.getByText(count)).toBeInTheDocument();
    }
    expect(m.getByText("moins de preuves")).toBeInTheDocument();
    expect(m.getByText("plus de preuves indépendantes")).toBeInTheDocument();
    expect(m.getByText("réponse avec preuves")).toBeInTheDocument();
    expect(m.getByText("accord des deux parties")).toBeInTheDocument();
    // The line reads left → right in every language.
    expect(screen.getByRole("group", { name: MAP_NAME })).toHaveAttribute("dir", "ltr");
  });

  it("shows the explanation card on hover and hides it on leave", () => {
    renderMap();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    const dot = map().getByRole("button", { name: "Corroborés" });
    fireEvent.mouseEnter(dot);
    const card = screen.getByRole("tooltip");
    expect(card).toHaveTextContent(
      "Corroborés — ≥ 2 signalements indépendants, confirmés par un modérateur",
    );
    expect(dot).toHaveAttribute("aria-describedby", card.id);
    expect(dot).toHaveAttribute("data-state", "active");

    fireEvent.mouseLeave(screen.getByRole("group", { name: MAP_NAME }));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(dot).not.toHaveAttribute("aria-describedby");
  });

  it("shows the card on keyboard focus, hides it on blur and on Escape", () => {
    renderMap();
    const dot = map().getByRole("button", { name: "Contesté" });
    act(() => dot.focus());
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "Contesté — la partie signalée a répondu avec des preuves : les deux versions sont visibles",
    );

    fireEvent.keyDown(dot, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();

    // Focus stays on the dot after Escape; leaving and coming back shows the card again.
    act(() => dot.blur());
    act(() => dot.focus());
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    act(() => dot.blur());
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("marks the current tier as the scan result", () => {
    const { container } = renderMap({ currentTier: "corroborated" });
    expect(container.querySelector("[data-feature=levels]")).toHaveAttribute(
      "data-current-tier",
      "corroborated",
    );

    const dot = map().getByRole("button", { name: "Corroborés" });
    expect(dot).toHaveAttribute("data-result", "true");
    expect(dot).toHaveAttribute("data-state", "result");
    expect(dot.querySelector("[data-slot=halo]")?.className).toContain("tl-breathe");
    expect(map().getAllByText("résultat du scan")).toHaveLength(1);

    // Only one dot is highlighted; the others stay idle.
    const others = map()
      .getAllByRole("button")
      .filter((d) => d !== dot);
    expect(others.every((d) => d.getAttribute("data-state") === "idle")).toBe(true);

    // The phone list carries the same highlight.
    const list = screen.getByRole("list", { name: MAP_NAME });
    expect(within(list).getByText("résultat du scan")).toBeInTheDocument();
    expect(list.querySelector("[data-result=true]")).toHaveAttribute("data-tier", "corroborated");

    // Hovering the result dot swaps the breathing halo for the hover state.
    fireEvent.mouseEnter(dot);
    expect(dot).toHaveAttribute("data-state", "active");
    expect(dot.querySelector("[data-slot=halo]")?.className).not.toContain("tl-breathe");
  });

  it("maps under_final_review to the 'En examen' dot and ignores unknown codes", () => {
    const first = renderMap({ currentTier: "under_final_review" });
    expect(map().getByRole("button", { name: "En examen" })).toHaveAttribute("data-result", "true");
    first.unmount();

    renderMap({ currentTier: "whatever" });
    expect(screen.queryByText("résultat du scan")).not.toBeInTheDocument();
    expect(
      map()
        .queryAllByRole("button", { name: /.*/ })
        .some((d) => d.hasAttribute("data-result")),
    ).toBe(false);
  });

  it("renders in the three languages without an intl error or a key fallback", () => {
    const catalogs = [
      ["fr", fr],
      ["ar", ar],
      ["en", en],
    ] as const;
    for (const [locale, messages] of catalogs) {
      const { container, unmount } = render(
        <NextIntlClientProvider
          locale={locale}
          messages={catalog(messages)}
          timeZone="Africa/Tunis"
          onError={(error) => {
            throw error;
          }}
        >
          <LevelMap currentTier="resolved" />
        </NextIntlClientProvider>,
      );
      expect(container.textContent, locale).not.toMatch(/levels\./);
      // Facts, never labels: the legend included, no label word is displayed in any language
      // (the e2e guard `expectNoLabels` checks the same on the whole page, with no exception).
      expect(container.textContent, locale).not.toMatch(
        /arnaqu|escroc|fraud|scam|coupable|نصّاب|نصاب|محتال|مذنب/i,
      );
      // "Résolu" is the green word of the legend in every language (<g> tag).
      const green = messages.levels.legend.resolved.match(/<g>(.*?)<\/g>/)?.[1];
      expect(green, locale).toBeTruthy();
      expect(
        container.querySelector("[data-feature=levels] span.text-green")?.textContent,
        locale,
      ).toBe(green);
      unmount();
    }
  });

  it("keeps the axis left → right but gives every text of the map the page direction", () => {
    const cases = [
      ["fr", fr, "ltr"],
      ["ar", ar, "rtl"],
      ["en", en, "ltr"],
    ] as const;
    for (const [locale, messages, dir] of cases) {
      const { unmount } = render(
        <NextIntlClientProvider
          locale={locale}
          messages={catalog(messages)}
          timeZone="Africa/Tunis"
        >
          <LevelMap currentTier="corroborated" />
        </NextIntlClientProvider>,
      );
      const group = screen.getByRole("group", { name: messages.levels.title });
      // The geometry never flips: more independent evidence is always to the right.
      expect(group, locale).toHaveAttribute("dir", "ltr");

      // Counts start with a digit in Arabic ("2 أو أكثر · مؤكَّدة"): in a left-to-right line the
      // digit would be placed at the wrong end, so each text restates the reading direction.
      const m = within(group);
      // The counts take the setting of the moment (`{minReporters}`: GET /reference, its default
      // until it answers).
      const withSetting = (text: string) =>
        text.replace("{minReporters}", String(DEFAULT_THRESHOLDS.minReporters));
      const texts = [
        withSetting(messages.levels.tiers.multiple_reports.count),
        withSetting(messages.levels.tiers.corroborated.count),
        messages.levels.tiers.no_reports.count,
        messages.levels.tiers.disputed.hint,
        messages.levels.tiers.resolved.hint,
        messages.levels.axis.less,
        messages.levels.axis.more,
        messages.levels.scanResult,
      ];
      for (const text of texts) {
        expect(m.getByText(text), `${locale}: ${text}`).toHaveAttribute("dir", dir);
      }
      const labels = group.querySelectorAll("[data-slot=label]");
      expect(labels, locale).toHaveLength(7);
      for (const label of labels) expect(label, locale).toHaveAttribute("dir", dir);

      fireEvent.mouseEnter(m.getByRole("button", { name: messages.tiers.corroborated.label }));
      expect(screen.getByRole("tooltip"), locale).toHaveAttribute("dir", dir);
      unmount();
    }
  });

  it("renders the owner-badge line and the four legend lines", () => {
    renderMap();
    expect(
      screen.getByText(
        "Badge « Propriétaire vérifié » à part — un fait, pas un avis sur la boutique",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Plus de signalements indépendants → vers la droite"),
    ).toBeInTheDocument();
    expect(screen.getByText("Contesté", { selector: "span.font-bold" })).toBeInTheDocument();
    expect(screen.getByText("Résolu", { selector: "span.font-bold" })).toHaveClass("text-green");
    expect(
      screen.getByText("Aucune étiquette sur ce site : des faits, jamais un jugement."),
    ).toBeInTheDocument();
  });
});
