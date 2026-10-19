import { clsx } from "clsx";

import { Icon } from "@/components/ui";
import type { IconName } from "@/components/ui/icons";
import type { CSSVarStyle } from "@/lib/css-vars";

import styles from "./brand.module.css";

const TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;

export const CATEGORY_ICONS: Record<string, IconName> = {
  fashion: "dress",
  beauty: "sparkles",
  home: "box",
  electronics: "phone",
  food_craft: "bag",
  kids: "star",
  books: "clipboard",
};

export function tintOf(seed: string): (typeof TINTS)[number] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

export interface ProductPhotoProps {
  url?: string | null;
  seed: string;
  fit?: "cover" | "contain";
  className?: string;
  dim?: boolean;
  category?: string | null;
}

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
