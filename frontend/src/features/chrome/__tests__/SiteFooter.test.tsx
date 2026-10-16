import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { FOOTER_TRANSITION_NAME } from "@/components/motion";

import { renderChrome, signIn } from "./helpers";
import { SiteFooter } from "../components/SiteFooter";

afterEach(cleanup);

describe("SiteFooter", () => {
  it("shows the flag, 'Fait en Tunisie · TrustLinkTN' and the three principles", () => {
    renderChrome(<SiteFooter />);

    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent("Fait en Tunisie · TrustLinkTN");
    expect(footer).toHaveTextContent(
      "Preuves privées · Réclamations immuables · Droit de réponse pour tous",
    );
    // The flag is decorative here: the text next to it already says Tunisia.
    const flag = footer.querySelector("svg");
    expect(flag).not.toBeNull();
    expect(flag).toHaveAttribute("aria-hidden", "true");
  });

  it("keeps the principles clear of the fixed assistant bubble on desktop", () => {
    renderChrome(<SiteFooter />);

    // The bubble (50px at 28px from the end edge) reaches 14px into the 64px gutter on the
    // desktop row layout; the end text reserves one extra gutter so it is never covered.
    const principles = screen.getByText(/Droit de réponse pour tous/);
    expect(principles).toHaveClass("xl:pe-16");
  });

  it("links the fact pages; 'Aide' is Paramètres › Aide once signed in", () => {
    const { store } = renderChrome(<SiteFooter />);
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent(
      /TrustLinkTNs*·s*Règles des litigess*·s*Confidentialités*·s*Aide/,
    );
    expect(screen.getByRole("link", { name: "Règles des litiges" })).toHaveAttribute(
      "href",
      "/rules",
    );
    expect(screen.getByRole("link", { name: "Confidentialité" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "Aide" })).toHaveAttribute("href", "/help");
    act(() => signIn(store));
    expect(screen.getByRole("link", { name: "Aide" })).toHaveAttribute("href", "/settings/help");
  });

  it("comes in with the new page during a page transition (named apart)", () => {
    renderChrome(<SiteFooter />);
    expect(screen.getByRole("contentinfo").style.viewTransitionName).toBe(FOOTER_TRANSITION_NAME);
  });
});
