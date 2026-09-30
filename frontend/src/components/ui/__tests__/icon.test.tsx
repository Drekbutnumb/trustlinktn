// @vitest-environment jsdom
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import "@testing-library/jest-dom/vitest";
import { ICON_PATHS } from "@/components/motion";

import { Icon } from "../icon";
import { ICON_NAMES, ICONS, iconShape } from "../icons";

afterEach(cleanup);

const svgOf = (container: HTMLElement) => container.querySelector("svg")!;

describe("Icon", () => {
  it.each(ICON_NAMES)("draws %s in the drawing's 24 x 24 stroke frame, decorative", (name) => {
    const { container } = render(<Icon name={name} />);
    const svg = svgOf(container);
    expect(svg).toHaveAttribute("data-icon", name);
    expect(svg).toHaveAttribute("viewBox", "0 0 24 24");
    expect(svg).toHaveAttribute("fill", "none");
    expect(svg).toHaveAttribute("stroke", "currentColor");
    expect(svg).toHaveAttribute("stroke-linecap", "round");
    expect(svg).toHaveAttribute("stroke-linejoin", "round");
    expect(svg).toHaveAttribute("aria-hidden", "true");

    const shape = iconShape(name);
    expect(svg.querySelectorAll("path")).toHaveLength(shape.d ? 1 : 0);
    expect(svg.querySelectorAll("circle")).toHaveLength(shape.circles?.length ?? 0);
    expect(svg.querySelectorAll("rect")).toHaveLength(shape.rects?.length ?? 0);
    // Something is drawn.
    expect(svg.children.length).toBeGreaterThan(0);
  });

  it("is 15px with a 2 stroke by default and takes the drawing's size and stroke", () => {
    const { container, rerender } = render(<Icon name="check" />);
    expect(svgOf(container)).toHaveAttribute("width", "15");
    expect(svgOf(container)).toHaveAttribute("height", "15");
    expect(svgOf(container)).toHaveAttribute("stroke-width", "2");

    rerender(<Icon name="check" size={22} strokeWidth={2.4} />);
    expect(svgOf(container)).toHaveAttribute("width", "22");
    expect(svgOf(container)).toHaveAttribute("height", "22");
    expect(svgOf(container)).toHaveAttribute("stroke-width", "2.4");
  });

  it("draws a path-only icon from the table's path data", () => {
    const { container } = render(<Icon name="message" />);
    expect(svgOf(container).querySelector("path")).toHaveAttribute("d", ICONS.message);
  });

  it("keeps the drawing's circles (magnifier, person, van wheels)", () => {
    const { container, rerender } = render(<Icon name="search" />);
    const lens = svgOf(container).querySelector("circle")!;
    expect(lens).toHaveAttribute("cx", "11");
    expect(lens).toHaveAttribute("cy", "11");
    expect(lens).toHaveAttribute("r", "7");
    expect(svgOf(container).querySelector("path")).toHaveAttribute("d", "M20 20l-3.5-3.5");

    rerender(<Icon name="truck" />);
    const wheels = [...svgOf(container).querySelectorAll("circle")];
    expect(wheels.map((wheel) => wheel.getAttribute("cx"))).toEqual(["7", "18"]);
    expect(wheels.every((wheel) => wheel.getAttribute("r") === "1.5")).toBe(true);
  });

  it("keeps the drawing's rounded padlock body", () => {
    const { container } = render(<Icon name="lock" />);
    const body = svgOf(container).querySelector("rect")!;
    expect(body).toHaveAttribute("x", "4");
    expect(body).toHaveAttribute("y", "11");
    expect(body).toHaveAttribute("width", "16");
    expect(body).toHaveAttribute("height", "10");
    expect(body).toHaveAttribute("rx", "2");
    expect(svgOf(container).querySelector("path")).toHaveAttribute("d", "M8 11V7a4 4 0 0 1 8 0v4");
  });

  it("forwards the class and the other SVG attributes", () => {
    const { container } = render(
      <Icon name="chevronDown" className="tl-bounce text-red-text" data-testid="hint" />,
    );
    expect(svgOf(container)).toHaveClass("tl-bounce", "text-red-text");
    expect(svgOf(container)).toHaveAttribute("data-testid", "hint");
  });
});

describe("ICONS, the one table", () => {
  it("has no two names for the same shape", () => {
    const shapes = ICON_NAMES.map((name) => JSON.stringify(iconShape(name)));
    expect(new Set(shapes).size).toBe(shapes.length);
  });

  it("feeds the self-drawing icons of @/components/motion (no second copy)", () => {
    expect(ICON_PATHS.check).toBe(ICONS.check);
    expect(ICON_PATHS.shield).toBe(ICONS.shield);
  });
});

describe("no copy of an icon outside the table", () => {
  const SRC = resolve(process.cwd(), "src");
  const TABLE = join("components", "ui", "icons.ts");

  const sources = (readdirSync(SRC, { recursive: true }) as string[])
    .filter((file) => /\.tsx?$/.test(file))
    .filter((file) => !file.split(sep).includes("__tests__"))
    .filter((file) => !/\.(test|spec)\.tsx?$/.test(file))
    .filter((file) => file !== TABLE)
    .map((file) => ({ file, text: readFileSync(join(SRC, file), "utf8") }));

  const paths = ICON_NAMES.flatMap((name) => {
    const d = iconShape(name).d;
    return d ? [{ name, d }] : [];
  });

  it("finds the sources to scan", () => {
    expect(sources.length).toBeGreaterThan(50);
    expect(paths.length).toBeGreaterThan(20);
  });

  it("never spells a table path again (use <Icon name> or ICONS.<name>)", () => {
    const copies = sources.flatMap(({ file, text }) =>
      paths
        .filter(({ d }) => [`"${d}"`, `'${d}'`, `\`${d}\``].some((quoted) => text.includes(quoted)))
        .map(({ name }) => `${file}: ${name}`),
    );
    expect(copies).toEqual([]);
  });

  it("has no inline 24 x 24 icon <svg> in a feature or a page", () => {
    const inline = sources
      .filter(({ file }) => /^(features|app)[\\/]/.test(file))
      .filter(({ text }) => text.includes('viewBox="0 0 24 24"'))
      .map(({ file }) => file);
    expect(inline).toEqual([]);
  });
});
