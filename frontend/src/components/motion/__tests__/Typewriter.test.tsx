/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Typewriter, useTypewriter, type TypewriterState } from "../Typewriter";

const TYPE = 70;
const HOLD = 200;
const DEL = 50;

function Probe({
  strings,
  loop = true,
  onState,
}: {
  strings: string[];
  loop?: boolean;
  onState: (s: TypewriterState) => void;
}) {
  const state = useTypewriter(strings, { typeMs: TYPE, deleteMs: DEL, holdMs: HOLD, loop });
  onState(state);
  return <span data-testid="out">{state.text}</span>;
}

function stubReducedMotion(matches: boolean) {
  const mql = {
    matches,
    media: "(prefers-reduced-motion: reduce)",
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as MediaQueryList;
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: () => mql,
  });
}

/**
 * Every step schedules the next timer only after React has committed the
 * previous one, so the clock is advanced in 10 ms slices, each inside `act`
 * (10 divides every duration used here).
 */
function advance(ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 10) {
    act(() => {
      vi.advanceTimersByTime(Math.min(10, ms - elapsed));
    });
  }
}

describe("useTypewriter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    Reflect.deleteProperty(window, "matchMedia");
  });

  it("types one character per tick, holds, erases, then moves to the next string", () => {
    let last: TypewriterState | undefined;
    const { getByTestId } = render(<Probe strings={["abc", "de"]} onState={(s) => (last = s)} />);
    const out = () => getByTestId("out").textContent;

    expect(out()).toBe("");
    advance(TYPE);
    expect(out()).toBe("a");
    advance(TYPE);
    expect(out()).toBe("ab");
    advance(TYPE);
    expect(out()).toBe("abc");
    expect(last?.phase).toBe("holding");

    // Holds for HOLD ms, then starts erasing at DEL ms per character.
    advance(HOLD - 1);
    expect(out()).toBe("abc");
    advance(1);
    expect(last?.phase).toBe("deleting");
    advance(DEL);
    expect(out()).toBe("ab");
    advance(DEL);
    expect(out()).toBe("a");
    advance(DEL);
    expect(out()).toBe("");

    // One tick to switch strings, then the second one types.
    advance(TYPE);
    expect(last?.index).toBe(1);
    expect(last?.phase).toBe("typing");
    advance(TYPE);
    expect(out()).toBe("d");
    advance(TYPE);
    expect(out()).toBe("de");
  });

  it("loops back to the first string after the last one", () => {
    let last: TypewriterState | undefined;
    render(<Probe strings={["ab", "c"]} onState={(s) => (last = s)} />);
    // "ab": 2 ticks + hold + 2 deletes + switch; "c": 1 tick + hold + 1 delete + switch.
    advance(2 * TYPE + HOLD + 2 * DEL + TYPE);
    expect(last?.index).toBe(1);
    advance(TYPE + HOLD + DEL + TYPE);
    expect(last?.index).toBe(0);
    expect(last?.phase).toBe("typing");
  });

  it("stops on the last string when loop is off", () => {
    let last: TypewriterState | undefined;
    const { getByTestId } = render(
      <Probe strings={["ab"]} loop={false} onState={(s) => (last = s)} />,
    );
    advance(2 * TYPE);
    expect(getByTestId("out").textContent).toBe("ab");
    expect(last?.phase).toBe("done");
    advance(HOLD + 10 * TYPE);
    expect(getByTestId("out").textContent).toBe("ab");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("restarts from the first string when the list changes", () => {
    let last: TypewriterState | undefined;
    const { rerender, getByTestId } = render(
      <Probe strings={["abc"]} onState={(s) => (last = s)} />,
    );
    advance(2 * TYPE);
    expect(getByTestId("out").textContent).toBe("ab");
    rerender(<Probe strings={["+216 29 510 107"]} onState={(s) => (last = s)} />);
    expect(getByTestId("out").textContent).toBe("");
    expect(last?.index).toBe(0);
    advance(TYPE);
    expect(getByTestId("out").textContent).toBe("+");
  });

  it("shows the first string complete and still under reduced motion", () => {
    stubReducedMotion(true);
    let last: TypewriterState | undefined;
    const { getByTestId } = render(
      <Probe
        strings={["instagram.com/chic.store.demo", "+216 22 123 456"]}
        onState={(s) => (last = s)}
      />,
    );
    expect(getByTestId("out").textContent).toBe("instagram.com/chic.store.demo");
    expect(last?.phase).toBe("done");
    advance(50 * TYPE);
    expect(getByTestId("out").textContent).toBe("instagram.com/chic.store.demo");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("clears its pending timer on unmount", () => {
    const { unmount } = render(<Probe strings={["abc"]} onState={() => {}} />);
    advance(TYPE);
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("Typewriter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("is decorative and renders the text with a caret", () => {
    const { container } = render(<Typewriter strings={["ab"]} typeMs={TYPE} />);
    const host = container.firstElementChild as HTMLElement;
    expect(host.getAttribute("aria-hidden")).toBe("true");
    expect(host.querySelector("[data-caret]")).not.toBeNull();
    advance(2 * TYPE);
    expect(host.textContent).toBe("ab");
  });

  it("can hide the caret", () => {
    const { container } = render(<Typewriter strings={["ab"]} caret={false} />);
    expect(container.querySelector("[data-caret]")).toBeNull();
  });
});
