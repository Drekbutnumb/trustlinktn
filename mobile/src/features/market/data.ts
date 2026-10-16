/**
 * The Marché's lists, as data (the website's constants of frontend/src/features/market/components:
 * MarketScreen, ProductWindow, Thread). Adding one is adding one item, with its words in the
 * website's `market` namespace.
 */
import type { IconName } from "@/components/ui";

/** "Essayer :" (the search box's examples, as on the website). */
export const SAMPLES = ["robe lin moins de 100 taille M", "sabbat 42", "sac en paille", "kattan blanc"] as const;

/** "Acheter ici, c'est": the three facts (`market.buy.<k>`). */
export const BUY_FACTS = ["cod", "trace", "level"] as const;

/** The home's three views (`market.views.<v>`); the Marché is one of them. */
export const VIEWS = ["disputes", "communities", "market"] as const;
export type View = (typeof VIEWS)[number];

/** Where each other view lives on the phone (the communities have their own tab here). */
export const VIEW_HREF: Record<Exclude<View, "market">, string> = {
  disputes: "/home",
  communities: "/communities",
};

/** The filter's conditions (labels from `GET /reference/catalogue`). */
export const CONDITIONS = ["new", "used", "refurbished"] as const;

/** The governorate chosen on this phone (the website's localStorage key; the account keeps it too). */
export const GOV_KEY = "tl_market_gov";

/** Categories in sight; the others behind "Toutes les catégories". */
export const CATEGORIES_SHOWN = 4;

/** Feed or grid (`market.layout.<l>`). */
export const LAYOUTS = ["feed", "grid"] as const;
export type Layout = (typeof LAYOUTS)[number];

/** The product's three promises (`market.window.promises.<k>`). */
export const PROMISES = ["cod", "kept", "returns"] as const;

/** The thread's filters and sorts (`market.thread.filters.<f>`, `market.thread.sorts.<s>`). */
export const THREAD_FILTERS = ["all", "questions", "buyers"] as const;
export type ThreadFilter = (typeof THREAD_FILTERS)[number];
export const THREAD_SORTS = ["best", "new"] as const;
export type ThreadSort = (typeof THREAD_SORTS)[number];
/** What a buyer writes (`market.thread.kinds.<k>`); the store only answers. */
export const COMMENT_KINDS = ["question", "comment"] as const;
export type CommentKind = (typeof COMMENT_KINDS)[number];
/** The thread's message length (the website cuts at 1000). */
export const COMMENT_MAX = 1000;

/** The six store tints (tokens `tint<Code>` / `tint<Code>Deep`): a product without a photo. */
export const TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;
export type TintCode = (typeof TINTS)[number];

/** The line icon a placeholder shows for a category (others show a tag), as on the website. */
export const CATEGORY_ICONS: Record<string, IconName> = {
  fashion: "dress",
  beauty: "sparkles",
  home: "box",
  electronics: "phone",
  food_craft: "bag",
  kids: "star",
  books: "clipboard",
};

/** Where "Chercher avec une photo" takes its picture (app words `app.market.photoFrom.<k>`). */
export const PHOTO_SOURCES = [
  { id: "camera", icon: "image" },
  { id: "library", icon: "picture" },
] as const satisfies readonly { id: string; icon: IconName }[];
