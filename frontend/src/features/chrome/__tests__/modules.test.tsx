import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, communityReferenceResource, type CommunityReference } from "@/lib/api";

import { communityProbe, communityReference, renderChrome } from "./helpers";
import { MobileTabBar } from "../components/MobileTabBar";
import { SiteHeader } from "../components/SiteHeader";
import { NAV_ITEMS, TAB_ITEMS } from "../data";
import { itemState, type ChromeModules } from "../nav";

/**
 * Feature detection of the communities module (CLAUDE.md "Frontend rules", api map intro):
 * a 404 on `GET /community/reference` = the module is off = its links are hidden. The real
 * once-per-session resource and hook run here; only the network call answers from the test.
 */
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/", useParams: () => ({ locale: "fr" }) };
});

vi.mock("../api", () => ({ logout: vi.fn(() => Promise.resolve()) }));

vi.mock("@/lib/api/reference", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/reference")>()),
  getCommunityReference: vi.fn(),
}));

beforeEach(() => {
  // Every test starts like a fresh page load: nothing detected yet.
  communityReferenceResource.reset();
  communityProbe().mockReset();
  // The phone menu is a modal layer: reduced motion on and a synchronous frame (as in
  // SiteHeader.test.tsx), so it opens and closes without waiting for an animation.
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.style.overflow = "";
});

function renderBars() {
  return renderChrome(
    <>
      <SiteHeader progress={false} />
      <MobileTabBar />
    </>,
  );
}

function pillLabels() {
  const pill = screen.getAllByRole("navigation", { name: "Navigation principale" })[0]!;
  return within(pill)
    .getAllByRole("link")
    .map((link) => link.textContent);
}

function tabLabels() {
  return within(screen.getByRole("navigation", { name: "Navigation" }))
    .getAllByRole("link")
    .map((link) => link.textContent);
}

async function sheetLabels() {
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));
  const sheet = await screen.findByRole("dialog", { name: "Menu" });
  return within(within(sheet).getByRole("navigation", { name: "Navigation principale" }))
    .getAllByRole("link")
    .map((link) => link.textContent);
}

function pending(container: HTMLElement) {
  return Array.from(container.querySelectorAll("[data-nav-pending]"));
}

/** Lets the probe's answer reach the resource and the components re-render. */
async function settled() {
  await waitFor(() =>
    expect(["ready", "error"]).toContain(communityReferenceResource.getSnapshot().status),
  );
}

describe("itemState", () => {
  const modules = (communities: ChromeModules["communities"]): ChromeModules => ({ communities });

  it("always offers the items tied to no module", () => {
    for (const state of ["unknown", "off", "on"] as const) {
      expect(itemState({}, modules(state))).toBe("on");
    }
  });

  it("follows the module of the items tied to one", () => {
    const item = { module: "communities" } as const;
    expect(itemState(item, modules("unknown"))).toBe("unknown");
    expect(itemState(item, modules("off"))).toBe("off");
    expect(itemState(item, modules("on"))).toBe("on");
  });

  it("ties the communities item, and only it, to the communities module", () => {
    const tied = (items: readonly { id: string; module?: string }[]) =>
      items.filter((item) => item.module !== undefined).map((item) => [item.id, item.module]);
    expect(tied(NAV_ITEMS)).toEqual([["communities", "communities"]]);
    expect(tied(TAB_ITEMS)).toEqual([["communities", "communities"]]);
  });
});

describe("communities feature detection", () => {
  it("hides 'Communautés' everywhere when GET /community/reference answers 404", async () => {
    communityProbe().mockResolvedValue(null);
    const { container } = renderBars();
    await act(settled);

    expect(communityReferenceResource.getSnapshot()).toMatchObject({ status: "ready", data: null });
    expect(pillLabels()).toEqual(["Scanner", "Livraison", "Comment on vérifie"]);
    expect(tabLabels()).toEqual(["Scanner", "Livraison", "Compte"]);
    expect(await sheetLabels()).toEqual(["Scanner", "Livraison", "Comment on vérifie"]);
    // Gone, not just hidden: no link to the module, no place kept for it.
    expect(pending(container)).toEqual([]);
    expect(screen.queryByText("Communautés")).not.toBeInTheDocument();
    expect(document.querySelector('a[href="/communities"]')).toBeNull();
  });

  it("offers no link before the answer, keeps the item's place, then shows it", async () => {
    let answer!: (reference: CommunityReference | null) => void;
    communityProbe().mockReturnValue(
      new Promise<CommunityReference | null>((resolve) => {
        answer = resolve;
      }),
    );
    const { container } = renderBars();
    await waitFor(() => expect(communityProbe()).toHaveBeenCalledTimes(1));

    // Not detected yet: no link anywhere, only an inert placeholder in each bar.
    expect(pillLabels()).toEqual(["Scanner", "Livraison", "Comment on vérifie"]);
    expect(tabLabels()).toEqual(["Scanner", "Livraison", "Compte"]);
    expect(document.querySelector('a[href="/communities"]')).toBeNull();
    const holders = pending(container);
    expect(holders.map((el) => el.getAttribute("data-nav-pending"))).toEqual([
      "communities",
      "communities",
    ]);
    for (const holder of holders) {
      expect(holder.tagName).toBe("SPAN");
      expect(holder).toHaveAttribute("aria-hidden", "true");
      expect(holder.querySelector("a")).toBeNull();
    }

    await act(async () => {
      answer(communityReference);
      await settled();
    });
    expect(pillLabels()).toEqual(["Scanner", "Livraison", "Communautés", "Comment on vérifie"]);
    expect(tabLabels()).toEqual(["Scanner", "Communautés", "Livraison", "Compte"]);
    expect(pending(container)).toEqual([]);
    expect(await sheetLabels()).toEqual([
      "Scanner",
      "Livraison",
      "Communautés",
      "Comment on vérifie",
    ]);
  });

  it("asks once for the header, the menu sheet and the tab bar, and once per session", async () => {
    communityProbe().mockResolvedValue(communityReference);
    renderBars();
    await act(settled);
    expect(communityProbe()).toHaveBeenCalledTimes(1);

    cleanup();
    renderBars();
    // Already known: the links are there on the first render, without a new request.
    expect(pillLabels()).toContain("Communautés");
    expect(tabLabels()).toContain("Communautés");
    expect(communityProbe()).toHaveBeenCalledTimes(1);
  });

  it("keeps the links when the probe fails for another reason (backend down or starting)", async () => {
    communityProbe().mockRejectedValue(
      new ApiError({ status: 0, code: "network_error", message: "fetch failed" }),
    );
    const { container } = renderBars();
    await act(settled);

    expect(communityReferenceResource.getSnapshot().status).toBe("error");
    expect(pillLabels()).toEqual(["Scanner", "Livraison", "Communautés", "Comment on vérifie"]);
    expect(tabLabels()).toEqual(["Scanner", "Communautés", "Livraison", "Compte"]);
    expect(pending(container)).toEqual([]);
  });
});
