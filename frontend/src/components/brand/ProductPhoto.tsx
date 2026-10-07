import { clsx } from "clsx";

import { Icon } from "@/components/ui";
import type { IconName } from "@/components/ui/icons";
import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

/** The six store tints (tokens `--tint-<code>` / `--tint-<code>-deep`). */
const TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;

/** The line icon a placeholder shows for a category (a category not listed shows a tag). */
export const CATEGORY_ICONS: Record<string, IconName> = {
  fashion: "dress",
  beauty: "sparkles",
  home: "box",
  electronics: "phone",
  food_craft: "bag",
  kids: "star",
  books: "clipboard",
};

/** A stable tint for a product without a photo (the demo has none: coloured placeholders). */
export function tintOf(seed: string): (typeof TINTS)[number] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

export interface ProductPhotoProps {
  /** The photo's URL (a thumbnail or the full one); none = the tinted placeholder. */
  url?: string | null;
  /** Seeds the placeholder's tint (the product id). */
  seed: string;
  /** Keep the photo's real shape (the feed) or fill the box (grids). */
  fit?: "cover" | "contain";
  className?: string;
  /** Sold out: the photo greys (drawing "Épuisé"). */
  dim?: boolean;
  /** The product's category: its line icon on the placeholder. */
  category?: string | null;
}

/** A product photo, or its placeholder in a store tint. Decorative: the name is always printed. */
export function ProductPhoto({
  url,
  seed,
  fit = "cover",
  className,
  dim,
  category,
}: ProductPhotoProps) {
  const tint = tintOf(seed);
  const vars: CSSVarStyle = {
    "--tl-ph": `var(--tint-${tint})`,
    "--tl-ph-deep": `var(--tint-${tint}-deep)`,
  };
  return (
    <span
      aria-hidden="true"
      className={clsx(styles.productPhoto, dim && styles.productPhotoDim, className)}
      style={vars}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- presigned storage URLs
        <img src={url} alt="" style={{ objectFit: fit }} />
      ) : category !== undefined ? (
        <span className={styles.productPhotoIcon}>
          <Icon
            name={(category && CATEGORY_ICONS[category]) || "tag"}
            size={36}
            strokeWidth={1.4}
          />
        </span>
      ) : null}
    </span>
  );
}
