// SYNCED FROM frontend/src/features/store-page/../store/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the store page (drawing store-desktop), as data: adding one is adding one item, with
 * its words in `messages/store.json`.
 */
import type { IconName } from "@/components/ui";

/** The page's tabs. */
export const TABS = ["showcase", "products", "posts", "buyers", "disputes", "infos"] as const;
export type Tab = (typeof TABS)[number];

/** The showcase's blocks, in their default order (the owner reorders or hides them). */
export const BLOCKS = ["pinned", "new", "most_ordered", "latest_posts"] as const;
export type Block = (typeof BLOCKS)[number];

/** The facts record's four instruments after the evidence seal. */
export const FACTS = ["orders", "asPictured", "reply", "ratings"] as const;

/** "D'où viennent ces chiffres ?" */
export const WHYS = ["orders", "asPictured", "evidence"] as const;

/** The six tints (`--tint-<key>` / `--tint-<key>-deep`). */
export const TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;

/** The products tab's sorts (neutral: never "recommended"). */
export const SORTS = ["new", "price_asc", "price_desc", "most_ordered"] as const;
export type Sort = (typeof SORTS)[number];

/** The side cards of the showcase, as drawn. */
export const SIDE_CARDS: {
  key: "you" | "delivery" | "shop" | "active" | "returns";
  icon: IconName;
}[] = [
  { key: "you", icon: "eyeOff" },
  { key: "delivery", icon: "truck" },
  { key: "shop", icon: "mapPin" },
  { key: "active", icon: "clock" },
  { key: "returns", icon: "returns" },
];

/** The days of a shop's hours, Monday first (the API's keys). */
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export const PINS_MAX = 5;

/** The Avis tab's filters and sorts (drawing store-desktop), in order. */
export const REVIEW_FILTERS = ["all", "photos", "not_as_described"] as const;
export const REVIEW_SORTS = ["newest", "useful"] as const;

/* ---- the three page structures (drawing store-desktop, "Mise en page") ---- */

/** The layouts (lookup codes of `store_layouts`): an unknown or empty one reads as the first. */
export const LAYOUTS = ["vitrine", "journal", "catalogue"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** Each layout's tabs, in order: "Journal" opens on the posts, "Catalogue" on the products. */
export const LAYOUT_TABS: Record<Layout, readonly Tab[]> = {
  vitrine: ["showcase", "products", "posts", "buyers", "disputes", "infos"],
  journal: ["posts", "products", "buyers", "disputes", "infos"],
  catalogue: ["products", "posts", "buyers", "disputes", "infos"],
};

/** A layout's first tab carries the layout's own name ("Journal", "Catalogue"). */
export const LAYOUT_FIRST_NAME: Partial<Record<Layout, Tab>> = {
  journal: "posts",
  catalogue: "products",
};

/** The little wireframe of each layout in "Affichage" (left, top, width, height in %; 1 =
 * the cover in the store's tint, 2 = a round logo). */
export const LAYOUT_WIRES: Record<
  Layout,
  readonly (readonly [number, number, number, number, 0 | 1 | 2])[]
> = {
  vitrine: [
    [6, 8, 88, 30, 1],
    [6, 46, 40, 46, 0],
    [50, 46, 44, 21, 0],
    [50, 71, 44, 21, 0],
  ],
  journal: [
    [6, 8, 88, 20, 1],
    [43, 20, 14, 26, 2],
    [22, 54, 56, 14, 0],
    [22, 72, 56, 22, 0],
  ],
  catalogue: [
    [6, 8, 88, 11, 1],
    [6, 25, 20, 67, 0],
    [30, 25, 19, 31, 0],
    [52, 25, 19, 31, 0],
    [74, 25, 20, 31, 0],
    [30, 61, 19, 31, 0],
    [52, 61, 19, 31, 0],
    [74, 61, 20, 31, 0],
  ],
};

/** How the owner looks at her page: hers (with her tools), editing in place, or as a buyer. */
export const OWNER_MODES: { key: "mine" | "edit" | "buyer"; icon: IconName }[] = [
  { key: "mine", icon: "storefront" },
  { key: "edit", icon: "pencil" },
  { key: "buyer", icon: "eye" },
];
export type OwnerMode = (typeof OWNER_MODES)[number]["key"];

/* ---- the products tab ---- */

/** How the products show (the reader's choice is kept on this device). */
export const PRODUCT_VIEWS: { key: "grid" | "time" | "list" | "look"; icon: IconName }[] = [
  { key: "grid", icon: "grid" },
  { key: "time", icon: "clock" },
  { key: "list", icon: "list" },
  { key: "look", icon: "picture" },
];
export type ProductView = (typeof PRODUCT_VIEWS)[number]["key"];

/** The cards' size in the grid and the lookbook (columns on a wide screen). */
export const CARD_SIZES = ["large", "small"] as const;
export type CardSize = (typeof CARD_SIZES)[number];

/** The price bands of the catalogue's rail, in DT (min included, max included). */
export const PRICE_BANDS: { key: "under50" | "50to100" | "over100"; min?: number; max?: number }[] =
  [
    { key: "under50", max: 50 },
    { key: "50to100", min: 50, max: 100 },
    { key: "over100", min: 100 },
  ];

/** Products a page asks for at a time ("Voir plus" asks for the next ones). */
export const PRODUCTS_PAGE = 24;

/* ---- the Infos tab ---- */

/** The regions the delivery table groups the governorates by (`region` of the reference). */
export const REGIONS = ["north", "centre", "south"] as const;

/** The delivery mode that means "retrait possible" at the shop. */
export const PICKUP_MODE = "pickup";

/* ---- the disputes tab ---- */

/** The three public states of a dispute, as their chips show them (they describe the evidence). */
export const DISPUTE_STATES: Record<
  "unverified" | "final_review" | "verified",
  { dot: string; border: "dashed" | "solid" }
> = {
  unverified: { dot: "var(--muted)", border: "dashed" },
  final_review: { dot: "var(--warn-text)", border: "solid" },
  verified: { dot: "var(--green)", border: "solid" },
};

/** Where the localStorage keeps the reader's choices (per device, a convenience only). */
export const VIEW_KEY = "tl_store_products_view";
export const SIZE_KEY = "tl_store_card_size";
