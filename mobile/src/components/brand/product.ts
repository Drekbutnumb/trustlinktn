/**
 * The pure rules of a product's picture, once for the whole app (the website's
 * components/brand/ProductPhoto.tsx: `TINTS`, `tintOf`, `CATEGORY_ICONS`), plus the phone's way to
 * load an image the API sends relative.
 */
import type { IconName } from "@/components/ui/icons";
import { apiOrigin } from "@/lib/config";
import type { ThemeColors } from "@/theme";

/** The six store tints (tokens `tint<Code>` / `tint<Code>Deep`). */
export const TINTS = ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"] as const;
export type TintCode = (typeof TINTS)[number];

/** A stable tint for a product without a photo (the same seed keeps the same colour everywhere). */
export function tintOf(seed: string): TintCode {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length]!;
}

/** A tint's two colour tokens: `hi` (light) and `deep`. */
export function tintTokens(code: TintCode): { hi: keyof ThemeColors; deep: keyof ThemeColors } {
  const cap = code.charAt(0).toUpperCase() + code.slice(1);
  return { hi: `tint${cap}` as keyof ThemeColors, deep: `tint${cap}Deep` as keyof ThemeColors };
}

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

/** A category's line icon (`tag` for none or one not listed). */
export const categoryIcon = (code: string | null | undefined): IconName =>
  (code && CATEGORY_ICONS[code]) || "tag";

/** An image URL the phone can load: the API's relative paths (`/media/...`) get the API's origin. */
export function mediaUrl(
  url: string | null | undefined,
  origin: string = apiOrigin(),
): string | null {
  if (!url) return null;
  if (/^(https?:|data:|blob:|file:)/i.test(url)) return url;
  return `${origin.replace(/\/+$/, "")}/${url.replace(/^\/+/, "")}`;
}
