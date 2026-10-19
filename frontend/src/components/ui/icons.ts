export interface IconCircle {
  cx: number;
  cy: number;
  r: number;
}

export interface IconRect {
  x: number;
  y: number;
  width: number;
  height: number;
  rx?: number;
}

export interface IconShape {
  d?: string;
  circles?: readonly IconCircle[];
  rects?: readonly IconRect[];
}

export type IconDef = string | IconShape;

export const ICONS = {
  shieldCheck: "M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7zM9 12l2 2 4-4",
  shield: "M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z",
  link: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1",
  image: "M3 4h18v16H3zM8 10a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M21 16l-5-5-8 8",
  message: "M4 5h16v11H8l-4 4z",
  store: "M4 9l1-5h14l1 5M4 9h16v11H4zM9 20v-6h6v6",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  lock: {
    rects: [{ x: 4, y: 11, width: 16, height: 10, rx: 2 }],
    d: "M8 11V7a4 4 0 0 1 8 0v4",
  },

  refresh: "M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.3L3 16M3 21v-5h5",
  parcel: "M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10",
  copy: "M9 9h11v11H9zM5 15V5a1 1 0 0 1 1-1h10",
  whatsapp: "M4 20l1.3-3.9A8 8 0 1 1 8.2 19z",
  check: "M20 6L9 17l-5-5",
  list: "M4 7h16M4 12h16M4 17h10",
  clock: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7v5l3 2",
  circleDash: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M8 12h8",
  oneLine: "M4 12h16",
  twoLines: "M4 9h16M4 15h16",
  bubbles: "M4 5h12v9H8l-4 4zM20 10v9l-3-3h-5",
  alert: "M12 3l10 18H2zM12 10v4M12 17.5v.5",

  search: { circles: [{ cx: 11, cy: 11, r: 7 }], d: "M20 20l-3.5-3.5" },
  user: { circles: [{ cx: 12, cy: 8, r: 4 }], d: "M4 21a8 8 0 0 1 16 0" },
  truck: {
    d: "M3 7h13v10H3zM16 10h3l2 3v4h-5z",
    circles: [
      { cx: 7, cy: 18, r: 1.5 },
      { cx: 18, cy: 18, r: 1.5 },
    ],
  },
  menu: "M4 7h16M4 12h16M4 17h16",
  close: "M6 6l12 12M18 6L6 18",
  chevronDown: "M6 9l6 6 6-6",
  clipboard: "M9 4h6v3H9zM9 5.5H6v15h12v-15h-3",
  chevronRight: "M9 6l6 6-6 6",
  signOut: "M15 17l5-5-5-5M20 12H8M11 20H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h5",
  mail: { rects: [{ x: 3, y: 5, width: 18, height: 14, rx: 2 }], d: "M3 7l9 6 9-6" },
  eye: {
    circles: [{ cx: 12, cy: 12, r: 3 }],
    d: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z",
  },
  bag: "M5 8h14l-1.2 12.1a1 1 0 0 1-1 .9H7.2a1 1 0 0 1-1-.9zM9 11V7a3 3 0 0 1 6 0v4",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  arrowLeft: "M15 18l-6-6 6-6",
  plus: "M12 5v14M5 12h14",
  pin: "M9 4h6l-1 6 3 3H7l3-3zM12 13v7",
  minus: "M5 12h14",
  reset: "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5",
  timer: { circles: [{ cx: 12, cy: 13, r: 8 }], d: "M12 9v4l2.5 2.5M9 2h6" },

  home: "M3 10.5 12 3l9 7.5M5 9.5V21h14V9.5M9.5 21v-6h5v6",
  verify: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3zM8.5 12l2.5 2.5 4.5-5",
  claims:
    "M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5zM14 3v5h5M8.5 13h7M8.5 17h5",
  orders: "M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8M7.5 5.5l9 5",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z",
  users:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  bookmark: "M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z",
  bell: "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0",
  sliders: "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M14 4v4M8 10v4M16 16v4",
  pencil: "M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4",
  moderator: "M12 3l8 3v6c0 5-3.4 8.3-8 9.5C7.4 20.3 4 17 4 12V6l8-3z",
  leave: "M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10",
  chevronUpDown: "M8 10l4-4 4 4M8 14l4 4 4-4",

  storefront: "M4 10V20h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z",
  padlock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
  wrench: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z",
  tag: "M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9-9-9zM7.5 7.5h.01",
  userCheck:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM16 11l2 2 4-4",
  dress: "M9 3h6l-1 4 4 14H6l4-14-1-4z",
  rings: "M5 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M11 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  star: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3z",
  hour: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  phone:
    "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z",
  scissors:
    "M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12",
  box: "M21 8l-9-5-9 5v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8",
  cycle: "M4 12a8 8 0 0 1 13.7-5.7L20 8M20 4v4h-4M20 12a8 8 0 0 1-13.7 5.7L4 16M4 20v-4h4",
  chain: "M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1",
  picture: "M4 4h16v16H4zM4 16l5-5 4 4 3-3 4 4M15.5 8.5h.01",
  van: "M3 6h11v10H3zM14 9h4l3 3v4h-7M7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  shieldPlain: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z",
  returns: "M9 14l-4-4 4-4M5 10h9a5 5 0 0 1 0 10h-3",
  sparkles:
    "M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3zM19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8L19 15z",
  eyeOff:
    "M3 3l18 18M10.6 5.1A9.8 9.8 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2",
  share: "M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13",
  info: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 7.5h.01",
  deal: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.7 2.7L16 9.5",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5",
  scale: "M12 3v18M5 7h14M5 7l-3 7a4 4 0 0 0 6 0L5 7zM19 7l-3 7a4 4 0 0 0 6 0l-3-7zM8 21h8",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  mapPin:
    "M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
} as const satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;

export const ICON_NAMES = Object.keys(ICONS) as IconName[];

export function iconShape(name: IconName): IconShape {
  const def: IconDef = ICONS[name];
  return typeof def === "string" ? { d: def } : def;
}
