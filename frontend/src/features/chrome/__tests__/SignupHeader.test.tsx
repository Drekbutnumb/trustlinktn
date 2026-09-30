import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderChrome, settleCommunities, signIn } from "./helpers";
import { MobileTabBar } from "../components/MobileTabBar";
import { SiteHeader } from "../components/SiteHeader";

// The header reads the current path from Next; outside the app router we choose it per test.
const nav = vi.hoisted(() => ({ pathname: "/sign-up" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => nav.pathname,
  useParams: () => ({ locale: "fr" }),
}));

// No network: the sign-out call is the feature's only API call.
vi.mock("../api", () => ({ logout: vi.fn(() => Promise.resolve()) }));

// The communities probe (`GET /community/reference`) answers from the test (see helpers).
vi.mock("@/lib/api/reference", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/reference")>()),
  getCommunityReference: vi.fn(),
}));

beforeEach(async () => {
  await settleCommunities("on");
  nav.pathname = "/sign-up";
});

afterEach(cleanup);

const actions = () => document.querySelector<HTMLElement>("[data-slot=signup-header-actions]");

describe("SiteHeader on the sign-up page (signup-desktop drawing)", () => {
  it("drops the pill nav and 'Créer un compte'", () => {
    renderChrome(<SiteHeader progress={false} />);

    expect(screen.queryByRole("navigation", { name: "Navigation principale" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Créer un compte" })).toBeNull();
    // Logo + flag stay, linked home.
    expect(screen.getAllByRole("link", { name: "TrustLinkTN — accueil" })[0]).toHaveAttribute(
      "href",
      "/",
    );
  });

  it("offers 'Retour au scan', the language pill, the toggle, then 'Déjà un compte ?' + a soft 'Se connecter'", () => {
    renderChrome(<SiteHeader progress={false} />);
    const right = actions()!;
    expect(right).not.toBeNull();

    const back = within(right).getByRole("link", { name: "Retour au scan" });
    expect(back).toHaveAttribute("href", "/");
    expect(back.querySelector('[data-icon="arrowLeft"]')).not.toBeNull();

    expect(within(right).getByRole("navigation", { name: "Langue" })).toBeInTheDocument();
    expect(
      within(right).getByRole("button", { name: "Changer de mode clair / sombre" }),
    ).toBeInTheDocument();
    expect(within(right).getByText("Déjà un compte ?")).toBeInTheDocument();

    const signInLink = within(right).getByRole("link", { name: "Se connecter" });
    expect(signInLink).toHaveAttribute("href", "/sign-in");
    expect(signInLink).toHaveAttribute("data-slot", "signup-sign-in");
    expect(signInLink.querySelector('[data-icon="arrowRight"]')).not.toBeNull();

    // In the drawing's order.
    const order = [back, within(right).getByText("Déjà un compte ?"), signInLink];
    expect(
      order[0]!.compareDocumentPosition(order[1]!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      order[1]!.compareDocumentPosition(order[2]!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("shows the account menu instead once the account exists (last step of the flow)", () => {
    const { store } = renderChrome(<SiteHeader progress={false} />);
    act(() => signIn(store));

    const right = actions()!;
    expect(within(right).getByRole("button", { name: /Amira B./ })).toHaveAttribute(
      "aria-haspopup",
      "menu",
    );
    expect(within(right).queryByText("Déjà un compte ?")).toBeNull();
    expect(within(right).queryByRole("link", { name: "Se connecter" })).toBeNull();
    expect(within(right).getByRole("link", { name: "Retour au scan" })).toBeInTheDocument();
  });

  it("keeps the usual header everywhere else", () => {
    nav.pathname = "/";
    renderChrome(<SiteHeader progress={false} />);
    expect(actions()).toBeNull();
    expect(screen.getAllByRole("navigation", { name: "Navigation principale" }).length).toBe(1);
    expect(screen.getByRole("link", { name: "Créer un compte" })).toBeInTheDocument();
  });
});

describe("MobileTabBar on the sign-up page", () => {
  it("is not shown under the form", () => {
    renderChrome(<MobileTabBar />);
    expect(screen.queryByRole("navigation", { name: "Navigation" })).toBeNull();
  });

  it("is shown on the other pages", () => {
    nav.pathname = "/delivery";
    renderChrome(<MobileTabBar />);
    expect(screen.getByRole("navigation", { name: "Navigation" })).toBeInTheDocument();
  });
});
