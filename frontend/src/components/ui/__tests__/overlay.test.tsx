// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@testing-library/jest-dom/vitest";
import { useScrollLock } from "../overlay";

const scroller = vi.hoisted(() => ({ stop: vi.fn(), start: vi.fn(), mounted: true }));
vi.mock("@/components/motion/SmoothScroll", () => ({
  useLenis: () => (scroller.mounted ? scroller : undefined),
}));

function Locked({ active = true }: { active?: boolean }) {
  useScrollLock(active);
  return null;
}

function Layers({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Locked key={i} />
      ))}
    </>
  );
}

beforeEach(() => {
  scroller.mounted = true;
  vi.stubGlobal("innerWidth", 1024);
  Object.defineProperty(document.documentElement, "clientWidth", {
    configurable: true,
    value: 1009,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete (document.documentElement as { clientWidth?: number }).clientWidth;
  document.body.style.overflow = "";
  document.body.style.paddingRight = "";
});

describe("useScrollLock", () => {
  it("locks <body> once for nested layers and stops Lenis until the last one unlocks", () => {
    const { rerender } = render(<Layers count={2} />);

    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body.style.paddingRight).toBe("15px");
    expect(document.body).toHaveAttribute("data-scroll-locked");
    expect(scroller.stop).toHaveBeenCalledTimes(1);
    expect(scroller.start).not.toHaveBeenCalled();

    rerender(<Layers count={1} />);
    expect(document.body.style.overflow).toBe("hidden");
    expect(scroller.start).not.toHaveBeenCalled();

    rerender(<Layers count={0} />);
    expect(document.body.style.overflow).toBe("");
    expect(document.body.style.paddingRight).toBe("");
    expect(document.body).not.toHaveAttribute("data-scroll-locked");
    expect(scroller.stop).toHaveBeenCalledTimes(1);
    expect(scroller.start).toHaveBeenCalledTimes(1);
  });

  it("restores the inline styles <body> had before the lock", () => {
    document.body.style.paddingRight = "4px";
    const { unmount } = render(<Locked />);
    expect(document.body.style.paddingRight).toBe("15px");
    unmount();
    expect(document.body.style.paddingRight).toBe("4px");
  });

  it("does nothing while inactive and works without a smooth scroller", () => {
    scroller.mounted = false;
    const { rerender, unmount } = render(<Locked active={false} />);
    expect(document.body.style.overflow).toBe("");
    expect(document.body).not.toHaveAttribute("data-scroll-locked");

    rerender(<Locked active />);
    expect(document.body.style.overflow).toBe("hidden");
    expect(scroller.stop).not.toHaveBeenCalled();

    unmount();
    expect(document.body.style.overflow).toBe("");
    expect(scroller.start).not.toHaveBeenCalled();
  });
});
