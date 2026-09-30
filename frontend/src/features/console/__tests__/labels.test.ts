/**
 * The words of the store's response record (`labels.ts`), for the shapes of the demo seed and
 * in the three languages: a settlement is named next to the replies, nothing is counted out
 * of zero, and the share text lists the tiles in the tiles' order.
 */
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import ar from "../../../../messages/ar.json";
import en from "../../../../messages/en.json";
import fr from "../../../../messages/fr.json";
import { REPORT_TILES } from "../data";
import { compactFacts, shareFacts, tileLabel, type ConsoleT } from "../labels";
import { mapLookup } from "../view";
import { CORROBORATED, DISPUTED, RESOLVED, UNDER_FINAL_REVIEW, UNKNOWN_STORE } from "./fixtures";

const catalogs = { fr, ar, en } as const;
type Locale = keyof typeof catalogs;

function translator(locale: Locale): ConsoleT {
  return createTranslator({
    locale,
    // Cast: next-intl types `messages` as the fr.json shape (messages/__tests__/keys.test.ts
    // checks the three catalogs have the same keys).
    messages: catalogs[locale] as unknown as typeof fr,
    namespace: "console",
    onError: (error) => {
      throw error;
    },
  }) as unknown as ConsoleT;
}

const t = translator("fr");
const SEP = " · ";

describe("shareFacts", () => {
  it("lists the four tiles in the tiles' order (the drawn case)", () => {
    expect(REPORT_TILES.map((tile) => tile.id)).toEqual([
      "replies",
      "orders",
      "nameChanges",
      "photos",
    ]);
    expect(shareFacts(t, mapLookup(CORROBORATED))).toEqual([
      "0/3 réponses",
      "0 commande confirmée",
      "1 changement de nom",
      "4/4 photos vues sur d'autres boutiques",
    ]);
  });

  it("names a settlement after the replies (chic.store.demo: answered 0, settled 1)", () => {
    expect(shareFacts(t, mapLookup(RESOLVED))).toEqual([
      "0/1 réponses",
      "1 réglé à l'amiable",
      "4 commandes confirmées",
      "0 changement de nom",
      "0/6 photos vues sur d'autres boutiques",
    ]);
  });

  it("leaves out a fact with nothing to be measured against (montres.sousse.demo)", () => {
    const facts = shareFacts(t, mapLookup(UNDER_FINAL_REVIEW));
    expect(facts).toEqual(["0 commande confirmée", "0 changement de nom"]);
    expect(facts.join(SEP)).not.toContain("0/0");
  });
});

describe("compactFacts (phone card)", () => {
  it("counts replies on reviewed reports only, and names a settlement", () => {
    expect(compactFacts(t, mapLookup(CORROBORATED), SEP)).toBe(
      "3 signalements examinés · 0 réponse",
    );
    expect(compactFacts(t, mapLookup(RESOLVED), SEP)).toBe(
      "1 signalement examiné · 0 réponse · 1 réglé à l'amiable",
    );
    expect(compactFacts(t, mapLookup(DISPUTED), SEP)).toBe("2 signalements examinés · 2 réponses");
    // Nothing reviewed: no "0 réponse" about claims that are not reviewed yet.
    expect(compactFacts(t, mapLookup(UNDER_FINAL_REVIEW), SEP)).toBe("1 signalement en examen");
    expect(compactFacts(t, mapLookup(UNKNOWN_STORE), SEP)).toBe("aucun signalement");
  });
});

describe("tileLabel", () => {
  it("replies tile: the response record as a whole", () => {
    expect(tileLabel(t, "replies", 0, mapLookup(CORROBORATED), SEP)).toBe(
      "réponses de la boutique",
    );
    expect(tileLabel(t, "replies", 0, mapLookup(RESOLVED), SEP)).toBe(
      "réponses de la boutique · 1 réglé à l'amiable",
    );
    // Nothing reviewed: the tile's 0 counts reviewed reports, not replies.
    expect(tileLabel(t, "replies", 0, mapLookup(UNDER_FINAL_REVIEW), SEP)).toBe(
      "signalement examiné",
    );
  });

  it("the other tiles keep their label", () => {
    const view = mapLookup(CORROBORATED);
    expect(tileLabel(t, "orders", 0, view, SEP)).toBe("commandes confirmées par des acheteurs");
    expect(tileLabel(t, "nameChanges", 1, view, SEP)).toBe("changement de nom");
    expect(tileLabel(t, "nameChanges", 2, view, SEP)).toBe("changements de nom");
    expect(tileLabel(t, "photos", 4, view, SEP)).toBe("photos vues sur d'autres boutiques");
  });
});

describe("every language formats the response record", () => {
  it.each(["fr", "ar", "en"] as const)("%s", (locale) => {
    const tl = translator(locale);
    for (const result of [CORROBORATED, RESOLVED, DISPUTED, UNDER_FINAL_REVIEW, UNKNOWN_STORE]) {
      const view = mapLookup(result);
      const text = [
        ...shareFacts(tl, view),
        compactFacts(tl, view, SEP),
        ...REPORT_TILES.map((tile) => tileLabel(tl, tile.id, tile.read(view).count, view, SEP)),
      ].join(SEP);
      expect(text).not.toBe("");
      expect(text).not.toContain("/0");
      // A missing key would come back as its path.
      expect(text).not.toMatch(/console\.|report\.|compact\./);
    }
  });
});
