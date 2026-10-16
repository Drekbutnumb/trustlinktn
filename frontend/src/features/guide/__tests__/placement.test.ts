import { describe, expect, it } from "vitest";

import {
  ARROW_INSET,
  bottomOf,
  EDGE,
  GAP,
  MIN_HOLE,
  PHONE_EDGE,
  place,
  rightOf,
  SCROLL_TOP,
  scrollDelta,
  visiblePart,
  type Placement,
  type Rect,
  type Size,
} from "../placement";

const VIEW: Size = { w: 1440, h: 900 };
const POP: Size = { w: 360, h: 220 };
const PHONE: Size = { w: 390, h: 844 };
const PHONE_POP: Size = { w: 374, h: 240 };

const at = (part: Rect | null, dir: "ltr" | "rtl" = "ltr", view = VIEW, popover = POP) =>
  place({ part, popover, viewport: view, dir, phone: false });

/** The popover's box. */
const box = (p: Placement, size = POP): Rect => ({ x: p.x, y: p.y, w: size.w, h: size.h });

function overlaps(a: Rect, b: Rect): boolean {
  return a.x < rightOf(b) && b.x < rightOf(a) && a.y < bottomOf(b) && b.y < bottomOf(a);
}

function inside(r: Rect, view: Size, margin: number): boolean {
  return (
    r.x >= margin &&
    r.y >= margin &&
    rightOf(r) <= view.w - margin &&
    bottomOf(r) <= view.h - margin
  );
}

describe("beside the part, on the side with room", () => {
  it("goes below a part with room under it, centred on it, the arrow on top", () => {
    const part = { x: 500, y: 100, w: 400, h: 120 };
    const p = at(part);
    expect(p.side).toBe("bottom");
    expect(p.y).toBe(bottomOf(part) + GAP);
    expect(p.x).toBe(Math.round(700 - POP.w / 2));
    expect(p.arrow).toEqual({ edge: "top", offset: POP.w / 2 });
    expect(p.hole).toEqual(part);
  });

  it("goes above when the part sits low", () => {
    const part = { x: 500, y: 640, w: 400, h: 120 };
    const p = at(part);
    expect(p.side).toBe("top");
    expect(bottomOf(box(p))).toBe(part.y - GAP);
    expect(p.arrow?.edge).toBe("bottom");
  });

  it("goes to the end side of a tall part (the right in French, the left in Arabic)", () => {
    const part = { x: 360, y: 80, w: 620, h: 1400 };
    const ltr = at(part);
    expect(ltr.side).toBe("end");
    expect(ltr.x).toBe(rightOf(part) + GAP);
    expect(ltr.arrow?.edge).toBe("left");
    const mirrored = { ...part, x: VIEW.w - rightOf(part) };
    const rtl = at(mirrored, "rtl");
    expect(rtl.side).toBe("end");
    expect(rightOf(box(rtl))).toBe(mirrored.x - GAP);
    expect(rtl.arrow?.edge).toBe("right");
  });

  it("uses the start side when the end side has no room", () => {
    const part = { x: 700, y: 60, w: 700, h: 1200 };
    const p = at(part);
    expect(p.side).toBe("start");
    expect(rightOf(box(p))).toBe(part.x - GAP);
  });

  it("top-aligns the popover with a tall part, its arrow near the part's top", () => {
    const part = { x: 360, y: 80, w: 620, h: 1400 };
    const p = at(part);
    expect(p.y).toBe(80);
    expect(p.arrow?.offset).toBe(28);
  });

  it("keeps the popover and its arrow on screen near an edge", () => {
    const p = at({ x: 4, y: 100, w: 60, h: 40 });
    expect(p.x).toBe(EDGE);
    expect(p.arrow!.offset).toBeGreaterThanOrEqual(ARROW_INSET);
  });
});

