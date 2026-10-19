import type { IconName } from "@/components/ui";

export const TABS = ["showcase", "products", "posts", "buyers", "disputes", "infos"] as const;
export type Tab = (typeof TABS)[number];

export const BLOCKS = ["pinned", "new", "most_ordered", "latest_posts"] as const;
export type Block = (typeof BLOCKS)[number];

export const FACTS = ["orders", "asPictured", "reply", "ratings"] as const;

export const WHYS = ["orders", "asPictured", "evidence"] as const;

export const TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;

export const SORTS = ["new", "price_asc", "price_desc", "most_ordered"] as const;
export type Sort = (typeof SORTS)[number];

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

export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export const PINS_MAX = 5;

export const REVIEW_FILTERS = ["all", "photos", "not_as_described"] as const;
export const REVIEW_SORTS = ["newest", "useful"] as const;

export const LAYOUTS = ["vitrine", "journal", "catalogue"] as const;
export type Layout = (typeof LAYOUTS)[number];

export const LAYOUT_TABS: Record<Layout, readonly Tab[]> = {
  vitrine: ["showcase", "products", "posts", "buyers", "disputes", "infos"],
  journal: ["posts", "products", "buyers", "disputes", "infos"],
  catalogue: ["products", "posts", "buyers", "disputes", "infos"],
};

export const LAYOUT_FIRST_NAME: Partial<Record<Layout, Tab>> = {
  journal: "posts",
  catalogue: "products",
};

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

export const OWNER_MODES: { key: "mine" | "edit" | "buyer"; icon: IconName }[] = [
  { key: "mine", icon: "storefront" },
  { key: "edit", icon: "pencil" },
  { key: "buyer", icon: "eye" },
];
export type OwnerMode = (typeof OWNER_MODES)[number]["key"];

export const PRODUCT_VIEWS: { key: "grid" | "time" | "list" | "look"; icon: IconName }[] = [
  { key: "grid", icon: "grid" },
  { key: "time", icon: "clock" },
  { key: "list", icon: "list" },
  { key: "look", icon: "picture" },
];
export type ProductView = (typeof PRODUCT_VIEWS)[number]["key"];

export const CARD_SIZES = ["large", "small"] as const;
export type CardSize = (typeof CARD_SIZES)[number];

export const PRICE_BANDS: { key: "under50" | "50to100" | "over100"; min?: number; max?: number }[] =
  [
    { key: "under50", max: 50 },
    { key: "50to100", min: 50, max: 100 },
    { key: "over100", min: 100 },
  ];

export const PRODUCTS_PAGE = 24;

export const REGIONS = ["north", "centre", "south"] as const;

export const PICKUP_MODE = "pickup";

export const DISPUTE_STATES: Record<
  "unverified" | "final_review" | "verified",
  { dot: string; border: "dashed" | "solid" }
> = {
  unverified: { dot: "var(--muted)", border: "dashed" },
  final_review: { dot: "var(--warn-text)", border: "solid" },
  verified: { dot: "var(--green)", border: "solid" },
};

export const VIEW_KEY = "tl_store_products_view";
export const SIZE_KEY = "tl_store_card_size";
