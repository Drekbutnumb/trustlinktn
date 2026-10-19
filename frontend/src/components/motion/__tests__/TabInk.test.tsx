import { act, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { TabInk } from "../TabInk";

const descriptors = {
  offsetLeft: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetLeft"),
  offsetWidth: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetWidth"),
  offsetParent: Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetParent"),
};

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "offsetLeft", {
    configurable: true,
    get(this: HTMLElement) {
      return Number(this.dataset.x ?? 0);
    },
  });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get(this: HTMLElement) {
      return Number(this.dataset.w ?? 0);
    },
  });
  Object.defineProperty(HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get(this: HTMLElement) {
      return this.closest('[role="tablist"]');
    },
  });
});

afterEach(() => {
  for (const [key, descriptor] of Object.entries(descriptors)) {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, key, descriptor);
  }
});

function Row() {
  const [on, setOn] = useState("a");
  return (
    <div role="tablist" className="relative">
      {[
        ["a", 0, 80],
        ["b", 96, 120],
      ].map(([id, x, w]) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={on === id}
          data-x={x}
          data-w={w}
          onClick={() => setOn(id as string)}
        >
          {id}
        </button>
      ))}
      <TabInk className="h-0.5 bg-red" inset={8} />
    </div>
  );
}

describe("TabInk", () => {
  it("sits under the active tab, by transform, and glides to the next one", async () => {
    const { container, getByText } = render(<Row />);
    const ink = container.querySelector<HTMLElement>('[data-slot="tab-ink"]')!;
    expect(ink).toHaveAttribute("aria-hidden", "true");
    expect(ink).toHaveClass("tl-ink");
    expect(ink.style.transform).toBe("translate(8px, 0px) scaleX(0.64)");
    expect(ink.style.width).toBe("");
    expect(ink.style.left).toBe("");

    await act(async () => {
      getByText("b").click();
    });
    expect(ink.style.transform).toBe("translate(104px, 0px) scaleX(1.04)");
  });
});
