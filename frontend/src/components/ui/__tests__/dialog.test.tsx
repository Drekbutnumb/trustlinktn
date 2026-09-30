// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { Button } from "../button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "../dialog";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "../sheet";

// Reduced motion on: motion renders the final state at once, so the DOM is
// deterministic (no exit animation to wait for).
function stubMatchMedia(matches: (query: string) => boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: matches(query),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

beforeEach(() => {
  stubMatchMedia((q) => q.includes("prefers-reduced-motion"));
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    cb(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Example({ onOpenChange }: { onOpenChange?: (open: boolean) => void } = {}) {
  return (
    <div>
      <button type="button">before</button>
      <Dialog onOpenChange={onOpenChange}>
        <DialogTrigger asChild>
          <Button>Ouvrir</Button>
        </DialogTrigger>
        <DialogContent closeLabel="Fermer">
          <DialogHeader>
            <DialogTitle>Déposer une réclamation</DialogTitle>
            <DialogDescription>Faits et preuves seulement.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Annuler</Button>
            </DialogClose>
            <Button>Confirmer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

describe("Dialog", () => {
  it("is closed by default and opens from the trigger with the dialog semantics", async () => {
    render(<Example />);
    expect(screen.queryByRole("dialog")).toBeNull();
    const trigger = screen.getByRole("button", { name: "Ouvrir" });
    expect(trigger).toHaveAttribute("aria-haspopup", "dialog");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(trigger);

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleName("Déposer une réclamation");
    expect(dialog).toHaveAccessibleDescription("Faits et preuves seulement.");
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    // Rendered in a portal at the end of <body>, above the page.
    expect(dialog.closest("body")).toBe(document.body);
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("moves focus into the panel and traps Tab / Shift+Tab inside it", async () => {
    render(<Example />);
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    const dialog = await screen.findByRole("dialog");

    // First tabbable element: the X button.
    const close = screen.getByRole("button", { name: "Fermer" });
    await waitFor(() => expect(document.activeElement).toBe(close));

    const confirm = screen.getByRole("button", { name: "Confirmer" });
    confirm.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(close);

    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirm);

    // Focus that escapes the panel (e.g. a script) is pulled back.
    const before = screen.getByRole("button", { name: "before" });
    act(() => {
      before.focus();
    });
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("closes on Escape and gives focus back to the trigger", async () => {
    const onOpenChange = vi.fn();
    render(<Example onOpenChange={onOpenChange} />);
    const trigger = screen.getByRole("button", { name: "Ouvrir" });
    fireEvent.click(trigger);
    await screen.findByRole("dialog");

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe("");
  });

  it("closes from a DialogClose button and from a press on the backdrop", async () => {
    render(<Example />);
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(screen.getByRole("button", { name: "Ouvrir" }));
    const dialog = await screen.findByRole("dialog");
    const frame = dialog.parentElement as HTMLElement;
    // A press inside the panel does nothing…
    fireEvent.pointerDown(dialog);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // …a press on the frame around it dismisses.
    fireEvent.pointerDown(frame);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps a non-dismissible alert dialog open on Escape and backdrop press", async () => {
    render(
      <Dialog defaultOpen>
        <DialogContent role="alertdialog" dismissible={false} hideClose aria-label="Décision">
          <DialogFooter>
            <DialogClose>OK</DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>,
    );
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.pointerDown(dialog.parentElement as HTMLElement);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Fermer" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });

  it("works controlled", async () => {
    function Controlled() {
      const [open, setOpen] = React.useState(false);
      return (
        <Dialog open={open} onOpenChange={setOpen}>
          <button type="button" onClick={() => setOpen(true)}>
            externe
          </button>
          <DialogContent closeLabel="Fermer">
            <DialogTitle>Titre</DialogTitle>
          </DialogContent>
        </Dialog>
      );
    }
    render(<Controlled />);
    fireEvent.click(screen.getByRole("button", { name: "externe" }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Fermer" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

describe("Sheet", () => {
  it("anchors to the end side on desktop and to the bottom on a phone", async () => {
    render(
      <Sheet defaultOpen>
        <SheetContent closeLabel="Fermer">
          <SheetTitle>Menu</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    const desktop = await screen.findByRole("dialog");
    expect(desktop).toHaveAttribute("data-side", "end");
    expect(desktop.className).toContain("end-0");
    cleanup();

    stubMatchMedia((q) => q.includes("prefers-reduced-motion") || q.includes("max-width"));
    render(
      <Sheet defaultOpen>
        <SheetTrigger>ouvrir</SheetTrigger>
        <SheetContent closeLabel="Fermer">
          <SheetTitle>Menu</SheetTitle>
        </SheetContent>
      </Sheet>,
    );
    const phone = await screen.findByRole("dialog");
    expect(phone).toHaveAttribute("data-side", "bottom");
    expect(phone.querySelector('[data-slot="sheet-handle"]')).not.toBeNull();
    expect(phone).toHaveAccessibleName("Menu");
  });
});
