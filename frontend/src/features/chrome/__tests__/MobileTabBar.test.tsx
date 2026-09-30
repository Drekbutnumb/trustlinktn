import "@testing-library/jest-dom/vitest";
import { act, cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderChrome, settleCommunities, signIn } from "./helpers";
import { MobileTabBar } from "../components/MobileTabBar";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return {
    ...actual,
    usePathname: () => nav.pathname,
    useParams: () => ({ locale: "fr" }),
  };
});

// The communities probe (`GET /community/reference`) answers from the test (see helpers).
vi.mock("@/lib/api/reference", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/reference")>()),
  getCommunityReference: vi.fn(),
}));

beforeEach(async () => {
  // The module is on and already detected; modules.test.tsx covers the other answers.
  await settleCommunities("on");
  nav.pathname = "/";
});

afterEach(cleanup);

describe("MobileTabBar", () => {
  it("renders the four tabs of the mobile drawing, the current one marked", () => {
    renderChrome(<MobileTabBar />);

    const bar = screen.getByRole("navigation", { name: "Navigation" });
    const links = within(bar).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual([
      "Scanner",
      "Communautés",
      "Livraison",
      "Compte",
    ]);
    expect(links[0]).toHaveAttribute("href", "/");
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(links[1]).toHaveAttribute("href", "/communities");
    expect(links[2]).toHaveAttribute("href", "/delivery");
    expect(links[2]).not.toHaveAttribute("aria-current");
    // Every tab has its icon (decorative).
    for (const link of links) {
      const icon = link.querySelector("svg");
      expect(icon).not.toBeNull();
      expect(icon).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("sends visitors to sign in from 'Compte' and members to their space", () => {
    const { store } = renderChrome(<MobileTabBar />);
    const account = () => screen.getByRole("link", { name: "Compte" });

    expect(account()).toHaveAttribute("href", "/sign-in");
    act(() => signIn(store));
    expect(account()).toHaveAttribute("href", "/account");
  });

  it("marks the section the visitor is in", () => {
    nav.pathname = "/communities/annonces";
    renderChrome(<MobileTabBar />);

    expect(screen.getByRole("link", { name: "Communautés" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("link", { name: "Scanner" })).not.toHaveAttribute("aria-current");
  });
});
