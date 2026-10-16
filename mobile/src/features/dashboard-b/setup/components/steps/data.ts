// SYNCED FROM frontend/src/features/dashboard-b/../setup/components/steps/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The lists of the set-up card "Mise en route" (drawing start-desktop, the set-up part: `STEP`,
 * `HOURS`, `FEE`, `GEO`, `IDEAS`, `laters`). The lists that live in the database (store types,
 * categories, governorates, return rules, delivery modes, fee plans, tints) come from
 * `GET /reference/stores` and are never copied here; this file only holds what the drawing adds
 * on top of them: the icons, the ready opening hours, the starting fees, the map's frame, the
 * hashtag ideas and the "Peut attendre" links. Words live under `setup.steps.*`, found by the ids.
 */
import type { IconName } from "@/components/ui";
import { dashboardHref, settingsHref } from "@/lib/routes";

import type { ShopHours, StepKey } from "./types";

/* ---------- the four steps ---------- */

export interface StepDef {
  key: StepKey;
  /** The step's icon. */
  icon: IconName;
  /** Colour of the icon while the step is to do (a token; `--green` once done). */
  color: "--step-amber" | "--step-blue" | "--step-mint" | "--stx";
}

/** The steps in the drawing's order; words under `setup.steps.list.<key>.{title, hint}`. */
export const SETUP_STEPS = [
  { key: "identity", icon: "storefront", color: "--step-amber" },
  { key: "delivery", icon: "van", color: "--step-blue" },
  { key: "returns", icon: "returns", color: "--step-mint" },
  { key: "first_product", icon: "tag", color: "--stx" },
] as const satisfies readonly StepDef[];

/** The icon of each store type of the reference (an unknown type gets the shop front). */
export const STORE_TYPE_ICONS: Readonly<Record<string, IconName>> = {
  make: "scissors",
  resell: "box",
  brand: "star",
  second: "cycle",
};

export function storeTypeIcon(code: string): IconName {
  return STORE_TYPE_ICONS[code] ?? "storefront";
}

/* ---------- L'enseigne ---------- */

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

function sameHours(days: readonly string[], open: string, close: string): ShopHours["days"] {
  return Object.fromEntries(days.map((day) => [day, [[open, close]]]));
}

export type HoursPresetId = "mon_sat" | "mon_fri" | "every_day" | "appointment";

/**
 * The ready opening hours of the drawing (`HOURS`), saved as `ShopHours`; words under
 * `setup.steps.identity.hoursPresets.<id>`.
 */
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

/**
 * Hashtag ideas under the field (drawing `IDEAS`): by the first matching category, else the
 * default list. Search words, the same in every language; stored without "#".
 */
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

/** How many ideas show at once (drawing: 4). */
export const HASHTAG_IDEAS_SHOWN = 4;

/** The tagline's length limit in the field (drawing `maxlength`). */
export const TAGLINE_MAX = 160;
/** The hashtag field's length limit (drawing `maxlength`). */
export const HASHTAG_INPUT_MAX = 24;

/** The logo file picker (drawing `accept`). */
export const LOGO_ACCEPT = "image/png,image/jpeg,image/webp";

/**
 * The tints that have a name (`setup.steps.identity.tints.<code>`): the reference lists tint
 * codes only. A new code still shows (its swatch from `--tint-<code>`, the code as its name).
 */
export const NAMED_TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;
export type NamedTint = (typeof NAMED_TINTS)[number];

/**
 * Limits used only while `GET /reference/stores` does not give them (the server's defaults,
 * `app/services/settings.py`); the reference always wins.
 */
export const LIMIT_FALLBACKS = {
  hashtags_max: 5,
  tagline_min_length: 10,
  returns_text_min_length: 20,
  name_max_length: 60,
  // the fees a priced plan starts with when it is picked (settings store_default_*_fee;
  // drawing `FEE`: "7 DT partout", "7 DT, 9 DT au Sud"); the store's own fees replace them
  default_flat_fee: 7,
  default_south_fee: 9,
} as const;

export type LimitName = keyof typeof LIMIT_FALLBACKS;

/* ---------- La livraison ---------- */

/** The fee plans whose label shows their fees (`setup.steps.delivery.plans.<code>`). */
export const PRICED_PLANS = ["flat", "flat_south"] as const;
export type PricedPlan = (typeof PRICED_PLANS)[number];

/** The plan that is set governorate by governorate (zones). */
export const ZONES_PLAN = "per_governorate";

/** The delivery modes the drawing describes (`setup.steps.delivery.modes.<code>.{sub, short}`). */
export const DESCRIBED_MODES = ["carrier", "own", "pickup"] as const;
export type DescribedMode = (typeof DESCRIBED_MODES)[number];

/** The mode that lights every dot of the map (a carrier delivers everywhere, drawing `dots`). */
export const EVERYWHERE_MODE = "carrier";

/**
 * The frame of the small map (drawing `dots`): a point at (lat, lng) sits at
 * left = x0 + (lng - lngMin) / lngSpan * width, top = y0 + (latMax - lat) / latSpan * height (%).
 */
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

/* ---------- Peut attendre ---------- */

export type LaterId =
  "cover" | "replies" | "businessNumber" | "accounts" | "addPage" | "notifications";

export interface LaterLink {
  id: LaterId;
  /** For a store born here, the same place under another name (drawing: "Ajouter une page ailleurs"). */
  hereId?: LaterId;
  icon: IconName;
  href: string;
}

/** "PEUT ATTENDRE": what can be done after opening; words under `setup.steps.later.<id>`. */
export const LATER_LINKS: readonly LaterLink[] = [
  { id: "cover", icon: "picture", href: settingsHref("shop") },
  // the ready replies are a section of "Ma boutique › Réglages" (start-desktop: "Réponses toutes prêtes")
  { id: "replies", icon: "chat", href: `${dashboardHref("settings")}?sub=replies` },
  { id: "businessNumber", icon: "phone", href: settingsHref("shop") },
  { id: "accounts", hereId: "addPage", icon: "chain", href: settingsHref("shop") },
  { id: "notifications", icon: "bell", href: settingsHref("notifications") },
];

/** The longest shop address and own return rule the server takes (`StoreDetailsIn`). */
export const SHOP_ADDRESS_MAX = 200;
export const RETURN_TEXT_MAX = 1000;
