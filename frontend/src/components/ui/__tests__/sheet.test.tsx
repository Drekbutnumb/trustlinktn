// @vitest-environment jsdom
/**
 * Sheet parts and sides. The shared overlay behaviour (focus trap, Escape, backdrop, scroll
 * lock) is covered by dialog.test.tsx and overlay.test.tsx; `side="auto"` by dialog.test.tsx.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Button } from "../button";
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  type SheetSide,
} from "../sheet";

// Reduced motion on: the panel is in its final state at once (no slide to wait for).
beforeEach(() => {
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
  document.documentElement.removeAttribute("dir");
});

function Example({ side }: { side?: SheetSide }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="ghost">Menu</Button>
      </SheetTrigger>
      <SheetContent closeLabel="Fermer" side={side}>
        <SheetHeader>
          <SheetTitle>Navigation</SheetTitle>
          <SheetDescription>Toutes les pages.</SheetDescription>
        </SheetHeader>
        <SheetBody>
          <a href="#verif">Scanner</a>
        </SheetBody>
        <SheetFooter>
          <SheetClose asChild>
            <Button variant="outline">Annuler</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

describe("Sheet", () => {
  it("opens from its trigger as a labelled, described dialog with its parts", async () => {
    render(<Example />);
    expect(screen.queryByRole("dialog")).toBeNull();
    const trigger = screen.getByRole("button", { name: "Menu" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");

    fireEvent.click(trigger);

    const sheet = await screen.findByRole("dialog");
    expect(sheet).toHaveAttribute("aria-modal", "true");
    expect(sheet).toHaveAccessibleName("Navigation");
    expect(sheet).toHaveAccessibleDescription("Toutes les pages.");
    expect(screen.getByRole("heading", { level: 2, name: "Navigation" })).toHaveAttribute(
      "data-slot",
      "sheet-title",
    );
    for (const part of ["sheet-header", "sheet-description", "sheet-body", "sheet-footer"]) {
      expect(sheet.querySelector(`[data-slot="${part}"]`)).not.toBeNull();
    }
    // The body is the part that scrolls; wheel input stays in the panel (Lenis).
    expect(sheet.querySelector('[data-slot="sheet-body"]')?.className).toContain("overflow-y-auto");
    expect(sheet).toHaveAttribute("data-lenis-prevent");
  });

  it("closes from the X button and from a SheetClose, and gives focus back to the trigger", async () => {
    render(<Example />);
    const trigger = screen.getByRole("button", { name: "Menu" });

    fireEvent.click(trigger);
    await screen.findByRole("dialog");
    const close = screen.getByRole("button", { name: "Fermer" });
    expect(close).toHaveAttribute("data-slot", "sheet-close");
    expect(close).toHaveAttribute("title", "Fermer");
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it.each([
    ["start", "start-0", "border-e"],
    ["end", "end-0", "border-s"],
    ["bottom", "bottom-0", "border-t"],
  ] as const)("anchors to the %s side with logical classes", async (side, anchor, border) => {
    render(
      <Sheet defaultOpen>
        <SheetContent closeLabel="Fermer" side={side}>
          <SheetTitle>Filtres</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    const sheet = await screen.findByRole("dialog");
    expect(sheet).toHaveAttribute("data-side", side);
    const classes = sheet.className.split(" ");
    expect(classes).toContain(anchor);
    expect(classes).toContain(border);
  });

  it("keeps the logical side in Arabic (the CSS flips it, not the markup)", async () => {
    document.documentElement.setAttribute("dir", "rtl");
    render(
      <Sheet defaultOpen>
        <SheetContent closeLabel="إغلاق" side="start">
          <SheetTitle>القائمة</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    const sheet = await screen.findByRole("dialog");
    expect(sheet).toHaveAttribute("data-side", "start");
    expect(sheet.className.split(" ")).toContain("start-0");
    expect(screen.getByRole("button", { name: "إغلاق" }).className).toContain("end-3");
  });

  it("shows the drag handle on the bottom sheet only, and lets it be removed", async () => {
    const { unmount } = render(
      <Sheet defaultOpen>
        <SheetContent closeLabel="Fermer" side="bottom">
          <SheetTitle>Filtres</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    const bottom = await screen.findByRole("dialog");
    const handle = bottom.querySelector('[data-slot="sheet-handle"]');
    expect(handle).toHaveAttribute("aria-hidden", "true");
    unmount();

    render(
      <Sheet defaultOpen>
        <SheetContent closeLabel="Fermer" side="bottom" handle={false}>
          <SheetTitle>Filtres</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    expect(
      (await screen.findByRole("dialog")).querySelector('[data-slot="sheet-handle"]'),
    ).toBeNull();
    cleanup();

    render(
      <Sheet defaultOpen>
        <SheetContent closeLabel="Fermer" side="end">
          <SheetTitle>Filtres</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    expect(
      (await screen.findByRole("dialog")).querySelector('[data-slot="sheet-handle"]'),
    ).toBeNull();
  });

  it("can hide the X button and be named by aria-label instead of a title", async () => {
    render(
      <Sheet defaultOpen>
        <SheetContent hideClose aria-label="Assistant" className="w-[360px]">
          <SheetBody>…</SheetBody>
        </SheetContent>
      </Sheet>,
    );
    const sheet = await screen.findByRole("dialog");
    expect(sheet).toHaveAccessibleName("Assistant");
    expect(sheet.querySelector('[data-slot="sheet-close"]')).toBeNull();
    expect(sheet.className).toContain("w-[360px]");
  });

  it("refuses its parts outside a <Sheet>", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<SheetTitle>Seul</SheetTitle>)).toThrow(/inside <Dialog> or <Sheet>/);
    error.mockRestore();
  });
});
