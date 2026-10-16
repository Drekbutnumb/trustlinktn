/**
 * The phone's lists for "Mes preuves", as data (adding one is adding one item). The website's own
 * lists (the first kinds, the tips of the empty locker, the error codes it words, the page size)
 * come from `./web/data` (synced).
 */
import type { IconName } from "@/components/ui";

/** Where the files of "Ajouter des fichiers" come from (words `app.proofs.keep.<key>`). */
export const KEEP_SOURCES: readonly { key: "camera" | "gallery" | "file"; icon: IconName }[] = [
  { key: "camera", icon: "picture" },
  { key: "gallery", icon: "image" },
  { key: "file", icon: "clipboard" },
];

/** The thumbnails the order page's block shows at most (the website: 4). */
export const ORDER_THUMBS = 4;

/** A purchase's files on a phone: two columns (each tile a little under half the row). */
export const TILE_WIDTH = "48.5%";
export const TILE_ROW = {
  flexDirection: "row",
  flexWrap: "wrap",
  justifyContent: "space-between",
  rowGap: 10,
} as const;
