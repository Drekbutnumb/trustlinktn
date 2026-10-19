import type { IconName } from "@/components/ui";
import { dashboardHref, settingsHref } from "@/lib/routes";

import type { ShopHours, StepKey } from "./types";

export interface StepDef {
  key: StepKey;
  icon: IconName;
  color: "--step-amber" | "--step-blue" | "--step-mint" | "--stx";
}

export const SETUP_STEPS = [
  { key: "identity", icon: "storefront", color: "--step-amber" },
  { key: "delivery", icon: "van", color: "--step-blue" },
  { key: "returns", icon: "returns", color: "--step-mint" },
  { key: "first_product", icon: "tag", color: "--stx" },
] as const satisfies readonly StepDef[];

export const STORE_TYPE_ICONS: Readonly<Record<string, IconName>> = {
  make: "scissors",
  resell: "box",
  brand: "star",
  second: "cycle",
};

export function storeTypeIcon(code: string): IconName {
  return STORE_TYPE_ICONS[code] ?? "storefront";
}

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

function sameHours(days: readonly string[], open: string, close: string): ShopHours["days"] {
  return Object.fromEntries(days.map((day) => [day, [[open, close]]]));
}

export type HoursPresetId = "mon_sat" | "mon_fri" | "every_day" | "appointment";

export const hoursPresets: readonly { id: HoursPresetId; hours: ShopHours }[] = [
  {
    id: "mon_sat",
    hours: { days: sameHours(WEEK.slice(0, 6), "09:00", "19:00"), appointment: false },
  },
  {
    id: "mon_fri",
    hours: { days: sameHours(WEEK.slice(0, 5), "09:00", "18:00"), appointment: false },
  },
  { id: "every_day", hours: { days: sameHours(WEEK, "10:00", "20:00"), appointment: false } },
  { id: "appointment", hours: { days: {}, appointment: true } },
];

export const HASHTAG_IDEAS: {
  byCategory: Readonly<Record<string, readonly string[]>>;
  other: readonly string[];
} = {
  byCategory: {
    fashion: ["lin", "faitmain", "robe", "tunis"],
    beauty: ["parfum", "soins", "naturel", "nabeul"],
  },
  other: ["faitmain", "artisanat", "petitesseries", "tunisie"],
};

export const HASHTAG_IDEAS_SHOWN = 4;

export const TAGLINE_MAX = 160;
export const HASHTAG_INPUT_MAX = 24;

export const LOGO_ACCEPT = "image/png,image/jpeg,image/webp";

export const NAMED_TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;
export type NamedTint = (typeof NAMED_TINTS)[number];

export const LIMIT_FALLBACKS = {
  hashtags_max: 5,
  tagline_min_length: 10,
  returns_text_min_length: 20,
  name_max_length: 60,
  default_flat_fee: 7,
  default_south_fee: 9,
} as const;

export type LimitName = keyof typeof LIMIT_FALLBACKS;

export const PRICED_PLANS = ["flat", "flat_south"] as const;
export type PricedPlan = (typeof PRICED_PLANS)[number];

export const ZONES_PLAN = "per_governorate";

export const DESCRIBED_MODES = ["carrier", "own", "pickup"] as const;
export type DescribedMode = (typeof DESCRIBED_MODES)[number];

export const EVERYWHERE_MODE = "carrier";

export const MAP_FRAME = {
  lngMin: 7.9,
  lngSpan: 3.3,
  latMax: 37.4,
  latSpan: 5,
  x0: 10,
  width: 80,
  y0: 7,
  height: 86,
} as const;

export type LaterId =
  "cover" | "replies" | "businessNumber" | "accounts" | "addPage" | "notifications";

export interface LaterLink {
  id: LaterId;
  hereId?: LaterId;
  icon: IconName;
  href: string;
}

export const LATER_LINKS: readonly LaterLink[] = [
  { id: "cover", icon: "picture", href: settingsHref("shop") },
  { id: "replies", icon: "chat", href: `${dashboardHref("settings")}?sub=replies` },
  { id: "businessNumber", icon: "phone", href: settingsHref("shop") },
  { id: "accounts", hereId: "addPage", icon: "chain", href: settingsHref("shop") },
  { id: "notifications", icon: "bell", href: settingsHref("notifications") },
];

export const SHOP_ADDRESS_MAX = 200;
export const RETURN_TEXT_MAX = 1000;
