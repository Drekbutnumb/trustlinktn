import "@testing-library/jest-dom/vitest";
import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { renderChrome } from "./helpers";
import { ScrollHint } from "../components/ScrollHint";

afterEach(cleanup);

describe("ScrollHint", () => {
  it("links to the section and says 'Comment on vérifie' with a bouncing chevron", () => {
    renderChrome(<ScrollHint targetId="verif" />);

    const hint = screen.getByRole("link", { name: "Comment on vérifie" });
    expect(hint).toHaveAttribute("href", "#verif");
    expect(hint).not.toHaveAttribute("data-hidden");
    expect(hint).not.toHaveAttribute("aria-hidden");
    const chevron = hint.querySelector("svg");
    expect(chevron).not.toBeNull();
    expect(chevron).toHaveAttribute("aria-hidden", "true");
    expect(chevron).toHaveClass("tl-bounce");
  });

  it("accepts another label", () => {
    renderChrome(<ScrollHint targetId="levels" label="Voir les niveaux" />);
    expect(screen.getByRole("link", { name: "Voir les niveaux" })).toHaveAttribute(
      "href",
      "#levels",
    );
  });
});