describe("a part too big for any side", () => {
  it("keeps its top: the cut-out stops above the popover at the bottom", () => {
    const part = { x: 0, y: 70, w: 1440, h: 2000 };
    const p = at(part);
    expect(p.side).toBe("bottom");
    expect(p.y).toBe(VIEW.h - EDGE - POP.h);
    expect(bottomOf(p.hole!)).toBe(p.y - GAP);
    expect(overlaps(p.hole!, box(p))).toBe(false);
  });

  it("goes above a low part that fills the width", () => {
    const part = { x: 0, y: 760, w: 1440, h: 800 };
    const p = at(part);
    expect(p.side).toBe("top");
    expect(bottomOf(box(p))).toBe(part.y - GAP);
  });

  it("in a short window, puts the popover at the top and starts the cut-out under it", () => {
    const view = { w: 700, h: 500 };
    const popover = { w: 360, h: 300 };
    const p = at({ x: 0, y: 260, w: 700, h: 800 }, "ltr", view, popover);
    expect(p.side).toBe("top");
    expect(p.y).toBe(EDGE);
    expect(p.hole!.y).toBeGreaterThanOrEqual(EDGE + popover.h + GAP);
    expect(p.hole!.h).toBeGreaterThanOrEqual(MIN_HOLE);
  });
});

describe("never over the part, never off screen", () => {
  const parts: Rect[] = [
    { x: 380, y: 90, w: 960, h: 150 },
    { x: 380, y: 300, w: 600, h: 300 },
    { x: 1020, y: 470, w: 340, h: 330 },
    { x: 380, y: 30, w: 600, h: 3000 },
    { x: 650, y: 290, w: 700, h: 2000 },
    { x: 20, y: 700, w: 300, h: 60 },
  ];
  for (const dir of ["ltr", "rtl"] as const) {
    it(`holds for every part (${dir})`, () => {
      for (const part of parts) {
        const p = at(part, dir);
        expect(inside(box(p), VIEW, EDGE), JSON.stringify({ part, p })).toBe(true);
        const seen = visiblePart(p.hole!, VIEW);
        expect(overlaps(seen, box(p)), JSON.stringify({ part, p })).toBe(false);
      }
    });
  }
});

describe("no part", () => {
  it("centres the popover without a cut-out", () => {
    const p = at(null);
    expect(p).toEqual({
      side: "center",
      x: (VIEW.w - POP.w) / 2,
      y: (VIEW.h - POP.h) / 2,
      arrow: null,
      hole: null,
    });
  });
});

describe("a phone (under 640px)", () => {
  const onPhone = (part: Rect | null) =>
    place({ part, popover: PHONE_POP, viewport: PHONE, dir: "ltr", phone: true });

  it("docks the popover at the bottom, full width minus 16px", () => {
    const p = onPhone({ x: 12, y: 80, w: 366, h: 200 });
    expect(p.side).toBe("dockBottom");
    expect(p.x).toBe(PHONE_EDGE);
    expect(p.y).toBe(PHONE.h - PHONE_EDGE - PHONE_POP.h);
    expect(p.arrow).toBeNull();
  });

  it("docks it at the top when the part sits low and cannot come up", () => {
    const p = onPhone({ x: 12, y: 600, w: 366, h: 200 });
    expect(p.side).toBe("dockTop");
    expect(p.y).toBe(PHONE_EDGE);
  });

  it("cuts a long part above the docked popover", () => {
    const p = onPhone({ x: 12, y: 60, w: 366, h: 1600 });
    expect(p.side).toBe("dockBottom");
    expect(bottomOf(p.hole!)).toBe(p.y - GAP);
  });

  it("docks without a part too", () => {
    expect(onPhone(null)).toMatchObject({ side: "dockBottom", hole: null });
  });
});

describe("scrolling the part into view", () => {
  it("leaves a part already in view alone", () => {
    expect(scrollDelta({ x: 0, y: 200, w: 500, h: 300 }, POP, VIEW, false)).toBeNull();
  });

  it("centres a part that fits but is out of view", () => {
    const delta = scrollDelta({ x: 0, y: 1500, w: 500, h: 300 }, POP, VIEW, false)!;
    expect(1500 - delta + 150).toBe(VIEW.h / 2);
  });

  it("brings a tall part's top under the page's sticky bars", () => {
    expect(scrollDelta({ x: 0, y: 1200, w: 500, h: 2000 }, POP, VIEW, false)).toBe(
      1200 - SCROLL_TOP.desktop,
    );
  });

  it("on a phone, keeps the part above the docked popover", () => {
    expect(scrollDelta({ x: 0, y: 100, w: 300, h: 200 }, PHONE_POP, PHONE, true)).toBeNull();
    expect(scrollDelta({ x: 0, y: 700, w: 300, h: 200 }, PHONE_POP, PHONE, true)).toBe(
      700 - SCROLL_TOP.phone,
    );
  });
});
