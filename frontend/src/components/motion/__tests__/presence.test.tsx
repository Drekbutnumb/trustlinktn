/**
 * `usePresence` / `usePresentValue` / `<Presence>`: a layer stays mounted while its window classes
 * play their closing transition, then leaves; with nothing running (jsdom, reduced motion) it
 * leaves at once. And the window classes it waits for are the ones globals.css animates.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Presence } from "../Presence";
import { PRESENCE_MAX_EXIT_MS, usePresence, WINDOW_CLASSES } from "../usePresence";

const globalsCss = readFileSync(resolve(process.cwd(), "src/app/globals.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

function Menu({ open }: { open: boolean }) {
  const menu = usePresence(open);
  return menu.mounted ? (
    <div {...menu.props} role="menu" data-testid="menu" className="tl-popover">
      items
    </div>
  ) : null;
}

/** A closing transition on the element, finished when `finish()` is called. */
function stubRunningExit() {
  let finish: () => void = () => {};
  const finished = new Promise<void>((resolveIt) => {
    finish = resolveIt;
  });
  const spy = vi.fn(function (this: Element) {
    return [
      {
        playState: "running",
        effect: { target: this.matches(".tl-popover") ? this : this.querySelector(".tl-popover, .tl-win") },
        finished,
      },
    ] as unknown as Animation[];
  });
  Object.defineProperty(Element.prototype, "getAnimations", {
    configurable: true,
    writable: true,
    value: spy,
  });
  return { finish: () => act(async () => finish()), spy };
}

afterEach(() => {
  delete (Element.prototype as { getAnimations?: unknown }).getAnimations;
  vi.useRealTimers();
});

describe("usePresence", () => {
  it("leaves at once when nothing animates (no Web Animations API, reduced motion)", () => {
    const { rerender } = render(<Menu open />);
    const menu = screen.getByTestId("menu");
    expect(menu).toHaveAttribute("data-presence", "enter");
    expect(menu).not.toHaveAttribute("inert");
    rerender(<Menu open={false} />);
    expect(screen.queryByTestId("menu")).toBeNull();
  });

  it("stays on screen, inert and hidden from readers, until its closing transition ends", async () => {
    const exit = stubRunningExit();
    const { rerender } = render(<Menu open />);
    rerender(<Menu open={false} />);

    const menu = screen.getByTestId("menu");
    expect(menu).toHaveAttribute("data-presence", "exit");
    expect(menu).toHaveAttribute("inert");
    expect(menu).toHaveAttribute("aria-hidden", "true");
    // gone for the accessibility tree (Testing Library's and Playwright's role queries)
    expect(screen.queryByRole("menu")).toBeNull();
    expect(exit.spy).toHaveBeenCalledWith({ subtree: true });

    await exit.finish();
    expect(screen.queryByTestId("menu")).toBeNull();
  });

  it("turns back on the same element when opened again while it closes", () => {
    stubRunningExit();
    const { rerender } = render(<Menu open />);
    const first = screen.getByTestId("menu");
    rerender(<Menu open={false} />);
    rerender(<Menu open />);
    const again = screen.getByTestId("menu");
    expect(again).toBe(first);
    expect(again).toHaveAttribute("data-presence", "enter");
    expect(again).not.toHaveAttribute("inert");
  });

  it("leaves after PRESENCE_MAX_EXIT_MS when its transition never settles nor tells its end", () => {
    vi.useFakeTimers();
    stubRunningExit(); // never finished
    const { rerender } = render(<Menu open />);
    rerender(<Menu open={false} />);
    expect(screen.getByTestId("menu")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(PRESENCE_MAX_EXIT_MS);
    });
    expect(screen.queryByTestId("menu")).toBeNull();
  });
});

describe("<Presence>", () => {
  function Window({ value }: { value: string | null }) {
    return (
      <Presence when={value}>
        {(v) => (
          <div role="dialog" aria-label={v} className="tl-win">
            {v}
          </div>
        )}
      </Presence>
    );
  }

  it("draws the layer with the value it opened with, also while it closes", async () => {
    const exit = stubRunningExit();
    const { rerender, container } = render(<Window value="Produit A" />);
    expect(screen.getByRole("dialog", { name: "Produit A" })).toBeInTheDocument();
    const box = container.querySelector('[data-slot="presence"]');
    expect(box).toHaveClass("contents");

    rerender(<Window value={null} />);
    expect(screen.getByText("Produit A")).toBeInTheDocument();
    expect(box).toHaveAttribute("data-presence", "exit");

    await exit.finish();
    expect(screen.queryByText("Produit A")).toBeNull();
  });

  it("follows a new value while open (the next product in the same window)", () => {
    const { rerender } = render(<Window value="Produit A" />);
    const dialog = screen.getByRole("dialog");
    rerender(<Window value="Produit B" />);
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(dialog).toHaveTextContent("Produit B");
  });

  it("starts afresh when opened again while it closes", () => {
    stubRunningExit();
    const { rerender } = render(<Window value="Produit A" />);
    const first = screen.getByRole("dialog");
    rerender(<Window value={null} />);
    rerender(<Window value="Produit A" />);
    expect(screen.getByRole("dialog")).not.toBe(first);
  });
});

describe("the window classes", () => {
  it("are each a utility and part of the mechanics of globals.css 'Windows'", () => {
    const mechanics = /:is\(([^)]*)\)\s*\{\s*transition-property:\s*opacity,\s*transform;/.exec(
      globalsCss,
    );
    expect(mechanics).not.toBeNull();
    const listed = mechanics![1]!.split(",").map((s) => s.trim().replace(/^\./, ""));
    expect(listed.sort()).toEqual([...WINDOW_CLASSES].sort());
    for (const name of WINDOW_CLASSES) {
      expect(globalsCss).toMatch(new RegExp(`@utility ${name} \\{[^}]*--tl-from:`));
    }
  });

  it("open from @starting-style and close on data-presence=\"exit\", on the window tokens", () => {
    expect(globalsCss).toMatch(/@starting-style\s*\{\s*:is\(\.tl-backdrop[^{]*\{\s*opacity: var\(--tl-from-o\);\s*transform: var\(--tl-from\);/);
    expect(globalsCss).toMatch(
      /\[data-presence="exit"\][^{]*\{\s*opacity: var\(--tl-from-o\);\s*transform: var\(--tl-from\);\s*transition-duration: var\(--tl-out\);\s*transition-timing-function: var\(--ease-exit\);\s*pointer-events: none;/,
    );
    expect(globalsCss).toMatch(/@utility tl-win \{[^}]*--tl-in: var\(--dur-win\);[^}]*--tl-ease: var\(--ease-emph\);/);
    expect(globalsCss).toMatch(/@utility tl-popover \{[^}]*--tl-from: scale\(var\(--pop-scale\)\);/);
  });

  it("slide the drawers from their own edge, flipped in Arabic", () => {
    expect(globalsCss).toMatch(/\[dir="rtl"\]\s*\{[^}]*--tl-end-sign: -1;/);
    expect(globalsCss).toMatch(/@utility tl-drawer-end \{[^}]*translateX\(calc\(\(100% \+ var\(--tl-gap, 0px\)\) \* var\(--tl-end-sign\)\)\)/);
  });
});
