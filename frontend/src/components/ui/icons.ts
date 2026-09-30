/**
 * The one table of the drawing's stroke icons (`docs/design/landing-desktop.dc.html` and
 * `landing-mobile.dc.html`): 24 x 24 box, `fill: none`, round caps and joins, `currentColor`.
 * `Icon` (`./icon.tsx`) draws them; features keep only `icon: IconName` in their data arrays.
 *
 * Adding an icon = adding one entry here. An entry is the path data (`<path d>`), or a shape
 * when the drawing also uses `<circle>` / `<rect rx>` (kept as the drawing writes them, so an
 * entry can be compared with the drawing at a glance). Never copy a path into a feature.
 *
 * Icons the drawing does not have (thumbs, send, toast status...) come from `lucide-react`.
 *
 * Plain data, no React and no `"use client"`: server components, client components and the
 * animated icons of `@/components/motion` all read the same strings.
 */

/** `<circle>`: centre and radius in the 24 x 24 box. */
export interface IconCircle {
  cx: number;
  cy: number;
  r: number;
}

/** `<rect>`, with the drawing's rounded corners (`rx`). */
export interface IconRect {
  x: number;
  y: number;
  width: number;
  height: number;
  rx?: number;
}

export interface IconShape {
  /** Path data; several sub-paths allowed. */
  d?: string;
  circles?: readonly IconCircle[];
  rects?: readonly IconRect[];
}

/** One icon: path data alone, or a shape with circles / rects. */
export type IconDef = string | IconShape;

export const ICONS = {
  /* ---- scan console: idle checks ---- */
  shieldCheck: "M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7zM9 12l2 2 4-4",
  shield: "M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z",
  link: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1",
  image: "M3 4h18v16H3zM8 10a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M21 16l-5-5-8 8",
  /** Speech bubble: replies (console) and the "Communautés" tab (phone). */
  message: "M4 5h16v11H8l-4 4z",
  /** Shop front: the store check (console) and the "Boutiques" role card. */
  store: "M4 9l1-5h14l1 5M4 9h16v11H4zM9 20v-6h6v6",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  /** Padlock with the rounded body of the drawing's standalone icon (gates, "preuves privées"). */
  lock: {
    rects: [{ x: 4, y: 11, width: 16, height: 10, rx: 2 }],
    d: "M8 11V7a4 4 0 0 1 8 0v4",
  },

  /* ---- scan console: report ---- */
  refresh: "M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.3L3 16M3 21v-5h5",
  parcel: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  copy: "M9 9h11v11H9zM5 15V5a1 1 0 0 1 1-1h10",
  whatsapp: "M4 20l1.3-3.9A8 8 0 1 1 8.2 19z",
  /** Tick: done steps, "copied", the resolved tier, "Propriétaire vérifié". */
  check: "M20 6L9 17l-5-5",
  list: "M4 7h16M4 12h16M4 17h10",
  clock: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2",
  circleDash: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M8 12h8",
  oneLine: "M4 12h16",
  twoLines: "M4 9h16M4 15h16",
  bubbles: "M4 5h12v9H8l-4 4zM20 10v9l-3-3h-5",
  alert: "M12 3l10 18H2zM12 10v4M12 17.5v.5",

  /* ---- scanner, site chrome, role cards ---- */
  /** Magnifier: the Scanner button, the "Scanner" tab, "Scanner ce numéro". */
  search: { circles: [{ cx: 11, cy: 11, r: 7 }], d: "M20 20l-3.5-3.5" },
  /** Person: the "Compte" tab, the avatar fallback, the "Acheteurs" role card. */
  user: { circles: [{ cx: 12, cy: 8, r: 4 }], d: "M4 21a8 8 0 0 1 16 0" },
  /** Van: the "Livraison" tab and role card. */
  truck: {
    d: "M3 7h13v10H3zM16 10h3l2 3v4h-5z",
    circles: [
      { cx: 7, cy: 18, r: 1.5 },
      { cx: 18, cy: 18, r: 1.5 },
    ],
  },
  /** Phone header: the hamburger. */
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  /** Scroll hint, account menu caret. */
  chevronDown: "M6 9l6 6 6-6",
  signOut: "M15 17l5-5-5-5M20 12H8M11 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5",
  /* Sign-up (docs/design/signup-desktop.dc.html) */
  mail: { rects: [{ x: 3, y: 5, width: 18, height: 14, rx: 2 }], d: "M3 7l9 6 9-6" },
  eye: { circles: [{ cx: 12, cy: 12, r: 3 }], d: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" },
  bag: "M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  arrowLeft: "M15 18l-6-6 6-6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  reset: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5",
  timer: { circles: [{ cx: 12, cy: 13, r: 8 }], d: "M12 9v4l2.5 2.5M9 2h6" },
} as const satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;

/** Every icon name, in the table's order (tests, icon pickers). */
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** The entry of `name` as a shape (`{ d }` for a path-only icon). */
export function iconShape(name: IconName): IconShape {
  const def: IconDef = ICONS[name];
  return typeof def === "string" ? { d: def } : def;
}
