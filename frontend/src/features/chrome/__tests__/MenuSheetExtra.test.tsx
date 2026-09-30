import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderChrome, settleCommunities } from "./helpers";
import { SiteHeader } from "../components/SiteHeader";

// Same environment as SiteHeader.test.tsx: a chosen path, no network, reduced motion and a
// synchronous requestAnimationFrame (the sheet is a modal layer of the shared overlay core).
vi.mock("next/navigation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/navigation")>();
  return { ...actual, usePathname: () => "/", useParams: () => ({ locale: "fr" }) };
});
vi.mock("../api", () => ({ logout: vi.fn(() => Promise.resolve()) }));
vi.mock("@/lib/api/reference", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/reference")>()),
  getCommunityReference: vi.fn(),
}));

beforeEach(async () => {
  await settleCommunities("on");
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

describe("SiteHeader menuExtra (phone menu sheet)", () => {
  it("shows the extra rows under the links and closes the sheet when one is used", async () => {
    const onExtra = vi.fn();
    renderChrome(
      <SiteHeader
        progress={false}
        menuExtra={
          <button type="button" onClick={onExtra}>
            Assistant
          </button>
        }
      />,
    );
    const menuButton = screen.getByRole("button", { name: "Menu" });
    // Nothing of it outside the sheet.
    expect(screen.queryByRole("button", { name: "Assistant" })).not.toBeInTheDocument();

    fireEvent.click(menuButton);
    const sheet = await screen.findByRole("dialog", { name: "Menu" });
    const extra = within(sheet).getByRole("button", { name: "Assistant" });
    // After the primary links, before the account block.
    const nav = within(sheet).getByRole("navigation", { name: "Navigation principale" });
    const signUp = within(sheet).getByRole("link", { name: "Créer un compte" });
    expect(nav.compareDocumentPosition(extra) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(extra.compareDocumentPosition(signUp) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.click(extra);
    expect(onExtra).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(menuButton).toHaveFocus();
  });

  it("renders no extra block without the prop", async () => {
    renderChrome(<SiteHeader progress={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    const sheet = await screen.findByRole("dialog", { name: "Menu" });
    expect(sheet.querySelector("[data-slot='menu-extra']")).toBeNull();
  });
});
