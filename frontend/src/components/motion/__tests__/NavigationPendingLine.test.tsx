import { cleanup, render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  isNavigationPending,
  orphanLinkPending,
  reportLinkPending,
  settleOrphanedLinks,
} from "@/lib/navigation-pending";

import { NavigationPendingLine } from "../NavigationPendingLine";
import { stubReducedMotion } from "./helpers";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  usePathname: () => nav.pathname,
  useParams: () => ({ locale: "fr" }),
}));

beforeEach(() => {
  nav.pathname = "/";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const id of ["a", "sheet-link", "mounted"]) reportLinkPending(id, false);
  settleOrphanedLinks();
});

function ui(locale: "fr" | "ar" = "fr") {
  return (
    <NextIntlClientProvider locale={locale} messages={{}} timeZone="Africa/Tunis">
      <NavigationPendingLine className="extra" />
    </NextIntlClientProvider>
  );
}

const line = () => document.querySelector<HTMLElement>("[data-slot=navigation-pending]");

describe("NavigationPendingLine", () => {
  it("stays in the page, idle and hidden from assistive tech, while nothing is pending", () => {
    render(ui());
    expect(line()).not.toBeNull();
    expect(line()).toHaveAttribute("data-pending", "false");
    expect(line()).toHaveAttribute("aria-hidden", "true");
    expect(line()).toHaveClass("extra");
  });

  it("runs while a link's navigation is pending and stops when it ends", () => {
    render(ui());

    act(() => reportLinkPending("a", true));
    expect(line()).toHaveAttribute("data-pending", "true");

    act(() => reportLinkPending("a", false));
    expect(line()).toHaveAttribute("data-pending", "false");
  });

  it("settles the navigations of unmounted links when the new path shows", () => {
    const { rerender } = render(ui());
    act(() => {
      reportLinkPending("sheet-link", true);
      orphanLinkPending("sheet-link");
    });
    rerender(ui());
    expect(line()).toHaveAttribute("data-pending", "true");

    nav.pathname = "/sign-up";
    rerender(ui());
    expect(line()).toHaveAttribute("data-pending", "false");
    expect(isNavigationPending()).toBe(false);
  });

  it("settles them on a language change too (same path, new locale)", () => {
    const { rerender } = render(ui("fr"));
    act(() => {
      reportLinkPending("sheet-link", true);
      orphanLinkPending("sheet-link");
    });

    nav.pathname = "/ar";
    rerender(ui("ar"));
    expect(line()).toHaveAttribute("data-pending", "false");
  });

  it("keeps running for a link that is still mounted and pending when the path changes", () => {
    const { rerender } = render(ui());
    act(() => reportLinkPending("mounted", true));

    nav.pathname = "/delivery";
    rerender(ui());
    expect(line()).toHaveAttribute("data-pending", "true");
  });

  it("is not rendered at all under reduced motion, even while a navigation is pending", () => {
    stubReducedMotion(true);
    render(ui());
    act(() => reportLinkPending("a", true));
    expect(line()).toBeNull();
  });

  it("comes back when the visitor turns motion on again", () => {
    const preference = stubReducedMotion(true);
    render(ui());
    expect(line()).toBeNull();
    act(() => preference.set(false));
    expect(line()).toHaveAttribute("data-pending", "false");
  });
});
