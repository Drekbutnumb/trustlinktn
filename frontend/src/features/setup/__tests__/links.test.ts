import { describe, expect, it } from "vitest";

import { LATER_LINKS } from "../components/steps/data";
import { OPEN_LINKS } from "../data";

describe("the set-up's links land where the drawing says (start-desktop)", () => {
  it("'Réponses toutes prêtes' opens the ready replies of Ma boutique › Réglages", () => {
    expect(LATER_LINKS.find((l) => l.id === "replies")?.href).toBe(
      "/dashboard/settings?sub=replies",
    );
  });

  it("'Publier ma première annonce' opens the communities feed, writing as the store", () => {
    expect(OPEN_LINKS.firstPost).toBe("/home?feed=community&compose=store");
  });
});
