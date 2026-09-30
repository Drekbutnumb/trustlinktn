// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { createRef, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Slot } from "../slot";

afterEach(cleanup);

/** The element `Slot` returns (it is a plain function: no hook inside). */
function slotted(props: Parameters<typeof Slot>[0]) {
  return Slot(props) as ReactElement<Record<string, unknown>>;
}

describe("Slot", () => {
  it("merges class names, styles and other props into its single child", () => {
    const { container } = render(
      <Slot className="px-2 text-muted" style={{ color: "red" }} data-slot="x" title="slot">
        <a href="#a" className="px-4" style={{ margin: 1 }} title="child">
          lien
        </a>
      </Slot>,
    );
    const link = container.firstElementChild as HTMLElement;
    expect(link.tagName).toBe("A");
    expect(link.className).toBe("text-muted px-4");
    expect(link.style.color).toBe("red");
    expect(link.style.margin).toBe("1px");
    expect(link.getAttribute("data-slot")).toBe("x");
    // Anything else the child sets wins.
    expect(link.getAttribute("title")).toBe("child");
  });

  it("calls the child's handler first, then the slot's", () => {
    const calls: string[] = [];
    const { container } = render(
      <Slot onClick={() => calls.push("slot")}>
        <button type="button" onClick={() => calls.push("child")}>
          ok
        </button>
      </Slot>,
    );
    (container.firstElementChild as HTMLButtonElement).click();
    expect(calls).toEqual(["child", "slot"]);
  });

  it("forwards the slot's ref and the child's ref to the same node", () => {
    const slotRef = createRef<HTMLElement>();
    const childRef = vi.fn();
    const { container } = render(
      <Slot ref={slotRef}>
        <span ref={childRef}>x</span>
      </Slot>,
    );
    expect(slotRef.current).toBe(container.firstElementChild);
    expect(childRef).toHaveBeenCalledWith(container.firstElementChild);
  });

  it("hands the child no ref and no function when none was given (usable from a server component)", () => {
    // A server component may wrap a client child with `asChild` (RoleCard: Card -> Spotlight):
    // every prop then crosses to the client, where a function (a ref callback) is refused.
    const element = slotted({ className: "a", children: <article data-role="buyers">x</article> });
    expect("ref" in element.props).toBe(false);
    expect(Object.values(element.props).some((value) => typeof value === "function")).toBe(false);
    expect(element.props.className).toBe("a");
  });
});
