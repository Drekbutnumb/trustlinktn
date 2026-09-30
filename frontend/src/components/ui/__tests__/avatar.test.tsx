// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Avatar } from "../avatar";

afterEach(cleanup);

const avatar = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-slot="avatar"]');

describe("Avatar", () => {
  it("is the drawing's store avatar by default: 42px, 17px Space Grotesk bold, dark gradient", () => {
    const { container } = render(<Avatar>B</Avatar>);
    const node = avatar(container);
    expect(node).toHaveTextContent("B");
    expect(node).toHaveAttribute("aria-hidden", "true");
    expect(node).toHaveClass(
      "size-[42px]",
      "rounded-tile",
      "text-[17px]",
      "font-display",
      "font-bold",
      "border-line-hi",
      "bg-avatar",
      "text-avatar-text",
    );
  });

  it("tone plain: the panel2 box with the text colour, never the gradient", () => {
    const { container } = render(<Avatar tone="plain">N</Avatar>);
    const node = avatar(container);
    expect(node).toHaveClass("bg-panel2", "text-text");
    expect(node).not.toHaveClass("bg-avatar");
    expect(node).not.toHaveClass("text-avatar-text");
  });

  it("sizes sm and md: 30px and 36px boxes with their own type size", () => {
    const sm = avatar(render(<Avatar size="sm">AB</Avatar>).container);
    expect(sm).toHaveClass("size-[30px]", "rounded-sm", "text-[13px]");
    cleanup();
    const md = avatar(render(<Avatar size="md">AB</Avatar>).container);
    expect(md).toHaveClass("size-[36px]", "rounded-sm", "text-[15px]");
  });

  it("takes an icon as child and the caller's classes", () => {
    const { container } = render(
      <Avatar size="sm" className="rounded-full">
        <svg data-testid="icon" />
      </Avatar>,
    );
    const node = avatar(container);
    expect(node?.querySelector("svg")).not.toBeNull();
    expect(node).toHaveClass("rounded-full");
  });
});
