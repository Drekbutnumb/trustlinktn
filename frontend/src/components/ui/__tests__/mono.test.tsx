// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Mono } from "../mono";

afterEach(cleanup);

/**
 * jsdom runs neither the bidi algorithm nor layout, so the assertions are on what produces
 * them in a browser: the `dir` attribute (isolation) and the alignment classes.
 */
describe("Mono", () => {
  it("is a left-to-right isolate in JetBrains Mono, whatever the direction around it", () => {
    render(
      <div dir="rtl">
        <Mono className="text-muted">+216 22 123 456</Mono>
      </div>,
    );
    const mono = screen.getByText("+216 22 123 456");
    expect(mono.tagName).toBe("SPAN");
    expect(mono).toHaveAttribute("dir", "ltr");
    expect(mono).toHaveAttribute("data-slot", "mono");
    expect(mono).toHaveClass("inline-block", "font-mono", "text-muted");
  });

  it("stays aligned like its parent in Chromium too (prefixed keyword, then the standard one)", () => {
    render(<Mono>tiktok.com/@bestdeals.tn.demo</Mono>);
    const mono = screen.getByText("tiktok.com/@bestdeals.tn.demo");
    // Chromium drops `text-align: match-parent` (unsupported): the prefixed value is the base.
    expect(mono).toHaveClass("[text-align:-webkit-match-parent]");
    // Where the standard keyword exists it is added; as a variant it survives tailwind-merge,
    // which would keep only one plain `[text-align:…]` class.
    expect(mono).toHaveClass("supports-[text-align:match-parent]:[text-align:match-parent]");
  });

  it("merges the caller's classes and passes the other props through", () => {
    render(
      <Mono className="font-sans text-[12px]" data-slot="handle" title="x">
        @handle
      </Mono>,
    );
    const mono = screen.getByText("@handle");
    expect(mono).toHaveAttribute("data-slot", "handle");
    expect(mono).toHaveAttribute("title", "x");
    expect(mono).toHaveClass("font-sans", "text-[12px]");
    expect(mono).not.toHaveClass("font-mono");
  });
});
